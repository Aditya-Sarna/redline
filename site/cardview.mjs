// One Redline card for the web: playing-card corners, a striped type band, an animated Dots Engine art window,
// a pixel title, stat chips read from the card's rules text, the rules, flavour and a numbered footer.
// Shared by the card gallery (built at deploy time) and the game viewer (in the browser).
export const TYPES = { actor: ["A", "Actor"], system: ["S", "System"], action: ["!", "Action"], event: ["?", "Event"], reference: ["i", "Reference"] };

// The art window: one Dots Engine pattern per kind of card.
const ART = {
  actor: ["radar", "circle"], system: ["fill", "rounded"], event: ["reaction", "square"], reference: ["breathe", "circle"],
  rush: ["pulse", "circle"], build: ["equalizer", "rounded"], protect: ["breathe", "circle"], joint: ["orbit", "circle"],
};
const COLOR = { actor: "#5B4B8A", system: "#2F6F8F", action: "#3D7A3D", event: "#B5452B", reference: "#6B6B6B", rush: "#B23A2B", protect: "#2F6F8F", joint: "#8A6A12" };

const e = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Effects at a glance, from the unconditional part of the generated rules text (conditional effects stay in the text). */
export function stats(c) {
  const full = c.text ?? "";
  const t = full.split(/\b(?:If |Otherwise:)/)[0];
  const out = [];
  let prog = 0;
  for (const m of full.matchAll(/([+-]\d+) Progress/g)) prog += Number(m[1]);
  for (const m of t.matchAll(/Lose (\d+) Progress/g)) prog -= Number(m[1]);
  if (prog) out.push(["prog", `${prog > 0 ? "+" : ""}${prog} progress`]);
  let risk = 0;
  for (const m of t.matchAll(/Add (\d+) Risk/g)) risk += Number(m[1]);
  if (risk) out.push(["risk", `+${risk} risk`]);
  let safe = 0;
  for (const m of full.matchAll(/Remove (\d+) Risk/g)) safe += Number(m[1]);
  if (safe && c.kind !== undefined) out.push(["safe", `-${safe} risk`]);
  const rl = /Redline marker (up|down) (\d+)/i.exec(full);
  if (rl) out.push(["line", `${rl[1] === "up" ? "+" : "-"}${rl[2]} redline`]);
  if (c.kind === "joint") out.push(["joint", "needs help"]);
  return out;
}

function cornerValue(c) {
  if (c.type === "system" && c.capacity) return String(c.capacity);
  if (c.type === "actor") return `+${c.goal_bonus ?? ""}`;
  const p = /([+-]\d+) Progress/.exec(c.text ?? "");
  return p ? p[1] : TYPES[c.type][0];
}

export function cardHTML(c, { tag = "article", small = false, title = "h3", n = null, total = null } = {}) {
  const [icon, label] = TYPES[c.type];
  const kind = c.kind ? ` · ${cap(c.kind)}` : "";
  const [pattern, lattice] = ART[c.kind] ?? ART[c.type] ?? ["breathe", "circle"];
  const color = COLOR[c.kind] ?? COLOR[c.type];
  const body = c.type === "actor"
    ? `<p><b>Power:</b> ${e(c.power_text)}</p><p><b>Goal (+${e(c.goal_bonus)}):</b> ${e(c.goal_text)}</p>`
    : `<p>${e(c.text).replace(/(Joint:|Otherwise:|If [^:]+:)/g, "<b>$1</b>")}</p>`;
  const track = c.type === "system" && c.capacity
    ? `<div class="track" role="img" aria-label="Capacity ${e(c.capacity)}, resets to ${e(c.reset_to)}">${Array.from({ length: c.capacity }, (_, i) => `<span${i + 1 === c.reset_to ? ' class="r"' : ""}>${i + 1 === c.reset_to ? "R" : ""}</span>`).join("")}</div>`
    : "";
  const chips = stats(c).map(([k, t]) => `<span class="chip ${k}">${e(t)}</span>`).join("");
  const exp = c.pack_id && c.pack_id !== "core" ? '<span class="exp">Expansion</span>' : "";
  const num = n != null ? ` · ${String(n).padStart(2, "0")}${total ? `/${total}` : ""}` : "";
  const v = e(cornerValue(c));
  return `<${tag} class="rcard t-${e(c.type)}${c.kind ? ` k-${e(c.kind)}` : ""}${small ? " sm" : ""}">`
    + `<span class="cidx tl" aria-hidden="true"><b>${v}</b><i>${icon}</i></span><span class="cidx br" aria-hidden="true"><b>${v}</b><i>${icon}</i></span>`
    + `<div class="band"><span>${label}${kind}</span>${exp}</div>`
    + `<div class="art" aria-hidden="true"><span data-dots data-pattern="${pattern}" data-lattice="${lattice}" data-size="${small ? 40 : 52}" data-color="${color}"></span></div>`
    + `<${title} class="ttl">${e(c.title)}</${title}>${chips ? `<div class="chips">${chips}</div>` : ""}${c.question ? `<p class="q">${e(c.question)}</p>` : ""}${track}${body}`
    + `${c.flavor ? `<p class="fl">${e(c.flavor)}</p>` : ""}<div class="foot"><span>Redline · ${e(c.pack_id || "core")}${num}</span><span>CC BY-SA</span></div></${tag}>`;
}

export const CARD_CSS = `.rcard{position:relative;display:flex;flex-direction:column;aspect-ratio:63/88;background:#fffdf7;color:#111;border:2px solid var(--tc);border-radius:16px;padding:0 14px 10px;font-size:13px;line-height:1.4;overflow:hidden;
  box-shadow:inset 0 0 0 5px #fffdf7,inset 0 0 0 6.5px color-mix(in srgb,var(--tc) 40%,transparent);transition:transform .45s cubic-bezier(.16,1,.3,1),box-shadow .45s}
.rcard::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;background:radial-gradient(rgba(0,0,0,.045) 1px,transparent 1.3px) 0 0/5px 5px}
.rcard .band{display:flex;align-items:center;gap:8px;margin:0 -14px;padding:10px 14px 8px 44px;color:#fff;font:12px/1 var(--px,monospace);text-transform:uppercase;letter-spacing:0;word-spacing:.2em;-webkit-font-smoothing:none;
  background:var(--tc) repeating-linear-gradient(135deg,rgba(255,255,255,.1) 0 6px,transparent 6px 12px)}
.rcard .exp{margin-left:auto;background:#fff;color:var(--tc);border-radius:999px;padding:3px 8px 1px;font-size:12px}
.rcard .cidx{position:absolute;z-index:2;display:grid;justify-items:center;gap:2px;width:28px;font:12px/1 var(--px,monospace);-webkit-font-smoothing:none}
.rcard .cidx b{font-weight:400}.rcard .cidx i{font-style:normal;opacity:.8}
.rcard .cidx.tl{left:9px;top:5px;color:#fff}.rcard .cidx.br{right:9px;bottom:24px;color:var(--tc);transform:rotate(180deg)}
.rcard .art{position:relative;display:grid;place-items:center;height:78px;margin:10px 0 2px;border-radius:12px;border:1.5px solid color-mix(in srgb,var(--tc) 35%,transparent);
  background:color-mix(in srgb,var(--tc) 8%,#fff) radial-gradient(color-mix(in srgb,var(--tc) 20%,transparent) 1px,transparent 1.4px) 0 0/6px 6px}
.rcard .ttl,.rcard p.ttl{margin:10px 0 7px;font:12px/1.45 var(--px,monospace);text-transform:uppercase;letter-spacing:0;word-spacing:.25em;-webkit-font-smoothing:none;color:#111}
.rcard .chips{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 8px}
.rcard .chip{font:12px/1 var(--px,monospace);text-transform:uppercase;letter-spacing:0;-webkit-font-smoothing:none;padding:4px 7px 2px;border-radius:6px;border:1.5px solid currentColor;background:#fff}
.rcard .chip.prog{color:#2e6b3a}.rcard .chip.risk{color:#b23a2b}.rcard .chip.safe{color:#2f6f8f}.rcard .chip.line{color:#8e1b12;background:#fbe9e5}.rcard .chip.joint{color:#8a6400}
.rcard p{margin:0 0 6px}.rcard .q{font-weight:700;font-style:italic;font-size:12.5px}
.rcard .fl{margin-top:auto;padding-top:7px;font-style:italic;color:#555;font-size:11.5px;border-top:1px dashed color-mix(in srgb,var(--tc) 35%,transparent)}
.rcard .foot{display:flex;justify-content:space-between;margin-top:6px;padding-right:30px;font-size:9.5px;color:#6b6b6b;letter-spacing:.05em;text-transform:uppercase}
.rcard .track{display:flex;flex-wrap:wrap;gap:5px;margin:2px 0 9px}.rcard .track span{display:grid;place-items:center;width:20px;height:20px;border:1.5px solid #111;border-radius:50%;font-size:9px;font-weight:700}
.rcard.sm{font-size:12.5px}.rcard.sm .art{height:58px}
.cardgrid .rcard:hover{transform:translateY(-6px) rotate(-.6deg);box-shadow:inset 0 0 0 5px #fffdf7,inset 0 0 0 6.5px color-mix(in srgb,var(--tc) 40%,transparent),0 16px 32px rgba(0,0,0,.12)}
.t-actor{--tc:#5B4B8A}.t-system{--tc:#2F6F8F}.t-action{--tc:#3D7A3D}.t-event{--tc:#B5452B}.t-reference{--tc:#6B6B6B}
.k-rush{--tc:#B23A2B}.k-protect{--tc:#2F6F8F}.k-joint{--tc:#8A6A12}
@media (prefers-reduced-motion:reduce){.rcard{transition:none}}`;
