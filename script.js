const root = document.documentElement;
const header = document.querySelector(".site-header");
const hero = document.querySelector(".hero");
const chapters = [...document.querySelectorAll(".chapter")];
const railButtons = [...document.querySelectorAll(".chapter-rail button")];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/* Header + hero chapters, driven by scroll position. */
let activeChapter = 0;
function heroProgress() {
  if (!hero) return 0;
  const r = hero.getBoundingClientRect();
  const span = r.height - window.innerHeight;
  return span > 0 ? Math.min(1, Math.max(0, -r.top / span)) * 2 : 0;
}
function onScroll() {
  header?.classList.toggle("is-scrolled", window.scrollY > 40);
  if (!hero) return;
  const p = heroProgress();
  root.classList.toggle("is-past-cue", p > 0.06);
  const next = p < 0.55 ? 0 : p < 1.55 ? 1 : 2;
  if (next !== activeChapter) {
    activeChapter = next;
    chapters.forEach((c, i) => c.classList.toggle("is-active", i === next));
    railButtons.forEach((b, i) => b.classList.toggle("is-active", i === next));
  }
  railButtons.forEach((b, i) => b.style.setProperty("--fill", String(Math.min(1, Math.max(0, p + 0.5 - i)))));
}
let scrollQueued = false;
window.addEventListener("scroll", () => {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => { scrollQueued = false; onScroll(); });
}, { passive: true });
window.addEventListener("resize", onScroll);
onScroll();

railButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!hero) return;
    const i = Number(btn.dataset.goto);
    const span = hero.offsetHeight - window.innerHeight;
    const top = hero.offsetTop + span * (i / 2);
    window.scrollTo({ top, behavior: reduceMotion.matches ? "auto" : "smooth" });
  });
});

/* Reveal on scroll, with a small stagger for siblings. */
const revealEls = document.querySelectorAll("[data-reveal]");
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      io.unobserve(entry.target);
    });
  }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
  revealEls.forEach((el) => {
    const siblings = [...el.parentElement.children].filter((c) => c.hasAttribute("data-reveal"));
    el.style.setProperty("--d", `${Math.max(0, siblings.indexOf(el)) * 0.08}s`);
    io.observe(el);
  });
} else {
  revealEls.forEach((el) => el.classList.add("is-in"));
}

/* Project cards: cursor spotlight + gentle 3D tilt. */
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
document.querySelectorAll(".project-card").forEach((card) => {
  card.addEventListener("pointermove", (e) => {
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    card.style.setProperty("--mx", `${x * 100}%`);
    card.style.setProperty("--my", `${y * 100}%`);
    if (finePointer.matches && !reduceMotion.matches) {
      card.style.setProperty("--rx", `${(0.5 - y) * 7}deg`);
      card.style.setProperty("--ry", `${(x - 0.5) * 9}deg`);
    }
  });
  card.addEventListener("pointerleave", () => {
    card.style.setProperty("--rx", "0deg");
    card.style.setProperty("--ry", "0deg");
  });
});

/* Contact form subject. */
const inquiryForm = document.querySelector(".inquiry-form");
if (inquiryForm) {
  inquiryForm.addEventListener("submit", () => {
    const subjectInput = inquiryForm.querySelector('input[name="subject"]');
    const formSubject = inquiryForm.querySelector('input[name="_subject"]');
    const subject = subjectInput.value.trim();
    if (subject) formSubject.value = `Tenace Labs inquiry: ${subject}`;
  });
}
