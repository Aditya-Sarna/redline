// Redline in the browser: a game room where computer players play a whole game on the real rules engine
// (Python, via Pyodide). Cards are dealt to seats around a table, each move is animated, and the board updates.
import { pyClient } from "./pyclient.js";
import { stats } from "./cardview.mjs";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LIMIT = 10;
const ROUNDS = 6;

const py = pyClient({ version: document.body.dataset.wheel, packages: ["pydantic", "pyyaml"], wheels: [document.body.dataset.wheel], glue: "/py/glue.py",
  onProgress: (t) => { $("status").textContent = t; } });

// ------------------------------------------------------------------ shared: describe a step, draw the board
const whoOf = (g, i) => (g.human != null && i === g.human ? `You (${g.actors[i].title})` : `Player ${i + 1} (${g.actors[i].title})`);
const sysName = (g, id) => g.systems.find((s) => s.id === id)?.name ?? id;

function changes(g, step) {
  const out = [];
  const b = step.before;
  const a = step.after;
  a.progress.forEach((v, i) => { const d = v - b.progress[i]; if (d) out.push(`${whoOf(g, i)} ${d > 0 ? "gains" : "loses"} ${Math.abs(d)} Progress.`); });
  const overflows = step.notes.filter((n) => n.includes("overflows")).map((n) => n.split(" overflows")[0]);
  const spread = {};
  for (const id of overflows) for (const name of g.systems.find((s) => s.id === id)?.links ?? []) spread[name] = (spread[name] ?? 0) + 1;
  for (const s of g.systems) {
    if (overflows.includes(s.id)) continue;
    const d = a.risk[s.id] - b.risk[s.id] - (spread[s.name] ?? 0);
    if (d) out.push(`${d > 0 ? "Adds" : "Removes"} ${Math.abs(d)} risk ${d > 0 ? "to" : "from"} ${s.name}.`);
  }
  for (const n of step.notes) {
    const m = /^(\S+) overflows -> Redline (\d+)$/.exec(n);
    if (m) {
      const sy = g.systems.find((s) => s.id === m[1]);
      out.push(`<strong class="bad">${esc(sysName(g, m[1]))} overflows.</strong> The Redline rises to ${m[2]}.${sy ? ` Its risk resets to ${sy.reset}, and 1 risk spreads to ${esc(sy.links.join(", "))}.` : ""}`);
    } else if (n === "not enough helpers") out.push("Not enough players agreed to help, so the joint card has no effect.");
  }
  if (!step.notes.some((n) => n.includes("overflows")) && a.redline !== b.redline) out.push(`The Redline moves from ${b.redline} to ${a.redline}.`);
  return out.length ? out : ["Nothing on the board changes this time."];
}

function headline(g, step) {
  if (step.kind === "turn") return `${esc(whoOf(g, step.who))} ${g.human != null && step.who === g.human ? "play" : "plays"} <em>${esc(step.card?.title)}</em>`;
  if (step.kind === "cancelled") return `The Government cancels the event <em>${esc(step.card?.title)}</em>`;
  return `End of round ${step.round}: event <em>${esc(step.card?.title)}</em>`;
}

function meter(el, r) {
  el.replaceChildren(...Array.from({ length: LIMIT }, (_, i) => { const c = document.createElement("span"); c.className = `cell${i < r ? " on" : ""}${i === LIMIT - 1 ? " last" : ""}`; return c; }));
  el.setAttribute("aria-label", `Redline ${r} of ${LIMIT}`);
}

function guard(btn, err, status, fn) {
  return async () => {
    btn.disabled = true;
    $(err).hidden = true;
    try { await fn(); } catch {
      $(err).textContent = "Something went wrong while loading. Reload the page to try again.";
      $(err).hidden = false;
      $(status).textContent = "";
    } finally { btn.disabled = false; }
  };
}

// ------------------------------------------------------------------ the game room
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let game = null;
let at = 0; // steps shown so far
let playing = false;
let run = 0; // bumps when a new game is dealt, so an old playback loop stops
const speed = () => Number($("speed").value) || 1;
const ms = (t) => (still ? 0 : t / speed());

const backHTML = (ev = false) => `<span class="cback${ev ? " ev" : ""}"></span>`;

function seatsHTML(g) {
  const n = g.players;
  return g.actors.map((a, i) => {
    // Player 1 sits at the bottom; the others go round the table clockwise.
    const ang = Math.PI / 2 + (i * 2 * Math.PI) / n;
    return `<div class="seat" id="seat${i}" data-x="${(50 + 44 * Math.cos(ang)).toFixed(2)}" data-y="${(50 + 40 * Math.sin(ang)).toFixed(2)}">
<div class="hand" id="hand${i}"></div>
<div class="plate"><span class="who">Player ${i + 1}</span><span class="role">${esc(a.title)}</span><span class="prog"><b id="prog${i}">0</b> progress</span></div></div>`;
  }).join("");
}

function place() {
  for (const el of document.querySelectorAll(".seat")) {
    el.style.setProperty("--sx", `${el.dataset.x}%`);
    el.style.setProperty("--sy", `${el.dataset.y}%`);
  }
}

function sysHTML(g, s) {
  return g.systems.map((sy) => `<li class="sy${sy.hub ? " hub" : ""}" id="sy-${sy.id}"><span class="nm">${esc(sy.name)}</span><span class="pips" role="img" aria-label="${esc(sy.name)}: risk ${s.risk[sy.id]} of ${sy.cap}">${Array.from({ length: sy.cap }, (_, k) => `<span class="pip${k < s.risk[sy.id] ? " on" : ""}"></span>`).join("")}</span></li>`).join("");
}

function setHand(i, n) {
  const h = $(`hand${i}`);
  if (h) h.innerHTML = Array.from({ length: n }, () => backHTML()).join("");
}

function paint(s, prev) {
  meter($("meter"), s.redline);
  $("rlnum").textContent = `${s.redline} / ${LIMIT}`;
  $("room").classList.toggle("amber", s.redline >= 6);
  for (const sy of game.systems) {
    const li = $(`sy-${sy.id}`);
    li.querySelectorAll(".pip").forEach((p, k) => p.classList.toggle("on", k < s.risk[sy.id]));
    li.querySelector(".pips").setAttribute("aria-label", `${sy.name}: risk ${s.risk[sy.id]} of ${sy.cap}`);
    if (prev && prev.risk[sy.id] !== s.risk[sy.id]) flash(li, s.risk[sy.id] > prev.risk[sy.id] ? "up" : "down");
  }
  s.progress.forEach((v, i) => {
    $(`prog${i}`).textContent = v;
    if (prev && prev.progress[i] !== v) flash($(`seat${i}`).querySelector(".plate"), "gain");
  });
  if (s.hands) s.hands.forEach((n, i) => setHand(i, n));
  $("decknum").textContent = s.deck ?? "";
  $("evnum").textContent = s.events ?? "";
}

function flash(el, kind) {
  el.classList.remove("f-up", "f-down", "f-gain", "f-boom");
  void el.offsetWidth;
  el.classList.add(`f-${kind}`);
}

// A card travels from one place to another (a copy that flies over the table, then disappears).
async function fly(from, to, html, dur = 520) {
  if (still || !from || !to) return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "flyer";
  el.innerHTML = html;
  document.body.append(el);
  const w = 46;
  const h = 66;
  el.style.left = `${a.left + a.width / 2 - w / 2}px`;
  el.style.top = `${a.top + a.height / 2 - h / 2}px`;
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const anim = el.animate([{ transform: "translate(0,0) rotate(-6deg)" }, { transform: `translate(${dx}px,${dy}px) rotate(0deg)` }],
    { duration: ms(dur), easing: "cubic-bezier(.2,.7,.2,1)", fill: "forwards" });
  await anim.finished.catch(() => {});
  el.remove();
}

// The card on the table: a clean face that reads at a glance (type, title, effects, rules text).
const KIND = { rush: "#b23a2b", build: "#3d7a3d", protect: "#2f6f8f", joint: "#8a6a12", event: "#111110" };
function faceHTML(c) {
  const kind = c.type === "event" ? "event" : c.kind;
  const label = c.type === "event" ? "Event" : `Action · ${c.kind ? c.kind[0].toUpperCase() + c.kind.slice(1) : ""}`;
  const chips = stats(c).map(([k, t]) => `<span class="chip ${k}">${esc(t)}</span>`).join("");
  return `<div class="face k-${esc(kind)}"><span class="band">${esc(label)}</span><b class="ftitle">${esc(c.title)}</b>${chips ? `<span class="chips">${chips}</span>` : ""}<span class="ftext">${esc(c.text)}</span></div>`;
}

function showOnTable(card) {
  $("spot").innerHTML = faceHTML(card);
  if (!still) $("spot").firstElementChild.animate([{ transform: "rotateY(90deg) scale(.9)", opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: ms(380), easing: "ease-out" });
}

async function deal(g, token) {
  g.actors.forEach((_, i) => setHand(i, 0));
  const deck = $("deckpile");
  const per = g.start.hands?.[0] ?? 5;
  for (let k = 0; k < per; k++) {
    for (let i = 0; i < g.players; i++) {
      if (token !== run) return;
      await fly(deck, $(`hand${i}`), backHTML(), 260);
      setHand(i, k + 1);
    }
  }
}

async function showStep(step, token) {
  const seat = step.who != null ? $(`seat${step.who}`) : null;
  document.querySelectorAll(".seat.active").forEach((x) => x.classList.remove("active"));
  if (seat) seat.classList.add("active");
  $("round").textContent = `Round ${step.round} of ${ROUNDS} · move ${at + 1} of ${game.steps.length}`;
  if (step.kind === "turn") {
    await fly($("deckpile"), $(`hand${step.who}`), backHTML(), 360); // draws 1
    if (token !== run) return;
    await fly($(`hand${step.who}`), $("spot"), backHTML(), 460); // plays 1
  } else {
    await fly($("evpile"), $("spot"), backHTML(true), 460);
  }
  if (token !== run) return;
  if (step.card) showOnTable(step.card);
  paint(step.after, step.before);
  for (const n of step.notes) {
    const m = /^(\S+) overflows/.exec(n);
    if (m && $(`sy-${m[1]}`)) flash($(`sy-${m[1]}`), "boom");
  }
  $("caption").innerHTML = captionHTML(step);
  at += 1;
}

// One line under the table. A long cascade is summed up rather than listed overflow by overflow.
function captionHTML(step) {
  const hits = step.notes.filter((n) => n.includes(" overflows"));
  if (hits.length > 2) {
    const names = [...new Set(hits.map((n) => sysName(game, n.split(" overflows")[0])))];
    const gain = changes(game, step).filter((c) => c.includes("Progress"));
    return `<b>${headline(game, step)}.</b> ${gain.join(" ")} <strong class="bad">A cascade: ${hits.length} overflows in a row (${esc(names.join(", "))}).</strong> The Redline jumps from ${step.before.redline} to ${step.after.redline}.`;
  }
  return `<b>${headline(game, step)}.</b> ${changes(game, step).join(" ")}`;
}

function finish() {
  playing = false;
  document.querySelectorAll(".seat.active").forEach((x) => x.classList.remove("active"));
  const order = game.scores.map((sc, i) => [sc, i]).sort((x, y) => y[0] - x[0]);
  $("end").innerHTML = `<p class="verdict ${game.lost ? "lost" : "won"}">${game.lost ? "The Redline was crossed" : "Society held"}</p>`
    + `<p>${game.lost ? `In round ${game.rounds} the marker reached ${LIMIT}. Everyone loses, whatever their score.` : `The Redline ended at ${game.redline}. ${game.winner != null ? `${esc(whoOf(game, game.winner))} wins.` : ""}`}</p>`
    + `<ol class="scores">${order.map(([sc, i]) => `<li><span>${esc(whoOf(game, i))}</span><b>${sc}</b></li>`).join("")}</ol>`
    + `<p class="small muted">Scores include goal bonuses. Game number ${game.seed}.</p><p><button class="btn primary" type="button" id="again">Deal another game</button></p>`;
  $("end").hidden = false;
  $("again").addEventListener("click", () => $("deal").click());
  bar();
}

function bar() {
  const done = !game || at >= game.steps.length;
  $("pause").disabled = done;
  $("next").disabled = done || playing;
  $("all").disabled = done;
  $("pause").textContent = playing ? "Pause" : "Play";
}

async function loop(token) {
  while (playing && token === run && at < game.steps.length) {
    await showStep(game.steps[at], token);
    if (token !== run) return;
    await wait(ms(1500));
  }
  if (token === run && at >= game.steps.length) finish();
}

$("deal").addEventListener("click", guard($("deal"), "err", "status", async () => {
  run += 1;
  const token = run;
  playing = false;
  $("status").textContent = "Shuffling. The first game takes a few seconds to load…";
  game = await py.call("play", { players: Number($("players").value), seed: "", expansion: $("expansion").checked });
  at = 0;
  $("idle").hidden = true;
  $("end").hidden = true;
  $("seats").innerHTML = seatsHTML(game);
  place();
  $("sys").innerHTML = sysHTML(game, game.start);
  $("spot").innerHTML = '<span class="spot-l">Table</span>';
  paint({ ...game.start, hands: game.actors.map(() => 0) }, null);
  $("caption").innerHTML = `<b>The table is set.</b> ${game.actors.map((a, i) => `Player ${i + 1} is the ${esc(a.title)}`).join(", ")}. Every system starts with 1 risk. If the Redline reaches ${LIMIT}, everyone loses.`;
  $("status").textContent = `Game number ${game.seed}.`;
  window.dots?.scan($("room"));
  await deal(game, token);
  if (token !== run) return;
  paint(game.start, null);
  await wait(ms(900));
  playing = true;
  bar();
  loop(token);
}));

$("pause").addEventListener("click", () => {
  if (!game) return;
  playing = !playing;
  bar();
  if (playing) loop(run);
});
$("next").addEventListener("click", async () => {
  if (!game || playing || at >= game.steps.length) return;
  $("next").disabled = true;
  await showStep(game.steps[at], run);
  if (at >= game.steps.length) finish(); else bar();
});
$("all").addEventListener("click", () => {
  if (!game) return;
  run += 1;
  playing = false;
  at = game.steps.length;
  const last = game.steps[game.steps.length - 1];
  if (last.card) showOnTable(last.card);
  paint(last.after, null);
  $("caption").innerHTML = captionHTML(last);
  finish();
});
