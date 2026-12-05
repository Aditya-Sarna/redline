// node site/build.mjs -> site-dist/ : landing, print-and-play downloads, card gallery, guides, and a bot-game viewer.
import { build as esbuild } from "esbuild";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, esc, installScript, md } from "./sitekit.mjs";
import { CARD_CSS, cardHTML } from "./cardview.mjs";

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
  brandIcon: '<span data-dots data-pattern="pulse" data-lattice="circle" data-size="20" data-color="#d62718"></span>', name: "Redline", tagline: "a card game where everyone can win, and everyone can lose", url: "https://redline-cardgame.vercel.app", repo: "https://github.com/Aditya-Sarna/redline", color: "#c0392b",
  nav: [{ href: "/", label: "Home" }, { href: "/#download", label: "Download" }, { href: "/rules", label: "Rules" }, { href: "/cards", label: "Cards" }, { href: "/#watch", label: "Play" }, { href: "/teachers", label: "For teachers" }],
  footer: "Redline · Free to print and share (CC BY-SA 4.0)",
  csp: { script: ["https://cdn.jsdelivr.net"], connect: ["https://cdn.jsdelivr.net"], wasm: true, worker: true, media: true },
  css: `.facts{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0 18px}.facts span{background:var(--code);border-radius:12px;padding:4px 12px;font-size:15px}
.meter{display:flex;gap:4px;margin:6px 0}.meter .cell{flex:1;height:16px;border-radius:12px;background:var(--code);border:1px solid var(--line)}.meter .cell.on{background:var(--accent)}.meter .cell.last{border-color:var(--bad);border-width:2px}
#rl{margin:18px 0 4px}.board{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:8px 40px;margin:18px 0 6px}.board h3{font-size:15px;margin:0 0 6px}
.board ul{list-style:none;margin:0;padding:0}.board li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:6px 0;border-top:1px solid var(--line);font-size:15px}.board li.chg{background:#fff6d6}
.pips{display:flex;gap:4px;flex:none}.pip{width:14px;height:14px;border-radius:50%;border:1.5px solid var(--fg)}.pip.on{background:var(--bad);border-color:var(--bad)}.tag{font-size:11px;border:1px solid var(--line);border-radius:999px;padding:0 6px;color:var(--muted)}
.pv{font-weight:700;font-size:17px;min-width:2ch;text-align:right}#now{display:grid;grid-template-columns:minmax(0,220px) 1fr;gap:20px;align-items:start;margin:22px 0 14px;padding-top:16px;border-top:1px solid var(--fg)}
@media (max-width:640px){#now{grid-template-columns:1fr}.nowcard{max-width:200px}.nowcard .rcard{aspect-ratio:auto}}#now .hl{font-size:19px;margin:0 0 8px;line-height:1.3}.chg-list{margin:0;padding-left:1.2em}.chg-list li{margin:3px 0}.bad{color:var(--bad)}
.fan{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px;max-width:760px;margin:44px 0 8px}.fan>*:nth-child(1){transform:rotate(-2deg)}.fan>*:nth-child(3){transform:rotate(2deg)}
@media (min-width:1100px){.herowrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,520px);gap:48px;align-items:center}.fan{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:60px 0 0}.fan>*:nth-child(3){grid-column:1/3;justify-self:center;width:calc(50% - 9px);margin-top:-40px}}
@media (max-width:700px){.fan{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;padding:6px 2px 14px}.fan>*{flex:0 0 220px;scroll-snap-align:start;transform:none!important}}
.lost{color:var(--bad);font-weight:650}.won{color:var(--good);font-weight:650}.ctl{display:flex;gap:12px;flex-wrap:wrap;align-items:end}.ctl label{margin:0 0 4px}.ctl select,.ctl input[type=text]{width:auto;min-width:7em}
.check{display:flex;gap:8px;align-items:center;font-weight:400}.cardgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(230px,100%),1fr));gap:22px}
.status{min-height:1.5em}.err{color:var(--bad)}
${CARD_CSS}
${readFileSync(join(here, "theme.css"), "utf8")}
.finale .btn.primary{background:#fff;color:#111;border-color:#fff}.finale .btn.primary:hover{color:#fff}
.rl-float{position:fixed;left:16px;bottom:16px;z-index:20;display:flex;align-items:center;gap:10px;background:var(--ink);color:#fff;border-radius:999px;padding:8px 16px 8px 12px;font:600 10.5px/1 var(--mono);letter-spacing:.12em;text-transform:uppercase;opacity:0;transform:translateY(12px);transition:opacity .5s var(--out),transform .5s var(--out);pointer-events:none}.rl-float .di{display:inline-block;height:9px}body.scrolled .rl-float{opacity:1;transform:none}
@media (max-width:640px){.cardgrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cardgrid .rcard{font-size:11.5px;padding:0 10px 8px;border-radius:12px}.cardgrid .rcard .band{margin:0 -10px;padding-left:36px}.cardgrid .rcard .art{height:54px}.cardgrid .rcard .fl{font-size:10px}.cardgrid .rcard .foot{font-size:8px}.cardgrid .rcard .chip{padding:3px 5px 1px}}`,
};

const pdfRow = (label, base) => {
  const cell = (v) => { const f = `${base}-${v}.pdf`; return pdfs.includes(f) ? `<a href="/downloads/${f}" download aria-label="${label}, ${v.replace("-inksaver", " ink-saver")}, PDF">PDF</a> <span class="muted small">${kb(f)}</span>` : "—"; };
  return `<tr><td>${label}</td><td>${cell("a4")}</td><td>${cell("a4-inksaver")}</td><td>${cell("letter")}</td><td>${cell("letter-inksaver")}</td></tr>`;
};

const D = (pattern, { lattice = "circle", size = 16, color, cls = "di", label } = {}) =>
  `<span class="${cls}" data-dots data-pattern="${pattern}" data-lattice="${lattice}" data-size="${size}"${color ? ` data-color="${color}"` : ""}${label ? ` data-label="${esc(label)}"` : ""}></span>`;
const letters = (w) => [...w].map((ch) => `<span>${ch}</span>`).join("");
const titles = cards.filter((c) => c.type === "action" || c.type === "event").map((c) => c.title);

const opening = `<section id="opening" class="opening" aria-labelledby="opening-h">
<div class="reel">
<img class="first" src="/media/opening-first.webp" srcset="/media/opening-first-640.webp 640w, /media/opening-first.webp 1280w" sizes="100vw" alt="" width="1280" height="720" fetchpriority="high">
<video class="anim" muted playsinline preload="auto" disablepictureinpicture src="/media/opening.mp4"></video>
<img class="last" src="/media/opening-last.webp" srcset="/media/opening-last-640.webp 640w, /media/opening-last.webp 1280w" sizes="100vw" alt="" width="1280" height="720" loading="lazy">
</div>
<button class="skip-intro" type="button" aria-label="Skip the intro">${D("progressRing", { size: 52, color: "#d62718" })}<span class="t">SKIP</span></button>
<div class="title">
<h1 id="opening-h" class="mega" aria-label="Redline">${letters("REDLINE")}</h1>
<p class="kicker">A card game where everyone can win,<br>and everyone can lose.</p>
<div class="cta"><a class="btn primary" href="#download">${D("pulse", { color: "#ffffff" })}Download and print</a><a class="btn" href="#watch">Play in your browser <span class="arr" aria-hidden="true">→</span></a></div>
<p class="meterline">${D("bounce", { size: 18, lattice: "capsule" })}<span>Scroll</span></p>
</div>
<p class="corner bl">Free print-and-play<br>3-5 players · 13+ · 45 min</p>
<p class="corner br">${cards.length} cards<br>CC BY-SA 4.0</p>
</section>`;

const marquee = `<div class="marquee bleed" aria-hidden="true">${[0, 1].map(() => `<div class="track">${titles.map((t) => `<span>${esc(t)}</span>`).join("")}</div>`).join("")}</div>`;

const home = `
<section class="story" aria-labelledby="idea-h">
<div class="story-head"><p class="eyebrow" data-reveal><span class="n">01</span> One game, five turns</p>
<h2 id="idea-h" data-reveal>How a whole table loses</h2>
<p class="statement" data-reveal="1">Each of you runs part of society, from a frontier AI lab to a government. Every risky choice raises the shared <em>Redline</em>. Here is how one game can go.</p></div>
<div class="story-vis" aria-hidden="true"><div class="frame"><span data-dots data-pattern="pulse" data-lattice="circle" data-size="240" data-color="#d62718"></span></div><p class="story-count px">01 / 05</p><p class="story-cap"></p></div>
<ol class="story-steps">
<li data-step data-pattern="pulse" data-color="#d62718" data-cap="+4 progress · +3 risk"><p class="when">Turn 1</p><h3>The Frontier Lab ships early</h3><p>It plays Ship It Tonight: four progress for the lab, three risk for society. Nobody minds yet. The score looks great.</p></li>
<li data-step data-pattern="fill" data-value="0.75" data-color="#e0621b" data-cap="Jobs: 3 of 4 risk"><p class="when">Turn 2</p><h3>Jobs start to strain</h3><p>The Platform Company replaces a call centre. Jobs fill up to three of its four risk slots. One more and it overflows.</p></li>
<li data-step data-pattern="ripple" data-color="#d62718" data-cap="Overflow · Redline 1"><p class="when">Turn 3</p><h3>Jobs overflow</h3><p>A hiring screen tips Jobs over. The Redline rises, and the trouble spreads to everything linked to Jobs: schools, finance and public trust.</p></li>
<li data-step data-pattern="reaction" data-color="#a8170c" data-cap="Cascade · Redline 4"><p class="when">Turn 4</p><h3>Trust cascades</h3><p>Public Trust is the hub. When it overflows, every system takes a hit at once. Three overflows in one turn. Each player still did something sensible.</p></li>
<li data-step data-pattern="breathe" data-color="#2e6b3a" data-cap="Hold the line"><p class="when">Your move</p><h3>Push ahead, or protect?</h3><p>Protect a system, slow down, or team up on a joint card. If the Redline reaches ten, the whole table loses, whatever its score.</p></li>
</ol>
</section>
<div class="numbers" data-reveal><div><strong>3-5</strong><span>Players</span></div><div><strong>13+</strong><span>Ages</span></div><div><strong>45</strong><span>Minutes</span></div><div><strong>${cards.length}</strong><span>Cards</span></div></div>

<section class="cards-sec paper bleed" aria-labelledby="cards-h">
<p class="eyebrow" data-reveal><span class="n">02</span> The cards</p>
<h2 id="cards-h" data-reveal>Five actors. Eight systems. One line.</h2>
<div class="fan">${["Frontier Lab", "Ship It Tonight", "News"].map((t, i) => `<div data-reveal="${i}">${cardHTML(cards.find((c) => c.title === t), { tag: "div", title: "p" })}</div>`).join("")}</div>
<a class="btn" href="/cards" data-reveal>See all ${cards.length} cards <span class="arr" aria-hidden="true">→</span></a>
</section>

<section id="download" class="sec dl" aria-labelledby="dl-h">
<p class="eyebrow" data-reveal><span class="n">03</span> Print and play</p>
<h2 id="dl-h" data-reveal>Print it tonight</h2>
<p class="sub" data-reveal>Ordinary paper, cut along the marks, and you are ready. The ink-saver versions look just as good in black and white.</p>
<div class="table" data-reveal><table><thead><tr><th>File</th><th>A4</th><th>A4 ink-saver</th><th>US Letter</th><th>Letter ink-saver</th></tr></thead><tbody>
${pdfRow("Cards (main deck and the Information Integrity expansion)", "redline-cards")}${pdfRow("Rules", "redline-rules")}${pdfRow("Teacher's guide", "redline-facilitator-guide")}${pdfRow("Make your own cards", "redline-pack-authoring")}
</tbody></table></div>
</section>

<section id="watch" class="night bleed" aria-labelledby="bots-h">
<p class="eyebrow" data-reveal><span class="n">04</span> Play in your browser</p>
<h2 id="bots-h" data-reveal>Take a seat, or watch</h2>
<p class="sub" data-reveal>Computer players run on the real rules. Play one seat yourself against them, or watch a whole game turn by turn and see what every card does.</p>
<div class="modes-switch" data-reveal><button class="btn small" type="button" data-mode="play" aria-pressed="true">Play yourself</button><button class="btn small" type="button" data-mode="watch" aria-pressed="false">Watch the bots</button></div>
<div id="play-pane">
<div class="ctl"><div><label for="pplayers">Players</label><select id="pplayers"><option>3</option><option selected>4</option><option>5</option></select></div>
<label class="check"><input type="checkbox" id="pexpansion"> Include the Information Integrity expansion</label>
<button class="btn primary" type="button" id="pdeal">${D("spinner", { color: "#111110" })}Start a game</button></div>
<p id="pstatus" class="status small muted" role="status" aria-live="polite"></p>
<p id="perr" class="err" role="alert" hidden></p>
<div id="pgame" hidden>
<div class="pyou"><div class="pactor" id="pactor"></div><div><p class="hl" id="pturn"></p><p id="pgoal" class="small muted"></p><p id="prl"></p><div id="pmeter" class="meter" role="img"></div></div></div>
<div id="phand" class="phand" aria-label="Your hand"></div>
<div id="pend" aria-live="polite" hidden></div>
<h3 class="ph">What just happened</h3>
<ol id="plog" class="plog" aria-live="polite"></ol>
<div id="pboard" class="board"></div>
</div>
</div>
<div id="watch-pane" hidden>
<div class="ctl"><div><label for="players">Players</label><select id="players"><option>3</option><option selected>4</option><option>5</option></select></div>
<div><label for="seed">Game number (optional)</label><input type="text" id="seed" inputmode="numeric" placeholder="random"></div>
<label class="check"><input type="checkbox" id="expansion"> Include the Information Integrity expansion</label>
<button class="btn primary" type="button" id="deal">${D("spinner", { color: "#111110" })}Deal a game</button></div>
<p id="status" class="status small muted" role="status" aria-live="polite"></p>
<p id="err" class="err" role="alert" hidden></p>
<div id="game" hidden>
<p id="rl"></p><div id="meter" class="meter" role="img"></div>
<div id="now" aria-live="polite"></div>
<div class="row"><button class="btn" type="button" id="prev">Previous</button><button class="btn primary" type="button" id="next">Next turn</button><button class="btn" type="button" id="all">Play to the end</button></div>
<div id="board" class="board"></div>
<div id="end" aria-live="polite" hidden></div>
</div>
</div>
</section>

<section class="closing" aria-label="Classrooms and your own cards">
<div class="two">
<div data-reveal><p class="eyebrow"><span class="n">05</span> For classrooms</p><h2>One lesson, one hour</h2><p>Teaching, one game and a discussion fit into an hour. The <a href="/teachers">teacher's guide</a> covers ages 13 to 23, with four discussion questions that connect the game to real news.</p><a class="btn" href="/teachers">Teacher's guide <span class="arr" aria-hidden="true">→</span></a></div>
<div data-reveal="1"><p class="eyebrow"><span class="n">06</span> Make your own</p><h2>Your town, your pack</h2><p>Add cards about a topic your group cares about, from climate to your own town. The <a href="/make-your-own">pack guide</a> shows how, and it takes about an afternoon.</p><a class="btn" href="/make-your-own">Pack guide <span class="arr" aria-hidden="true">→</span></a></div>
</div>
</section>
<section class="finale end bleed" aria-label="Redline"><div class="scene"><nav class="endnav" aria-label="Site">${site.nav.map((n) => `<a href="${n.href}">${esc(n.label)}</a>`).join("")}<a href="${site.repo}" rel="noopener">GitHub</a></nav><div class="film"><video aria-hidden="true" muted playsinline loop preload="none" disablepictureinpicture poster="/media/end-first.webp" src="/media/end.mp4"></video></div></div><div class="inner"><p class="name" aria-hidden="true">REDLINE</p><p class="sub">Everyone can win. Everyone can lose.</p><p><a class="btn primary" href="#download">Print it tonight</a></p></div></section>

`;

const typeOrder = ["actor", "system", "action", "event", "reference"];
const gallery = `<h1>All ${cards.length} cards</h1><p class="lead">Every card in the main deck and the Information Integrity expansion. Each shows its effects at a glance; the printed cards carry the same rules text. Cards marked Expansion come from the Information Integrity pack.</p>
${typeOrder.map((t) => { const cs = cards.filter((c) => c.type === t); return cs.length ? `<h2>${t[0].toUpperCase() + t.slice(1)}s (${cs.length})</h2><div class="cardgrid">${cs.map((c) => cardHTML(c, { n: cards.indexOf(c) + 1, total: cards.length })).join("")}</div>` : ""; }).join("")}`;

const pages = [
  { path: "/", title: "Home", description: "Redline is a free print-and-play strategy card game for 3–5 players about how AI risk spreads. Download the cards, read the rules, or watch bots play in your browser.", body: home, lead: opening, bodyClass: "home", scripts: ["/demo.js"] },
  { path: "/cards", title: "Cards", description: `Every Redline card: Actors, Systems, Actions, Events and reference cards, ${cards.length} in all.`, body: gallery },
  ...DOCS.map(([s, t, f]) => ({ path: `/${s}`, title: t, description: `Redline: ${t.toLowerCase()}.`, prose: true, body: md(readFileSync(join(root, "docs", `${f}.md`), "utf8").split("\n").filter((l) => !/tally sheet|playtest kit/i.test(l)).join("\n"), { links }) })),
  { path: "/licence", title: "Licence", description: "Redline licences: cards, rules and guides under CC BY-SA 4.0; code under MIT.", prose: true, body: md(readFileSync(join(root, "LICENSE-CONTENT.md"), "utf8"), { links }) },
];
pages.find((p) => p.path === "/rules").description = "The two-page Redline rules: setup, turns, overflow and cascades, the Redline track, and scoring.";
pages.find((p) => p.path === "/teachers").description = "How to run Redline with ages 13–23, with timings and a structured debrief.";

// Dots Engine bundle and IBM Plex Mono live in site/static (built from the shared studio kit, committed here).
const studio = join(root, "..", "_studio", "build.mjs");
if (existsSync(studio)) execFileSync("node", [studio, join(here, "static")], { stdio: "ignore" });
cpSync(join(here, "static"), out, { recursive: true });
// Minecraftia is free for personal use, so it is served on the site but kept out of this repository.
if (existsSync(join(here, "private-fonts"))) cpSync(join(here, "private-fonts"), join(out, "fonts"), { recursive: true });
build(site, pages, out, { assets: [{ from: join(here, "og.png"), to: "og.png" }, { from: join(here, "pyworker.js"), to: "pyworker.js" }, { from: join(here, "glue.py"), to: "py/glue.py" },
  ...readdirSync(join(here, "media")).filter((f) => f !== "opening.webp").map((f) => ({ from: join(here, "media", f), to: `media/${f}` }))] });
for (const f of readdirSync(out).filter((x) => x.endsWith(".html"))) {
  const file = join(out, f);
  let html = readFileSync(file, "utf8").replace("</body>", '<script type="module" src="/dots.js"></script>\n<script type="module" src="/studio.js"></script>\n</body>');
  if (f === "index.html") html = html.replace('<body class="home">', `<body class="home" data-wheel="/py/${wheel}">`).replace('<script src="/demo.js" defer></script>', '<script type="module" src="/demo.js"></script>');
  writeFileSync(file, html);
}
writeFileSync(join(out, "install.sh"), installScript(site, wheel, "redline"));
await esbuild({ entryPoints: [join(here, "demo.js")], outfile: join(out, "demo.js"), bundle: true, minify: true, format: "esm", target: "es2022", logLevel: "warning" });
await esbuild({ entryPoints: [join(here, "studio.js")], outfile: join(out, "studio.js"), bundle: true, minify: true, format: "esm", target: "es2022", logLevel: "warning" });
console.log(`built ${out} (wheel ${wheel}, ${pdfs.length} PDFs, ${cards.length} cards)`);
