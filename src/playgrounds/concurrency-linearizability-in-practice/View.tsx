"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CLIENTS, DESIGNS, check, init, pairs, revealed, solved, staleRead, step, triedPairs, type Design, type Guess, type State, type Trace } from "./model";

const CSS = `
.clp-code { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
.clp-op { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 4px; align-content: start; min-width: 0; }
.clp-line { display: grid; grid-template-columns: 1.2em minmax(0, 1fr); gap: 6px; width: 100%; text-align: left; border: 1px solid var(--line); background: var(--bg); padding: 5px 8px; font-size: .86rem; }
.clp-line[aria-checked="true"] { border-color: var(--accent); background: var(--accent); color: var(--accent-ink); }
.clp-say { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.clp-say.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.clp-steps { width: 100%; border-collapse: collapse; font-size: .8rem; table-layout: fixed; }
.clp-steps th, .clp-steps td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.clp-steps th { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.clp-steps td.in { background: var(--surface); }
.clp-steps td.point { box-shadow: inset 3px 0 0 var(--accent); font-weight: 600; }
.clp-steps td.wrong { background: var(--pain-bg); }
.clp-tab { display: flex; flex-wrap: wrap; gap: 4px; }
.clp-tab span { border: 1px solid var(--line); background: var(--surface); padding: 2px 7px; font-size: .78rem; }
.clp-tab span.ok { background: var(--good-bg); border-color: var(--good); }
.clp-tab span.no { background: var(--pain-bg); }
`;
const GUESSES: { value: Guess; label: string }[] = [{ value: "one", label: "Yes, exactly one" }, { value: "many", label: "Yes, several" }, { value: "none", label: "No, none" }];

function Lines({ st, op, onMark }: { st: State; op: "put" | "get"; onMark: (line: number) => void }) {
  const lines = DESIGNS[st.design][op];
  return (
    <div className="clp-op" role="radiogroup" aria-label={`The line where ${op} takes effect`}>
      <span className="label">{op}, takes effect at</span>
      {lines.map((text, i) => <button key={i} className="clp-line" role="radio" aria-checked={st[op] === i} onClick={() => onMark(i)}><span>{i + 1}</span><span>{text}</span></button>)}
    </div>
  );
}

function Schedule({ t, st }: { t: Trace; st: State }) {
  const put = t.calls[0].at[st.put!]!;
  const point = (who: number, i: number) => i === (who === 0 ? put : t.calls[who].at[st.get!] ?? t.calls[who].to);
  const wrong = (who: number) => who > 0 && ((t.calls[who].at[st.get!] ?? t.calls[who].to) > put ? "new" : "old") !== t.calls[who].result;
  return (
    <table className="clp-steps">
      <thead><tr>{CLIENTS.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
      <tbody>
        {t.steps.map((s, i) => (
          <tr key={i}>{CLIENTS.map((c, who) => {
            const call = t.calls[who], inside = i >= call.from && i <= call.to;
            return <td key={c} className={(inside ? "in" : "") + (point(who, i) ? " point" : "") + (wrong(who) && i === call.to ? " wrong" : "")}>{s.who === who ? s.text : ""}{who > 0 && i === call.to && <><br />returns the {call.result} price</>}</td>;
          })}</tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  if (!solved(st) && !revealed(st)) return null;
  const v = triedPairs(st, "version"), c = triedPairs(st, "cache"), total = check("version", { put: 1, get: 0 }).total;
  const best = c.length ? Math.min(...c.map((t) => check("cache", t).bad)) : 0;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {solved(st) && <>You found the pair for the store with versions after {v.length} {v.length === 1 ? "try" : "tries"}. It explains all {total} schedules. </>}
        {c.length > 0 && <>For the store with a cache you tried {c.length} of {pairs("cache").length} pairs. The best one failed in {best} of {check("cache", c[0]).total} schedules.</>}
      </p>
      <p className="pg-takeaway">Point at the one step where each operation takes effect. If one pair of steps explains every schedule, no reader sees the past. If none does, there is a stale read to find.</p>
      {!solved(st) ? <p className="muted">Next: find the pair for the store with versions.</p> : !revealed(st) && <p className="muted">Next: look for a pair in the store with a cache. Give it at least three tries.</p>}
    </div>
  );
}

export default function LinearizabilityInPractice() {
  const { state: st, dispatch } = useModel(step, init);
  const ready = st.put !== null && st.get !== null;
  const r = st.checked && ready ? check(st.design, { put: st.put!, get: st.get! }) : null;
  const stale = r?.example ? staleRead(r.example) : null;
  return (
    <PgFrame title="Where does it take effect?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">A shop changes a price while two pages read it. <b>Mark one line in put and one in get at which you think it takes effect.</b> The checker plays every order of steps. A read must return the new price exactly when its line comes after the line of put.</p>
      <PgPredict<Guess>
        question="In the store with a cache, a write deletes the cached copy after it has saved the price. Is there a pair of lines that explains every schedule?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)} answer={ANSWER}
        explain="A reader can load the old price, get held up, and put it into the cache after the delete. Whoever reads next gets the old price, although the change was confirmed. No choice of lines explains that."
      />
      <div><span className="label">The store</span><br />
        <PgChoice<Design> label="The store" value={st.design} onChange={(design) => dispatch({ type: "design", design })} options={(["version", "cache"] as const).map((d) => ({ value: d, label: DESIGNS[d].name }))} /></div>
      <div className="clp-code">
        <Lines st={st} op="put" onMark={(line) => dispatch({ type: "mark", op: "put", line })} />
        <Lines st={st} op="get" onMark={(line) => dispatch({ type: "mark", op: "get", line })} />
      </div>
      <div className="pg-actions"><PgButton primary disabled={!ready || st.checked} onClick={() => dispatch({ type: "check" })}>Try every schedule</PgButton></div>
      {r && <p className={"clp-say" + (r.bad ? " bad" : "")} role="status">
        {r.bad === 0 ? `All ${r.total} schedules fit. These two lines are the points at which put and get take effect.`
          : stale ? `${r.bad} of ${r.total} schedules do not fit. In this one, ${CLIENTS[stale.who]} starts after the shop is done and still gets the old price.`
          : `${r.bad} of ${r.total} schedules do not fit. In this one, a read returns something else than your lines say.`}
      </p>}
      {r?.example && <Schedule t={r.example} st={st} />}
      {triedPairs(st, st.design).length > 0 && (
        <div className="clp-tab" aria-label="Pairs you have tried">
          {triedPairs(st, st.design).map((t) => { const bad = check(t.design, t).bad; return <span key={`${t.put}${t.get}`} className={bad ? "no" : "ok"}>put {t.put + 1}, get {t.get + 1}: {bad ? `${bad} fail` : "fits"}</span>; })}
        </div>
      )}
      <Result st={st} />
      <p className="pg-note">Time runs from top to bottom. The marked cells are your lines. A read that finds the price in the cache ends early, and then its last line counts.</p>
      <PgSources links={[
        { title: "Testing distributed systems for linearizability", href: "https://anishathalye.com/testing-distributed-systems-for-linearizability/" },
        { title: "Jepsen on consistency models", href: "https://jepsen.io/consistency" },
      ]} />
    </PgFrame>
  );
}
