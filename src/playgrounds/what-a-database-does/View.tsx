"use client";
import { PgChoice, PgFrame, PgButton, PgPredict, PgSources, useModel } from "../kit";
import {
  EXPERIMENTS, OUTCOME_LABEL, SIZES, fmtBytes, init, optionsFor, step, summary, tally,
  type Design, type Experiment, type Outcome, type Side, type Size, type State,
} from "./model";

const DESIGN: Record<Design, { title: string; sub: string; q: string }> = {
  file: { title: "JSON files", sub: "orders.json and stock.json: read whole, change in memory, write back whole", q: "What happens to the JSON files?" },
  db: { title: "Database", sub: "PostgreSQL: one transaction per order, WAL, row locks, an index", q: "What happens in the database?" },
};

const BAD: Outcome[] = ["lost", "unreadable", "stockOff", "readAll"];
const onOff = [{ value: "on" as const, label: "On" }, { value: "off" as const, label: "Off" }];

function Knobs({ st, design, dispatch }: { st: State; design: Design; dispatch: (a: Parameters<typeof step>[1]) => void }) {
  const s = st.settings;
  if (design === "file") {
    return (
      <div className="wdb-knob">
        <span className="pg-place">Careful writes</span>
        <PgChoice label="Careful writes: temp file, fsync, rename, fsync the directory" value={s.careful ? "on" : "off"} options={onOff}
          onChange={(v) => dispatch({ type: "careful", on: v === "on" })} />
        <span className="muted wdb-hint">temp file, fsync, rename, fsync dir</span>
      </div>
    );
  }
  return (
    <>
      <div className="wdb-knob">
        <span className="pg-place">WAL fsync</span>
        <PgChoice label="COMMIT waits for the WAL fsync (synchronous_commit)" value={s.walFsync ? "on" : "off"} options={onOff}
          onChange={(v) => dispatch({ type: "walFsync", on: v === "on" })} />
        <span className="muted wdb-hint">synchronous_commit</span>
      </div>
      <div className="wdb-knob">
        <span className="pg-place">Index</span>
        <PgChoice label="Index on orders (customer_id, created_at)" value={s.index ? "on" : "off"} options={onOff}
          onChange={(v) => dispatch({ type: "index", on: v === "on" })} />
        <span className="muted wdb-hint">orders (customer_id, created_at)</span>
      </div>
    </>
  );
}

function Result({ sd, exp, reduced }: { sd: Side; exp: Experiment; reduced: boolean }) {
  const bad = BAD.includes(sd.outcome);
  return (
    <div className="wdb-result">
      <ol className="wdb-steps">
        {sd.steps.map((x, i) => (
          <li key={i} className={"k-" + x.kind + (reduced ? "" : " fresh")} style={reduced ? undefined : { animationDelay: `${i * 90}ms` }}>
            {x.who && <b className="wdb-who">{x.who}</b>}<span>{x.text}</span>
          </li>
        ))}
      </ol>
      <div className={"wdb-disk" + (bad ? " bad" : " ok")}>
        <span className="label">{exp === "query" ? "Result" : "After the run"}</span>
        {sd.disk.map((d) => <code key={d}>{d}</code>)}
      </div>
      <dl className="pg-stats wdb-stats">
        {exp === "query"
          ? <div className={bad ? "bad" : ""}><dt>Bytes read</dt><dd>{fmtBytes(sd.bytesRead)}</dd></div>
          : <>
              <div><dt>Told &quot;saved&quot;</dt><dd>{sd.acked}</dd></div>
              <div className={sd.kept < sd.acked ? "bad" : ""}><dt>Still there</dt><dd>{sd.kept}</dd></div>
              <div className={sd.stockRight && sd.readable ? "" : "bad"}><dt>Consistent</dt><dd>{!sd.readable ? "unreadable" : sd.stockRight ? "yes" : "no"}</dd></div>
              <div><dt>Written</dt><dd>{fmtBytes(sd.bytesWritten)}</dd></div>
            </>}
      </dl>
    </div>
  );
}

export default function WhatADatabaseDoes() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const e = EXPERIMENTS.find((x) => x.value === st.exp)!;
  const r = st.current;
  const opts = optionsFor(st.exp).map((o) => ({ value: o, label: OUTCOME_LABEL[o] }));
  const t = tally(st.runs);
  const line = summary(st.runs);

  return (
    <PgFrame title="One order service, two ways to store it" onReset={() => dispatch({ type: "reset" })}>
      <div className="pg-req">
        <span className="label">1 · Pick what happens</span>
        <PgChoice<Experiment> label="Experiment" value={st.exp} onChange={(exp) => dispatch({ type: "exp", exp })}
          options={EXPERIMENTS.map((x) => ({ value: x.value, label: x.label }))} />
        <p className="pg-rule"><b>{e.what}</b></p>
        <div className="wdb-knob">
          <span className="pg-place">Store size</span>
          <PgChoice<`${Size}`> label="Orders already stored" value={`${st.settings.size}` as `${Size}`}
            onChange={(v) => dispatch({ type: "size", size: Number(v) as Size })}
            options={SIZES.map((n) => ({ value: `${n}` as `${Size}`, label: n.toLocaleString("en-US") }))} />
          <span className="muted wdb-hint">orders</span>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">2 · Predict for each design, then run it</span>
        <div className="pg-sides">
          {(["file", "db"] as Design[]).map((d) => (
            <section key={d} className="pg-side" aria-label={DESIGN[d].title}>
              <header><h4>{DESIGN[d].title}</h4>
                {r && <span className={"pg-status" + (BAD.includes(r[d].outcome) ? "" : " done")}>{OUTCOME_LABEL[r[d].outcome]}</span>}
              </header>
              <p className="muted">{DESIGN[d].sub}</p>
              <Knobs st={st} design={d} dispatch={dispatch} />
              <PgPredict<Outcome> question={DESIGN[d].q} options={opts} value={st.guess[d]}
                onChange={(o) => dispatch({ type: "guess", design: d, outcome: o })}
                revealed={!!r} answer={r ? r[d].outcome : "intact"} explain={r ? r[d].why : ""} />
              {r && <Result sd={r[d]} exp={r.exp} reduced={reduced} />}
            </section>
          ))}
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={!!r}>{r ? "Ran · change something to run again" : "Run it on both"}</PgButton>
        </div>
      </div>

      {t.runs > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs showed{t.guesses ? ` · predictions ${t.right} of ${t.guesses} right` : ""}</span>
          {line ? <p>{line}</p> : <p className="muted">Run one more experiment to see your totals.</p>}
          {line && (
            <p className="pg-takeaway">
              Everything the file lost, you would have to build back by hand: a log fsynced before the reply, two writes that commit as one, a lock so two writers wait instead of overwrite, and an index so a lookup reads a few pages. That collection is what a database is.
            </p>
          )}
        </div>
      )}

      <PgSources links={[
        { title: "Build Your Own Database, From Files To Databases", href: "https://build-your-own.org/database/01_files" },
        { title: "SQLite's Atomic Commit page", href: "https://www.sqlite.org/atomiccommit.html" },
        { title: "PostgreSQL's WAL introduction", href: "https://www.postgresql.org/docs/current/wal-intro.html" },
      ]} />

      <style>{`
        .wdb-knob { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
        .wdb-knob .pg-place { min-width: 7.5em; }
        .wdb-hint { font-family: var(--f-code); font-size: .66rem; }
        .wdb-result { display: grid; gap: 8px; }
        .wdb-steps { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 3px; counter-reset: wdb; }
        .wdb-steps li { display: flex; gap: 6px; align-items: baseline; border-left: 3px solid var(--line); background: var(--surface); padding: 3px 6px; font-family: var(--f-code); font-size: .7rem; overflow-wrap: anywhere; }
        .wdb-steps li span { min-width: 0; }
        .wdb-steps li.k-read { border-left-color: var(--ink-2); }
        .wdb-steps li.k-write, .wdb-steps li.k-lock { border-left-color: var(--accent); }
        .wdb-steps li.k-sync, .wdb-steps li.k-reply { border-left-color: var(--good); }
        .wdb-steps li.k-wait { border-left-color: var(--accent); border-left-style: dashed; color: var(--accent); }
        .wdb-steps li.k-crash { border-left-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .wdb-steps li.k-recover { border-left-color: var(--ink); }
        .wdb-steps li.fresh { animation: pg-hop .3s var(--ease) both; }
        .wdb-who { flex: none; min-width: 1.4em; text-align: center; border: 1px solid var(--line); background: var(--bg); }
        .wdb-disk { display: grid; gap: 3px; border: 1px solid var(--line); padding: 6px 8px; background: var(--bg); background-image: linear-gradient(var(--grid) 1px, transparent 1px); background-size: 100% 14px; }
        .wdb-disk.bad { border-color: var(--pain); }
        .wdb-disk.ok { border-color: var(--good); }
        .wdb-disk code { font-size: .7rem; overflow-wrap: anywhere; background: none; padding: 0; }
        .wdb-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        @media (prefers-reduced-motion: reduce) { .wdb-steps li.fresh { animation: none; } }
      `}</style>
    </PgFrame>
  );
}
