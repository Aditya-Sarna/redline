"""The website's game viewer: its board snapshots must chain together and agree with the engine's own result."""
import importlib.util
import json
from pathlib import Path

from redline.engine import Game
from redline.packs import load_deck

spec = importlib.util.spec_from_file_location("glue", Path(__file__).parents[1] / "site" / "glue.py")
glue = importlib.util.module_from_spec(spec)
spec.loader.exec_module(glue)


def test_snapshots_chain_and_match_engine():
    for players in (3, 4, 5):
        for seed in (1, 7, 42):
            for expansion in (False, True):
                g = json.loads(glue.play(json.dumps({"players": players, "seed": seed, "expansion": expansion})))
                steps = g["steps"]
                assert steps, "a game has at least one step"
                assert steps[0]["before"] == g["start"]
                for a, b in zip(steps, steps[1:], strict=False):
                    assert a["after"] == b["before"]
                    assert b["round"] >= a["round"]
                assert all(s["card"] is not None for s in steps)
                assert steps[-1]["after"]["redline"] == g["redline"]
                deck = load_deck(["core", "information-integrity"] if expansion else ["core"])
                r = Game(deck, players, seed=seed).run()  # same seed, no recorder: identical game
                assert (r.lost, r.redline, r.scores) == (g["lost"], g["redline"], g["scores"])
