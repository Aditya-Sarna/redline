# Redline

**Website (downloads, rules, card gallery, bot games in the browser):** https://redline-cardgame.vercel.app

**A free, print-and-play strategy card game about how AI risk spreads.** For 3–5 players
aged 13+, about 45 minutes. Each player gains from their own choices about AI, while a
shared Redline track rises with every risky one. When part of society overflows, the
trouble cascades to everything linked to it. Cross the line and **everyone loses**.

The repository is the game, the tools and the classroom kit:

| What | Where |
| --- | --- |
| 50-card core deck (5 Actors, 8 Systems, 24 Actions, 10 Events, 3 Reference) | [`packs/core/pack.yaml`](packs/core/pack.yaml) |
| Information Integrity pack (8 cards: deepfakes, content farms, recommender drift…) | [`packs/information-integrity/`](packs/information-integrity/pack.yaml) |
| Two-page rules sheet | [`docs/rules.md`](docs/rules.md) |
| Facilitator and debrief guide (ages 13–23) | [`docs/facilitator-guide.md`](docs/facilitator-guide.md) |
| Pack-authoring guide + template | [`docs/pack-authoring.md`](docs/pack-authoring.md), [`packs/_template/`](packs/_template/pack.yaml) |
| Playtest kit (tally sheet, anonymous pre/post check, scoring rubric) | [`docs/playtest-kit.md`](docs/playtest-kit.md) |
| Pack schema (JSON Schema) | [`schema/pack.schema.json`](schema/pack.schema.json) |
| Print-and-play PDFs (A4 and Letter, colour and ink-saver) | built by `redline render`, attached to each GitHub release |

## Print and play

Download the PDFs from the [website](https://redline-cardgame.vercel.app/#download) or the latest release, or build them yourself:

```bash
curl -LsSf https://redline-cardgame.vercel.app/install.sh | sh   # or, from this folder: uv tool install .
redline render core information-integrity --out build/
```

This produces card sheets (9 cards per page with crop marks, 63 × 88 mm), the rules
sheet, facilitator guide, pack-authoring guide and playtest kit, in A4 and US Letter.
Every card type has an icon and a word label, so the ink-saver version works in
greyscale.

## Tools

```bash
redline validate core information-integrity   # structure errors + lint warnings
redline list core --text                      # every card with its generated rules text
redline new-pack my-pack                       # start a pack from the template
redline smoke core packs/my-pack               # bot sanity check (not a balance verdict)
redline play --seed 7                          # one bot game, turn by turn: the rules, executable
redline schema --out schema/pack.schema.json
```

**Rules text is generated, never hand-written.** Card effects use a small closed set of
verbs (`progress`, `risk`, `remove_risk`, `redline`, `if`…). The validator, the
reference engine and the renderer all read the same data, so a printed card can never
disagree with the rules.

**The validator checks** schema, unique ids across packs, version requirements, unknown
or non-mutual System links, unknown Actor powers, text that will not fit on a card,
reading level (Flesch–Kincaid grade 8 or below), sensitive words that need a facilitator
note, and a balance value per Action kind.

**The reference engine** (`src/redline/engine.py`) is the executable version of the
rules sheet. It settles rules questions and lets CI prove every card is playable. Its
bot games are a smoke test only: humans negotiate, bots do not.

## Current numbers (bot simulations, 4,000 games each, core deck)

Two kinds of computer table. **Classic** bots chase their own score or play at random and only grudgingly help.
**Table** bots are closer to a real group: most cooperate some of the time (they protect systems under pressure
and join Joint cards), a few chase their own score. Real tables should land somewhere between the two.

| Measure | Classic bots | Table bots | Design target (people) |
| --- | --- | --- | --- |
| World loses | 62% | 20% | 30–50% |
| Highest single-Actor win share | 27% | 25% | 35% or less |
| Games with a cascade of 2+ Systems | 77% | 31% | 60% or more |
| Leader after round 4 goes on to win | 70% | 76% | under 70% |

What this says: the loss rate brackets the target, and no Actor dominates. Two things are still open and need
people to settle: whether cooperative tables see enough cascades, and whether the round-4 leader wins too often
(both bot tables are at or above the 70% line). Changing overflow resets moves the loss rate but not the leader
effect, so the likely fix is a catch-up rule, to be tested in playtests rather than tuned to bots. During earlier
tuning the overflow rule changed from "reset to Capacity" (88% classic losses) to "reset to the R mark", which is
half Capacity (62%). See [`docs/design-notes.md`](docs/design-notes.md).

Reproduce: `uv run python -c "from redline.engine import smoke; from redline.packs import load_deck; print(smoke(load_deck(['core']), games=4000, mix='table'))"`

## Website

`site/` builds the public site into `site-dist/`: landing page, freshly rendered PDFs, a card gallery generated from
the pack files, the guides, and a bot-game viewer that runs the real engine in the browser with Pyodide (no server).
The wheel now ships the packs and guides inside the package, so `uv tool install .` works outside the repository
(CI checks this). Deploy (after `vercel link --project redline-cardgame` in `site/`):

```bash
cd site && npm ci && npm run deploy   # pytest, ruff, build wheel + PDFs + site, vercel deploy --prod
```

## Contributing packs

Add a folder under `packs/` and open a pull request. CI validates every pack and renders
the PDFs. Read the [pack-authoring guide](docs/pack-authoring.md) first.

## Licences

- Code (`src/`, `tests/`): MIT. See [LICENSE](LICENSE).
- Cards, rules and guides (`packs/`, `docs/`, generated PDFs): Creative Commons
  Attribution-ShareAlike 4.0 (CC BY-SA 4.0). See [LICENSE-CONTENT.md](LICENSE-CONTENT.md).

Redline is an original design. It uses only generic genre mechanisms (hand management,
a shared threat track, semi-cooperative scoring) and reproduces no existing game.
