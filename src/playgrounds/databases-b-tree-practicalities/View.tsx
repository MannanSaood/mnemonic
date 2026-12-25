"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CAP, MAX_WEEKS, density, init, rows, step, summary, type Guess, type Kind, type Purge } from "./model";

const TITLE: Record<Kind, string> = { rising: "Rising keys", random: "Random keys" };

export default function BTreePracticalities() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s), over = s.week >= MAX_WEEKS;
  const top = Math.max(1, ...s.history.flatMap((h) => [h.rising, h.random]));

  return (
    <PgFrame title="Half a year of purges" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Each week adds 120 deliveries. Each week you also delete the delivered ones from the weeks before and keep the failed ones, 1 row in 10. The ids rise. What does the primary key index do over half a year?"
        options={[
          { value: "small", label: "Stays small, deletes free the space" },
          { value: "grows", label: "Keeps almost every page it ever had" },
          { value: "splits", label: "Splits its old pages again and again" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="grows"
        explain="Each old page still has a row or so on it, so it cannot be given back. New ids are larger than all of them, so no new key ever lands there." />

      <div className="pg-req">
        <div className="btp-knobs">
          <span className="pg-place">Weekly purge</span>
          <PgChoice<Purge> label="Weekly purge" value={s.purge} onChange={(purge) => dispatch({ type: "purge", purge })}
            options={[{ value: "stay", label: "Leave failed rows in place" }, { value: "move", label: "Move them out, delete all old rows" }]} />
          <span className="pg-place">Rebuild with pages</span>
          <PgChoice label="Fill of rebuilt pages" value={String(s.fill)} onChange={(v) => dispatch({ type: "fill", fill: v === "70" ? 70 : 100 })}
            options={[{ value: "100", label: "100% full" }, { value: "70", label: "70% full" }]} />
        </div>
        <div className="pg-actions">
          <PgButton primary disabled={over} onClick={() => dispatch({ type: "weeks", n: 1 })}>Run a week</PgButton>
          <PgButton disabled={over} onClick={() => dispatch({ type: "weeks", n: 8 })}>Run 8 weeks</PgButton>
          <PgButton disabled={s.week === 0} onClick={() => dispatch({ type: "rebuild" })}>Rebuild both indexes</PgButton>
        </div>
        <p className="btp-note" aria-live="polite">{s.note}</p>
      </div>

      <div className="btp-sides">
        {(["rising", "random"] as Kind[]).map((k) => {
          const ix = s[k];
          return (
            <section key={k} className="btp-side" aria-label={TITLE[k]}>
              <header><h4>{TITLE[k]}</h4><span>{rows(ix)} rows</span></header>
              <div className="btp-leaves" role="img" aria-label={`${ix.leaves.length} leaf pages, ${density(ix)} percent full on average`}>
                {ix.leaves.map((l, i) => <i key={i} title={`${l.entries.length} of ${CAP} entries`}><b style={{ height: `${(100 * l.entries.length) / CAP}%` }} /></i>)}
              </div>
              <dl>
                <div><dt>Pages in use</dt><dd>{ix.leaves.length}</dd></div>
                <div><dt>Average fill</dt><dd className={density(ix) < 35 && s.week > 0 ? "bad" : ""}>{density(ix)}%</dd></div>
                <div><dt>Pages in the file</dt><dd>{ix.file}</dd></div>
                <div><dt>Written last week</dt><dd>{ix.touched}</dd></div>
                <div><dt>Split last week</dt><dd>{ix.splits}</dd></div>
              </dl>
            </section>
          );
        })}
      </div>

      {s.history.length > 1 && (
        <div className="btp-hist">
          <span className="label">Pages in use, week by week. Left bar rising, right bar random</span>
          <div className="btp-bars" role="img" aria-label={`From ${s.history[0].rising} to ${s.history[s.history.length - 1].rising} pages with rising keys, from ${s.history[0].random} to ${s.history[s.history.length - 1].random} with random keys`}>
            {s.history.map((h) => <span key={h.week}><i style={{ height: `${(100 * h.rising) / top}%` }} /><i className="x" style={{ height: `${(100 * h.random) / top}%` }} /></span>)}
          </div>
        </div>
      )}

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your purges left behind</span>
          <p>{line}</p>
          <p className="pg-takeaway">A page comes back when a new key lands in it or when it is empty. With rising keys only the second can happen, so delete whole ranges.</p>
        </div>
      )}
      <p className="pg-note">Each box is one leaf page, filled as far as it has entries. A page here has room for 10 entries. A real one has room for hundreds.</p>

      <PgSources links={[
        { title: "Jeremy Cole's page pictures of ordered and random inserts", href: "https://blog.jcole.us/2014/10/02/visualizing-the-impact-of-ordered-vs-random-index-insertion-in-innodb/" },
        { title: "Franck Pachot's article on block splits", href: "https://dev.to/franckpachot/b-tree-block-split-whats-the-impact-1i9c" },
      ]} />

      <style>{`
        .btp-knobs { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; }
        .btp-note { margin: 0; font-size: .92rem; }
        .btp-sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
        .btp-side { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 8px; align-content: start; min-width: 0; }
        .btp-side header { display: flex; justify-content: space-between; align-items: baseline; font-size: .84rem; }
        .btp-side h4 { margin: 0; }
        .btp-leaves { display: flex; flex-wrap: wrap; gap: 2px; align-content: flex-start; min-height: 40px; }
        .btp-leaves > i { width: 8px; height: 18px; border: 1px solid var(--line); background: var(--surface); display: flex; align-items: flex-end; }
        .btp-leaves b { display: block; width: 100%; background: var(--accent); transition: height .25s var(--ease); }
        .btp-side dl { margin: 0; display: grid; gap: 2px; font-size: .86rem; }
        .btp-side dl div { display: flex; justify-content: space-between; gap: 8px; }
        .btp-side dt { color: var(--ink-2); }
        .btp-side dd { margin: 0; font-family: var(--f-code); font-variant-numeric: tabular-nums; }
        .btp-side dd.bad { color: var(--pain); font-weight: 700; }
        .btp-hist { display: grid; gap: 4px; }
        .btp-bars { display: flex; gap: 3px; align-items: flex-end; height: 70px; border-bottom: 1px solid var(--line); }
        .btp-bars span { flex: 1 1 0; max-width: 22px; height: 100%; display: flex; align-items: flex-end; gap: 1px; }
        .btp-bars i { flex: 1; background: var(--accent); }
        .btp-bars i.x { background: var(--ink-2); opacity: .55; }
        @media (max-width: 480px) { .btp-knobs { grid-template-columns: minmax(0, 1fr); } }
        @media (prefers-reduced-motion: reduce) { .btp-leaves b { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
