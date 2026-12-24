"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  APPS, CHALLENGES, CLASSES, PKGS, PREDICT_ANSWER, START,
  challengeDone, classesIn, cycles, impact, init, instability, pkgChanges, pkgDeps, quarter, step, uphill,
  type Action, type Layout, type Pkg, type State,
} from "./model";

const times = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/* ---------------- the package graph, derived from the classes ---------------- */

const BOX: Record<Pkg, { x: number; y: number }> = {
  checkout: { x: 6, y: 12 }, invoicing: { x: 130, y: 12 }, payouts: { x: 254, y: 12 },
  orders: { x: 10, y: 100 }, shared: { x: 254, y: 172 },
};
const W = 100, H = 40;

/** From the border of one box to the border of the other, along the line between their centres. */
function edge(a: Pkg, b: Pkg, shift: number) {
  const c = (p: Pkg) => ({ x: BOX[p].x + W / 2, y: BOX[p].y + H / 2 });
  const p = c(a), q = c(b), dx = q.x - p.x, dy = q.y - p.y;
  const t = Math.min(dx ? W / 2 / Math.abs(dx) : 9, dy ? H / 2 / Math.abs(dy) : 9);
  const len = Math.hypot(dx, dy), ox = (-dy / len) * shift, oy = (dx / len) * shift, gap = 5 / len;
  return { x1: p.x + dx * t + ox, y1: p.y + dy * t + oy, x2: q.x - dx * (t + gap) + ox, y2: q.y - dy * (t + gap) + oy };
}

function Graph({ l, hot }: { l: Layout; hot: Pkg | null }) {
  const loops = cycles(l);
  const inLoop = (a: Pkg, b: Pkg) => loops.some((g) => g.includes(a) && g.includes(b));
  const edges = PKGS.flatMap((a) => pkgDeps(l, a).map((b) => ({ a, b })));
  return (
    <svg className="cpr-graph" viewBox="0 0 360 224" role="img"
      aria-label={`Package dependencies: ${edges.map((e) => `${e.a} depends on ${e.b}${inLoop(e.a, e.b) ? " in a cycle" : ""}`).join(", ")}`}>
      <defs>
        {["ok", "up", "loop"].map((k) => (
          <marker key={k} id={`cpr-${k}`} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,0 L8,4 L0,8 z" className={`cpr-tip ${k}`} />
          </marker>
        ))}
      </defs>
      {edges.map(({ a, b }) => {
        const k = inLoop(a, b) ? "loop" : uphill(l, a, b) ? "up" : "ok";
        return <line key={a + b} {...edge(a, b, pkgDeps(l, b).includes(a) ? 6 : 0)} className={`cpr-edge ${k}`} markerEnd={`url(#cpr-${k})`} />;
      })}
      {PKGS.map((p) => {
        const empty = classesIn(l, p).length === 0;
        return (
          <g key={p} className={"cpr-box" + (empty ? " empty" : "") + (loops.some((g) => g.includes(p)) ? " loop" : "") + (hot === p ? " hot" : "")}>
            <rect x={BOX[p].x} y={BOX[p].y} width={W} height={H} />
            <text x={BOX[p].x + W / 2} y={BOX[p].y + 17} textAnchor="middle">{p}</text>
            <text x={BOX[p].x + W / 2} y={BOX[p].y + 32} textAnchor="middle" className="cpr-sub">{empty ? "empty" : `${pkgChanges(l, p)} changes`}</text>
          </g>
        );
      })}
    </svg>
  );
}

/* ---------------- packages and their classes ---------------- */

function Packages({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const l = st.layout;
  return (
    <div className="cpr-pkgs">
      {PKGS.map((p) => {
        const i = instability(l, p);
        return (
          <div key={p} className="cpr-pkg">
            <div className="cpr-head"><span>{p}</span><span title="Instability: outgoing / all dependencies">{i === null ? "" : `I = ${i.toFixed(2)}`}</span></div>
            <div className="cpr-chips">
              {classesIn(l, p).map((c) => (
                <button key={c} className="cpr-chip" aria-pressed={st.selected === c} onClick={() => dispatch({ type: "select", cls: c })}>
                  {c}<small>{CLASSES[c].changes}×</small>
                </button>
              ))}
              {classesIn(l, p).length === 0 && <span className="cpr-none">empty: a package you could extract</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Shipped({ st }: { st: State }) {
  if (!st.shipped) return <p className="cpr-line">Pick a class, then change it to see which applications CI rebuilds and releases.</p>;
  const { cls, hits, pkg } = st.shipped;
  const out = hits.filter((h) => h.released), waste = out.filter((h) => !h.needed);
  return (
    <>
      <div className="cpr-apps">
        {hits.map((h) => (
          <div key={h.app} className={"cpr-app" + (h.released ? (h.needed ? " need" : " waste") : "")}>
            <b>{APPS.find((a) => a.id === h.app)!.name}</b>
            <span>{h.released ? (h.needed ? "released, it uses this" : "released for nothing") : "not touched"}</span>
          </div>
        ))}
      </div>
      <p className="cpr-line">
        {cls} got {CLASSES[cls].example === "nothing changed" ? "an edit" : CLASSES[cls].example}. It lives in {pkg}, so every application that can reach {pkg} is released: {times(out.length, "application")}{waste.length ? `, ${waste.length} of them without using ${cls} at all` : ", and each one uses it"}.
      </p>
    </>
  );
}

export default function ComponentPrinciplesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const l = st.layout, sel = st.selected;
  const now = quarter(l), start = quarter(START), loops = cycles(l);
  const changedNow = impact(l, sel).filter((h) => h.released).length;
  return (
    <PgFrame title="Which package should this class live in?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The repo</span>
        <p>Three applications, Checkout, Invoicing and Payouts, are released from one repo. When a package changes, CI rebuilds and releases every application that depends on it. The number on a class is how often it changed last quarter.</p>
      </div>

      <PgPredict
        question="Only the Invoicing application prints invoices. InvoicePdf lives in shared, and its layout changes. How many of the three applications are released?"
        options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>All three. A package is released as a whole, and all three applications depend on shared. Now move InvoicePdf to invoicing and change it again.</>}
      />

      <Packages st={st} dispatch={dispatch} />

      <div className="cpr-act">
        <PgButton primary onClick={() => dispatch({ type: "ship" })}>Change {sel}</PgButton>
        <div className="cpr-move" role="group" aria-label={`Move ${sel} to a package`}>
          <span className="label">Move {sel} to</span>
          {PKGS.map((p) => <PgButton key={p} disabled={l[sel] === p} onClick={() => dispatch({ type: "move", to: p })}>{p}</PgButton>)}
        </div>
      </div>
      <div aria-live="polite" className="cpr-out"><Shipped st={st} /></div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Package dependencies</span>
          <Graph l={l} hot={st.shipped?.pkg ?? null} />
          <p className={"cpr-line" + (loops.length ? " bad" : "")}>
            {loops.length
              ? `Cycle: ${loops.map((g) => g.join(" and ")).join("; ")} depend on each other. A change to either one releases both. They are one package now, with two names.`
              : "No cycle. A dashed arrow points at a package that changes more often than the one depending on it."}
          </p>
        </div>
        <div className="pg-card">
          <span className="label">The whole quarter, replayed on your layout</span>
          <dl className="pg-stats cpr-stats">
            <div><dt>Releases</dt><dd>{now.releases}</dd></div>
            <div className={now.wasted ? "bad" : ""}><dt>For nothing</dt><dd>{now.wasted}</dd></div>
            <div><dt>At the start</dt><dd>{start.releases}, {start.wasted}</dd></div>
            <div><dt>{sel} hits</dt><dd>{times(changedNow, "app")}</dd></div>
          </dl>
          <span className="label">Challenges</span>
          <ol className="cpr-ch">
            {CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}
          </ol>
        </div>
      </div>

      {st.moves > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your layout</span>
          <p>After {times(st.moves, "move")}, the same 28 code changes cause {now.releases} releases instead of {start.releases}, and {now.wasted} of them reach an application that does not use what changed (it was {start.wasted}).</p>
          <p className="pg-takeaway">You changed no code, only which package it ships in. Keep together what changes together, let packages depend on ones that change less, and break every cycle, because packages in a cycle are released as one.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Go Architect's instability chart", href: "https://go-architect.github.io/docs/analysis-tools/instability-and-abstractness" },
        { title: "CodeScene's change coupling view", href: "https://codescene.com/blog/change-coupling-visualize-the-cost-of-change" },
        { title: "the DependencyViewer paper", href: "https://www.st.uni-trier.de/diehl/pubs/vissoft05.pdf" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cpr-pkgs { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.cpr-pkg { border: 1px solid var(--line); background: var(--bg); padding: 8px; display: grid; gap: 6px; align-content: start; }
.cpr-head { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .7rem; letter-spacing: .05em; color: var(--ink-2); }
.cpr-head span:first-child { text-transform: uppercase; color: var(--ink); font-weight: 600; }
.cpr-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.cpr-chip { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 7px; font-family: var(--f-code); font-size: .74rem; }
.cpr-chip small { margin-left: 5px; color: var(--ink-2); font-size: .68rem; }
.cpr-chip[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.cpr-chip[aria-pressed="true"] small { color: inherit; }
.cpr-none { font-size: .82rem; color: var(--ink-2); }
.cpr-act { display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; }
.cpr-move { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.cpr-out { display: grid; gap: 8px; }
.cpr-apps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.cpr-app { border: 1px solid var(--line); border-top-width: 3px; background: var(--bg); padding: 6px 8px; display: grid; font-size: .86rem; }
.cpr-app.need { border-top-color: var(--good); background: var(--good-bg); }
.cpr-app.waste { border-top-color: var(--pain); background: var(--pain-bg); }
.cpr-app.waste span { color: var(--pain); font-weight: 600; }
.cpr-line { margin: 0; font-size: .94rem; }
.cpr-line.bad { color: var(--pain); font-weight: 600; }
.cpr-graph { width: 100%; height: auto; display: block; }
.cpr-box rect { fill: var(--surface); stroke: var(--ink-2); }
.cpr-box text { font-family: var(--f-code); font-size: 12px; fill: var(--ink); }
.cpr-box .cpr-sub { font-size: 10px; fill: var(--ink-2); }
.cpr-box.empty rect { stroke-dasharray: 4 3; stroke: var(--line); }
.cpr-box.hot rect { stroke: var(--accent); stroke-width: 2.5; }
.cpr-box.loop rect { stroke: var(--pain); fill: var(--pain-bg); stroke-width: 2; }
.cpr-edge { stroke: var(--ink-2); stroke-width: 1.5; }
.cpr-edge.up { stroke: var(--pain); stroke-dasharray: 5 3; }
.cpr-edge.loop { stroke: var(--pain); stroke-width: 2.5; }
.cpr-tip { fill: var(--ink-2); }
.cpr-tip.up, .cpr-tip.loop { fill: var(--pain); }
.cpr-stats { grid-template-columns: 1fr 1fr; }
.cpr-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .92rem; }
.cpr-ch li.done { color: var(--good); }
`;
