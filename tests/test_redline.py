import shutil
from pathlib import Path

import pytest
import yaml

from redline.cli import main
from redline.engine import Game, smoke
from redline.packs import PackError, card_text, load_deck, load_pack
from redline.render import page_count, render_cards
from redline.validate import validate

ROOT = Path(__file__).parent.parent


def test_core_has_the_promised_50_cards():
    p = load_pack("core")
    kinds = {}
    for c in p.cards:
        kinds[c.type] = kinds.get(c.type, 0) + 1
    assert len(p.cards) == 50
    assert kinds == {"actor": 5, "system": 8, "action": 24, "event": 10, "reference": 3}


def test_bundled_packs_validate_cleanly():
    rep, deck = validate(["core", "information-integrity"])
    assert rep.ok, rep.errors
    assert rep.warnings == []
    assert len([c for c in load_pack("information-integrity").cards]) == 8


def test_template_pack_validates():
    rep, _ = validate([str(ROOT / "packs" / "_template")])
    assert rep.ok, rep.errors


def write_pack(tmp_path, cards, **meta):
    d = tmp_path / "p"
    d.mkdir(exist_ok=True)
    data = {"pack": "test-pack", "name": "T", "version": "0.1.0", "requires": "core>=1.0", "cards": cards, **meta}
    (d / "pack.yaml").write_text(yaml.safe_dump(data, sort_keys=False))
    return str(d)


@pytest.mark.parametrize("card,msg", [
    ({"id": "x1", "type": "action", "title": "Xx", "effects": [{"progress": 1}]}, "need 'kind'"),
    ({"id": "x1", "type": "event", "title": "Xx", "effects": [{"progress": 1}]}, "question"),
    ({"id": "x1", "type": "action", "kind": "build", "title": "Xx",
      "effects": [{"progress": 1, "draw": 1}]}, "exactly one verb"),
    ({"id": "x1", "type": "action", "kind": "joint", "title": "Xx", "effects": [{"progress": 1}]}, "helpers"),
    ({"id": "X!", "type": "action", "kind": "build", "title": "Xx", "effects": [{"progress": 1}]}, "pattern"),
])
def test_structural_errors(tmp_path, card, msg):
    with pytest.raises(PackError) as ei:
        load_pack(write_pack(tmp_path, [card]))
    assert msg in str(ei.value)


def test_semantic_errors_and_warnings(tmp_path):
    cards = [
        {"id": "bad-system", "type": "action", "kind": "build", "title": "Bad",
         "effects": [{"progress": 2}, {"risk": {"system": "moon", "n": 1}}]},
        {"id": "too-strong", "type": "action", "kind": "build", "title": "Too strong",
         "effects": [{"progress": 4}]},
        {"id": "ai-tutors", "type": "action", "kind": "build", "title": "Dup", "effects": [{"progress": 1}]},
        {"id": "grim", "type": "event", "title": "Grim", "question": "What if war breaks out?",
         "effects": [{"risk": {"system": "health", "n": 1}}]},
    ]
    rep, _ = validate([write_pack(tmp_path, cards)])
    errs = "\n".join(rep.errors)
    assert "unknown system 'moon'" in errs and "'ai-tutors' is in both" in errs
    rep2, _ = validate([write_pack(tmp_path, cards[1:2] + cards[3:])])
    warns = "\n".join(rep2.warnings)
    assert "balance value" in warns and "'war'" in warns


def test_requires_version(tmp_path):
    rep, _ = validate([write_pack(tmp_path, [], requires="core>=2.0")])
    assert any("requires core>=2.0.0" in e for e in rep.errors)


def test_rules_text_is_generated_from_effects():
    deck = load_deck(["core"])
    t = card_text(deck.cards["deepfake-debate"], deck)
    assert t == "Add 2 Risk to Elections. If News has 2 or more Risk: Add 1 Risk to Public Trust."
    assert "every other player" in card_text(deck.cards["shared-safety-standard"], deck)


def test_cascade_through_hub():
    deck = load_deck(["core"])
    g = Game(deck, 4, seed=1)
    g.risk["public_trust"] = 6
    g.risk["news"] = 3
    g.risk["elections"] = 3
    g._add_risk("news", 1, None, deck.cards["news-feed"])
    # news overflows -> elections and public trust overflow too
    assert g.overflows["news"] == 1 and g.overflows["public_trust"] >= 1 and g.overflows["elections"] >= 1
    assert g.redline >= 3
    assert g.risk["news"] <= g.cap["news"]


def test_game_always_terminates_and_every_card_gets_played():
    deck = load_deck(["core", "information-integrity"])
    played = set()
    for seed in range(300):
        g = Game(deck, 3 + seed % 3, seed=seed, verbose=True)
        r = g.run()
        assert r.rounds_played <= 6 and (r.lost or r.winner is not None)
        played |= {ln.split(" plays ")[1] for ln in r.log if " plays " in ln}
    actions = {c.title for c in deck.of("action")}
    assert actions <= played, actions - played


def test_smoke_targets_hold():
    res = smoke(load_deck(["core"]), games=1500)
    assert 0.3 <= res["loss_rate"] <= 0.75
    assert max(res["actor_win_share_when_survived"].values()) <= 0.35
    assert res["games_with_cascade_len_2plus"] >= 0.6


def test_render(tmp_path):
    deck = load_deck(["core", "information-integrity"])
    f = tmp_path / "cards.pdf"
    assert render_cards(deck, f, "a4") == 58
    assert page_count(f) == 7
    assert render_cards(deck, tmp_path / "ink.pdf", "letter", ink_saver=True) == 58


def test_cli_end_to_end(tmp_path, capsys):
    assert main(["validate", "core", "information-integrity", "--strict"]) == 0
    assert main(["render", "core", "--out", str(tmp_path), "--page", "a4"]) == 0
    assert page_count(tmp_path / "redline-rules-a4.pdf") <= 2
    assert main(["new-pack", "my-test", "--dir", str(tmp_path)]) == 0
    assert main(["validate", str(tmp_path / "my-test")]) == 0
    assert main(["schema"]) == 0
    out = capsys.readouterr().out
    assert '"title": "Pack"' in out
    shutil.rmtree(tmp_path / "my-test")
