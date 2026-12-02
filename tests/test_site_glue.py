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


def test_play_against_bots_runs_to_the_end_with_the_chosen_cards():
    for seed in (2, 9, 31):
        s = json.loads(glue.hstart(json.dumps({"players": 4, "seed": seed})))
        chosen, moves = [], 0
        while not s["over"]:
            assert s["hand"], "the human always has cards to choose from"
            pick = len(s["hand"]) - 1
            chosen.append(s["hand"][pick]["title"])
            s = json.loads(glue.hplay(json.dumps({"sid": s["sid"], "card": pick})))
            moves += 1
            played = [st["card"]["title"] for st in s["steps"] if st["kind"] == "turn" and st["who"] == 0]
            assert played[:1] == chosen[-1:], "your chosen card is the one you play"
        assert moves >= 1 and "scores" in s and len(s["scores"]) == 4
