// node site/build.mjs -> site-dist/ : landing, print-and-play downloads, card gallery, guides, and a bot-game viewer.
import { build as esbuild } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, esc, hero, installScript, md } from "./sitekit.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const out = join(root, "site-dist");
const readme = readFileSync(join(root, "README.md"), "utf8");
const section = (title) => { const m = readme.match(new RegExp(`\\n## ${title}\\n([\\s\\S]*?)(?=\\n## |$)`)); if (!m) throw new Error(`README section ${title}`); return m[1]; };
const DOCS = [["rules", "Rules", "rules"], ["teachers", "Teacher's guide", "facilitator-guide"], ["make-your-own", "Make your own cards", "pack-authoring"]];
const links = Object.fromEntries(DOCS.flatMap(([s, , f]) => [[`docs/${f}.md`, `/${s}`], [`${f}.md`, `/${s}`]]));
links["LICENSE-CONTENT.md"] = "/licence";

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "py"), { recursive: true });
mkdirSync(join(out, "downloads"), { recursive: true });
execFileSync("uv", ["build", "--wheel", "--out-dir", join(out, "py"), "--quiet"], { cwd: root, stdio: "inherit" });
for (const f of readdirSync(join(out, "py"))) if (!f.endsWith(".whl")) rmSync(join(out, "py", f), { force: true });
const wheel = readdirSync(join(out, "py")).find((f) => f.endsWith(".whl"));
execFileSync("uv", ["run", "redline", "render", "core", "information-integrity", "--out", join(out, "downloads")], { cwd: root, stdio: "ignore" });
for (const f of readdirSync(join(out, "downloads"))) if (f.includes("playtest-kit")) rmSync(join(out, "downloads", f));
const cards = JSON.parse(execFileSync("uv", ["run", "python", join(here, "cards.py")], { cwd: root, encoding: "utf8" }));
const pdfs = readdirSync(join(out, "downloads")).filter((f) => f.endsWith(".pdf")).sort();
const kb = (f) => `${Math.max(1, Math.round(statSync(join(out, "downloads", f)).size / 1024))} KB`;

const site = {
  name: "Redline", tagline: "a card game where everyone can win, and everyone can lose", url: "https://redline-cardgame.vercel.app", repo: "https://github.com/Aditya-Sarna/redline", color: "#c0392b",
  nav: [{ href: "/", label: "Home" }, { href: "/#download", label: "Download" }, { href: "/rules", label: "Rules" }, { href: "/cards", label: "Cards" }, { href: "/#watch", label: "Watch a game" }, { href: "/teachers", label: "For teachers" }],
  footer: "Redline · Free to print and share (CC BY-SA 4.0)",
  csp: { script: ["https://cdn.jsdelivr.net"], connect: ["https://cdn.jsdelivr.net"], wasm: true, worker: true },
  css: `.facts{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0 18px}.facts span{background:var(--code);border-radius:12px;padding:4px 12px;font-size:15px}
.meter{display:flex;gap:4px;margin:6px 0}.meter .cell{flex:1;height:16px;border-radius:12px;background:var(--code);border:1px solid var(--line)}.meter .cell.on{background:var(--accent)}.meter .cell.last{border-color:var(--bad);border-width:2px}
#log{max-height:22em;overflow-y:auto;padding-left:1.4em;font-size:15px;background:var(--code);border-radius:12px;padding:10px 10px 10px 2.2em}#log li.event{font-weight:650}#log li.overflow{color:var(--bad);list-style:none}
.lost{color:var(--bad);font-weight:650}.won{color:var(--good);font-weight:650}.ctl{display:flex;gap:12px;flex-wrap:wrap;align-items:end}.ctl label{margin:0 0 4px}.ctl select,.ctl input[type=text]{width:auto;min-width:7em}
.check{display:flex;gap:8px;align-items:center;font-weight:400}.cardgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(230px,100%),1fr));gap:8px 28px}
.gcard{border-top:1px solid var(--fg);padding:10px 0 4px}.gcard h3{margin:2px 0 6px;font-size:18px;letter-spacing:-.01em}.gcard .t{font-size:12px;letter-spacing:.04em;color:var(--muted)}
.gcard p{font-size:14px;margin:6px 0}.gcard .fl{font-style:italic;color:var(--muted)}.status{min-height:1.5em}.err{color:var(--bad)}`,
};

const pdfRow = (label, base) => {
  const cell = (v) => { const f = `${base}-${v}.pdf`; return pdfs.includes(f) ? `<a href="/downloads/${f}" download aria-label="${label}, ${v.replace("-inksaver", " ink-saver")}, PDF">PDF</a> <span class="muted small">${kb(f)}</span>` : "—"; };
  return `<tr><td>${label}</td><td>${cell("a4")}</td><td>${cell("a4-inksaver")}</td><td>${cell("letter")}</td><td>${cell("letter-inksaver")}</td></tr>`;
};

const home = `
${hero({ title: "Redline", lede: "A card game where everyone can win, and everyone can lose.",
  sub: "Each of you runs part of society, from a frontier AI lab to a government. Every turn you choose: push ahead and score, or play it safe. Every risky choice raises the shared Redline. When one part of society overflows, the trouble spreads to everything connected to it, and if the Redline hits the top, the whole table loses.",
  facts: [["Players", "3 to 5"], ["Ages", "13 and up"], ["Time", "About 45 minutes"], ["Price", "Free. Print it at home or school"], ["In the box", `${cards.length} cards, a two-page rulebook and a teacher's guide`]],
  actions: [["#download", "Download and print"], ["/rules", "Read the rules"], ["#watch", "Watch a game"]] })}
<h2 id="download">Print and play</h2>
<p class="sub">Print the cards on ordinary paper, cut along the marks and you are ready to play. The ink-saver versions look just as good in black and white.</p>
<div class="table"><table><thead><tr><th>File</th><th>A4</th><th>A4 ink-saver</th><th>US Letter</th><th>Letter ink-saver</th></tr></thead><tbody>
${pdfRow("Cards (main deck and the Information Integrity expansion)", "redline-cards")}${pdfRow("Rules", "redline-rules")}${pdfRow("Teacher's guide", "redline-facilitator-guide")}${pdfRow("Make your own cards", "redline-pack-authoring")}
</tbody></table></div>

<section id="watch" class="card" aria-labelledby="bots-h">
<h2 id="bots-h" class="mt0">Watch a game</h2>
<p class="sub">Not sure how a game goes? Deal one between computer players and step through it turn by turn. Type in a game number to replay the same game.</p>
<div class="ctl"><div><label for="players">Players</label><select id="players"><option>3</option><option selected>4</option><option>5</option></select></div>
<div><label for="seed">Game number (optional)</label><input type="text" id="seed" inputmode="numeric" placeholder="random"></div>
<label class="check"><input type="checkbox" id="expansion"> Include the Information Integrity expansion</label>
<button class="btn primary" type="button" id="deal">Deal a game</button></div>
<p id="status" class="status small muted" role="status" aria-live="polite"></p>
<p id="err" class="err" role="alert" hidden></p>
<div id="game" hidden>
<p id="rl" class="small"></p><div id="meter" class="meter" role="img"></div>
<ol id="log" aria-label="Game log"></ol>
<div class="row"><button class="btn" type="button" id="next">Next turn</button><button class="btn" type="button" id="all">Play to the end</button></div>
<div id="end" aria-live="polite" hidden></div>
</div>
</section>

<h2>For classrooms</h2>
<p class="sub">Redline was made for classrooms and youth groups. A standard lesson, with teaching, one game and a discussion afterwards, fits into an hour.</p>
<p>The <a href="/teachers">teacher's guide</a> walks you through running it with ages 13 to 23, including four discussion questions that connect what happened in the game to real news.</p>

<h2>Make your own cards</h2>
<p>Add a pack of cards about a topic your group cares about, from climate to your own town. The <a href="/make-your-own">pack guide</a> shows how, and it takes about an afternoon.</p>

`;

const typeOrder = ["actor", "system", "action", "event", "reference"];
const gallery = `<h1>All ${cards.length} cards</h1><p class="lead">Every card in the main deck and the Information Integrity expansion, exactly as printed.</p>
${typeOrder.map((t) => { const cs = cards.filter((c) => c.type === t); return cs.length ? `<h2>${t[0].toUpperCase() + t.slice(1)}s (${cs.length})</h2><div class="cardgrid">${cs.map((c) => `<article class="gcard ${t}"><div class="t">${esc(t)}${c.kind ? ` · ${esc(c.kind)}` : ""}${c.pack_id !== "core" ? " · Information Integrity expansion" : ""}</div><h3>${esc(c.title)}</h3>${c.question ? `<p><strong>${esc(c.question)}</strong></p>` : ""}<p>${esc(c.text)}</p>${c.flavor ? `<p class="fl">${esc(c.flavor)}</p>` : ""}</article>`).join("")}</div>` : ""; }).join("")}`;

const pages = [
  { path: "/", title: "Home", description: "Redline is a free print-and-play strategy card game for 3–5 players about how AI risk spreads. Download the cards, read the rules, or watch bots play in your browser.", body: home, scripts: ["/demo.js"] },
  { path: "/cards", title: "Cards", description: `Every Redline card: Actors, Systems, Actions, Events and reference cards, ${cards.length} in all.`, body: gallery },
  ...DOCS.map(([s, t, f]) => ({ path: `/${s}`, title: t, description: `Redline: ${t.toLowerCase()}.`, prose: true, body: md(readFileSync(join(root, "docs", `${f}.md`), "utf8").split("\n").filter((l) => !/tally sheet|playtest kit/i.test(l)).join("\n"), { links }) })),
  { path: "/licence", title: "Licence", description: "Redline licences: cards, rules and guides under CC BY-SA 4.0; code under MIT.", prose: true, body: md(readFileSync(join(root, "LICENSE-CONTENT.md"), "utf8"), { links }) },
];
pages.find((p) => p.path === "/rules").description = "The two-page Redline rules: setup, turns, overflow and cascades, the Redline track, and scoring.";
pages.find((p) => p.path === "/teachers").description = "How to run Redline with ages 13–23, with timings and a structured debrief.";

build(site, pages, out, { assets: [{ from: join(here, "og.png"), to: "og.png" }, { from: join(here, "pyworker.js"), to: "pyworker.js" }, { from: join(here, "glue.py"), to: "py/glue.py" }] });
const idx = join(out, "index.html");
writeFileSync(join(out, "install.sh"), installScript(site, wheel, "redline"));
writeFileSync(idx, readFileSync(idx, "utf8").replace("<body>", `<body data-wheel="/py/${wheel}">`).replace('<script src="/demo.js" defer></script>', '<script type="module" src="/demo.js"></script>'));
await esbuild({ entryPoints: [join(here, "demo.js")], outfile: join(out, "demo.js"), bundle: true, minify: true, format: "esm", target: "es2022", logLevel: "warning" });
console.log(`built ${out} (wheel ${wheel}, ${pdfs.length} PDFs, ${cards.length} cards)`);
