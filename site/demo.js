// Redline: watch bot games played by the real rules engine (Python, in the browser via Pyodide).
// Each step shows the card that was played, what it changed, and the whole board afterwards.
import { pyClient } from "./pyclient.js";
import { cardHTML } from "./cardview.mjs";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LIMIT = 10;
const ROUNDS = 6;
let game = null;
let at = 0; // number of steps shown

const py = pyClient({ version: document.body.dataset.wheel, packages: ["pydantic", "pyyaml"], wheels: [document.body.dataset.wheel], glue: "/py/glue.py",
  onProgress: (t) => { $("status").textContent = t; } });

const who = (i) => `Player ${i + 1} (${game.actors[i].title})`;
const sysName = (id) => game.systems.find((s) => s.id === id)?.name ?? id;
const state = (n) => (n === 0 ? game.start : game.steps[n - 1].after);

function changes(step) {
  const out = [];
  const b = step.before;
  const a = step.after;
  a.progress.forEach((v, i) => { const d = v - b.progress[i]; if (d) out.push(`${who(i)} ${d > 0 ? "gains" : "loses"} ${Math.abs(d)} Progress.`); });
  const overflowed = new Set(step.notes.filter((n) => n.includes("overflows")).map((n) => n.split(" overflows")[0]));
  const spread = {};
  for (const id of step.notes.filter((n) => n.includes("overflows")).map((n) => n.split(" overflows")[0])) {
    for (const name of game.systems.find((s) => s.id === id)?.links ?? []) spread[name] = (spread[name] ?? 0) + 1;
  }
  for (const s of game.systems) {
    if (overflowed.has(s.id)) continue;
    const d = a.risk[s.id] - b.risk[s.id] - (spread[s.name] ?? 0);
    if (d) out.push(`${d > 0 ? "Adds" : "Removes"} ${Math.abs(d)} risk ${d > 0 ? "to" : "from"} ${s.name}.`);
  }
  for (const n of step.notes) {
    const m = /^(\S+) overflows -> Redline (\d+)$/.exec(n);
    if (m) {
      const sy = game.systems.find((s) => s.id === m[1]);
      out.push(`<strong class="bad">${esc(sysName(m[1]))} overflows.</strong> The Redline rises to ${m[2]}.${sy ? ` Its risk resets to ${sy.reset}, and 1 risk spreads to ${esc(sy.links.join(", "))}.` : ""}`);
    } else if (n === "not enough helpers") out.push("Not enough players agreed to help, so the joint card has no effect.");
  }
  if (!step.notes.some((n) => n.includes("overflows")) && a.redline !== b.redline) out.push(`The Redline moves from ${b.redline} to ${a.redline}.`);
  return out.length ? out : ["Nothing on the board changes this time."];
}

function headline(step) {
  if (step.kind === "turn") return `${esc(who(step.who))} plays <em>${esc(step.card?.title)}</em>`;
  if (step.kind === "cancelled") return `The Government cancels the event <em>${esc(step.card?.title)}</em>`;
  return `End of round ${step.round}: event <em>${esc(step.card?.title)}</em>`;
}

function board(n) {
  const s = state(n);
  const prev = n > 0 ? game.steps[n - 1].before : null;
  const systems = game.systems.map((sy) => {
    const r = s.risk[sy.id];
    const changed = prev && prev.risk[sy.id] !== r;
    const pips = Array.from({ length: sy.cap }, (_, i) => `<span class="pip${i < r ? " on" : ""}"></span>`).join("");
    return `<li${changed ? ' class="chg"' : ""}><span class="nm">${esc(sy.name)}${sy.hub ? ' <span class="tag">hub</span>' : ""}</span><span class="pips" role="img" aria-label="Risk ${r} of ${sy.cap}">${pips}</span></li>`;
  }).join("");
  const players = s.progress.map((p, i) => {
    const changed = prev && prev.progress[i] !== p;
    return `<li${changed ? ' class="chg"' : ""}><span class="nm">Player ${i + 1}<span class="muted"> · ${esc(game.actors[i].title)}</span></span><span class="pv">${p}</span></li>`;
  }).join("");
  return `<div class="col"><h3>Society <span class="muted small">risk / capacity</span></h3><ul class="sys">${systems}</ul></div><div class="col"><h3>Players <span class="muted small">progress</span></h3><ul class="pl">${players}</ul></div>`;
}

function draw() {
  const s = state(at);
  const r = s.redline;
  $("meter").replaceChildren(...Array.from({ length: LIMIT }, (_, i) => { const c = document.createElement("span"); c.className = `cell${i < r ? " on" : ""}${i === LIMIT - 1 ? " last" : ""}`; return c; }));
  $("meter").setAttribute("aria-label", `Redline ${r} of ${LIMIT}`);
  const step = at > 0 ? game.steps[at - 1] : null;
  $("rl").innerHTML = `<strong>Redline ${r} / ${LIMIT}</strong> <span class="muted">· ${step ? `Round ${step.round} of ${ROUNDS}` : "Before the first turn"} · step ${at} of ${game.steps.length}</span>`;
  $("board").innerHTML = board(at);
  $("now").innerHTML = step
    ? `<div class="nowcard">${step.card ? cardHTML(step.card, { tag: "div", small: true }) : ""}</div><div><p class="hl">${headline(step)}</p><ul class="chg-list">${changes(step).map((c) => `<li>${c}</li>`).join("")}</ul></div>`
    : `<div><p class="hl">The table is set.</p><ul class="chg-list"><li>${game.actors.map((a, i) => `Player ${i + 1} is the ${esc(a.title)}`).join("; ")}.</li><li>Every system starts at 0 risk. If the Redline reaches ${LIMIT}, everyone loses.</li></ul></div>`;
  window.dots?.scan(); // start the Dots art in the card that was just drawn
  const done = at >= game.steps.length;
  $("prev").disabled = at === 0;
  $("next").disabled = done;
  $("all").disabled = done;
  const end = $("end");
  end.hidden = !done;
  if (done) {
    const order = game.scores.map((sc, i) => [sc, i]).sort((x, y) => y[0] - x[0]);
    end.innerHTML = `<p class="${game.lost ? "lost" : "won"}">${game.lost ? `The Redline hit the top in round ${game.rounds}. Everyone loses, whatever their score.` : `Society held, with the Redline at ${game.redline}. ${game.winner != null ? `${esc(who(game.winner))} wins.` : "No one wins."}`}</p>`
      + `<p class="small muted">Final scores, including goal bonuses: ${order.map(([sc, i]) => `${esc(who(i))} ${sc}`).join(" · ")}. Game number ${game.seed}.</p>`;
  }
}

async function deal() {
  const btn = $("deal");
  btn.disabled = true;
  $("err").hidden = true;
  try {
    $("status").textContent = "Dealing. The first game takes a few seconds to load…";
    game = await py.call("play", { players: Number($("players").value), seed: $("seed").value.trim(), expansion: $("expansion").checked });
    at = 0;
    $("game").hidden = false;
    $("status").textContent = `Game number ${game.seed}. Step through it one turn at a time, or jump to the end. Use the same number to replay this game.`;
    draw();
  } catch {
    $("err").textContent = "Something went wrong while loading. Reload the page to try again.";
    $("err").hidden = false;
    $("status").textContent = "";
  } finally { btn.disabled = false; }
}

$("deal").addEventListener("click", deal);
$("next").addEventListener("click", () => { at = Math.min(game.steps.length, at + 1); draw(); });
$("prev").addEventListener("click", () => { at = Math.max(0, at - 1); draw(); });
$("all").addEventListener("click", () => { at = game.steps.length; draw(); });
