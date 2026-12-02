// Page motion for the Redline site: the 5-second opening, scroll reveals, and Dots Engine bits tied to the page.
const INTRO = 5; // seconds of video before the title
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const dots = () => window.dots;
const whenDots = (fn) => (window.dots ? fn() : document.addEventListener("dots:ready", fn, { once: true }));

// ------------------------------------------------------------------ Opening
const op = document.getElementById("opening");
if (op) {
  op.classList.add("js");
  const video = op.querySelector("video");
  const ring = op.querySelector(".skip-intro [data-dots]");
  let seen = false;
  try { seen = sessionStorage.getItem("redline-intro") === "1"; } catch { /* storage blocked */ }

  const finish = () => {
    if (op.classList.contains("titled")) return;
    op.classList.add("titled");
    document.body.classList.add("titled");
    document.body.classList.remove("intro");
    try { sessionStorage.setItem("redline-intro", "1"); } catch { /* storage blocked */ }
    video?.pause();
    whenDots(() => dots().scan());
  };

  if (still || seen || !video) {
    finish();
  } else {
    document.body.classList.add("intro");
    const tick = () => {
      const t = video.currentTime;
      if (ring) whenDots(() => dots().set(ring, { value: Math.min(1, t / INTRO) }));
      if (t >= INTRO - 0.05) finish();
    };
    video.addEventListener("timeupdate", tick);
    video.addEventListener("ended", finish);
    video.play().catch(finish);
    setTimeout(finish, (INTRO + 3) * 1000); // never trap anyone behind a stalled video
    op.querySelector(".skip-intro")?.addEventListener("click", finish);
    addEventListener("keydown", (e) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") finish(); }, { once: true });
    addEventListener("wheel", finish, { once: true, passive: true });
    addEventListener("touchmove", finish, { once: true, passive: true });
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
