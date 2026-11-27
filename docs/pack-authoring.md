# Writing a Redline pack

A pack adds cards on one theme (bio, labour, climate, your town) without touching the core rules. A good pack has **6–10 cards**: a few Actions and a few Events. It takes an afternoon.

## 1. Pick a theme and one lesson

Write one sentence: *"After playing with this pack, players should understand that ___."* Every card should serve that sentence. Example (Information Integrity): *"Synthetic media can damage trust even when people know it might be fake."*

## 2. Get the tools and start a pack

Install the Redline tools once (macOS and Linux; no Python setup needed):

```text
curl -LsSf https://redline-cardgame.vercel.app/install.sh | sh
```

On Windows, or to install by hand: `uv tool install https://redline-cardgame.vercel.app/py/redline-1.0.0-py3-none-any.whl`.

Then create your pack from the template:

```text
redline new-pack my-pack --dir packs
```

Edit `packs/my-pack/pack.yaml`: change `pack` (lowercase id), `name`, `authors` and `description`. Give every card an id starting with a short prefix (`mp-...`) so it never clashes with other packs.

## 3. Write cards

Each card has a `type`, a `title` (32 characters or fewer) and **effects**, written in a small fixed vocabulary. You never write rules text by hand: the tools generate it from the effects, so the printed card always matches the rules.

| Effect | Example | Printed as |
| --- | --- | --- |
| `progress` | `progress: 2` | +2 Progress. |
| `risk` | `risk: {system: jobs, n: 1}` | Add 1 Risk to Jobs. |
| `remove_risk` | `remove_risk: {system: any, n: 2}` | Remove 2 Risk from any System. |
| `risk_all` | `risk_all: {n: 1, only_if_risk: true}` | Add 1 Risk to every System that already has Risk. |
| `remove_all` | `remove_all: {n: 1, ring_only: true}` | Remove 1 Risk from every ring System. |
| `redline` | `redline: -1` | Move the Redline marker down 1. |
| `draw` / `each_draw` | `draw: 1` | Draw 1. |
| `leader_progress` | `leader_progress: -1` | The player with the most Progress loses 1. |
| `offer` | `offer: {discard_kind: rush, then: [...]}` | Each player may discard a Rush card to: ... |
| `if` | `if: {system: news, risk_at_least: 2}` + `then: [...]` (+ `else`) | If News has 2 or more Risk: ... |

A `system` can be a System id (`elections`, `news`, `schools`, `jobs`, `finance`, `health`, `infrastructure`, `public_trust`), `any`, a list such as `[news, elections]` (the player picks one), or `most_risk`.

**Actions** need a `kind`: `build` (small gain, small Risk), `rush` (big gain, big Risk), `protect` (removes Risk) or `joint` (needs `helpers: some` or `helpers: all`).

**Events** need a `question` that begins the "What could go wrong?" moment. Make it a real question.

Add a `flavor` line (120 characters or fewer) to set the scene, and a `facilitator_note` if the card needs context in the debrief.

### Writing tips

- **Plain words.** The validator warns if rules text reads above a 13-year-old's level.
- **No villains.** Actors make understandable choices under pressure. That is the point.
- **No graphic harm.** The validator flags words like "kill" or "war" so you can reword them or add a facilitator note.
- **Fictional, not real.** No real company, party or person names.
- **Give hope too.** Include at least one Protect or Joint card that works well.

## 4. Validate

```text
redline validate packs/my-pack
```

Fix every **error** (the pack will not load). Look at every **warning**:

- *text is N characters*: the card may not fit. Shorten the flavor or split the effect.
- *reading level*: use shorter words and sentences.
- *balance value outside band*: your card is much stronger or weaker than others of its kind. The value is Progress − 0.75 × Risk added + 1.5 × Risk removed. Bands: Build 0.8–1.6, Rush 1.4–2.6, Protect 2.0–4.6, Joint 2.5–9.

Run the smoke check to make sure your cards are playable and do not break the game:

```text
redline smoke core packs/my-pack
```

It plays a few thousand fast games with simple bots. If the loss rate jumps by more than about 10 points compared with core alone, your pack is probably too harsh (or too soft). Bots are not people, so treat this as a sanity check only.

## 5. Print and play

```text
redline render core packs/my-pack --out build/
```

This writes print-and-play PDFs (A4 and Letter, colour and ink-saver). Play at least one game with real people before you share the pack.

## 6. Share it

Share the PDFs from `build/` with your group, or the `packs/my-pack` folder with other facilitators so they can print it themselves. Redline packs are shared under CC BY-SA 4.0, so anyone can adapt yours as long as they credit you and share alike.
