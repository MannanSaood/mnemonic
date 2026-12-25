"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { readProgress } from "./Prefs";
import type { DepthName } from "@/lib/types";
import type { RoadmapNode } from "@/lib/roadmap";

export interface RoadmapItem extends RoadmapNode { track: string; href: string | null; summary: string; needs: string[]; helps: { id: string; title: string; href: string | null }[] }
export interface RoadmapStage { id: string; title: string; depth?: DepthName; why: string; milestone?: string; ids: string[] }

const RANK: Record<DepthName, number> = { overview: 0, engineer: 1, deep: 2 };
/** Lessons in one part of a stage: few enough that the box on the line stays in view. */
const PART = 10;
const KNOWN = "mnemonic:roadmap-known";
const useIsoLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface Wire { key: string; d: string; kind: "trunk" | "branch" | "needs" | "opens" }

/** The path as a map: stages on a central line, lessons on branches. A click on a lesson shows what it needs and what it opens. */
export function RoadmapView({ id, items, stages }: { id: string; items: RoadmapItem[]; stages: RoadmapStage[] }) {
  const [passed, setPassed] = useState<Record<string, DepthName[]>>({});
  const [known, setKnown] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [todoOnly, setTodoOnly] = useState(false);
  const [pace, setPace] = useState(5);
  const [today, setToday] = useState<number | null>(null);
  const [wires, setWires] = useState<{ w: number; h: number; list: Wire[] }>({ w: 0, h: 0, list: [] });
  const map = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPassed(Object.fromEntries(items.map((i) => [i.id, readProgress(i.id).passed])));
    try { setKnown(JSON.parse(localStorage.getItem(KNOWN) ?? "[]")); } catch { /* storage is off: nothing is remembered */ }
    setToday(Date.now());
  }, [items]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const number = useMemo(() => new Map(stages.flatMap((s) => s.ids).map((x, i) => [x, i + 1])), [stages]);
  const opens = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const i of items) for (const n of i.needs) m.set(n, [...(m.get(n) ?? []), i.id]);
    return m;
  }, [items]);
  const isPassed = (i: RoadmapItem) => (passed[i.id] ?? []).some((d) => RANK[d] >= RANK[i.depth]);
  const isDone = (x: string) => { const i = byId.get(x)!; return known.includes(x) || isPassed(i); };
  const order = stages.flatMap((s) => s.ids);
  const left = order.filter((x) => !isDone(x));
  const next = left.find((x) => byId.get(x)!.href);
  const done = order.length - left.length;
  const shown = (x: string) => !todoOnly || !isDone(x) || x === sel;
  const cur = sel ? byId.get(sel) ?? null : null;
  const lit = new Set(cur ? [cur.id, ...cur.needs, ...(opens.get(cur.id) ?? [])] : []);

  const toggleKnown = (x: string) => {
    const list = known.includes(x) ? known.filter((k) => k !== x) : [...known, x];
    setKnown(list);
    try { localStorage.setItem(KNOWN, JSON.stringify(list)); } catch { /* storage is off */ }
  };
  const go = (x: string) => {
    setSel(x);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.current?.querySelector(`[data-id="${x}"]`)?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  };
  const close = useCallback(() => {
    setSel((s) => {
      if (s) map.current?.querySelector<HTMLElement>(`[data-id="${s}"]`)?.focus({ preventScroll: true });
      return null;
    });
  }, []);

  useEffect(() => {
    if (!sel) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [sel, close]);

  // The lines are measured from the boxes, so they follow any width, font or filter.
  const measure = useCallback(() => {
    const root = map.current;
    if (!root) return;
    const o = root.getBoundingClientRect();
    const at = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top, x: (r.left + r.right) / 2 - o.left, y: (r.top + r.bottom) / 2 - o.top }; };
    const list: Wire[] = [];
    const heads = [...root.querySelectorAll("[data-stage]")];
    heads.forEach((h, i) => {
      const a = at(h);
      if (heads[i + 1]) { const b = at(heads[i + 1]); list.push({ key: `t${i}`, kind: "trunk", d: `M${a.x} ${a.b} V${b.t}` }); }
      for (const n of h.parentElement!.querySelectorAll("[data-id]")) {
        const b = at(n);
        if (b.l < a.r && b.r > a.l) list.push({ key: `b${n.getAttribute("data-id")}`, kind: "branch", d: `M${a.l + 14} ${a.b} V${b.y} H${b.l}` }); // one column
        else {
          const right = b.x > a.x, x1 = right ? a.r : a.l, x2 = right ? b.l : b.r, m = (x1 + x2) / 2;
          list.push({ key: `b${n.getAttribute("data-id")}`, kind: "branch", d: `M${x1} ${a.y} C${m} ${a.y} ${m} ${b.y} ${x2} ${b.y}` });
        }
      }
    });
    const me = sel && root.querySelector(`[data-id="${sel}"]`);
    if (me) {
      const s = at(me);
      const link = (other: string, kind: "needs" | "opens") => {
        const e = root.querySelector(`[data-id="${other}"]`);
        if (!e) return;
        const b = at(e), [p, q] = kind === "needs" ? [b, s] : [s, b];
        const same = Math.abs(p.x - q.x) < 20;
        const out = p.x < o.width / 2 ? -1 : 1;
        list.push({ key: kind + other, kind, d: same
          ? `M${out < 0 ? p.l : p.r} ${p.y} C${(out < 0 ? p.l : p.r) + out * 26} ${p.y} ${(out < 0 ? q.l : q.r) + out * 26} ${q.y} ${out < 0 ? q.l : q.r} ${q.y}`
          : `M${p.x < q.x ? p.r : p.l} ${p.y} C${(p.x + q.x) / 2} ${p.y} ${(p.x + q.x) / 2} ${q.y} ${p.x < q.x ? q.l : q.r} ${q.y}` });
      };
      byId.get(sel)?.needs.forEach((n) => link(n, "needs"));
      opens.get(sel)?.forEach((n) => link(n, "opens"));
    }
    setWires({ w: o.width, h: o.height, list });
  }, [sel, byId, opens]);

  useIsoLayout(() => { measure(); }, [measure, todoOnly, known, passed]);
  useEffect(() => {
    if (!map.current) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(map.current);
    return () => ro.disconnect();
  }, [measure]);

  const weeks = Math.ceil(left.length / pace);
  const end = today === null ? null : new Date(today + weeks * 7 * 86400000).toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const lesson = (x: string) => {
    const i = byId.get(x)!, d = isDone(x);
    const state = d ? "done" : !i.href ? "later" : x === next ? "next" : "";
    return (
      <li key={x}>
        <button type="button" data-id={x} aria-pressed={sel === x} aria-expanded={sel === x} onClick={() => (sel === x ? close() : setSel(x))}
          className={`rmap-node ${state}${i.prerequisiteOnly ? " pre" : ""}${sel === x ? " sel" : cur && lit.has(x) ? " lit" : cur ? " dim" : ""}`}>
          <span className="rmap-n">{d ? "\u2713" : number.get(x)}</span>
          <span className="rmap-t">{i.title}</span>
          {state === "next" ? <span className="rmap-flag">Start here</span> : state === "later" ? <span className="rmap-flag">Soon</span> : null}
        </button>
      </li>
    );
  };
  const chips = (ids: string[]) => (
    <ul className="rmap-chips">{ids.map((x) => <li key={x}><button type="button" onClick={() => go(x)}>{isDone(x) ? "\u2713 " : ""}{byId.get(x)!.title}</button></li>)}</ul>
  );

  return (
    <div className="rmap" data-open={!!cur}>
      <section className="rmap-bar" aria-label="Your progress">
        <div className="rmap-count">
          <b>{done}</b> of {order.length} lessons done
          <span className="rmap-meter" aria-hidden="true"><i style={{ width: `${(100 * done) / Math.max(1, order.length)}%` }} /></span>
        </div>
        <label className="rmap-pace">
          <span><b>{pace}</b> lesson{pace === 1 ? "" : "s"} a week</span>
          <input type="range" min={1} max={20} value={pace} onChange={(e) => setPace(+e.target.value)} />
          <span>{left.length === 0 ? "You have finished this path." : <>{weeks} week{weeks === 1 ? "" : "s"} to go{end ? `, until ${end}` : ""}</>}</span>
        </label>
        <div className="rmap-acts">
          {next && <button type="button" className="rmap-go" onClick={() => go(next)}>Show my next lesson</button>}
          <button type="button" aria-pressed={todoOnly} onClick={() => setTodoOnly(!todoOnly)}>{todoOnly ? "Show everything" : "Hide what I know"}</button>
        </div>
      </section>

      <nav className="rmap-stages" aria-label="Stages">
        {stages.map((s, i) => {
          const n = s.ids.filter(isDone).length;
          return <a key={s.id} href={`#${id}-${s.id}`}><span>{i + 1}</span> {s.title} <small>{n}/{s.ids.length}</small></a>;
        })}
      </nav>
      <p className="rmap-key"><span className="k next" /> start here <span className="k done" /> done {items.some((i) => i.prerequisiteOnly) && <><span className="k pre" /> needed first by another lesson </>}<span className="k later" /> not written yet. Click a lesson to see what it needs and what it opens.</p>

      <div className="rmap-map" ref={map}>
        <svg className="rmap-wires" width={wires.w} height={wires.h} aria-hidden="true">
          {wires.list.map((w) => <path key={w.key} d={w.d} className={w.kind} pathLength={w.kind === "needs" || w.kind === "opens" ? 1 : undefined} />)}
        </svg>
        {stages.map((s, i) => {
          const visible = s.ids.filter(shown);
          const parts = Array.from({ length: Math.max(1, Math.ceil(visible.length / PART)) }, (_, k) => visible.slice(k * PART, (k + 1) * PART));
          return (
            <section key={s.id} className="rmap-stage" id={`${id}-${s.id}`} aria-label={s.title}>
              {parts.map((ids, k) => {
                const half = Math.ceil(ids.length / 2), from = left.indexOf(ids.find((x) => !isDone(x)) ?? "");
                const when = from < 0 ? "done" : `week ${Math.floor(from / pace) + 1}`;
                return (
                  <div key={k} className="rmap-part">
                    <div className={k ? "rmap-head more" : "rmap-head"} data-stage={`${s.id}-${k}`}>
                      {k === 0 ? <>
                        <span className="label">Stage {i + 1}, {when}</span>
                        <h2>{s.title}</h2>
                        {s.depth && <span className="badge">{s.depth}</span>}
                        <p>{s.why}</p>
                        {s.milestone && <p className="rmap-build"><b>Build:</b> {s.milestone}</p>}
                      </> : <span className="label">Part {k + 1} of {parts.length}, {when}</span>}
                    </div>
                    <ol className="rmap-side l">{ids.slice(0, half).map(lesson)}</ol>
                    <ol className="rmap-side r">{ids.slice(half).map(lesson)}</ol>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>

      {cur && (
        <aside className="rmap-drawer" aria-label={`About ${cur.title}`}>
          <button type="button" className="rmap-x" onClick={close} aria-label="Close">{"\u00d7"}</button>
          <span className="label">{cur.track}</span>
          <h2>{cur.title}</h2>
          <span className="badge">{cur.depth}</span>
          {cur.summary && <p>{cur.summary}</p>}
          <h3>Why it is here</h3>
          <ul className="rmap-why">{cur.why.slice(0, 3).map((w) => <li key={w}>{w}</li>)}</ul>
          {cur.needs.length > 0 && <><h3 className="needs">Learn first</h3>{chips(cur.needs)}</>}
          {(opens.get(cur.id)?.length ?? 0) > 0 && <><h3 className="opens">Opens the way to</h3>{chips(opens.get(cur.id)!)}</>}
          {cur.helps.length > 0 && <><h3>Not on this path, but helps</h3><ul className="rmap-why">{cur.helps.map((h) => <li key={h.id}>{h.href ? <Link href={h.href}>{h.title}</Link> : h.title}</li>)}</ul></>}
          <div className="rmap-acts">
            {cur.href ? <Link className="rmap-go" href={cur.href}>Open the lesson</Link> : <span className="soon">This lesson is not written yet.</span>}
            {isPassed(cur) ? <span className="soon done">You passed its check</span>
              : <button type="button" aria-pressed={known.includes(cur.id)} onClick={() => toggleKnown(cur.id)}>{known.includes(cur.id) ? "Put it back on my path" : "I know this already"}</button>}
          </div>
        </aside>
      )}
    </div>
  );
}
