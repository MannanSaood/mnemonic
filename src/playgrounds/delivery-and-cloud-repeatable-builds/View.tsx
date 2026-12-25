"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { differing, init, step, total, type Pins } from "./model";

type Guess = "same" | "date" | "many";

export default function RepeatableBuildsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const b = s.built, diff = b ? differing(b) : [], pin = (value: Partial<Pins>) => dispatch({ type: "pin", value });
  const goals: [string, boolean][] = [
    ["Get the same hash on Monday and on Friday", s.seen.same],
    ["Replace the file behind money 2.3.1, and make the build notice", s.seen.stopped],
  ];
  return (
    <PgFrame title="Monday and Friday" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary onClick={() => dispatch({ type: "build" })}>Build on both days</PgButton>}>
      <PgPredict<Guess>
        question="You build commit 7c41e0 on Monday and the same commit again on Friday. Nobody has changed a line. What is different in the result?"
        options={[{ value: "same", label: "Nothing" }, { value: "date", label: "Only the build date" }, { value: "many", label: "Several things, and one changes the invoices" }]}
        value={guess} onChange={setGuess} revealed={s.tries > 0} answer="many"
        explain="The commit names its inputs only loosely. Four of them had moved on by Friday, and the new package rounds in another way."
      />
      <div className="drb-pins">
        <div><span className="label">Base image</span><PgChoice<Pins["base"]> label="Base image" value={s.pins.base} options={[{ value: "tag", label: "debian:stable" }, { value: "digest", label: "with digest" }]} onChange={(base) => pin({ base })} /></div>
        <div><span className="label">Package money</span><PgChoice<Pins["deps"]> label="Package money" value={s.pins.deps} options={[{ value: "range", label: "^2.3" }, { value: "exact", label: "2.3.1" }, { value: "hash", label: "2.3.1 + hash" }]} onChange={(deps) => pin({ deps })} /></div>
        <div><span className="label">Compiler</span><PgChoice<Pins["tool"]> label="Compiler" value={s.pins.tool} options={[{ value: "any", label: "what is installed" }, { value: "fixed", label: "1.25" }]} onChange={(tool) => pin({ tool })} /></div>
        <div><span className="label">Build date in the program</span><PgChoice<Pins["date"]> label="Build date" value={s.pins.date} options={[{ value: "clock", label: "clock" }, { value: "commit", label: "of the commit" }]} onChange={(date) => pin({ date })} /></div>
      </div>
      <label className="drb-swap"><input type="checkbox" checked={s.swapped} onChange={() => dispatch({ type: "swap" })} /> On Wednesday somebody replaces the file of money 2.3.1 on the package server and keeps the version number.</label>
      {b ? (
        <div className="pg-card" aria-live="polite">
          <span className="label">The two results</span>
          <div className="drb-wrap"><table className="drb-table">
            <thead><tr><th>Input</th><th>Monday</th><th>Friday</th></tr></thead>
            <tbody>
              {b.monday.parts.map((p, i) => {
                const f = b.friday.parts[i], d = p.value !== f.value;
                return <tr key={p.name} className={d ? "diff" : ""}><th>{p.name}<small>{f.why}</small></th><td>{p.value}</td><td>{f.value}</td></tr>;
              })}
              <tr className={total(b.monday) !== total(b.friday) ? "diff" : ""}><th>An invoice says</th><td>{total(b.monday)}</td><td>{total(b.friday)}</td></tr>
              <tr className={"hash" + (b.monday.hash === b.friday.hash ? "" : " diff")}><th>Hash</th><td><code>{b.monday.hash}</code></td><td>{b.friday.error ? b.friday.error : <code>{b.friday.hash}</code>}</td></tr>
            </tbody>
          </table></div>
        </div>
      ) : <p className="pg-empty">Press Build on both days. Then fix one input at a time and build again.</p>}
      <div className="pg-result" aria-live="polite">
        <span className="label">Your two builds</span>
        {b && <p>{b.friday.error ? <>Friday has <b>no result</b>, and that is the right answer. Somebody changed what you had checked.</> : diff.length ? <><b>{diff.length}</b> of 5 inputs differ: {diff.join(", ").toLowerCase()}.</> : <>Both builds give <b>{b.monday.hash}</b>. It took you {s.tries} {s.tries === 1 ? "try" : "tries"}.</>}</p>}
        <p className="pg-takeaway">{!b ? "A build has more inputs than the source."
          : b.friday.error ? "A version is a name, and names can be given to something else. The hash belongs to the content."
          : !diff.length ? "Every input is written down by its content, so the day no longer matters. You can fix an old version and know that only your fix is new."
          : diff.length === 1 && diff[0] === "Build date" ? "The program behaves the same now. The date alone still makes two hashes, so nobody can prove it by comparing."
          : s.swapped && s.pins.deps === "exact" ? "The version did not change, and the content did. An exact version alone does not notice this."
          : "Each row that differs is an input that you named and did not fix."}</p>
      </div>
      <div className="pg-req"><span className="label">Challenges</span><ul className="drb-goals">{goals.map(([t, ok]) => <li key={t} className={ok ? "ok" : ""}>{ok ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "the definition by Reproducible Builds", href: "https://reproducible-builds.org/docs/definition/" },
        { title: "diffoscope, which shows where two builds differ", href: "https://diffoscope.org/" },
      ]} />
      <style>{`
        .drb-pins { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); }
        .drb-pins > div { display: grid; gap: 4px; justify-items: start; }
        .drb-swap { display: flex; gap: 8px; align-items: baseline; font-size: .9rem; }
        .drb-wrap { overflow-x: auto; }
        .drb-table { border-collapse: collapse; width: 100%; font-size: .86rem; }
        .drb-table th, .drb-table td { border: 1px solid var(--line); padding: 5px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
        .drb-table small { display: block; font-weight: 400; color: var(--ink-2); }
        .drb-table tr.diff td { background: var(--pain-bg); color: var(--pain); }
        .drb-table tr.hash:not(.diff) td { background: var(--good-bg); color: var(--good); }
        .drb-goals { list-style: none; padding-left: 0 !important; }
        .drb-goals li.ok { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
