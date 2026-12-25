"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CORES, FETCH_NS, OWN_NS, PLACES, PLACE_NAMES, SHOW_NS, WORK,
  init, isRun, revealed, run, same, simulate, slotCount, step, verdict, type Cores, type Guess, type Place, type Run, type State, type Work,
} from "./model";

const CSS = `
.ccc-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.ccc-row > div { display: grid; gap: 4px; justify-items: start; }
.ccc-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; min-width: 0; }
.ccc-chart svg { display: block; width: 100%; height: auto; }
.ccc-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.ccc-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--line); }
.ccc-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.ccc-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ccc-bars { display: grid; gap: 5px; }
.ccc-bar { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) 62px; gap: 8px; align-items: center; font-size: .82rem; }
.ccc-bar > span:nth-child(2) { height: 14px; background: var(--surface-2); }
.ccc-bar i { display: block; height: 100%; min-width: 2px; background: var(--accent); transition: width .25s var(--ease); }
.ccc-bar.slow i { background: var(--pain); }
.ccc-bar > span:last-child { font-family: var(--f-code); font-size: .74rem; text-align: right; }
.ccc-total { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); }
.ccc-total div { background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; font-size: .78rem; }
.ccc-total b { font-family: var(--f-code); font-size: .95rem; }
.ccc-total .mid { background: var(--hl); }
@media (prefers-reduced-motion: reduce) { .ccc-bar i { transition: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "300", label: "About 300 million" }, { value: "40", label: "Still about 40 million" }, { value: "20", label: "About 20 million" },
];
const WORK_NAMES: Record<Work, string> = { 20: "20 ns", 200: "200 ns", 2000: "2 µs" };
const num = (n: number) => n.toLocaleString("en-US");
const rate = (v: number) => `${v < 10 ? v.toFixed(1) : num(Math.round(v))} M/s`;

function Timeline({ r, st }: { r: Run; st: State }) {
  const rows = Math.min(8, st.cores), W = 600, H = 16;
  const fill = { work: "var(--surface-2)", wait: "var(--pain)", add: "var(--accent)" } as const;
  return (
    <div className="ccc-chart">
      <span className="label">The first {SHOW_NS} ns{st.cores > rows ? `, 8 of ${st.cores} cores` : ""}</span>
      <svg viewBox={`0 0 ${W} ${rows * H}`} role="img" aria-label={`Timeline of ${rows} cores: working, waiting for the counter's cache line, adding`}>
        {r.spans.filter((s) => s.core < rows).map((s, i) => (
          <rect key={i} x={(s.from / SHOW_NS) * W} y={s.core * H + 2} width={((s.to - s.from) / SHOW_NS) * W} height={H - 4} fill={fill[s.kind]} opacity={s.kind === "wait" ? 0.45 : 1} />
        ))}
      </svg>
      <div className="ccc-key">
        <span><i style={{ background: "var(--surface-2)" }} />answering lookups</span>
        <span><i style={{ background: "var(--pain)", opacity: 0.45 }} />waiting for the line</span>
        <span><i style={{ background: "var(--accent)" }} />fetching it and adding</span>
      </div>
    </div>
  );
}

function Tried({ st }: { st: State }) {
  const list = st.tried.map((t) => ({ t, r: run(t), alone: simulate(1, t.work, "one").rate }));
  const max = Math.max(...list.map((x) => x.r.rate));
  return (
    <div className="ccc-bars">
      <span className="label">Your runs, lookups counted per second</span>
      {list.map(({ t, r, alone }) => (
        <div key={`${t.cores}/${t.work}/${t.place}`} className={"ccc-bar" + (t.cores > 1 && r.rate < alone ? " slow" : "")}>
          <span>{same(t, st) ? <b>{t.cores} {t.cores === 1 ? "core" : "cores"}, {PLACE_NAMES[t.place]}, {WORK_NAMES[t.work]}</b> : <>{t.cores} {t.cores === 1 ? "core" : "cores"}, {PLACE_NAMES[t.place]}, {WORK_NAMES[t.work]}</>}</span>
          <span><i style={{ width: `${(r.rate / max) * 100}%` }} /></span>
          <span>{rate(r.rate)}</span>
        </div>
      ))}
    </div>
  );
}

function Total({ st, r }: { st: State; r: Run }) {
  const n = slotCount(st.place, st.cores), t = r.total, late = t.ready - t.reported;
  return (
    <div className="pg-card" aria-live="polite">
      <span className="label">The total, asked for halfway through the run</span>
      <div className="ccc-total">
        <div><span>true when you asked</span><b>{num(t.asked)}</b></div>
        <div className="mid"><span>the answer you got</span><b>{num(t.reported)}</b></div>
        <div><span>true when it arrived</span><b>{num(t.ready)}</b></div>
      </div>
      <p className="muted">
        {n === 1 ? "One counter, one read. The answer was exact at the moment of the read."
          : `The reader visited ${n} slots, one after the other, in ${num(Math.round(t.ns))} ns. The cores kept counting, so the answer ${late > 0 ? `is ${num(late)} behind by the time it arrives` : "happens to be up to date here"}. It always lies between the two true values.`}
      </p>
    </div>
  );
}

function Result({ st }: { st: State }) {
  const has = (place: Place, min: number) => [...st.tried].reverse().find((t) => t.place === place && t.cores >= min && t.work === 20);
  const one = has("one", 2), own = has("core", 2);
  if (!one || !own) return null;
  const a = run(one).rate, b = run(own).rate, alone = simulate(1, 20, "one").rate;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        One core alone counted {rate(alone)}. With one shared counter, {one.cores} cores together counted {rate(a)}. With a slot per core, {own.cores} cores counted {rate(b)}.
        {st.asked && st.place !== "one" && <> The total you asked for came back {num(run(st).total.ready - run(st).total.reported)} counts late.</>}
      </p>
      <p className="pg-takeaway">A counter that every core adds to is one cache line that goes from core to core. Give each core its own slot, add the slots up when somebody asks, and accept that the total is a little out of date.</p>
    </div>
  );
}

export default function ContentionAndCounters() {
  const { state: st, dispatch } = useModel(step, init);
  const done = isRun(st), r = run(st), v = verdict(st);
  return (
    <PgFrame title="Count every lookup" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A price cache answers lookups on many cores and adds 1 to a hit counter for each. A lookup takes 20 ns.{" "}
        <b>Run it on one core, then on eight. Then find a counter that keeps up with 32.</b>
      </p>
      <PgPredict<Guess>
        question="One core counts 40 million lookups a second. How many do 8 cores count together, with one shared counter?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain={`Only one core at a time can add. Each has to fetch the line from the last one first, which takes ${FETCH_NS} ns in this model. That is longer than the lookup, so eight cores do half the work of one.`}
      />
      <div className="ccc-row">
        <div><span className="label">Cores</span>
          <PgChoice<string> label="Cores" value={String(st.cores)} options={CORES.map((c) => ({ value: String(c), label: String(c) }))} onChange={(c) => dispatch({ type: "cores", cores: Number(c) as Cores })} /></div>
        <div><span className="label">Where the count is kept</span>
          <PgChoice<Place> label="Where the count is kept" value={st.place} options={PLACES.map((p) => ({ value: p, label: PLACE_NAMES[p] }))} onChange={(place) => dispatch({ type: "place", place })} /></div>
        <div><span className="label">Work between two counts</span>
          <PgChoice<string> label="Work between two counts" value={String(st.work)} options={WORK.map((w) => ({ value: String(w), label: WORK_NAMES[w] }))} onChange={(w) => dispatch({ type: "work", work: Number(w) as Work })} /></div>
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={done}>Run</PgButton>
        <PgButton onClick={() => dispatch({ type: "ask" })} disabled={!done || st.asked}>Ask for the total</PgButton>
      </div>
      {done && <Timeline r={r} st={st} />}
      {done && <p className={"ccc-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      {done && st.asked && <Total st={st} r={r} />}
      {st.tried.length > 0 && <Tried st={st} />}
      <Result st={st} />
      <p className="pg-note">
        A model. An add costs {OWN_NS} ns on a line that the core has and {FETCH_NS} ns on a line that another core had last. These are round figures. Real ones depend on the processor and on how far apart the cores are.
      </p>
      <PgSources links={[
        { title: "Travis Downs' concurrency cost hierarchy", href: "https://travisdowns.github.io/blog/2020/07/06/concurrency-costs.html" },
      ]} />
    </PgFrame>
  );
}
