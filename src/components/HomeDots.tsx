"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PICTURES, fill, rows, type Pt } from "@/lib/dots";

export interface DotTrack { id: string; area: string; hue: number; n: number }
const HUES = ["--accent", "--shiki-token-constant", "--good", "--pain"];
const MOVE = 1000, SPREAD = 450, REACH = 80;
// The paper: a point every PAPER px, drawn by CSS (.home-scene::before). The canvas only lights points up.
const PAPER = 24, RIPPLE = 1700, RIPPLE_FAR = 900, LIGHT = 130;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Finished lessons per track, from this browser's own storage. */
function finished(): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith("mn:progress:") && JSON.parse(localStorage.getItem(k)!).passed?.length) { const t = k.slice(12).split("/")[0]; out[t] = (out[t] ?? 0) + 1; }
    }
  } catch { /* storage is off, or holds something else */ }
  return out;
}

/**
 * Every dot is one lesson. At the top of the page the dots form a picture, which the reader can change.
 * Further down each dot flies to the topic it belongs to. Nothing moves on its own once the dots have settled.
 */
export function HomeDots({ tracks, children }: { tracks: DotTrack[]; children: ReactNode }) {
  const scene = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = scene.current!, cv = canvas.current!, ctx = cv.getContext("2d")!;
    const art = root.querySelector<HTMLButtonElement>("[data-art]")!, label = root.querySelector<HTMLElement>("[data-art-name]")!, topics = root.querySelector<HTMLElement>("#topics")!, hero = root.querySelector<HTMLElement>(".home-hero")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const done = finished();
    const dots = tracks.flatMap((t) => Array.from({ length: t.n }, (_, i) => ({ track: t.id, area: t.area, hue: t.hue, full: i < (done[t.id] ?? 0), x: 0, y: 0, sx: 0, sy: 0, tx: 0, ty: 0, wait: 0 })));
    const cache = new Map<number, Pt[]>();
    const colours: string[] = [];
    let picture = 0, atTopics = false, began = 0, moving = false, frame = 0, lit = "", dpr = 1, w = 0, h = 0, dropped = -1e9, paperEnd = 0;
    const drop = { x: 0, y: 0 };
    const mouse = { x: 0, y: 0, on: false, pull: 0 };

    const readColours = () => { const s = getComputedStyle(document.documentElement); HUES.forEach((v, i) => (colours[i] = s.getPropertyValue(v).trim())); };

    function aim() {
      const o = cv.getBoundingClientRect();
      if (atTopics) {
        for (const slot of root.querySelectorAll<HTMLElement>("[data-dots]")) {
          const b = slot.getBoundingClientRect(), mine = dots.filter((d) => d.area === slot.dataset.dots);
          rows(mine.length, b.width, b.height).forEach(([x, y], i) => { mine[i].tx = b.left - o.left + x; mine[i].ty = b.top - o.top + y; });
        }
      } else {
        if (!cache.has(picture)) cache.set(picture, fill(PICTURES[picture], dots.length));
        const b = art.getBoundingClientRect(), side = Math.min(b.width, b.height), pts = cache.get(picture)!;
        dots.forEach((d, i) => { d.tx = b.left - o.left + (b.width - side) / 2 + pts[i][0] * side; d.ty = b.top - o.top + (b.height - side) / 2 + pts[i][1] * side; });
      }
    }
    function go(animate = true) {
      aim();
      if (!animate || still.matches) { moving = false; for (const d of dots) { d.x = d.tx; d.y = d.ty; } }
      else { moving = true; began = performance.now(); dots.forEach((d, i) => { d.sx = d.x; d.sy = d.y; d.wait = ((i * 0.618) % 1) * SPREAD; }); }
      wake();
    }
    /** Lights the points of the paper near the pointer, and along the ring that a change sends out. */
    function paper(now: number) {
      const t = (now - dropped) / RIPPLE, ring = t < 1 ? (1 - (1 - t) ** 2) * RIPPLE_FAR : -1;
      if (ring < 0 && !mouse.pull) return;
      ctx.fillStyle = colours[0];
      for (let y = PAPER / 2; y < paperEnd; y += PAPER) for (let x = PAPER / 2; x < w; x += PAPER) {
        const wave = ring < 0 ? 0 : Math.max(0, 1 - Math.abs(Math.hypot(x - drop.x, y - drop.y) - ring) / 70) * (1 - t) * 0.9;
        const near = mouse.pull ? Math.max(0, 1 - Math.hypot(x - mouse.x, y - mouse.y) / LIGHT) * mouse.pull * 0.7 : 0;
        const glow = Math.max(wave, near);
        if (glow > 0.02) { ctx.globalAlpha = glow; ctx.beginPath(); ctx.arc(x, y, 1 + glow, 0, 7); ctx.fill(); }
      }
    }
    function draw(now: number) {
      frame = 0;
      if (moving) {
        moving = now - began < MOVE + SPREAD;
        for (const d of dots) { const t = ease(Math.max(0, Math.min(1, (now - began - d.wait) / MOVE))); d.x = d.sx + (d.tx - d.sx) * t; d.y = d.sy + (d.ty - d.sy) * t; }
      }
      const want = mouse.on && !atTopics && !still.matches ? 1 : 0;
      mouse.pull += (want - mouse.pull) * 0.14;
      if (Math.abs(want - mouse.pull) < 0.01) mouse.pull = want;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      if (!atTopics) paper(now);
      for (const d of dots) {
        let { x, y } = d;
        if (mouse.pull) { const dx = x - mouse.x, dy = y - mouse.y, far = Math.hypot(dx, dy); if (far < REACH && far > 0) { const push = (1 - far / REACH) ** 2 * 26 * mouse.pull; x += (dx / far) * push; y += (dy / far) * push; } }
        const on = lit === d.track;
        ctx.globalAlpha = lit && atTopics ? (on ? 1 : 0.22) : atTopics && !d.full ? 0.6 : 1;
        ctx.fillStyle = colours[d.hue];
        ctx.beginPath(); ctx.arc(x, y, d.full && atTopics ? 3.6 : on ? 3 : 2.4, 0, 7); ctx.fill();
      }
      if (moving || mouse.pull !== want || (!atTopics && now - dropped < RIPPLE)) wake();
    }
    function wake() { if (!frame) frame = requestAnimationFrame(draw); }

    function show(next: number) {
      picture = next; label.textContent = PICTURES[next].name;
      if (atTopics) return;
      const b = art.getBoundingClientRect(), o = cv.getBoundingClientRect();
      drop.x = b.left - o.left + b.width / 2; drop.y = b.top - o.top + b.height / 2;
      if (!still.matches) dropped = performance.now();
      go();
    }
    let auto = 0;
    const press = () => { clearTimeout(auto); show((picture + 1) % PICTURES.length); };
    const scroll = () => {
      const now = topics.getBoundingClientRect().top < innerHeight * 0.6;
      if (now !== atTopics) { atTopics = now; go(); }
    };
    const move = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; const o = cv.getBoundingClientRect(); mouse.x = e.clientX - o.left; mouse.y = e.clientY - o.top; mouse.on = true; wake(); };
    const leave = () => { mouse.on = false; wake(); };
    const light = (e: Event) => { const t = (e.target as Element).closest?.<HTMLElement>("[data-track]")?.dataset.track ?? ""; if (t !== lit) { lit = t; wake(); } };
    const dark = () => { lit = ""; wake(); };

    const fit = () => {
      const b = cv.getBoundingClientRect(); w = b.width; h = b.height; paperEnd = topics.getBoundingClientRect().top - b.top;
      dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(14e6 / (w * h)));
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      go(false);
    };
    readColours(); atTopics = topics.getBoundingClientRect().top < innerHeight * 0.6; fit();
    if (!still.matches && !atTopics) {
      // The dots drift in from around the picture, show one change, and rest. All of it takes under five seconds.
      const b = art.getBoundingClientRect(), o = cv.getBoundingClientRect(), cx = b.left - o.left + b.width / 2, cy = b.top - o.top + b.height / 2;
      dots.forEach((d, i) => { const a = i * 2.4, r = Math.max(b.width, b.height) * (0.45 + ((i * 0.37) % 1) * 0.4); d.x = cx + Math.cos(a) * r; d.y = cy + Math.sin(a) * r; });
      go(); auto = window.setTimeout(() => { if (picture === 0) show(1); }, 2900);
    }
    let first = true;
    const size = new ResizeObserver(() => { if (first) { first = false; return; } fit(); });
    const theme = new MutationObserver(() => { readColours(); wake(); }), scheme = matchMedia("(prefers-color-scheme: dark)"), recolour = () => { readColours(); wake(); };
    size.observe(root); theme.observe(document.documentElement, { attributeFilter: ["data-theme"] }); scheme.addEventListener("change", recolour);
    addEventListener("scroll", scroll, { passive: true });
    art.addEventListener("click", press); hero.addEventListener("pointermove", move); hero.addEventListener("pointerleave", leave);
    topics.addEventListener("pointerover", light); topics.addEventListener("focusin", light); topics.addEventListener("pointerleave", dark); topics.addEventListener("focusout", dark);
    return () => {
      cancelAnimationFrame(frame); clearTimeout(auto); size.disconnect(); theme.disconnect(); scheme.removeEventListener("change", recolour);
      removeEventListener("scroll", scroll);
      art.removeEventListener("click", press); hero.removeEventListener("pointermove", move); hero.removeEventListener("pointerleave", leave);
      topics.removeEventListener("pointerover", light); topics.removeEventListener("focusin", light); topics.removeEventListener("pointerleave", dark); topics.removeEventListener("focusout", dark);
    };
  }, [tracks]);

  return <div className="home-scene" ref={scene}>{children}<canvas ref={canvas} aria-hidden="true" /></div>;
}

/** For a returning reader: the lesson they had open last. */
export function WelcomeBack() {
  const [last, setLast] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem("mn:last") ?? "null"); if (v?.id && v?.title) setLast(v); } catch { /* storage is off */ }
  }, []);
  return last && <p className="home-back">Welcome back. <Link href={`/${last.id}/`}>Go on with “{last.title}”</Link></p>;
}
