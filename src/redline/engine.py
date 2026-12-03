"""Reference rules engine.

This is the executable version of docs/rules.md. It exists so that:

* every card in every pack can be shown to be playable under the written rules,
* rule questions ("what happens if two Systems overflow at once?") have one answer,
* designers get a quick smoke check (``redline smoke``) after editing numbers.

It is **not** a balance simulator: the bots are simple and the numbers it prints are a
sanity check before human playtests, which remain the real evidence.
"""

from __future__ import annotations

import random
from collections import Counter
from dataclasses import dataclass, field
from typing import Literal

from .packs import Deck
from .schema import Card, Effect

LOSE_AT = 10
ROUNDS = 6
HAND = 5
COMEBACK_FROM = 3  # from this round, a player who is behind gains extra Progress for careful play
COMEBACK = 2
START_RISK = 1  # every System starts with this much Risk
Policy = Literal["selfish", "cautious", "random", "cooperative"]

# Player mixes for simulations. "classic" is the original bot pool; "table" is closer to a real table:
# most people cooperate some of the time, a few chase their own score.
MIXES = {"classic": ("selfish", "cautious", "random"), "table": ("cooperative", "cooperative", "cautious", "selfish", "random")}


@dataclass
class Player:
    idx: int
    actor: Card
    policy: Policy
    hand: list[Card] = field(default_factory=list)
    progress: int = 0
    kinds_played: set[str] = field(default_factory=set)
    risk_added: int = 0
    cancel_used: bool = False
    led_round3: bool = False

    @property
    def power(self) -> str:
        return self.actor.actor.power

    @property
    def goal(self) -> str:
        return self.actor.actor.goal


@dataclass
class GameLog:
    lines: list[str] = field(default_factory=list)

    def __call__(self, msg: str) -> None:
        self.lines.append(msg)


@dataclass
class Result:
    lost: bool
    redline: int
    rounds_played: int
    winner: int | None
    winner_actor: str | None
    scores: list[int]
    overflows: Counter
    cascades: list[int]
    leader_after_r4: int | None
    rush_in_amber: int
    log: list[str]


class Game:
    def __init__(self, deck: Deck, n_players: int = 4, seed: int | None = None,
                 policies: list[Policy] | None = None, verbose: bool = False, mix: str = "classic"):
        if not 3 <= n_players <= 5:
            raise ValueError("Redline is for 3-5 players")
        self.deck = deck
        self.rng = random.Random(seed)
        self.log = GameLog()
        self.verbose = verbose
        sys_cards = deck.systems
        hub = [s for s, c in sys_cards.items() if c.system.hub]
        ring = [s for s, c in sys_cards.items() if not c.system.hub]
        self.order = ring + hub  # resolution order: clockwise, hub last
        self.cap = {s: c.system.capacity for s, c in sys_cards.items()}
        self.reset = {s: c.system.reset_to for s, c in sys_cards.items()}
        self.links = {s: list(c.system.links) for s, c in sys_cards.items()}
        self.risk = dict.fromkeys(self.order, START_RISK)
        self.redline = 0
        self.overflows: Counter = Counter()
        self.cascades: list[int] = []
        self.rush_in_amber = 0
        actors = deck.of("actor")[:]
        self.rng.shuffle(actors)
        policies = policies or [self.rng.choice(list(MIXES[mix])) for _ in range(n_players)]
        self.players = [Player(i, actors[i % len(actors)], policies[i]) for i in range(n_players)]
        self.actions = deck.of("action")[:]
        self.rng.shuffle(self.actions)
        self.discard: list[Card] = []
        self.events = deck.of("event")[:]
        self.rng.shuffle(self.events)
        for p in self.players:
            for _ in range(HAND):
                self._draw(p)
        self.first = 0
        self.forced: dict[int, Card] = {}
        self.leader_r4: int | None = None
        self.rounds_played = 0

    # ----------------------------------------------------------------- basics
    @property
    def over(self) -> bool:
        return self.redline >= LOSE_AT

    def _draw(self, p: Player) -> None:
        if not self.actions:
            if not self.discard:
                return
            self.actions, self.discard = self.discard, []
            self.rng.shuffle(self.actions)
        p.hand.append(self.actions.pop())

    def helpers_needed(self, card: Card) -> int:
        others = len(self.players) - 1
        if card.helpers == "all":
            return others
        return 1 if len(self.players) == 3 else 2

    # ------------------------------------------------------------- selection
    def _choose_system(self, sel: str | list[str], adding: bool, chooser: Player | None) -> str:
        if sel == "most_risk":
            return max(self.order, key=lambda s: (self.risk[s], -self.order.index(s)))
        options = self.order if sel == "any" else ([sel] if isinstance(sel, str) else list(sel))
        if chooser is not None and chooser.policy == "random":
            return self.rng.choice(options)
        if adding:  # put new Risk where there is most headroom
            return max(options, key=lambda s: (self.cap[s] - self.risk[s], -self.order.index(s)))
        # remove from the System closest to overflowing (hub weighted: it cascades widely)
        return max(options, key=lambda s: (self.risk[s] / self.cap[s] + (0.15 if s == self.order[-1] else 0),
                                           self.risk[s]))

    # --------------------------------------------------------------- effects
    def apply(self, effects: list[Effect], actor: Player | None, source: Card) -> None:
        for e in effects:
            if self.over:
                return
            v = e.verb
            if v == "progress" and actor:
                actor.progress = max(0, actor.progress + e.progress)
            elif v == "risk":
                s = self._choose_system(e.risk.system, True, actor)
                self._add_risk(s, e.risk.n, actor, source)
            elif v == "remove_risk":
                s = self._choose_system(e.remove_risk.system, False, actor)
                extra = 1 if actor and actor.power == "protect_bonus" and source.kind == "protect" else 0
                self.risk[s] = max(0, self.risk[s] - e.remove_risk.n - extra)
            elif v == "risk_all":
                a = e.risk_all
                targets = [s for s in self.order if (not a.ring_only or s != self.order[-1])
                           and (not a.only_if_risk or self.risk[s] > 0)]
                for s in targets:
                    self.risk[s] += a.n
                self.resolve_overflows()
            elif v == "remove_all":
                a = e.remove_all
                for s in self.order:
                    if a.ring_only and s == self.order[-1]:
                        continue
                    self.risk[s] = max(0, self.risk[s] - a.n)
            elif v == "redline":
                self.redline = max(0, min(LOSE_AT, self.redline + e.redline))
            elif v == "draw" and actor:
                for _ in range(e.draw):
                    self._draw(actor)
            elif v == "each_draw":
                for p in self.players:
                    for _ in range(e.each_draw):
                        self._draw(p)
            elif v == "leader_progress":
                top = max(self.players, key=lambda p: p.progress)
                top.progress = max(0, top.progress + e.leader_progress)
            elif v == "offer":
                for p in self.players:
                    hits = [c for c in p.hand if c.kind == e.offer.discard_kind]
                    if hits and self._willing(p, cost=1):
                        p.hand.remove(hits[0])
                        self.discard.append(hits[0])
                        self.apply(e.offer.then, p, source)
            elif v == "if":
                c = e.if_
                ok = (self.redline >= c.redline_at_least) if c.redline_at_least is not None \
                    else self.risk[c.system] >= c.risk_at_least
                self.apply(e.then if ok else (e.else_ or []), actor, source)

    def _add_risk(self, s: str, n: int, actor: Player | None, source: Card) -> None:
        self.risk[s] += n
        if actor:
            actor.risk_added += n
            if actor.power == "media_bonus" and s in ("news", "public_trust") and source.type == "action":
                actor.progress += 1
        self.resolve_overflows()

    def resolve_overflows(self) -> None:
        chain = 0
        while not self.over:
            hot = next((s for s in self.order if self.risk[s] > self.cap[s]), None)
            if hot is None:
                break
            chain += 1
            self.risk[hot] = self.reset[hot]
            self.redline += 1
            self.overflows[hot] += 1
            if self.verbose:
                self.log(f"  {hot} overflows -> Redline {self.redline}")
            for nb in self.links[hot]:
                self.risk[nb] += 1
        if chain:
            self.cascades.append(chain)

    # ------------------------------------------------------------------ bots
    def _pressure(self) -> float:
        return max(self.risk[s] / self.cap[s] for s in self.order)

    def _willing(self, p: Player, cost: int) -> bool:
        if p.policy == "cooperative":
            return self.redline >= 2 or self._pressure() >= 0.5 or self.rng.random() < 0.7
        if p.policy == "random":
            return self.rng.random() < 0.5
        if p.policy == "cautious":
            return self.redline >= 3 or max(self.risk[s] / self.cap[s] for s in self.order) >= 0.75
        return self.redline >= 7

    def _behind(self, p: Player) -> bool:
        return self.rounds_played >= COMEBACK_FROM and p.progress < max(q.progress for q in self.players)

    def _comeback(self, p: Player, behind: bool, card: Card) -> None:
        """Careful comeback: behind at the start of your turn, and your Protect or Joint card worked."""
        if behind and not self.over and card.kind in ("protect", "joint"):
            p.progress += COMEBACK
            if self.verbose:
                self.log(f"  careful comeback: P{p.idx} +{COMEBACK} Progress")

    def _gain(self, p: Player, c: Card) -> float:
        g = sum(e.progress for e in c.effects if e.progress is not None)
        if c.kind == "rush" and p.power == "rush_bonus":
            g += 1
        if c.kind == "joint":
            g += 0.5
        if c.kind in ("protect", "joint") and self._behind(p):
            g += COMEBACK
        return g

    def _pick(self, p: Player) -> Card:
        if p.idx in self.forced and self.forced[p.idx] in p.hand:
            return self.forced.pop(p.idx)
        if p.policy == "random":
            return self.rng.choice(p.hand)
        danger = self.redline >= 4 or any(self.risk[s] >= self.cap[s] for s in self.order)
        if p.policy == "cooperative":
            # Protect or team up when society is under pressure; otherwise build rather than rush.
            if self.redline >= 3 or self._pressure() >= 0.66:
                safe = [c for c in p.hand if c.kind in ("protect", "joint")]
                if safe:
                    return max(safe, key=lambda c: (c.kind == "joint", self._gain(p, c), self.rng.random()))
            calm = [c for c in p.hand if c.kind != "rush"] or p.hand
            return max(calm, key=lambda c: (self._gain(p, c), self.rng.random()))
        if p.policy == "cautious" and danger:
            safe = [c for c in p.hand if c.kind in ("protect", "joint")]
            if safe:
                return max(safe, key=lambda c: self._gain(p, c))
        if p.goal == "four_kinds":
            fresh = [c for c in p.hand if c.kind not in p.kinds_played]
            if fresh and self.rng.random() < 0.5:
                return self.rng.choice(fresh)
        return max(p.hand, key=lambda c: (self._gain(p, c), self.rng.random()))

    # ------------------------------------------------------------------ turns
    def play_turn(self, p: Player) -> None:
        if p.power == "draw_two_keep_one":
            self._draw(p)
            self._draw(p)
            keep = self.forced.get(p.idx)
            spare = [c for c in p.hand if c is not keep]
            if len(p.hand) > 1 and spare:
                worst = min(spare, key=lambda c: self._gain(p, c))
                p.hand.remove(worst)
                self.discard.append(worst)
        else:
            self._draw(p)
        if not p.hand:
            return
        behind = self._behind(p)
        card = self._pick(p)
        p.hand.remove(card)
        p.kinds_played.add(card.kind or "")
        if card.kind == "rush" and self.redline >= 6:
            self.rush_in_amber += 1
        if self.verbose:
            self.log(f"P{p.idx} ({p.actor.title}) plays {card.title}")
        if card.kind == "joint":
            need = self.helpers_needed(card)
            helpers = [q for q in self.players if q is not p and q.hand and self._willing(q, 1)]
            if len(helpers) >= need:
                for q in helpers[:need]:
                    give = min(q.hand, key=lambda c: self._gain(q, c))
                    q.hand.remove(give)
                    self.discard.append(give)
                    q.progress += 1
                self.apply(card.effects, p, card)
                self._comeback(p, behind, card)
            elif self.verbose:
                self.log("  not enough helpers")
        else:
            self.apply(card.effects, p, card)
            if card.kind == "rush" and p.power == "rush_bonus":
                p.progress += 1
            self._comeback(p, behind, card)
        self.discard.append(card)

    def play_event(self) -> None:
        if not self.events:
            return
        ev = self.events.pop()
        gov = next((p for p in self.players if p.power == "cancel_event" and not p.cancel_used), None)
        harmful = sum(e.risk.n for e in ev.effects if e.risk is not None) + sum(
            2 for e in ev.effects if e.risk_all is not None)
        if gov and harmful >= 2 and (self.redline >= 5 or gov.policy == "cautious"):
            gov.cancel_used = True
            if self.verbose:
                self.log(f"Event {ev.title} cancelled by Government")
            return
        if self.verbose:
            self.log(f"Event: {ev.title}")
        self.apply(ev.effects, self.players[self.first], ev)

    def steps(self):
        """The game, one turn at a time: yields each player just before their turn. A caller can choose that
        player's card by putting it in ``self.forced[player.idx]`` before resuming (used to play in the browser)."""
        self.leader_r4 = None
        self.rounds_played = 0
        for rnd in range(1, ROUNDS + 1):
            self.rounds_played = rnd
            for k in range(len(self.players)):
                if self.over:
                    break
                p = self.players[(self.first + k) % len(self.players)]
                yield p
                self.play_turn(p)
            if not self.over:
                self.play_event()
            if rnd == 3:
                top = max(p.progress for p in self.players)
                for p in self.players:
                    p.led_round3 = p.progress == top
            if rnd == 4:
                self.leader_r4 = max(self.players, key=lambda p: p.progress).idx
            self.first = (self.first + 1) % len(self.players)
            if self.over:
                break

    def result(self) -> Result:
        scores = [p.progress + (p.actor.actor.goal_bonus if self.goal_met(p) else 0) for p in self.players]
        winner = None if self.over else max(range(len(scores)), key=lambda i: (scores[i], -self.players[i].risk_added))
        return Result(self.over, self.redline, self.rounds_played, winner,
                      self.players[winner].actor.title if winner is not None else None, scores,
                      self.overflows, self.cascades, self.leader_r4, self.rush_in_amber, self.log.lines)

    def run(self) -> Result:
        for _ in self.steps():
            pass
        return self.result()

    def goal_met(self, p: Player) -> bool:
        g = p.goal
        if g == "most_progress_round3":
            return p.led_round3
        if g == "news_never_overflows":
            return self.overflows["news"] == 0
        if g == "redline_low":
            return self.redline <= 5
        if g == "four_kinds":
            return {"build", "rush", "protect", "joint"} <= p.kinds_played
        if g == "few_overflows":
            return sum(self.overflows.values()) <= 2
        if g == "few_systems_overflow":
            return len([s for s, n in self.overflows.items() if n]) <= 3
        return False


def smoke(deck: Deck, games: int = 2000, players: tuple[int, ...] = (3, 4, 5), seed: int = 1, mix: str = "classic") -> dict:
    """Play many bot games and summarise. A sanity check, not a balance verdict."""
    rng = random.Random(seed)
    res = []
    for g in range(games):
        n = players[g % len(players)]
        res.append(Game(deck, n, seed=rng.randrange(1 << 30), mix=mix).run())
    lost = [r for r in res if r.lost]
    survived = [r for r in res if not r.lost]
    wins = Counter(r.winner_actor for r in survived)
    cascades = [c for r in res for c in r.cascades]
    leader_wins = sum(1 for r in survived if r.leader_after_r4 == r.winner)
    return {
        "games": games,
        "loss_rate": round(len(lost) / games, 3),
        "mean_final_redline": round(sum(r.redline for r in res) / games, 2),
        "actor_win_share_when_survived": {k: round(v / max(1, len(survived)), 3) for k, v in wins.most_common()},
        "games_with_cascade_len_2plus": round(sum(1 for r in res if any(c >= 2 for c in r.cascades)) / games, 3),
        "mean_overflows": round(sum(sum(r.overflows.values()) for r in res) / games, 2),
        "max_cascade": max(cascades) if cascades else 0,
        "leader_after_r4_wins": round(leader_wins / max(1, len(survived)), 3),
        "games_with_rush_in_amber": round(sum(1 for r in res if r.rush_in_amber) / games, 3),
    }
