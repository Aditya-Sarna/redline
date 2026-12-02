# Browser glue for the Redline site (runs in Pyodide): the real rules engine and bots, unchanged.
# A thin recorder snapshots the board after every turn so the viewer can show what each card did.
import json
import random

from redline.engine import Game, smoke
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
        self.steps = []
        self.rounds_started = 0
        self.by_title = {c.title: c for p in deck.packs for c in p.cards}

    def _snap(self):
        return {"progress": [p.progress for p in self.players], "risk": dict(self.risk), "redline": self.redline}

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
        self.steps.append({"kind": kind, "round": self.rounds_started + 1, "who": who,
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
                       "actors": [_card(p.actor, deck) for p in g.players], "systems": systems, "steps": g.steps,
                       "overflows": dict(r.overflows), "start": {"progress": [0] * players, "risk": dict.fromkeys(g.order, 0), "redline": 0}})


def many(args):
    a = json.loads(args)
    games = max(50, min(1000, int(a.get("games", 300))))
    return json.dumps(smoke(_deck(a.get("expansion")), games=games, seed=int(a.get("seed", 1))))
