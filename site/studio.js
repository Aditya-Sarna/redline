// Page motion for the Redline site: the 3-second opening, scroll reveals, and Dots Engine bits tied to the page.
const INTRO = 3; // seconds: the animation plays once
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const dots = () => window.dots;
const whenDots = (fn) => (window.dots ? fn() : document.addEventListener("dots:ready", fn, { once: true }));

// ------------------------------------------------------------------ Opening
const op = document.getElementById("opening");
if (op) {
  op.classList.add("js");
  const anim = op.querySelector(".anim");
  const ring = op.querySelector(".skip-intro [data-dots]");
  let raf = 0;
  const finish = () => {
    if (op.classList.contains("titled")) return;
    cancelAnimationFrame(raf);
    op.classList.add("titled");
    document.body.classList.add("titled");
    document.body.classList.remove("intro");
    anim?.pause?.();
    whenDots(() => dots().scan());
  };
  if (!anim) {
    finish();
  } else {
    document.body.classList.add("intro");
    // The poster frame paints first. The film is a real video (smooth, decoded in hardware); it plays once, muted.
    // If the browser will not autoplay it (for example in Low Power Mode), the title shows straight away.
    let shown = -1; // the ring moves in small steps, so it never competes with the film for frames
    const tick = () => {
      const len = anim.duration > 0 ? anim.duration : INTRO;
      const v = Math.round(Math.min(1, anim.currentTime / len) * 20) / 20;
      if (ring && v !== shown) { shown = v; whenDots(() => window.dots.set(ring, { value: v })); }
      if (!op.classList.contains("titled")) raf = requestAnimationFrame(tick);
    };
    anim.addEventListener("playing", () => { op.classList.add("playing"); raf = requestAnimationFrame(tick); }, { once: true });
    anim.addEventListener("ended", finish, { once: true });
    anim.addEventListener("error", finish, { once: true });
    anim.muted = true;
    anim.play().catch(finish);
    setTimeout(() => { if (!op.classList.contains("playing")) finish(); }, 12000); // a slow download never traps anyone
    op.querySelector(".skip-intro")?.addEventListener("click", finish);
    addEventListener("keydown", (e) => { if (e.key === "Escape") finish(); });
  }
}

// ------------------------------------------------------------------ Scroll reveals
const items = document.querySelectorAll("[data-reveal]");
if (items.length && !still && "IntersectionObserver" in window) {
  document.documentElement.classList.add("reveal-on");
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px" });
  items.forEach((el, i) => { el.style.transitionDelay = `${(Number(el.dataset.reveal) || 0) * 90}ms`; io.observe(el); void i; });
}

// ------------------------------------------------------------------ The Redline rises as you scroll
const meter = document.querySelector("[data-scroll-meter]");
if (meter) {
  let queued = false;
  const update = () => {
    queued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    document.body.classList.toggle("scrolled", scrollY > innerHeight * 0.85 && scrollY < max - 160);
    const v = max > 0 ? Math.min(1, scrollY / max) : 0;
    whenDots(() => dots().set(meter, { value: v }));
    const label = document.querySelector("[data-scroll-label]");
    if (label) label.textContent = `Redline ${Math.round(v * 10)} / 10`;
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

// ------------------------------------------------------------------ Header: the app name drops into place
// Letters fall in one by one with a bounce, then scramble through pixel glyphs on hover. On the home page the giant
// title flies up and fades as you scroll.
const bar = document.querySelector(".top");
const brandT = document.querySelector(".brand-t");
if (bar && brandT) {
  const name = brandT.textContent;
  brandT.setAttribute("aria-hidden", "true");
  brandT.textContent = "";
  const letters = [...name].map((ch, i) => {
    const s = document.createElement("span");
    s.className = "bl";
    s.textContent = ch === " " ? " " : ch;
    s.style.animationDelay = `${i * 45}ms`;
    brandT.append(s);
    return s;
  });
  const drop = () => {
    bar.classList.remove("named");
    void brandT.offsetWidth; // restart the keyframes
    bar.classList.add("named");
  };
  const GLYPHS = "#%&@$*+=?/<>[]{}01";
  let busy = false;
  const scramble = () => {
    if (busy || still) return;
    busy = true;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / 650);
      letters.forEach((s, i) => {
        if (name[i] === " ") return;
        s.textContent = p > (i / letters.length) * 0.85 + 0.15 ? name[i] : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      });
      if (p < 1) requestAnimationFrame(tick); else busy = false;
    };
    requestAnimationFrame(tick);
  };
  const link = brandT.closest("a");
  link?.addEventListener("mouseenter", scramble);
  link?.addEventListener("focus", scramble);

  const opening = document.getElementById("opening");
  const titleEl = opening?.querySelector(".title");
  // The header stays at the top of the page. The name drops in on load, or once the opening hands over to the title.
  if (!opening || opening.classList.contains("titled")) drop();
  else new MutationObserver((_, mo) => { if (opening.classList.contains("titled")) { mo.disconnect(); drop(); } }).observe(opening, { attributes: true, attributeFilter: ["class"] });
  let queued = false;
  const onScroll = () => {
    queued = false;
    const y = scrollY;
    if (opening) {
      const p = Math.min(1, Math.max(0, y / (innerHeight * 0.7)));
      if (titleEl && opening.classList.contains("titled") && !still) {
        titleEl.style.transform = p ? `translateY(${-p * 24}vh) scale(${1 - p * 0.45})` : "";
        titleEl.style.opacity = p ? String(Math.max(0, 1 - p * 1.15)) : "";
      }
    }
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
}

// ------------------------------------------------------------------ Story sections
// A short narrative told as a centred timeline: each step becomes a card with its own small Dots picture and a tag,
// the same on every screen. Cards rise in as they reach the screen.
for (const story of document.querySelectorAll(".story")) {
  const steps = [...story.querySelectorAll("[data-step]")];
  for (const li of steps) {
    const d = li.dataset;
    const card = document.createElement("div");
    card.className = "card";
    card.append(...li.childNodes);
    if (d.cap) {
      const tag = document.createElement("p");
      tag.className = "tag";
      tag.textContent = d.cap;
      card.append(tag);
    }
    const ic = document.createElement("span");
    ic.className = "ic";
    ic.setAttribute("aria-hidden", "true");
    const dot = document.createElement("span");
    dot.dataset.dots = "";
    dot.dataset.pattern = d.pattern || "pulse";
    dot.dataset.lattice = "circle";
    dot.dataset.size = "52";
    if (d.color) dot.dataset.color = d.color;
    if (d.value !== undefined) dot.dataset.value = d.value;
    ic.append(dot);
    li.replaceChildren(ic, card);
  }
  whenDots(() => window.dots.scan(story));
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("on"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -12% 0px" });
  steps.forEach((s) => io.observe(s));
}

// ------------------------------------------------------------------ Ending film: plays only while it is on screen
const endFilm = document.querySelector(".finale.end video");
if (endFilm && !still && "IntersectionObserver" in window) {
  endFilm.muted = true;
  new IntersectionObserver(([e]) => { if (e.isIntersecting) endFilm.play().catch(() => {}); else endFilm.pause(); }, { threshold: 0.25 }).observe(endFilm);
}
