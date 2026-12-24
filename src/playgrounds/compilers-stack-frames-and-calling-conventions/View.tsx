"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BUILDS, GOALS, ORDER, PLACES, REGS, canForget, init, money, program, rightTotal, run, safePlaces, seenKey, step, type Build, type FnName, type Outcome, type Place } from "./model";

type Guess = "same" | "wrong" | "crash";
const PLACE: Record<Place, string> = { rcx: "rcx", "rcx-saved": "rcx, saved", rbx: "rbx", "rbx-saved": "rbx, saved" };
const BUILD: Record<Build, string> = { "1": "1: a shift", "2": "2: divisor in rcx", "3": "3: divisor in rbx" };
const FNS: { fn: FnName; who: string }[] = [
  { fn: "checkout", who: "checkout, compiled last year" },
  { fn: "total", who: "total, yours" },
  { fn: "tax", who: "tax, another team's" },
];
const short = (o?: Outcome) => !o ? "not run" : o.kind === "ok" ? `✓ ${money(o.amount!)}` : o.kind === "order" ? "✕ wrong order" : o.kind === "crash" ? "✕ crash" : `✕ ${money(o.amount!)}`;

export default function CallingConventionPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const code = program(st);
  const r = run(st);
  const now = st.at > 0 ? r.moments[st.at - 1] : null;
  const last = st.done ? r.outcome : null;
  const safe = safePlaces(st);
  const lost = st.seen[seenKey("rcx", "2")];

  return (
    <PgFrame title="Who keeps the subtotal?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="total keeps the subtotal in rcx while tax runs, and the charge is right. Then the tax team ships build 2. It returns the same tax, and total is not rebuilt. What is charged now?"
        options={[{ value: "same", label: "The same" }, { value: "wrong", label: "A wrong amount" }, { value: "crash", label: "It crashes" }]}
        value={guess} onChange={setGuess} revealed={!!lost} answer="wrong"
        explain="Build 2 puts its divisor in rcx, and the contract lets it. total then adds 4 instead of the subtotal. Nothing crashes and nothing is logged."
      />

      <div className="cscc-set">
        <span className="label">total keeps the subtotal in</span>
        <PgChoice<Place> label="Where total keeps the subtotal" value={st.place} options={PLACES.map((p) => ({ value: p, label: PLACE[p] }))} onChange={(place) => dispatch({ type: "place", place })} />
        <span className="label">Build of tax</span>
        <PgChoice<Build> label="Build of tax" value={st.build} options={BUILDS.map((b) => ({ value: b, label: BUILD[b] }))} onChange={(build) => dispatch({ type: "build", build })} />
        <span className="label">Subtotal</span>
        <PgChoice<string> label="Subtotal" value={String(st.subtotal)} options={[1000, 2400, 8000].map((v) => ({ value: String(v), label: money(v) }))} onChange={(v) => dispatch({ type: "subtotal", subtotal: Number(v) })} />
      </div>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={st.done}>Run it all</PgButton>
        <PgButton onClick={() => dispatch({ type: "step" })} disabled={st.done}>Next instruction</PgButton>
        <button className="pg-btn" aria-pressed={st.forgot} disabled={!canForget(st.place)} onClick={() => dispatch({ type: "forgot" })}>Forget the pop: {st.forgot ? "yes" : "no"}</button>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          {FNS.map(({ fn, who }) => (
            <div key={fn} className="cscc-fn">
              <span className="label">{who}</span>
              <div className="pgc">
                {code.map((i, n) => i.fn === fn && (
                  <div key={n} className={"pgc-line" + (now?.pc === n ? " cscc-now" : "")} aria-current={now?.pc === n ? "step" : undefined}><code>{i.text}</code></div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="pg-card">
          <span className="label">Registers</span>
          <dl className="cscc-regs">
            {REGS.map((x) => (
              <div key={x} className={(now?.changed === x ? "on" : "") + (x === "rbx" ? " kept" : "")}>
                <dt>{x}</dt><dd>{now?.regs[x] ?? "?"}</dd>
                <span>{x === "rbx" ? "must be put back" : "may be overwritten"}</span>
              </div>
            ))}
          </dl>
          <span className="label">Stack, newest on top</span>
          <div className="cscc-stack" role="group" aria-label="Stack">
            {(now?.stack ?? []).slice().reverse().map((s, i) => (
              <div key={`${s.label}-${i}`} className={s.owner}><b>{s.owner}</b><code>{s.label}{s.ret === undefined ? ` = ${s.value}` : ""}</code></div>
            ))}
            {!now?.stack.length && <p className="pg-empty">{now ? "Empty. Every call has cleaned up." : "Empty."}</p>}
          </div>
          <p className={"cscc-why" + (last && last.kind !== "ok" ? " bad" : "") + (reduced ? "" : " cscc-fade")} key={`${st.at}-${st.place}-${st.build}`} aria-live="polite">{now ? now.note : "Not started."}</p>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cscc-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {Object.keys(st.seen).length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs charged for order {ORDER}. Right is {money(rightTotal(st.subtotal))}</span>
          <div className="cscc-scroll">
            <table className="cscc-table">
              <thead><tr><th scope="col">Kept in</th>{BUILDS.map((b) => <th key={b} scope="col">Build {b}</th>)}</tr></thead>
              <tbody>{PLACES.map((p) => (
                <tr key={p}><th scope="row">{PLACE[p]}</th>{BUILDS.map((b) => { const o = st.seen[seenKey(p, b)]; return <td key={b} className={o ? (o.kind === "ok" ? "ok" : "bad") : ""}>{short(o)}</td>; })}</tr>
              ))}</tbody>
            </table>
          </div>
          <p className="pg-takeaway">
            {lost ? `With rcx, build 2 turned a charge of ${money(rightTotal(st.subtotal))} into ${money(lost.amount!)}, and nobody had touched total. ` : ""}
            {safe.length ? `Keeping it in ${safe.map((p) => PLACE[p]).join(" or ")} was right with every build. ` : "Run one place with all three builds to see whether it is safe. "}
            You cannot see what the other side does, so rely on the contract: save what you still need from the registers a callee may overwrite, and put back the ones it must keep.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Cornell CS 3410, Calling Conventions", href: "https://www.cs.cornell.edu/courses/cs3410/2025fa/notes/asm-call.html" },
        { title: "the System V x86-64 ABI", href: "https://gitlab.com/x86-psABIs/x86-64-ABI" },
      ]} />

      <style>{`
        .cscc-set { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 12px; align-items: center; justify-items: start; }
        .cscc-fn { display: grid; gap: 4px; }
        .cscc-now { background: var(--hl) !important; box-shadow: inset 3px 0 0 var(--accent); }
        .cscc-now code { color: var(--ink); }
        .cscc-regs { margin: 0; display: grid; gap: 2px; }
        .cscc-regs div { display: grid; grid-template-columns: 3em 4.5em minmax(0, 1fr); gap: 8px; align-items: baseline; border-left: 3px solid var(--line); background: var(--surface); padding: 3px 8px; }
        .cscc-regs div.kept { border-left-color: var(--accent); }
        .cscc-regs div.on { background: var(--hl); }
        .cscc-regs dt, .cscc-regs dd { margin: 0; font-family: var(--f-code); font-size: .76rem; }
        .cscc-regs dd { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
        .cscc-regs span { font-size: .76rem; color: var(--ink-2); }
        .cscc-stack { display: grid; gap: 3px; min-height: 104px; align-content: start; }
        .cscc-stack div { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 3px 8px; display: flex; gap: 8px; align-items: baseline; }
        .cscc-stack div.total { border-left-color: var(--accent); }
        .cscc-stack b { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); min-width: 4em; }
        .cscc-stack code { font-size: .72rem; }
        .cscc-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; min-height: 3.6em; }
        .cscc-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .cscc-fade { animation: cscc-in .25s var(--ease); }
        @keyframes cscc-in { from { opacity: .3; } }
        .cscc-goals { list-style: none !important; padding-left: 0 !important; }
        .cscc-goals li.done { color: var(--good); }
        .cscc-scroll { overflow-x: auto; width: 100%; }
        .cscc-table { border-collapse: collapse; font-size: .82rem; width: 100%; }
        .cscc-table th, .cscc-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; font-weight: 400; }
        .cscc-table td { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
        .cscc-table td.ok { color: var(--good); background: var(--good-bg); }
        .cscc-table td.bad { color: var(--pain); background: var(--pain-bg); }
        @media (max-width: 520px) { .cscc-set { grid-template-columns: minmax(0, 1fr); } }
        @media (prefers-reduced-motion: reduce) { .cscc-fade { animation: none; } }
      `}</style>
    </PgFrame>
  );
}
