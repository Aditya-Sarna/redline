// Redline: watch bot games played by the real rules engine (Python, in the browser via Pyodide).
import { pyClient } from "./pyclient.js";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const LIMIT = 10;
let game = null;
let shown = 0;

const py = pyClient({ version: document.body.dataset.wheel, packages: ["pydantic", "pyyaml"], wheels: [document.body.dataset.wheel], glue: "/py/glue.py",
  onProgress: (t) => { $("status").textContent = t; } });

function redlineAt(n) {
  let r = 0;
  for (let i = 0; i < n; i++) { const m = /-> Redline (\d+)/.exec(game.log[i]); if (m) r = Number(m[1]); }
  return r;
}

function draw() {
  const r = redlineAt(shown);
  const meter = $("meter");
  meter.replaceChildren(...Array.from({ length: LIMIT }, (_, i) => el("span", `cell${i < r ? " on" : ""}${i === LIMIT - 1 ? " last" : ""}`)));
  meter.setAttribute("aria-label", `Redline ${r} of ${LIMIT}`);
  $("rl").textContent = `Redline ${r} / ${LIMIT}`;
  const list = $("log");
  list.replaceChildren(...game.log.slice(0, shown).map((line) => {
    const li = el("li", line.startsWith("Event:") ? "event" : line.trim().includes("overflows") ? "overflow" : "", line.trim().replace(/_/g, " ").replace(" -> ", " → "));
    return li;
  }));
  list.lastElementChild?.scrollIntoView({ block: "nearest" });
  const done = shown >= game.log.length;
  $("next").disabled = done;
  $("all").disabled = done;
  const end = $("end");
  end.hidden = !done;
  if (done) {
    end.replaceChildren(
      el("p", game.lost ? "lost" : "won", game.lost ? `The world lost: the Redline reached ${game.redline} in round ${game.rounds}. Every player loses.` : `The world survived with the Redline at ${game.redline}. ${game.winner ? `${game.winner} wins` : "No winner"}.`),
      el("p", "small muted", `Scores: ${game.scores.join(", ")} · seed ${game.seed} (type it in to replay this exact game) · overflows: ${Object.entries(game.overflows).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(", ") || "none"}`));
  }
}

async function deal() {
  const btn = $("deal");
  btn.disabled = true;
  $("err").hidden = true;
  try {
    $("status").textContent = "Starting the Python engine (about 9 MB, downloaded once)…";
    game = await py.call("play", { players: Number($("players").value), seed: $("seed").value.trim(), expansion: $("expansion").checked });
    shown = 0;
    $("game").hidden = false;
    $("status").textContent = `Dealt game with seed ${game.seed}. Step through it, or play it to the end.`;
    draw();
  } catch (e) {
    $("err").textContent = `The Python engine failed: ${e.message}. Reload the page to retry.`;
    $("err").hidden = false;
    $("status").textContent = "";
  } finally { btn.disabled = false; }
}

function step() {
  // advance to the next player turn (one "plays" line plus its consequences)
  shown++;
  while (shown < game.log.length && game.log[shown].startsWith("  ")) shown++;
  draw();
}

async function many() {
  const btn = $("many");
  btn.disabled = true;
  const out = $("many-out");
  out.textContent = "Playing…";
  try {
    const s = await py.call("many", { games: 500, expansion: $("expansion").checked });
    const pct = (x) => `${Math.round(x * 100)}%`;
    out.replaceChildren(
      el("p", "", `World lost in ${pct(s.loss_rate)} of ${s.games} bot games. Games with a cascade of 2+ Systems: ${pct(s.games_with_cascade_len_2plus)}. Leader after round 4 went on to win: ${pct(s.leader_after_r4_wins)}.`),
      el("p", "small muted", `Win share by Actor when the world survived: ${Object.entries(s.actor_win_share_when_survived).map(([k, v]) => `${k} ${pct(v)}`).join(", ")}. Bots never coordinate, so real tables should lose less often.`));
  } catch (e) { out.textContent = `Failed: ${e.message}`; } finally { btn.disabled = false; }
}

$("deal").addEventListener("click", deal);
$("next").addEventListener("click", step);
$("all").addEventListener("click", () => { shown = game.log.length; draw(); });
$("many").addEventListener("click", many);
