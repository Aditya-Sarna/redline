// One card, drawn like the printed version: coloured band with icon and word label, title, rules text, flavour.
// Shared by the card gallery (built at deploy time) and the game viewer (in the browser).
export const TYPES = { actor: ["A", "Actor"], system: ["S", "System"], action: ["!", "Action"], event: ["?", "Event"], reference: ["i", "Reference"] };

const e = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function cardHTML(c, { tag = "article", small = false, title = "h3" } = {}) {
  const [icon, label] = TYPES[c.type];
  const kind = c.kind ? ` · ${cap(c.kind)}` : "";
  const body = c.type === "actor"
    ? `<p><b>Power:</b> ${e(c.power_text)}</p><p><b>Goal (+${e(c.goal_bonus)}):</b> ${e(c.goal_text)}</p>`
    : `<p>${e(c.text).replace(/(Joint:|Otherwise:|If [^:]+:)/g, "<b>$1</b>")}</p>`;
  const track = c.type === "system" && c.capacity
    ? `<div class="track" role="img" aria-label="Capacity ${e(c.capacity)}, resets to ${e(c.reset_to)}">${Array.from({ length: c.capacity }, (_, i) => `<span${i + 1 === c.reset_to ? ' class="r"' : ""}>${i + 1 === c.reset_to ? "R" : ""}</span>`).join("")}</div>`
    : "";
  const exp = c.pack_id && c.pack_id !== "core" ? '<span class="exp">Expansion</span>' : "";
  return `<${tag} class="rcard t-${e(c.type)}${small ? " sm" : ""}"><div class="band"><span class="ic" aria-hidden="true">${icon}</span><span>${label}${kind}</span>${exp}</div>`
    + `<${title} class="ttl">${e(c.title)}</${title}>${c.question ? `<p class="q">${e(c.question)}</p>` : ""}${track}${body}`
    + `${c.flavor ? `<p class="fl">${e(c.flavor)}</p>` : ""}<div class="foot"><span>Redline · ${e(c.pack_id || "core")}</span><span>CC BY-SA 4.0</span></div></${tag}>`;
}

export const CARD_CSS = `.rcard{position:relative;display:flex;flex-direction:column;aspect-ratio:63/88;background:#fff;color:#111;border:2px solid var(--tc);border-radius:14px;padding:0 13px 9px;font-size:13.5px;line-height:1.38;overflow:hidden}
.rcard .band{display:flex;align-items:center;gap:8px;margin:0 -13px;padding:7px 13px;background:var(--tc);color:#fff;font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase}
.rcard .ic{display:grid;place-items:center;width:20px;height:20px;border:1.5px solid #fff;border-radius:50%;font-size:11px;letter-spacing:0}
.rcard .exp{margin-left:auto;background:#fff;color:var(--tc);border-radius:999px;padding:1px 8px;font-size:9.5px}
.rcard .ttl,.rcard p.ttl{margin:11px 0 6px;font-size:17px;font-weight:700;line-height:1.15;letter-spacing:-.01em}.rcard p{margin:0 0 6px}.rcard .q{font-weight:700;font-style:italic;font-size:12.5px}
.rcard .fl{margin-top:auto;padding-top:6px;font-style:italic;color:#555;font-size:11.5px}.rcard .foot{display:flex;justify-content:space-between;margin-top:6px;font-size:9.5px;color:#6b6b6b}
.rcard .track{display:flex;flex-wrap:wrap;gap:5px;margin:2px 0 9px}.rcard .track span{display:grid;place-items:center;width:20px;height:20px;border:1.5px solid #111;border-radius:50%;font-size:9px;font-weight:700}
.rcard.sm{font-size:12.5px}.rcard.sm .ttl{font-size:15.5px}
.t-actor{--tc:#5B4B8A}.t-system{--tc:#2F6F8F}.t-action{--tc:#3D7A3D}.t-event{--tc:#B5452B}.t-reference{--tc:#6B6B6B}`;
