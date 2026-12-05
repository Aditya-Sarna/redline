# Browser glue for the Redline site (runs in Pyodide): the real rules engine and bots, unchanged.
# A thin recorder snapshots the board after every turn so the viewer can show what each card did.
import itertools
import json
import random

from redline.engine import START_RISK, Game, smoke
from redline.packs import card_text, load_deck

_DECKS = {}


def _deck(expansion):
    key = bool(expansion)
    if key not in _DECKS:
        _DECKS[key] = load_deck(["core", "information-integrity"] if expansion else ["core"])
    return _DECKS[key]


def _card(c, deck):
    pack_id = next((p.pack for p in deck.packs if c in p.cards), "core")
    d = {"type": c.type, "kind": c.kind, "title": c.title, "text": card_text(c, deck), "flavor": c.flavor,
         "question": c.question, "pack_id": pack_id}
    if c.type == "actor":
        d.update(power_text=c.actor.power_text, goal_text=c.actor.goal_text, goal_bonus=c.actor.goal_bonus)
    return d


class Recorded(Game):
    """The engine as-is, plus a snapshot of the board after every turn and event."""

    def __init__(self, deck, n, seed):
        super().__init__(deck, n, seed=seed, verbose=True)
        self.record = []
        self.rounds_started = 0
        self.by_title = {c.title: c for p in deck.packs for c in p.cards}
        self.start = self._snap()

    def _snap(self):
        return {"progress": [p.progress for p in self.players], "risk": dict(self.risk), "redline": self.redline,
                "hands": [len(p.hand) for p in self.players], "deck": len(self.actions), "events": len(self.events)}

    def _record(self, kind, who, start, before):
        lines = self.log.lines[start:]
        head = lines[0] if lines else ""
        if " plays " in head:
            title = head.split(" plays ", 1)[1]
        else:  # "Event: <title>" or "Event <title> cancelled by Government"
            title = head.removeprefix("Event: ").removeprefix("Event ").removesuffix(" cancelled by Government")
        card = self.by_title.get(title)
        if kind == "event" and "cancelled" in head:
            kind = "cancelled"
        self.record.append({"kind": kind, "round": self.rounds_started + 1, "who": who,
                           "card": _card(card, self.deck) if card else None,
                           "notes": [ln.strip() for ln in lines[1:]], "before": before, "after": self._snap()})

    def play_turn(self, p):
        before, start = self._snap(), len(self.log.lines)
        super().play_turn(p)
        if len(self.log.lines) > start:
            self._record("turn", p.idx, start, before)

    def play_event(self):
        before, start = self._snap(), len(self.log.lines)
        super().play_event()
        if len(self.log.lines) > start:
            self._record("event", None, start, before)
        self.rounds_started += 1


def play(args):
    a = json.loads(args)
    seed = int(a.get("seed") if a.get("seed") not in (None, "") else random.randrange(1 << 30))
    players = max(3, min(5, int(a.get("players", 4))))
    deck = _deck(a.get("expansion"))
    g = Recorded(deck, players, seed)
    r = g.run()
    systems = [{"id": s, "name": deck.system_name(s), "cap": g.cap[s], "reset": g.reset[s], "hub": s == g.order[-1],
                "links": [deck.system_name(x) for x in g.links[s]]} for s in g.order]
    return json.dumps({"seed": seed, "players": players, "lost": r.lost, "redline": r.redline, "rounds": r.rounds_played,
                       "scores": r.scores, "winner": r.winner, "winner_actor": r.winner_actor,
                       "actors": [_card(p.actor, deck) for p in g.players], "systems": systems, "steps": g.record,
                       "overflows": dict(r.overflows), "start": g.start})


def many(args):
    a = json.loads(args)
    games = max(50, min(1000, int(a.get("games", 300))))
    return json.dumps(smoke(_deck(a.get("expansion")), games=games, seed=int(a.get("seed", 1))))


# ------------------------------------------------------------------ play against the bots
# The same engine and recorder; the game pauses on your turns. You choose a card from your hand, then the bots play
# until it is your turn again. Your seat helps with Joint cards when society is under pressure (cooperative).
_GAMES = {}
_ids = itertools.count(1)


def _advance(g):
    """Run bot turns until it is the human's turn again (or the game ends)."""
    for p in g.it:
        if p.idx == g.human:
            g.waiting = True
            return
    g.waiting = False


def _state(sid, g):
    deck = g.deck
    you = g.players[g.human]
    new, g.sent = g.record[g.sent:], len(g.record)
    out = {"sid": sid, "you": g.human, "hand": [_card(c, deck) for c in you.hand], "steps": new, "board": g._snap(),
           "round": g.rounds_played, "over": not g.waiting, "goal": you.actor.actor.goal_text}
    if not g.waiting:
        r = g.result()
        out.update(lost=r.lost, redline=r.redline, rounds=r.rounds_played, scores=r.scores, winner=r.winner,
                   overflows=dict(r.overflows), goal_met=g.goal_met(you))
        _GAMES.pop(sid, None)
    return json.dumps(out)


def hstart(args):
    a = json.loads(args)
    seed = int(a.get("seed") if a.get("seed") not in (None, "") else random.randrange(1 << 30))
    players = max(3, min(5, int(a.get("players", 4))))
    deck = _deck(a.get("expansion"))
    g = Recorded(deck, players, seed)
    g.deck = deck
    g.human = 0
    g.players[0].policy = "cooperative"
    g.sent = 0
    g.it = g.steps()
    _advance(g)
    sid = next(_ids)
    _GAMES[sid] = g
    systems = [{"id": s, "name": deck.system_name(s), "cap": g.cap[s], "reset": g.reset[s], "hub": s == g.order[-1],
                "links": [deck.system_name(x) for x in g.links[s]]} for s in g.order]
    head = {"seed": seed, "players": players, "actors": [_card(p.actor, deck) for p in g.players], "systems": systems,
            "start": {"progress": [0] * players, "risk": dict.fromkeys(g.order, START_RISK), "redline": 0}}
    return json.dumps({**head, **json.loads(_state(sid, g))})


def hplay(args):
    a = json.loads(args)
    g = _GAMES.get(int(a["sid"]))
    if g is None or not g.waiting:
        raise ValueError("no game waiting for a move")
    hand = g.players[g.human].hand
    g.forced[g.human] = hand[int(a["card"])]
    _advance(g)
    return _state(int(a["sid"]), g)
