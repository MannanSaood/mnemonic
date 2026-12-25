"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FUNCS, GOALS, hex, init, step, type At, type Bind, type Version } from "./model";

type Guess = "start" | "call" | "never";
const PLACES: { id: At; name: string; sub: string }[] = [
  { id: "program", name: "program", sub: "shared code" }, { id: "stub", name: "stub", sub: "shared code" },
  { id: "resolver", name: "resolver", sub: "in ld.so" }, { id: "function", name: "function", sub: "in a library" },
];

export default function DynamicLinkingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const t = st.trip, busy = !!t && !t.done, on = st.status === "running";

  return (
    <PgFrame title="When is a name looked up?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Version 2.0 of the library has no round_up any more, and the program still calls it now and then. Names are looked up at the first call. When does the program fail?"
        options={[{ value: "start", label: "When it starts" }, { value: "call", label: "At the first call to round_up" }, { value: "never", label: "It returns 0" }]}
        value={guess} onChange={setGuess} revealed={st.goals.late} answer="call"
        explain="Nobody looks for round_up before it is called. Until then the program runs, and a health check that does not call it stays green."
      />

      <div className="dynlink-set">
        <PgChoice<Bind> label="Names are looked up" value={st.bind} onChange={(bind) => dispatch({ type: "set", config: { bind } })} options={[{ value: "lazy", label: "at the first call" }, { value: "now", label: "at start, then lock" }]} />
        <PgChoice<Version> label="Installed library" value={st.version} onChange={(version) => dispatch({ type: "set", config: { version } })} options={[{ value: "1.4", label: "libpay 1.4" }, { value: "2.0", label: "libpay 2.0, no round_up" }]} />
        <PgChoice<"no" | "yes"> label="Tracing library in front" value={st.trace ? "yes" : "no"} onChange={(v) => dispatch({ type: "set", config: { trace: v === "yes" } })} options={[{ value: "no", label: "none" }, { value: "yes", label: "LD_PRELOAD libtrace.so" }]} />
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>{st.status === "stopped" ? "Start the program" : "Start again"}</PgButton></div>
      <p className={"dynlink-msg" + (st.status === "refused" || st.status === "crashed" ? " bad" : "")} aria-live="polite">{st.message}</p>

      <div className="pg-card">
        <span className="label">Table of this process {st.locked ? "(read-only)" : "(writable)"}</span>
        <div className="dynlink-rows">
          {FUNCS.map((f, i) => {
            const s = st.slots[f];
            return (
              <div key={f} className={(t?.func === f ? "now " : "") + (s.lib ? "full" : "")}>
                <span>slot {i}</span><b>{f}</b><code>{hex(s.addr)}</code><em>{s.lib ?? "back to the stub"}</em>
                <button onClick={() => dispatch({ type: "call", func: f })} disabled={!on || busy}>call</button>
              </div>
            );
          })}
        </div>
        <div className="dynlink-path" aria-label="Where the call is now">{PLACES.map((p) => <span key={p.id} className={t?.at === p.id ? "at" : ""}><b>{p.name}</b><small>{p.sub}</small></span>)}</div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "next" })} disabled={!on || !busy}>Next step</PgButton></div>
        {t && <ol className="dynlink-steps" aria-live="polite">{t.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>}
      </div>

      <dl className="pg-stats">
        <div><dt>Names looked up</dt><dd>{st.lookups}</dd></div>
        <div><dt>Calls made</dt><dd>{st.calls}</dd></div>
        <div><dt>Bytes of code changed</dt><dd>0</dd></div>
      </dl>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="dynlink-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {(st.firstSteps !== null || st.laterSteps !== null || st.goals.early) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            {st.firstSteps !== null ? `A call that had to look its name up took ${st.firstSteps} steps. ` : ""}
            {st.laterSteps !== null ? `A call with a filled slot took ${st.laterSteps}. ` : ""}
            {st.goals.late && st.goals.early ? "The missing function ended the program at its first call, and with lookups at start the program refused to run. " : ""}
            All the changes were made in the table, so other processes can use the same code.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Eli Bendersky, PIC in shared libraries", href: "https://eli.thegreenplace.net/2011/11/03/position-independent-code-pic-in-shared-libraries/" },
        { title: "MaskRay, All about the procedure linkage table", href: "https://maskray.me/blog/2021-09-19-all-about-procedure-linkage-table" },
      ]} />

      <style>{`
        .dynlink-set { display: grid; gap: 8px; }
        .dynlink-msg { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; overflow-wrap: anywhere; }
        .dynlink-msg.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .dynlink-rows { display: grid; gap: 4px; }
        .dynlink-rows div { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: center; border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .84rem; }
        .dynlink-rows div.full { border-left-color: var(--good); }
        .dynlink-rows div.now { border-color: var(--accent); }
        .dynlink-rows span { color: var(--ink-2); font-size: .76rem; }
        .dynlink-rows b { font-family: var(--f-code); font-weight: 500; }
        .dynlink-rows code { background: none; padding: 0; font-size: .78rem; }
        .dynlink-rows em { font-style: normal; color: var(--ink-2); font-size: .78rem; }
        .dynlink-rows button { margin-left: auto; min-width: 58px; min-height: 30px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font-family: var(--f-code); font-size: .78rem; cursor: pointer; }
        .dynlink-rows button:hover:not(:disabled) { border-color: var(--accent); }
        .dynlink-rows button:disabled { opacity: .5; cursor: default; }
        .dynlink-path { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 6px; margin: 10px 0; }
        .dynlink-path span { border: 1px dashed var(--line); padding: 5px 8px; text-align: center; }
        .dynlink-path span.at { border: 1px solid var(--accent); background: var(--surface-2); }
        .dynlink-path b { display: block; font-size: .84rem; }
        .dynlink-path small { color: var(--ink-2); font-size: .72rem; }
        .dynlink-steps { margin: 8px 0 0; padding-left: 1.5em !important; font-size: .88rem; overflow-wrap: anywhere; }
        .dynlink-steps li { margin: 2px 0; }
        .dynlink-goals { list-style: none !important; padding-left: 0 !important; }
        .dynlink-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
