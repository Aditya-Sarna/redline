# Browser glue for the Redline site (runs in Pyodide): the real rules engine and bots, unchanged.
import json
import random

from redline.engine import Game, smoke
from redline.packs import load_deck

_DECKS = {}


def _deck(expansion):
    key = bool(expansion)
    if key not in _DECKS:
        _DECKS[key] = load_deck(["core", "information-integrity"] if expansion else ["core"])
    return _DECKS[key]


def play(args):
    a = json.loads(args)
    seed = int(a.get("seed") if a.get("seed") not in (None, "") else random.randrange(1 << 30))
    players = max(3, min(5, int(a.get("players", 4))))
    deck = _deck(a.get("expansion"))
    r = Game(deck, players, seed=seed, verbose=True).run()
    actors = sorted({line.split("(")[1].split(")")[0] for line in r.log if line.startswith("P") and "(" in line})
    return json.dumps({"seed": seed, "players": players, "lost": r.lost, "redline": r.redline, "rounds": r.rounds_played,
                       "scores": r.scores, "winner": r.winner_actor, "log": r.log, "actors": actors,
                       "cascades": r.cascades, "overflows": dict(r.overflows)})


def many(args):
    a = json.loads(args)
    games = max(50, min(1000, int(a.get("games", 300))))
    return json.dumps(smoke(_deck(a.get("expansion")), games=games, seed=int(a.get("seed", 1))))
