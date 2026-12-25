"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, DESIGNS, DESIGN_NAMES, GROW_AT, OLD, REQUESTS,
  init, lockCount, revealed, simulate, startFrame, step, verdict, type Call, type Design, type Frame, type Guess, type State,
} from "./model";

const CSS = `
.chm-locks { display: grid; gap: 3px; }
.chm-lock { display: grid; grid-template-columns: 52px 84px minmax(0, 1fr); gap: 6px; align-items: center; font-family: var(--f-code); font-size: .72rem; min-height: 24px; }
.chm-lock > b { padding: 2px 4px; border: 1px solid var(--line); background: var(--surface); text-align: center; font-weight: 400; }
.chm-lock > b.on { border-color: var(--accent); background: var(--hl); }
.chm-lock > b.grow { border-color: var(--pain); background: var(--pain-bg); }
.chm-line, .chm-cell { display: flex; flex-wrap: wrap; gap: 3px; min-height: 20px; align-items: center; min-width: 0; }
.chm-line span { border: 1px dashed var(--pain); padding: 0 4px; }
.chm-table { display: grid; gap: 3px; }
.chm-row { display: grid; grid-template-columns: 30px minmax(0, 1fr) 14px minmax(0, 1fr) minmax(0, 1fr); gap: 4px; align-items: stretch; font-family: var(--f-code); font-size: .7rem; }
.chm-row.head { color: var(--ink-2); font-size: .6rem; text-transform: uppercase; }
.chm-cell { border: 1px solid var(--line); background: var(--surface); padding: 2px 4px; }
.chm-cell.gone { border-style: dashed; background: transparent; color: var(--ink-2); }
.chm-cell.off { opacity: .4; }
.chm-cell span { padding: 0 3px; background: var(--surface-2); }
.chm-cell span.bad { background: var(--pain); color: var(--bg); }
.chm-tag { align-self: center; color: var(--ink-2); }
.chm-scrub { display: grid; gap: 4px; font-size: .92rem; }
.chm-scrub input { width: 100%; accent-color: var(--accent); min-height: 28px; }
.chm-ev { margin: 0; min-height: 2.8em; font-size: .95rem; }
.chm-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.chm-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.chm-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.chm-tab th, .chm-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.chm-tab th:first-child, .chm-tab td:first-child { text-align: left; }
.chm-tab th { font-family: var(--f-code); font-size: .58rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.chm-tab .bad { color: var(--pain); font-weight: 700; }
.chm-tab .good { color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "none", label: "None" },
  { value: "wait", label: "A long wait while the table grows" },
  { value: "both", label: "That wait, and a double charge" },
];
const CALLS: { value: Call; label: string }[] = [
  { value: "two", label: "look up, then put" },
  { value: "claim", label: "put if absent" },
];
const START = startFrame();

function Locks({ st, f }: { st: State; f: Frame }) {
  const n = lockCount(st.design);
  return (
    <div className="chm-locks">
      <span className="label">Who holds each lock, and who waits</span>
      {Array.from({ length: n }, (_, l) => {
        const h = st.at ? f.held[l] : null, line = st.at ? f.lines[l] : [];
        return (
          <div key={l} className="chm-lock">
            <span>lock {l}</span>
            <b className={h === "grow" ? "grow" : h !== null ? "on" : ""}>{h === "grow" ? "growing" : h !== null ? `pay ${REQUESTS[h].key}` : "free"}</b>
            <div className="chm-line">{line.map((id) => <span key={id}>{REQUESTS[id].key}</span>)}</div>
          </div>
        );
      })}
    </div>
  );
}

function Table({ st, f, doubles }: { st: State; f: Frame; doubles: number[] }) {
  const n = lockCount(st.design);
  const cell = (keys: number[]) => keys.map((k) => <span key={k} className={doubles.includes(k) ? "bad" : ""}>{k}</span>);
  return (
    <div className="chm-table">
      <div className="chm-row head"><span>lock</span><span>8 buckets</span><span /><span>16 buckets</span><span /></div>
      {Array.from({ length: OLD }, (_, b) => {
        const moved = f.moved[b], sign = moved && st.design === "sign" && f.growing;
        return (
          <div key={b} className="chm-row">
            <span className="chm-tag">L{b % n}</span>
            <div className={"chm-cell" + (moved ? " gone" : "")}>{moved && f.old[b].length === 0 ? (sign ? "sign →" : "empty") : cell(f.old[b])}</div>
            <span className="chm-tag" aria-hidden="true">{moved ? "→" : ""}</span>
            <div className={"chm-cell" + (moved ? "" : " off")}>{cell(f.next[b])}</div>
            <div className={"chm-cell" + (moved ? "" : " off")}>{cell(f.next[b + OLD])}</div>
          </div>
        );
      })}
    </div>
  );
}

function Tried({ st }: { st: State }) {
  return (
    <table className="chm-tab">
      <thead><tr><th scope="col">Same traffic</th><th scope="col">Longest wait</th><th scope="col">Charged twice</th></tr></thead>
      <tbody>
        {st.tried.map((t) => {
          const r = simulate(t.design, t.call);
          return (
            <tr key={t.design + t.call}>
              <td>{DESIGN_NAMES[t.design]}, {t.call === "two" ? "look up then put" : "put if absent"}</td>
              <td className={r.longest <= 3 ? "good" : "bad"}>{r.longest}</td>
              <td className={r.doubles.length ? "bad" : "good"}>{r.doubles.length}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  const best = st.tried.find((t) => t.design === "sign" && t.call === "claim");
  const one = st.tried.find((t) => t.design === "one"), all = st.tried.find((t) => t.design === "all");
  if (!best || !one || !all) return null;
  const w = (t: typeof one) => simulate(t.design, t.call).longest;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        One lock made somebody wait {w(one)} steps. Four locks brought that to {w(all)}, and growing one bucket at a time brought it to {w(best)}. The double charge of payment 29 went away only when the lookup and the put became one call.
      </p>
      <p className="pg-takeaway">Different keys need different locks. A growing table needs a way to grow in small pieces. And a decision needs one call, because a safe map protects each call and not the gap between two.</p>
    </div>
  );
}

export default function ConcurrentHashMaps() {
  const { state: st, dispatch } = useModel(step, init);
  const run = simulate(st.design, st.call);
  const f = st.at ? run.frames[st.at - 1] : START;
  const over = st.at === run.end;
  const so = st.at ? run.frames.slice(0, st.at).flatMap((x) => x.events.filter((e) => e.endsWith("again.")).map((e) => Number(e.split(" ")[1]))) : [];
  const v = verdict(st);
  return (
    <PgFrame title="Growing while people pay" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A table remembers which payments were made. Two requests arrive in each step. Some are new payments and some are retries, which must not be charged again. At step {GROW_AT + 1} the table is full and has to double.{" "}
        <b>Play the run, then find a table where nobody waits long and nobody pays twice.</b>
      </p>
      <PgPredict<Guess>
        question="Replace the one lock by four, one for each quarter of the buckets. Growing takes all four. Which problems are left?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="Four locks let different payments pass each other, until the table grows and takes them all. And payment 29 came twice at once. Both looked, both found nothing, and both paid."
      />
      <PgChoice<Design> label="How the table is locked" value={st.design} options={DESIGNS.map((d) => ({ value: d, label: DESIGN_NAMES[d] }))} onChange={(design) => dispatch({ type: "design", design })} />
      <PgChoice<Call> label="How the service calls it" value={st.call} options={CALLS} onChange={(call) => dispatch({ type: "call", call })} />
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "end" })} disabled={over}>Play to the end</PgButton>
        <PgButton onClick={() => dispatch({ type: "next" })} disabled={over}>Next step</PgButton>
      </div>
      <label className="chm-scrub"><span>Step {st.at} of {run.end}</span>
        <input type="range" min={0} max={run.end} value={st.at} aria-valuetext={`step ${st.at} of ${run.end}`} onChange={(e) => dispatch({ type: "seek", at: Number(e.target.value) })} /></label>
      <p className="chm-ev" role="status">{st.at === 0 ? "Nothing has happened yet." : f.events.length ? f.events.join(" ") : "No new payment in this step."}</p>
      <div className="pg-sides">
        <Locks st={st} f={f} />
        <Table st={st} f={f} doubles={so} />
      </div>
      {over && <p className={"chm-note" + (v.good ? "" : " bad")}>{v.text}</p>}
      {st.tried.length > 0 && <Tried st={st} />}
      <Result st={st} />
      <p className="pg-note">A model. One call holds a lock for one step, and moving one bucket takes one step. A payment&apos;s number is its hash here. Real tables have far more buckets, so a growth under all locks takes far longer than one call.</p>
      <PgSources links={[
        { title: "Sam Rose's article on hashing", href: "https://samwho.dev/hashing/" },
        { title: "a comparison of concurrent hash map designs", href: "https://bluuewhale.github.io/posts/concurrent-hashmap-designs" },
      ]} />
    </PgFrame>
  );
}
