"use client";
import { useRef } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PLANS, calls, init, layoutsAt, step, type Plan, type Prop } from "./model";

const PLAN: Record<Plan, string> = { mixed: "read, write, read, write", reads: "all reads, then all writes", writes: "all writes, then all reads" };
const PROP: Record<Prop, string> = { height: "height", color: "background", transform: "transform" };
const NOTES = ["Leave it at the back door", "Fragile", "The customer wants a call one hour before the delivery", "Second attempt, nobody was at home on Monday", "No note"];
const SHOWN = 40;

const code = (plan: Plan, prop: Prop) => {
  const write = prop === "height" ? "row.style.height = h + 8 + \"px\"" : prop === "color" ? "row.style.background = \"...\"" : "row.style.transform = \"...\"";
  if (plan === "mixed") return `for (const row of rows) {\n  const h = note(row).offsetHeight;\n  ${write};\n}`;
  const r = "for (const row of rows) heights.push(note(row).offsetHeight);", w = `for (const row of rows) ${write.replace("h + 8", "heights[i++] + 8")};`;
  return plan === "reads" ? `${r}\n${w}` : `${w.replace("heights[i++] + 8", "48")}\n${r}`;
};

const ms = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));

export default function ThrashingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const body = useRef<HTMLTableSectionElement>(null);
  const turn = useRef(0);

  // The real thing: the same reads and writes on the table below.
  const run = () => {
    if (!body.current) return;
    const rows = [...body.current.rows], notes = rows.map((r) => r.querySelector<HTMLElement>("span")!);
    const n = ++turn.current % 2;
    const write = (i: number, h: number) => {
      const st = rows[i].style;
      if (s.prop === "height") st.height = `${h + 8 + n}px`;
      else if (s.prop === "color") st.backgroundColor = n ? "var(--surface)" : "var(--bg)";
      else st.transform = `translateX(${n}px)`;
    };
    void body.current.offsetHeight; // start with a layout that is up to date
    const from = performance.now();
    if (s.plan === "mixed") rows.forEach((_, i) => write(i, notes[i].offsetHeight));
    else if (s.plan === "reads") { const h = notes.map((x) => x.offsetHeight); h.forEach((v, i) => write(i, v)); }
    else { rows.forEach((_, i) => write(i, 40)); notes.forEach((x) => x.offsetHeight); }
    void body.current.offsetHeight; // the layout that the browser would do before painting
    dispatch({ type: "ran", ms: performance.now() - from });
  };

  const list = calls(s.plan, s.rows), at = new Set(layoutsAt(list, s.prop));
  const half = s.plan === "mixed" ? null : SHOWN / 2;
  // for the grouped plans, show both sides of the point where reads and writes meet
  const strip = half === null ? list.slice(0, SHOWN).map((c, i) => ({ c, i })) : list.slice(s.rows - half, s.rows + half).map((c, i) => ({ c, i: i + s.rows - half }));
  const now = s.runs.find((r) => r.plan === s.plan && r.prop === s.prop && r.rows === s.rows);
  const max = Math.max(...s.runs.map((r) => r.ms), 0.1);
  const worst = [...s.runs].sort((a, b) => b.layouts - a.layouts)[0];
  const best = s.runs.filter((r) => r.rows === worst?.rows && r.layouts < worst.layouts).sort((a, b) => a.ms - b.ms)[0];

  return (
    <PgFrame title="Count the layouts" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A loop goes through 200 rows. In each round it reads the height of a note and sets the height of the row. How many layouts does the browser need?"
        options={[{ value: "one", label: "1, at the end" }, { value: "two", label: "2" }, { value: "each", label: "200" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.runs.length > 0} answer="each"
        explain="Every read except the first comes after a write, so the browser has to lay out before it can answer. The last write needs one more at the end."
      />
      <div className="pg-card">
        <PgChoice<Plan> label="Order of the calls" value={s.plan} options={PLANS.map((p) => ({ value: p, label: PLAN[p] }))} onChange={(plan) => dispatch({ type: "plan", plan })} />
        <div className="wlt-row">
          <span>Write</span><PgChoice<Prop> label="What is written" value={s.prop} options={(["height", "color", "transform"] as Prop[]).map((p) => ({ value: p, label: PROP[p] }))} onChange={(prop) => dispatch({ type: "prop", prop })} />
          <span>Rows</span><PgChoice<string> label="Number of rows" value={String(s.rows)} options={["20", "200", "500"].map((v) => ({ value: v, label: v }))} onChange={(v) => dispatch({ type: "rows", rows: Number(v) })} />
        </div>
        <pre className="wlt-code" tabIndex={0} aria-label="The code that runs"><code>{code(s.plan, s.prop)}</code></pre>
        <div className="wlt-strip" role="img" aria-label={`${at.size} layouts in ${list.length} calls`}>
          {strip.map(({ c, i }) => <i key={i} className={(c === "read" ? "wlt-r" : "wlt-w") + (at.has(i) ? " wlt-l" : "")} />)}
        </div>
        <p className="wlt-key"><span className="wlt-r" /> read <span className="wlt-w" /> write <span className="wlt-r wlt-l" /> read that forces a layout <small>{SHOWN} of {list.length} calls{half === null ? "" : ", around the middle"}</small></p>
        <div className="pg-actions"><PgButton primary onClick={run}>Run it on the table below</PgButton></div>
        <p className="pg-explain" aria-live="polite">{now ? `${now.layouts} ${now.layouts === 1 ? "layout" : "layouts"}, ${ms(now.ms)} ms in your browser.` : "Not run yet."}</p>
        <div className="wlt-box" tabIndex={0} role="region" aria-label="The table that is changed">
          <table><tbody ref={body}>
            {Array.from({ length: s.rows }, (_, i) => <tr key={i}><td>#{4100 + i}</td><td><span>{NOTES[(i * 7) % NOTES.length]}</span></td></tr>)}
          </tbody></table>
        </div>
      </div>

      {s.runs.length > 0 && (
        <div className="pg-card">
          <span className="label">Your runs</span>
          <ul className="wlt-runs">
            {s.runs.map((r) => (
              <li key={`${r.plan}${r.prop}${r.rows}`}><span>{PLAN[r.plan]} <small>{PROP[r.prop]}, {r.rows} rows</small></span><b>{r.layouts} {r.layouts === 1 ? "layout" : "layouts"}</b><b>{ms(r.ms)} ms</b><i style={{ width: `${Math.max(0.5, (r.ms / max) * 100)}%` }} className={r.layouts > 1 ? "" : "wlt-ok"} /></li>
            ))}
          </ul>
        </div>
      )}
      {worst && best && worst.layouts > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">On your computer</span>
          <p>For {worst.rows} rows, {worst.layouts} layouts took {ms(worst.ms)} ms. With {best.layouts === 0 ? "no layout" : best.layouts === 1 ? "one layout" : `${best.layouts} layouts`} it was {ms(best.ms)} ms.</p>
          <p className="pg-takeaway">{best.prop === worst.prop ? "The calls were the same. Read everything, then write everything, and the browser can do the expensive part once." : "This write does not touch any size, so no read has to wait for it. Use transform for things that move."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "web.dev, Avoid large, complex layouts and layout thrashing", href: "https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing" },
        { title: "web.dev, Rendering performance", href: "https://web.dev/articles/rendering-performance" },
      ]} />
      <p className="pg-note">The number of layouts is counted by the rule. The time is real and changes from run to run. A phone needs several times as long.</p>
    </PgFrame>
  );
}

const CSS = `
.wlt-row { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; align-items: center; font-size: .92rem; }
.wlt-row .pg-choice { justify-self: start; }
.wlt-code { margin: 0; overflow-x: auto; background: var(--surface); border: 1px solid var(--line); padding: 8px 10px; line-height: 1.5; }
.wlt-code code { background: none; padding: 0; font-size: .72rem; }
.wlt-strip { display: grid; grid-template-columns: repeat(${SHOWN}, minmax(0, 1fr)); gap: 1px; height: 26px; align-items: end; }
.wlt-strip i { height: 12px; }
.wlt-r { background: var(--accent); } .wlt-w { background: var(--ink-2); }
.wlt-l { background: var(--pain); } .wlt-strip i.wlt-l { height: 26px; }
.wlt-key { margin: 0; font-size: .84rem; color: var(--ink-2); }
.wlt-key span { display: inline-block; width: 10px; height: 10px; margin-left: 8px; }
.wlt-key span:first-child { margin-left: 0; }
.wlt-key small { display: block; }
.wlt-box { height: 150px; overflow: auto; border: 1px solid var(--line); background: var(--surface); }
.wlt-box table { width: 100%; border-collapse: collapse; font-size: .84rem; }
.wlt-box td { border-bottom: 1px solid var(--line); padding: 4px 8px; vertical-align: top; }
.wlt-box span { display: block; }
.wlt-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; font-size: .9rem; }
.wlt-runs li { display: grid; grid-template-columns: minmax(0, 1fr) 6.5em 5em; gap: 2px 8px; align-items: baseline; margin: 0; }
.wlt-runs small { display: block; color: var(--ink-2); }
.wlt-runs b { font-family: var(--f-code); font-size: .74rem; text-align: right; }
.wlt-runs i { grid-column: 1 / -1; height: 6px; background: var(--pain); } .wlt-runs i.wlt-ok { background: var(--good); }
`;
