// node site/build.mjs -> site-dist/ : landing, print-and-play downloads, card gallery, guides, and a bot-game viewer.
import { build as esbuild } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, esc, md } from "./sitekit.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const out = join(root, "site-dist");
const readme = readFileSync(join(root, "README.md"), "utf8");
const section = (title) => { const m = readme.match(new RegExp(`\\n## ${title}\\n([\\s\\S]*?)(?=\\n## |$)`)); if (!m) throw new Error(`README section ${title}`); return m[1]; };
const DOCS = [["rules", "Rules"], ["facilitator-guide", "Facilitator guide"], ["playtest-kit", "Playtest kit"], ["pack-authoring", "Writing a pack"], ["design-notes", "Design notes"]];
const links = Object.fromEntries(DOCS.flatMap(([s]) => [[`docs/${s}.md`, `/${s}`], [`${s}.md`, `/${s}`]]));
links["LICENSE-CONTENT.md"] = "/licence";

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "py"), { recursive: true });
mkdirSync(join(out, "downloads"), { recursive: true });
execFileSync("uv", ["build", "--wheel", "--out-dir", join(out, "py"), "--quiet"], { cwd: root, stdio: "inherit" });
for (const f of readdirSync(join(out, "py"))) if (!f.endsWith(".whl")) rmSync(join(out, "py", f), { force: true });
const wheel = readdirSync(join(out, "py")).find((f) => f.endsWith(".whl"));
execFileSync("uv", ["run", "redline", "render", "core", "information-integrity", "--out", join(out, "downloads")], { cwd: root, stdio: "ignore" });
const cards = JSON.parse(execFileSync("uv", ["run", "python", join(here, "cards.py")], { cwd: root, encoding: "utf8" }));
const pdfs = readdirSync(join(out, "downloads")).filter((f) => f.endsWith(".pdf")).sort();
const kb = (f) => `${Math.max(1, Math.round(statSync(join(out, "downloads", f)).size / 1024))} KB`;

const site = {
  name: "Redline", tagline: "a print-and-play card game about how AI risk spreads", url: "https://redline-cardgame.vercel.app", color: "#c0392b",
  nav: [{ href: "/", label: "Home" }, { href: "/#download", label: "Download" }, { href: "/rules", label: "Rules" }, { href: "/cards", label: "Cards" }, { href: "/#bots", label: "Watch bots play" }, { href: "/facilitator-guide", label: "For teachers" }],
  footer: "Redline · Cards, rules and guides: CC BY-SA 4.0 · Code: MIT · An original design. The bot demo runs the real rules engine in your browser; nothing is sent to a server.",
  csp: { script: ["https://cdn.jsdelivr.net"], connect: ["https://cdn.jsdelivr.net"], wasm: true, worker: true },
  css: `.facts{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0 18px}.facts span{background:var(--code);border-radius:99px;padding:4px 12px;font-size:15px}
.meter{display:flex;gap:4px;margin:6px 0}.meter .cell{flex:1;height:16px;border-radius:3px;background:var(--code);border:1px solid var(--line)}.meter .cell.on{background:var(--accent)}.meter .cell.last{border-color:var(--bad);border-width:2px}
#log{max-height:22em;overflow-y:auto;padding-left:1.4em;font-size:15px;background:var(--code);border-radius:10px;padding:10px 10px 10px 2.2em}#log li.event{font-weight:650}#log li.overflow{color:var(--bad);list-style:none}
.lost{color:var(--bad);font-weight:650}.won{color:var(--good);font-weight:650}.ctl{display:flex;gap:12px;flex-wrap:wrap;align-items:end}.ctl label{margin:0 0 4px}.ctl select,.ctl input[type=text]{width:auto;min-width:7em}
.check{display:flex;gap:8px;align-items:center;font-weight:400}.cardgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(230px,100%),1fr));gap:12px}
.gcard{border:2px solid var(--line);border-radius:14px;padding:12px 14px;background:var(--card)}.gcard h3{margin:2px 0 6px;font-size:17px}.gcard .t{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.gcard.actor{border-color:#5b4a8b}.gcard.system{border-color:#3f6e8c}.gcard.action{border-color:#b9770e}.gcard.event{border-color:#8e44ad}.gcard.reference{border-color:var(--muted)}
.gcard p{font-size:14px;margin:6px 0}.gcard .fl{font-style:italic;color:var(--muted)}.status{min-height:1.5em}.err{color:var(--bad)}`,
};

const pdfRow = (label, base) => {
  const cell = (v) => { const f = `${base}-${v}.pdf`; return pdfs.includes(f) ? `<a href="/downloads/${f}" download>${v.replace("-inksaver", " ink-saver").toUpperCase().replace("LETTER", "Letter")}</a> <span class="muted small">${kb(f)}</span>` : "—"; };
  return `<tr><td>${label}</td><td>${cell("a4")}</td><td>${cell("a4-inksaver")}</td><td>${cell("letter")}</td><td>${cell("letter-inksaver")}</td></tr>`;
};

const home = `
<h1>A card game about how AI risk spreads</h1>
<p class="lead">Each player gains from their own choices about AI, while a shared Redline track rises with every risky one. When part of society overflows, the trouble cascades to everything linked to it. Cross the line and everyone loses.</p>
<div class="facts"><span>3–5 players</span><span>Ages 13+</span><span>About 45 minutes</span><span>Free to print</span><span>${cards.length} cards</span></div>
<p><a class="btn primary" href="#download">Download and print</a><a class="btn" href="/rules">Read the rules</a><a class="btn" href="#bots">Watch bots play</a></p>

<h2 id="download">Download (print and play)</h2>
<p>Card sheets have 9 cards per page with crop marks (63 × 88 mm). Every card type has an icon and a word label, so the ink-saver versions work in greyscale.</p>
<div class="table"><table><thead><tr><th>File</th><th>A4</th><th>A4 ink-saver</th><th>US Letter</th><th>Letter ink-saver</th></tr></thead><tbody>
${pdfRow("Cards (core + Information Integrity pack)", "redline-cards")}${pdfRow("Rules sheet", "redline-rules")}${pdfRow("Facilitator and debrief guide", "redline-facilitator-guide")}${pdfRow("Playtest kit", "redline-playtest-kit")}${pdfRow("Pack-authoring guide", "redline-pack-authoring")}
</tbody></table></div>

<section id="bots" class="card" aria-labelledby="bots-h">
<h2 id="bots-h" class="mt0">Watch bots play</h2>
<p class="small muted">Deal a game and step through it turn by turn. The real rules engine and bots run in your browser (Python via Pyodide). The same seed always gives the same game.</p>
<div class="ctl"><div><label for="players">Players</label><select id="players"><option>3</option><option selected>4</option><option>5</option></select></div>
<div><label for="seed">Seed (optional)</label><input type="text" id="seed" inputmode="numeric" placeholder="random"></div>
<label class="check"><input type="checkbox" id="expansion"> Add the Information Integrity pack</label>
<button class="btn primary" type="button" id="deal">Deal a game</button></div>
<p id="status" class="status small muted" role="status" aria-live="polite">The Python engine starts when you first deal (about 9 MB, cached after that).</p>
<p id="err" class="err" role="alert" hidden></p>
<div id="game" hidden>
<p id="rl" class="small"></p><div id="meter" class="meter" role="img"></div>
<ol id="log" aria-label="Game log"></ol>
<div class="row"><button class="btn" type="button" id="next">Next turn</button><button class="btn" type="button" id="all">Play to the end</button></div>
<div id="end" aria-live="polite" hidden></div>
</div>
<h3>Many games at once</h3>
<p class="small muted">A sanity check of the rules, not a balance verdict: bots never coordinate.</p>
<button class="btn" type="button" id="many">Play 500 bot games</button>
<div id="many-out" class="small" aria-live="polite"></div>
</section>

<h2>For classrooms and workshops</h2>
<p>The <a href="/facilitator-guide">facilitator guide</a> covers running a session with ages 13–23 and a structured debrief. The <a href="/playtest-kit">playtest kit</a> has a tally sheet, an anonymous pre/post check and a scoring rubric. You can <a href="/pack-authoring">write your own pack</a> of cards about a topic you care about.</p>

<h2>Current numbers</h2>
${md(section("Current numbers \\(bot smoke test, 4,000 games, core deck\\)"), { links })}
`;

const typeOrder = ["actor", "system", "action", "event", "reference"];
const gallery = `<h1>All ${cards.length} cards</h1><p class="lead">The core deck (${cards.filter((c) => c.pack_id === "core").length} cards) and the Information Integrity pack (${cards.filter((c) => c.pack_id !== "core").length} cards). Card text is generated from the pack files, so it always matches the printed cards.</p>
${typeOrder.map((t) => { const cs = cards.filter((c) => c.type === t); return cs.length ? `<h2>${t[0].toUpperCase() + t.slice(1)}s (${cs.length})</h2><div class="cardgrid">${cs.map((c) => `<article class="gcard ${t}"><div class="t">${esc(t)}${c.kind ? ` · ${esc(c.kind)}` : ""}${c.pack_id !== "core" ? " · Information Integrity" : ""}</div><h3>${esc(c.title)}</h3>${c.question ? `<p><strong>${esc(c.question)}</strong></p>` : ""}<p>${esc(c.text)}</p>${c.flavor ? `<p class="fl">${esc(c.flavor)}</p>` : ""}</article>`).join("")}</div>` : ""; }).join("")}`;

const pages = [
  { path: "/", title: "Home", description: "Redline is a free print-and-play strategy card game for 3–5 players about how AI risk spreads. Download the cards, read the rules, or watch bots play in your browser.", body: home, scripts: ["/demo.js"] },
  { path: "/cards", title: "Cards", description: `Every Redline card: Actors, Systems, Actions, Events and reference cards, ${cards.length} in all.`, body: gallery },
  ...DOCS.map(([s, t]) => ({ path: `/${s}`, title: t, description: `Redline ${t.toLowerCase()}.`, prose: true, body: md(readFileSync(join(root, "docs", `${s}.md`), "utf8"), { links }) })),
  { path: "/licence", title: "Licence", description: "Redline licences: cards, rules and guides under CC BY-SA 4.0; code under MIT.", prose: true, body: md(readFileSync(join(root, "LICENSE-CONTENT.md"), "utf8"), { links }) },
];
pages.find((p) => p.path === "/rules").description = "The two-page Redline rules: setup, turns, overflow and cascades, the Redline track, and scoring.";
pages.find((p) => p.path === "/facilitator-guide").description = "How to run Redline with ages 13–23, with timings and a structured debrief.";

build(site, pages, out, { assets: [{ from: join(here, "og.png"), to: "og.png" }, { from: join(here, "pyworker.js"), to: "pyworker.js" }, { from: join(here, "glue.py"), to: "py/glue.py" }] });
const idx = join(out, "index.html");
writeFileSync(idx, readFileSync(idx, "utf8").replace("<body>", `<body data-wheel="/py/${wheel}">`).replace('<script src="/demo.js" defer></script>', '<script type="module" src="/demo.js"></script>'));
await esbuild({ entryPoints: [join(here, "demo.js")], outfile: join(out, "demo.js"), bundle: true, minify: true, format: "esm", target: "es2022", logLevel: "warning" });
console.log(`built ${out} (wheel ${wheel}, ${pdfs.length} PDFs, ${cards.length} cards)`);
