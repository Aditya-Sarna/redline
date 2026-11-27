"""``redline`` command-line tool."""

from __future__ import annotations

import argparse
import json
import random
import shutil
import sys
from pathlib import Path

from . import __version__
from .engine import Game, smoke
from .packs import PACKS_DIR, PackError, card_text, load_deck
from .render import page_count, render_cards, render_markdown
from .schema import json_schema
from .validate import validate, value_score

DOCS_DIR = PACKS_DIR.parent / "docs"  # _data/docs when installed, <repo>/docs in a checkout
DOCS = {
    "rules": ("rules.md", True, "Redline - Rules"),
    "facilitator-guide": ("facilitator-guide.md", False, "Redline - Facilitator Guide"),
    "pack-authoring": ("pack-authoring.md", False, "Redline - Writing a Pack"),
    "playtest-kit": ("playtest-kit.md", False, "Redline - Playtest Kit"),
}


def _packs(args: argparse.Namespace) -> list[str]:
    return args.packs or ["core"]


def cmd_validate(args: argparse.Namespace) -> int:
    rep, deck = validate(_packs(args))
    for e in rep.errors:
        print(f"ERROR   {e}")
    for w in rep.warnings:
        print(f"warning {w}")
    if rep.ok:
        n = len(deck.cards) if deck else 0
        print(f"ok: {n} cards, {len(rep.warnings)} warning(s)")
    if args.strict and rep.warnings:
        return 1
    return 0 if rep.ok else 1


def cmd_list(args: argparse.Namespace) -> int:
    deck = load_deck(_packs(args))
    for p in deck.packs:
        print(f"== {p.name} ({p.pack} {p.version}, {len(p.cards)} cards)")
        for c in p.cards:
            extra = f" [{c.kind}, value {value_score(c):.2f}]" if c.kind else ""
            print(f"  {c.type:9} {c.title}{extra}")
            if args.text:
                print(f"            {card_text(c, deck)}")
    return 0


def cmd_render(args: argparse.Namespace) -> int:
    rep, deck = validate(_packs(args))
    if not rep.ok:
        for e in rep.errors:
            print(f"ERROR {e}", file=sys.stderr)
        return 1
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    made = []
    for page in args.page:
        for ink in (False, True):
            f = out / f"redline-cards-{page}{'-inksaver' if ink else ''}.pdf"
            n = render_cards(deck, f, page, ink)
            made.append((f, n))
        if not args.cards_only:
            for key, (fname, compact, title) in DOCS.items():
                f = out / f"redline-{key}-{page}.pdf"
                render_markdown((DOCS_DIR / fname).read_text(encoding="utf-8"), f, page, compact, title)
                made.append((f, None))
    for f, n in made:
        what = f"{n} cards, " if n is not None else ""
        print(f"wrote {f} ({what}{page_count(f)} pages)")
    rules = [f for f, _ in made if "rules" in f.name]
    for f in rules:
        if page_count(f) > 2:
            print(f"warning: {f.name} is {page_count(f)} pages; the rules sheet should be 2", file=sys.stderr)
    return 0


def cmd_smoke(args: argparse.Namespace) -> int:
    deck = load_deck(_packs(args))
    res = smoke(deck, args.games, tuple(args.players), args.seed)
    print(json.dumps(res, indent=2))
    print("\nNote: simple bots, not people. Use this to catch broken cards and big swings, "
          "not to judge balance. Playtests decide.", file=sys.stderr)
    return 0


def cmd_play(args: argparse.Namespace) -> int:
    deck = load_deck(_packs(args))
    seed = args.seed if args.seed is not None else random.randrange(1 << 30)
    r = Game(deck, args.players, seed=seed, verbose=True).run()
    print("\n".join(r.log))
    print(f"\nseed {seed}: {'WORLD LOST' if r.lost else 'world survived'}; Redline {r.redline}; "
          f"scores {r.scores}; winner {r.winner_actor}")
    return 0


def cmd_schema(args: argparse.Namespace) -> int:
    text = json.dumps(json_schema(), indent=2)
    if args.out:
        Path(args.out).write_text(text + "\n")
        print(f"wrote {args.out}")
    else:
        print(text)
    return 0


def cmd_new_pack(args: argparse.Namespace) -> int:
    dest = Path(args.dir) / args.pack_id
    if dest.exists():
        print(f"{dest} already exists", file=sys.stderr)
        return 1
    shutil.copytree(PACKS_DIR / "_template", dest)
    f = dest / "pack.yaml"
    f.write_text(f.read_text().replace("pack: my-pack", f"pack: {args.pack_id}"))
    print(f"created {f}; edit it, then run: redline validate {dest}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="redline", description="Tools for the Redline card game.")
    p.add_argument("--version", action="version", version=f"redline {__version__}")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("validate", help="check packs (errors and warnings)")
    s.add_argument("packs", nargs="*", help="pack ids or folders (default: core)")
    s.add_argument("--strict", action="store_true", help="fail on warnings too")
    s.set_defaults(fn=cmd_validate)

    s = sub.add_parser("list", help="list cards")
    s.add_argument("packs", nargs="*")
    s.add_argument("--text", action="store_true", help="show generated rules text")
    s.set_defaults(fn=cmd_list)

    s = sub.add_parser("render", help="write print-and-play PDFs")
    s.add_argument("packs", nargs="*")
    s.add_argument("--out", default="build")
    s.add_argument("--page", nargs="+", choices=["a4", "letter"], default=["a4", "letter"])
    s.add_argument("--cards-only", action="store_true")
    s.set_defaults(fn=cmd_render)

    s = sub.add_parser("smoke", help="play many bot games as a sanity check")
    s.add_argument("packs", nargs="*")
    s.add_argument("--games", type=int, default=2000)
    s.add_argument("--players", type=int, nargs="+", default=[3, 4, 5])
    s.add_argument("--seed", type=int, default=1)
    s.set_defaults(fn=cmd_smoke)

    s = sub.add_parser("play", help="print one bot game, turn by turn (rules reference)")
    s.add_argument("packs", nargs="*")
    s.add_argument("--players", type=int, default=4)
    s.add_argument("--seed", type=int)
    s.set_defaults(fn=cmd_play)

    s = sub.add_parser("schema", help="print the pack JSON Schema")
    s.add_argument("--out")
    s.set_defaults(fn=cmd_schema)

    s = sub.add_parser("new-pack", help="start a pack from the template")
    s.add_argument("pack_id")
    s.add_argument("--dir", default="packs")
    s.set_defaults(fn=cmd_new_pack)

    args = p.parse_args(argv)
    try:
        return args.fn(args)
    except PackError as exc:
        print(f"ERROR {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
