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
        assert max(r["actor_win_share_when_survived"].values()) <= 0.35


def test_cooperative_bots_protect_more_than_classic_ones():
    deck = load_deck(["core"])
    assert smoke(deck, games=600, mix="table", seed=5)["mean_final_redline"] < smoke(deck, games=600, mix="classic", seed=5)["mean_final_redline"]
