"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FAULTS, RATES, SIZES, chanceBad, init, step, suspects, type Mode } from "./model";

type Guess = "less" | "same" | "more";
const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
const pick = (xs: readonly number[], unit = "") => xs.map((v) => ({ value: String(v), label: `${v}${unit}` }));

export default function SmallBatchesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const last = s.runs.find((r) => r.size === s.size), h = s.hunt;
  const small = s.runs[0], large = s.runs[s.runs.length - 1], two = s.runs.length > 1;
  return (
    <PgFrame title="One quarter, your release size" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary onClick={() => dispatch({ type: "run" })}>Run the quarter</PgButton>}>
      <PgPredict<Guess>
        question="After an outage, a team that shipped 10 changes at a time decides to be careful and ships 40 at a time. What share of its releases goes wrong now?"
        options={[{ value: "less", label: "A smaller share" }, { value: "same", label: "About the same" }, { value: "more", label: "A larger share" }]}
        value={guess} onChange={setGuess} revealed={two} answer="more"
        explain={<>With {s.fault} faults in 100 changes, a release of 10 has a {pct(chanceBad(10, s.fault))} chance of containing one, and a release of 40 has {pct(chanceBad(40, s.fault))}. Waiting does not remove a fault. It collects them.</>}
      />
      <div className="dsb-set">
        <div><span className="label">Changes in a release</span><PgChoice label="Changes in a release" value={String(s.size)} options={pick(SIZES)} onChange={(v) => dispatch({ type: "set", key: "size", value: Number(v) })} /></div>
        <div><span className="label">Changes finished a week</span><PgChoice label="Changes finished a week" value={String(s.perWeek)} options={pick(RATES)} onChange={(v) => dispatch({ type: "set", key: "perWeek", value: Number(v) })} /></div>
        <div><span className="label">Changes with a fault</span><PgChoice label="Changes with a fault" value={String(s.fault)} options={pick(FAULTS, "%")} onChange={(v) => dispatch({ type: "set", key: "fault", value: Number(v) })} /></div>
        <div><span className="label">Work for one release</span><PgChoice<Mode> label="Work for one release" value={s.mode} options={[{ value: "auto", label: "15 min, scripted" }, { value: "manual", label: "4 h, by hand" }]} onChange={(v) => dispatch({ type: "mode", value: v })} /></div>
      </div>
      <div className="pg-card" aria-live="polite">
        <span className="label">12 weeks, one block for each release</span>
        {last ? (
          <>
            <div className="dsb-strip" role="img" aria-label={`${last.releases.length} releases, ${last.badReleases} rolled back`}>
              {last.releases.map((r, i) => <i key={i} className={r.bad ? "bad" : ""} style={{ flexGrow: r.size }} />)}
            </div>
            <p className="pg-note">{last.releases.length} releases, {last.badReleases} rolled back ({pct(last.badReleases / last.releases.length)}). Faulty changes in the quarter: {last.badChanges}.</p>
          </>
        ) : <p className="pg-empty">Press Run the quarter, then choose another size and run it again.</p>}
      </div>
      {s.runs.length > 0 && (
        <div className="dsb-wrap"><table className="dsb-table">
          <thead><tr><th>Size</th><th>Rolled back</th><th>Search</th><th>Good work held back</th><th>Wait for release</th><th>Release work</th></tr></thead>
          <tbody>{s.runs.map((r) => (
            <tr key={r.size} className={r.size === s.size ? "on" : ""}><th>{r.size}</th><td>{pct(r.badReleases / r.releases.length)}</td><td>{num(r.searchHours)} h</td><td>{r.heldBack} changes</td><td>{num(r.waitDays)} days</td><td>{num(r.releaseHours)} h</td></tr>
          ))}</tbody>
        </table></div>
      )}
      <div className="pg-card">
        <span className="label">Find the guilty change yourself</span>
        <p className="pg-note">A release of {s.size} was rolled back. Each try takes 30 minutes. Try one change, or test half of the suspects at once.</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "hunt" })}>{h ? "New bad release" : "Break a release"}</PgButton>
          <PgButton disabled={!h || h.found} onClick={() => dispatch({ type: "half" })}>Test half</PgButton>
        </div>
        {h && (
          <>
            <div className="dsb-hunt">
              {Array.from({ length: h.n }, (_, i) => {
                const gone = h.cleared.includes(i), hit = h.found && i === h.guilty;
                return <button key={i} className={"dsb-ch" + (gone ? " gone" : "") + (hit ? " hit" : "")} disabled={h.found || gone} aria-label={`Change ${i + 1}${hit ? ", guilty" : gone ? ", cleared" : ""}`} onClick={() => dispatch({ type: "try", index: i })}>{i + 1}</button>;
              })}
            </div>
            <p className="pg-note" aria-live="polite">{h.found
              ? h.n === 1 ? "Nothing to search. The release was one change, so the rollback already names it." : `Change ${h.guilty + 1} it was. ${h.minutes} minutes, and ${h.n - 1} good changes waited with it.`
              : `${suspects(h).length} suspects left, ${h.minutes} minutes gone.`}</p>
          </>
        )}
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your quarter</span>
        {two ? (
          <>
            <p>The same {small.badChanges} faulty changes went out both times. In releases of <b>{large.size}</b> they cost <b>{num(large.searchHours)} hours</b> of searching and held back <b>{large.heldBack}</b> good changes. In releases of <b>{small.size}</b> it was <b>{num(small.searchHours)} hours</b> and <b>{small.heldBack}</b>.</p>
            <p className="pg-takeaway">{s.mode === "manual"
              ? `Releasing by hand took ${num(small.releaseHours)} hours at size ${small.size} and ${num(large.releaseHours)} at size ${large.size}. That is what pushes teams to large releases. Make the release itself cheap first.`
              : "Release size does not change how many faults you make. It changes how long you look for them and how much good work waits."}</p>
          </>
        ) : <p className="pg-takeaway">Run two different sizes to compare them.</p>}
      </div>
      <PgSources links={[
        { title: "DORA on working in small batches", href: "https://dora.dev/capabilities/working-in-small-batches/" },
        { title: "Continuous Delivery by Martin Fowler", href: "https://martinfowler.com/bliki/ContinuousDelivery.html" },
      ]} />
      <style>{`
        .dsb-set { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); }
        .dsb-set > div { display: grid; gap: 4px; justify-items: start; }
        .dsb-strip { display: flex; gap: 1px; height: 34px; width: 100%; }
        .dsb-strip i { flex: 1 1 0; min-width: 0; background: var(--good); }
        .dsb-strip i.bad { background: var(--pain); }
        .dsb-wrap { overflow-x: auto; }
        .dsb-table { border-collapse: collapse; width: 100%; font-size: .84rem; }
        .dsb-table th, .dsb-table td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; font-variant-numeric: tabular-nums; }
        .dsb-table tr.on { background: var(--hl); }
        .dsb-hunt { display: flex; flex-wrap: wrap; gap: 4px; }
        .dsb-ch { width: 38px; height: 32px; border: 1px solid var(--accent); background: var(--surface); font-family: var(--f-code); font-size: .8rem; }
        .dsb-ch.gone { border-color: var(--line); color: var(--ink-2); opacity: .5; }
        .dsb-ch.hit { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
      `}</style>
    </PgFrame>
  );
}
