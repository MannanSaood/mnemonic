"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FRAMES, PAGES, PER_PAGE, WANTED, done, init, num, pageOf, price, read, step, summary, time, type Action, type Prediction, type State, type Store } from "./model";

export default function WhatAreYouCountingPlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const r = read(st.served), text = summary(st), served = new Set(st.served), rows = new Set(st.served.map((i) => WANTED[i]));
  const a = price("arrival", st.store), b = price("sorted", st.store), top = Math.max(a.ns, b.ns);
  return (
    <PgFrame title="What are you counting?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A million customer numbers must be looked up in a table on an SSD. Program A looks them up as they come. Program B first sorts the million numbers and then does the same lookups. Which one finishes first?"
        options={[{ value: "arrival", label: "A, it does less work" }, { value: "same", label: "About the same" }, { value: "sort", label: "B, by a wide margin" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.priced}
        answer="sort"
        explain="B takes about 20 million extra steps and saves 900,000 reads from the SSD. One read costs as much as thousands of steps."
      />
      <div className="pg-card">
        <span className="label">Sixteen lookups · click them in the order you want to serve them</span>
        <div className="alcm-wanted">
          {WANTED.map((row, i) => <button key={row} className="pg-btn" disabled={served.has(i)} aria-label={`Look up row ${row}, on page ${pageOf(row) + 1}`} onClick={() => dispatch({ type: "serve", i })}>{row}</button>)}
        </div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "arrival" })}>Serve as they came</PgButton>
          <PgButton onClick={() => dispatch({ type: "sorted" })}>Sort, then serve</PgButton>
          <PgButton onClick={() => dispatch({ type: "clear" })}>Start over</PgButton>
        </div>
        <span className="label">The table · one read brings a whole page of {PER_PAGE} rows</span>
        <div className="alcm-pages">
          {Array.from({ length: PAGES }, (_, p) => (
            <div key={p} className={r.frames.includes(p) ? "in" : ""} role="img" aria-label={`Page ${p + 1}, rows ${p * PER_PAGE} to ${p * PER_PAGE + PER_PAGE - 1}${r.frames.includes(p) ? ", in memory" : ""}`}>
              <b>{p * PER_PAGE}–{p * PER_PAGE + PER_PAGE - 1}</b>
              <span>{Array.from({ length: PER_PAGE }, (_, k) => { const row = p * PER_PAGE + k; return <i key={k} className={rows.has(row) ? "used" : WANTED.includes(row) ? "want" : ""} />; })}</span>
            </div>
          ))}
        </div>
        <p className="pg-note">Memory holds the {FRAMES} pages used last (dark frame). A lookup on another page is one more read.</p>
        <dl className="pg-stats alcm-stats">
          <div><dt>Lookups done</dt><dd>{st.served.length} of {WANTED.length}</dd></div>
          <div className={r.reads > 8 ? "bad" : ""}><dt>Page reads</dt><dd>{r.reads}</dd></div>
        </dl>
      </div>
      {done(st) && (
        <div className="pg-card">
          <span className="label">The same for a million lookups. Where is the table?</span>
          <PgChoice<Store> label="Storage" value={st.priced ? st.store : ("" as Store)} options={[{ value: "memory", label: "memory" }, { value: "ssd", label: "SSD" }, { value: "network", label: "another server" }]} onChange={(store) => dispatch({ type: "store", store })} />
          {st.priced && ([["As they came", a], ["Sorted first", b]] as const).map(([name, p]) => (
            <div key={name} className="alcm-bar">
              <span>{name}</span><span className="track"><i style={{ width: `${Math.max(1, (100 * p.ns) / top)}%` }} className={p.ns < top ? "good" : ""} /></span><b>{time(p.ns)}</b>
              <small>{num(p.compares)} comparisons, {num(p.reads)} reads</small>
            </div>
          ))}
          <p className="pg-note">Round prices for this exercise: a comparison 10 ns, a read 100 ns from memory, 0.1 ms from an SSD, 1 ms from another server. 100 rows per page, one read at a time.</p>
        </div>
      )}
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your bill</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "the latency numbers collected by Jonas Bonér", href: "https://gist.github.com/jboner/2841832" },
        { title: "Latency numbers every web developer should know", href: "https://vercel.com/blog/latency-numbers-every-web-developer-should-know" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.alcm-wanted { display: grid; grid-template-columns: repeat(auto-fit, minmax(38px, 1fr)); gap: 4px; } .alcm-wanted button { padding: 5px 2px; font-family: var(--f-code); font-size: .8rem; }
.alcm-pages { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.alcm-pages > div { border: 2px solid var(--line); background: var(--surface); padding: 4px; display: grid; gap: 4px; } .alcm-pages > .in { border-color: var(--ink); background: var(--hl); }
.alcm-pages b { font-family: var(--f-code); font-size: .68rem; } .alcm-pages span { display: grid; grid-template-columns: repeat(8, 1fr); gap: 1px; }
.alcm-pages i { height: 12px; background: var(--surface-2); } .alcm-pages .want { background: var(--accent); opacity: .5; } .alcm-pages .used { background: var(--good); }
.alcm-stats { grid-template-columns: 1fr 1fr; }
.alcm-bar { display: grid; grid-template-columns: 6.5em minmax(0, 1fr) 4.6em; gap: 2px 8px; align-items: center; font-size: .88rem; } .alcm-bar small { grid-column: 1 / -1; color: var(--ink-2); }
.alcm-bar .track { height: 16px; background: var(--surface); border: 1px solid var(--line); } .alcm-bar i { display: block; height: 100%; background: var(--pain); } .alcm-bar .good { background: var(--good); } .alcm-bar b { text-align: right; }
`;
