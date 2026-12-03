"""Balance guard rails from bot simulations. Real tables sit between the classic and cooperative ('table') bots,
so the two loss rates must keep bracketing the 30-50% design target, and no Actor may dominate."""
from redline.engine import smoke
from redline.packs import load_deck


def test_bot_tables_bracket_the_loss_target_and_no_actor_dominates():
    deck = load_deck(["core"])
    classic = smoke(deck, games=1200, mix="classic", seed=11)
    table = smoke(deck, games=1200, mix="table", seed=11)
    assert table["loss_rate"] < 0.30 < 0.50 < classic["loss_rate"]
    for r in (classic, table):
        assert r["leader_after_r4_wins"] < 0.72  # target is under 70%; a little slack for sampling noise
        assert max(r["actor_win_share_when_survived"].values()) <= 0.35


def test_cooperative_bots_protect_more_than_classic_ones():
    deck = load_deck(["core"])
    assert smoke(deck, games=600, mix="table", seed=5)["mean_final_redline"] < smoke(deck, games=600, mix="classic", seed=5)["mean_final_redline"]


def _game_at_round_3():
    from redline.engine import Game
    g = Game(load_deck(["core"]), 3, seed=1, policies=["selfish"] * 3)
    g.rounds_played = 3
    g.players[1].progress = 5
    return g


def test_every_system_starts_with_one_risk():
    from redline.engine import Game
    assert set(Game(load_deck(["core"]), 4, seed=2).risk.values()) == {1}


def test_careful_comeback_rewards_only_those_behind_and_only_careful_cards():
    g = _game_at_round_3()
    protect = next(c for c in g.deck.of("action") if c.kind == "protect")
    build = next(c for c in g.deck.of("action") if c.kind == "build")
    p = g.players[0]
    assert g._behind(p) and not g._behind(g.players[1])
    g._comeback(p, True, protect)
    assert p.progress == 2
    g._comeback(p, True, build)
    g._comeback(p, False, protect)
    assert p.progress == 2
    g.rounds_played = 2
    assert not g._behind(p)
