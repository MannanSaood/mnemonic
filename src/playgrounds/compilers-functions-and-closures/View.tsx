"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, JOBS, SCRIPT, init, keyOf, run, step, type Held, type Keep, type Loop, type Moment } from "./model";

type Guess = "each" | "last" | "none";
const KEEP: Record<Keep, string> = { slot: "Its place on the stack", value: "A copy of its value", variable: "The variable" };
const LOOP: Record<Loop, string> = { one: "One for the whole loop", each: "A new one each turn" };

const held = (h: Held, m: Moment) => (h.kind === "slot" ? `stack ${h.at}` : h.kind === "value" ? String(h.value) : `cell ${"abcd"[h.id]}${m.cells[h.id].closed ? "" : " (open)"}`);

export default function ClosurePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const moments = run(st);
  const now = st.at > 0 ? moments[st.at - 1] : null;
  const tried = Object.entries(st.tried);
  const mine = st.tried[keyOf(st)];
  const jobs = mine?.sends.map((s) => s.job ?? "nothing").join(", ");
  const counts = mine?.sends.map((s) => s.count).join(", ");
  // the cells a running callback is using
  const using = now?.reads !== undefined ? now.closures[now.reads] : null;
  const usesCell = (id: number) => !!using && [using.i, using.sent].some((h) => h.kind === "cell" && h.id === id);
  const usesSlot = (at: number) => !!using && [using.i, using.sent].some((h) => h.kind === "slot" && h.at === at);

  return (
    <PgFrame title="A callback, a minute later" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question={`Three callbacks are made in a loop, with i = 0, 1 and 2. They run a minute later, and each resends jobs[i] from ${JOBS.join(", ")}. The callbacks keep the variable i, and the loop has only one. What is resent?`}
        options={[{ value: "each", label: "All three" }, { value: "last", label: "inv-103, three times" }, { value: "none", label: "Nothing" }]}
        value={guess} onChange={setGuess} revealed={st.goals.none} answer="none"
        explain="The loop stops when i reaches 3, so 3 is the last value the variable gets. All three callbacks look at that one variable, and jobs[3] does not exist."
      />

      <div className="cfc-pick">
        <div><span className="label">A callback keeps</span>
          <PgChoice<Keep> label="What a callback keeps" value={st.keep} options={(["variable", "value", "slot"] as Keep[]).map((k) => ({ value: k, label: KEEP[k] }))} onChange={(keep) => dispatch({ type: "keep", keep })} /></div>
        <div><span className="label">The loop variable i</span>
          <PgChoice<Loop> label="The loop variable" value={st.loop} options={(["one", "each"] as Loop[]).map((k) => ({ value: k, label: LOOP[k] }))} onChange={(loop) => dispatch({ type: "loop", loop })} /></div>
      </div>

      <div className="pg-card">
        <span className="label">The script</span>
        <div className="pgc">
          {SCRIPT.map((l, i) => (
            <div key={i} className={"pgc-line" + (now?.line === l.key ? " cfc-now" : "")} aria-current={now?.line === l.key ? "step" : undefined}><code style={{ paddingLeft: l.indent * 14 }}>{l.text}</code></div>
          ))}
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={st.finished}>Run it all</PgButton>
          <PgButton onClick={() => dispatch({ type: "step" })} disabled={st.finished}>Next step</PgButton>
        </div>
        <p className="cfc-why" aria-live="polite">{now ? now.note : "Run the script, or go step by step and watch where i and sent live."}</p>
      </div>

      <div className="cfc-mem">
        <div className="pg-card">
          <span className="label">Stack</span>
          {(now?.stack ?? []).map((s, i) => (
            <div key={i} className={"cfc-box" + (usesSlot(i) ? " on bad" : "") + (s.owner === "exportReport" ? " other" : "")}><small>{i}</small><code>{s.name} = {s.value}</code><small>{s.owner}</small></div>
          ))}
          {!now?.stack.length && <p className="pg-empty">Empty.</p>}
        </div>
        <div className="pg-card">
          <span className="label">Heap: captured variables</span>
          {(now?.cells ?? []).map((c) => (
            <div key={c.id} className={"cfc-box" + (usesCell(c.id) ? " on" : "") + (c.closed ? "" : " open")}><small>{"abcd"[c.id]}</small><code>{c.closed ? `${c.name} = ${c.value}` : `${c.name}: see stack ${c.slot}`}</code><small>{c.closed ? "closed" : "open"}</small></div>
          ))}
          {!now?.cells.length && <p className="pg-empty">{st.keep === "variable" ? "None yet." : "None. Callbacks do not keep variables."}</p>}
        </div>
        <div className="pg-card">
          <span className="label">Callbacks</span>
          {(now?.closures ?? []).map((c) => {
            const sent = now!.sends[c.id];
            return (
              <div key={c.id} className={"cfc-box" + (now!.reads === c.id ? " on" : "")}>
                <small>{c.id + 1}</small><code>i: {held(c.i, now!)}<br />sent: {held(c.sent, now!)}</code>
                <small className={sent ? (sent.job === JOBS[c.id] && sent.count === c.id + 1 ? "good" : "bad") : ""}>{sent ? `${sent.job ?? "nothing"}, count ${sent.count}` : "waiting"}</small>
              </div>
            );
          })}
          {!now?.closures.length && <p className="pg-empty">None yet.</p>}
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cfc-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {tried.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your callbacks did</span>
          {mine && <p>Callbacks that keep {KEEP[st.keep].toLowerCase()}, with {LOOP[st.loop].toLowerCase()}, resent <b>{jobs}</b> and counted <b>{counts}</b>{mine.damaged ? ", and they changed exportReport's rows on the way" : ""}.</p>}
          {tried.length > 1 && (
            <div className="cfc-scroll"><table>
              <thead><tr><th>Keeps</th><th>Loop variable</th><th>Resent</th><th>Counted</th></tr></thead>
              <tbody>{tried.map(([k, o]) => { const [keep, loop] = k.split("/") as [Keep, Loop]; return (
                <tr key={k}><td>{KEEP[keep]}</td><td>{LOOP[loop]}</td><td className={o.rightJobs ? "good" : "bad"}>{o.sends.map((s) => s.job ?? "nothing").join(", ")}</td><td className={o.rightCount ? "good" : "bad"}>{o.sends.map((s) => s.count).join(", ")}</td></tr>
              ); })}</tbody>
            </table></div>
          )}
          <p className="pg-takeaway">A closure that keeps variables needs them to outlive the call, so they move to the heap. What a callback from a loop sees then depends on how many variables the loop had.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Crafting Interpreters, Closures", href: "https://craftinginterpreters.com/closures.html" },
        { title: "Python Tutor", href: "https://pythontutor.com/" },
        { title: "Fixing For Loops in Go 1.22", href: "https://go.dev/blog/loopvar-preview" },
      ]} />

      <style>{`
        .cfc-pick { display: flex; flex-wrap: wrap; gap: 12px 20px; }
        .cfc-pick > div { display: grid; gap: 4px; justify-items: start; }
        .cfc-now { background: var(--hl) !important; box-shadow: inset 3px 0 0 var(--accent); }
        .cfc-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; min-height: 2.8em; }
        .cfc-mem { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
        .cfc-box { display: grid; grid-template-columns: 1.2em minmax(0, 1fr) auto; gap: 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; transition: background-color .15s, border-color .15s; }
        .cfc-box code { background: none; padding: 0; font-size: .74rem; }
        .cfc-box small { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
        .cfc-box.open { border-style: dashed; }
        .cfc-box.other { background: var(--surface-2); }
        .cfc-box.on { border-color: var(--accent); background: var(--hl); }
        .cfc-box.on.bad { border-color: var(--pain); background: var(--pain-bg); }
        .pg .cfc-box small.good, .cfc-scroll td.good { color: var(--good); }
        .pg .cfc-box small.bad, .cfc-scroll td.bad { color: var(--pain); }
        .cfc-scroll { overflow-x: auto; max-width: 100%; }
        .cfc-scroll table { font-size: .82rem; }
        .cfc-goals { list-style: none !important; padding-left: 0 !important; }
        .cfc-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .cfc-box { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
