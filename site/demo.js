// Redline in the browser: watch bots play, or play a seat yourself. Both use the real rules engine (Python, via Pyodide).
// Each step shows the card played, what it changed, and the whole board afterwards.
import { pyClient } from "./pyclient.js";
import { cardHTML } from "./cardview.mjs";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LIMIT = 10;
const ROUNDS = 6;

const py = pyClient({ version: document.body.dataset.wheel, packages: ["pydantic", "pyyaml"], wheels: [document.body.dataset.wheel], glue: "/py/glue.py",
  onProgress: (t) => { for (const id of ["status", "pstatus"]) if ($(id)) $(id).textContent = t; } });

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

function boardHTML(g, s, prev) {
  const systems = g.systems.map((sy) => {
    const r = s.risk[sy.id];
    const pips = Array.from({ length: sy.cap }, (_, i) => `<span class="pip${i < r ? " on" : ""}"></span>`).join("");
    return `<li${prev && prev.risk[sy.id] !== r ? ' class="chg"' : ""}><span class="nm">${esc(sy.name)}${sy.hub ? ' <span class="tag">hub</span>' : ""}</span><span class="pips" role="img" aria-label="Risk ${r} of ${sy.cap}">${pips}</span></li>`;
  }).join("");
  const players = s.progress.map((p, i) => `<li${prev && prev.progress[i] !== p ? ' class="chg"' : ""}><span class="nm">${g.human === i ? "You" : `Player ${i + 1}`}<span class="muted"> · ${esc(g.actors[i].title)}</span></span><span class="pv">${p}</span></li>`).join("");
  return `<div class="col"><h3>Society <span class="muted small">risk / capacity</span></h3><ul class="sys">${systems}</ul></div><div class="col"><h3>Players <span class="muted small">progress</span></h3><ul class="pl">${players}</ul></div>`;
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

// ------------------------------------------------------------------ watch the bots
let game = null;
let at = 0;
const stateAt = (n) => (n === 0 ? game.start : game.steps[n - 1].after);

function draw() {
  const s = stateAt(at);
  meter($("meter"), s.redline);
  const step = at > 0 ? game.steps[at - 1] : null;
  $("rl").innerHTML = `<strong>Redline ${s.redline} / ${LIMIT}</strong> <span class="muted">· ${step ? `Round ${step.round} of ${ROUNDS}` : "Before the first turn"} · step ${at} of ${game.steps.length}</span>`;
  $("board").innerHTML = boardHTML(game, s, at > 0 ? game.steps[at - 1].before : null);
  $("now").innerHTML = step
    ? `<div class="nowcard">${step.card ? cardHTML(step.card, { tag: "div", small: true }) : ""}</div><div><p class="hl">${headline(game, step)}</p><ul class="chg-list">${changes(game, step).map((c) => `<li>${c}</li>`).join("")}</ul></div>`
    : `<div><p class="hl">The table is set.</p><ul class="chg-list"><li>${game.actors.map((a, i) => `Player ${i + 1} is the ${esc(a.title)}`).join("; ")}.</li><li>Every system starts at 0 risk. If the Redline reaches ${LIMIT}, everyone loses.</li></ul></div>`;
  window.dots?.scan();
  const done = at >= game.steps.length;
  $("prev").disabled = at === 0;
  $("next").disabled = done;
  $("all").disabled = done;
  $("end").hidden = !done;
  if (done) {
    const order = game.scores.map((sc, i) => [sc, i]).sort((x, y) => y[0] - x[0]);
    $("end").innerHTML = `<p class="${game.lost ? "lost" : "won"}">${game.lost ? `The Redline hit the top in round ${game.rounds}. Everyone loses, whatever their score.` : `Society held, with the Redline at ${game.redline}. ${game.winner != null ? `${esc(whoOf(game, game.winner))} wins.` : "No one wins."}`}</p>`
      + `<p class="small muted">Final scores, including goal bonuses: ${order.map(([sc, i]) => `${esc(whoOf(game, i))} ${sc}`).join(" · ")}. Game number ${game.seed}.</p>`;
  }
}

$("deal").addEventListener("click", guard($("deal"), "err", "status", async () => {
  $("status").textContent = "Dealing. The first game takes a few seconds to load…";
  game = await py.call("play", { players: Number($("players").value), seed: $("seed").value.trim(), expansion: $("expansion").checked });
  at = 0;
  $("game").hidden = false;
  $("status").textContent = `Game number ${game.seed}. Step through it one turn at a time, or jump to the end. Use the same number to replay this game.`;
  draw();
}));
$("next").addEventListener("click", () => { at = Math.min(game.steps.length, at + 1); draw(); });
$("prev").addEventListener("click", () => { at = Math.max(0, at - 1); draw(); });
$("all").addEventListener("click", () => { at = game.steps.length; draw(); });

// ------------------------------------------------------------------ play a seat yourself
let pg = null; // the game header plus the latest state
let prevBoard = null;

function pdraw(state) {
  pg.log.push(...state.steps);
  meter($("pmeter"), state.board.redline);
  $("prl").innerHTML = `<strong>Redline ${state.board.redline} / ${LIMIT}</strong> <span class="muted">· ${state.over ? "Game over" : `Round ${Math.max(1, state.round)} of ${ROUNDS}`}</span>`;
  $("plog").innerHTML = state.steps.length
    ? state.steps.map((st) => `<li class="${st.who === pg.human ? "mine" : ""}"><p class="hl">${headline(pg, st)}</p><ul class="chg-list">${changes(pg, st).map((c) => `<li>${c}</li>`).join("")}</ul></li>`).join("")
    : `<li><p class="hl">You go first.</p></li>`;
  $("pboard").innerHTML = boardHTML(pg, state.board, prevBoard);
  prevBoard = state.board;
  if (state.over) {
    $("phand").innerHTML = "";
    $("pturn").textContent = "Game over";
    const order = state.scores.map((sc, i) => [sc, i]).sort((x, y) => y[0] - x[0]);
    const youWon = !state.lost && state.winner === pg.human;
    $("pend").hidden = false;
    $("pend").innerHTML = `<p class="${state.lost ? "lost" : "won"}">${state.lost ? `The Redline hit the top in round ${state.rounds}. Everyone loses, you included.` : youWon ? `Society held, and you win with ${state.scores[pg.human]} points.` : `Society held. ${esc(whoOf(pg, state.winner))} wins.`}</p>`
      + `<p class="small muted">Scores, including goal bonuses: ${order.map(([sc, i]) => `${esc(whoOf(pg, i))} ${sc}`).join(" · ")}. Your goal was ${state.goal_met ? "met" : "not met"}. Game number ${pg.seed}.</p>`
      + `<div class="debrief"><h3>Talk it through</h3><ol><li><b>What happened?</b> Which system broke first, and where did the trouble spread?</li><li><b>Why?</b> Did anyone play a Rush card with the Redline high? "If I didn't, someone else would" is a collective action problem.</li><li><b>Where is this in real life?</b> Pick one card you played and name its real version.</li><li><b>What could have helped?</b> Which Protect or Joint cards worked, and what are they in the real world?</li></ol><p class="small muted">From the <a href="/teachers">teacher's guide</a>.</p></div>`
      + `<p class="row"><button class="btn primary" type="button" id="pagain">Play again</button><button class="btn" type="button" id="psave">Download this game</button></p>`;
    $("pagain").addEventListener("click", () => $("pdeal").click());
    $("psave").addEventListener("click", () => {
      // For playtest notes: the full record of this game, saved on your device. Nothing is sent anywhere.
      const record = { game: "Redline", seed: pg.seed, players: pg.players, you: pg.actors[pg.human].title, lost: state.lost, redline: state.redline,
        rounds: state.rounds, scores: state.scores, goal_met: state.goal_met, steps: pg.log.map((st) => ({ round: st.round, kind: st.kind, who: st.who, card: st.card?.title, notes: st.notes, after: st.after })) };
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
      a.download = `redline-game-${pg.seed}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
    window.dots?.scan();
    return;
  }
  $("pend").hidden = true;
  $("pturn").textContent = "Your turn: choose a card";
  $("phand").innerHTML = state.hand.map((c, i) => `<button type="button" class="pcard" data-i="${i}" aria-label="Play ${esc(c.title)}">${cardHTML(c, { tag: "div", small: true, title: "p" })}</button>`).join("");
  window.dots?.scan();
}

$("pdeal").addEventListener("click", guard($("pdeal"), "perr", "pstatus", async () => {
  $("pstatus").textContent = "Dealing. The first game takes a few seconds to load…";
  const s = await py.call("hstart", { players: Number($("pplayers").value), expansion: $("pexpansion").checked });
  pg = { ...s, human: s.you, log: [] };
  prevBoard = null;
  $("pgame").hidden = false;
  $("pactor").innerHTML = cardHTML(pg.actors[pg.human], { tag: "div", small: true, title: "p" });
  $("pgoal").textContent = `You are the ${pg.actors[pg.human].title}. Bots play the other ${pg.players - 1} seats.`;
  $("pstatus").textContent = `Game number ${s.seed}.`;
  pdraw(s);
}));

$("phand").addEventListener("click", async (ev) => {
  const b = ev.target.closest(".pcard");
  if (!b || !pg) return;
  for (const x of $("phand").querySelectorAll(".pcard")) x.disabled = true;
  $("pturn").textContent = "The other players are taking their turns…";
  try {
    pdraw(await py.call("hplay", { sid: pg.sid, card: Number(b.dataset.i) }));
  } catch {
    $("perr").textContent = "Something went wrong. Start a new game to keep playing.";
    $("perr").hidden = false;
  }
});

// ------------------------------------------------------------------ watch / play switch
for (const t of document.querySelectorAll("[data-mode]")) {
  t.addEventListener("click", () => {
    for (const x of document.querySelectorAll("[data-mode]")) x.setAttribute("aria-pressed", String(x === t));
    $("watch-pane").hidden = t.dataset.mode !== "watch";
    $("play-pane").hidden = t.dataset.mode !== "play";
  });
}
