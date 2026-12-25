"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CONNS, SUSPECT, found, init, named, resolve, revealed, step, type Delay, type Guess, type Record_ } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "all", label: "None, /proc knows them all" },
  { value: "short", label: "Those of commands that ran only briefly" },
  { value: "host", label: "Those of the node itself" },
];

export default function WhosePodPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, n = named(s), hit = found(s);
  return (
    <PgFrame title="Whose connection is it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">An eBPF program on a node sees six connections. <b>One goes to the unknown address 203.0.113.7.</b> The kernel knows no pods, so the agent has to find the name.</p>

      <PgPredict<Guess>
        question="The kernel records the process number. A tenth of a second later the agent looks it up in /proc. Which events stay without a name?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="short"
        explain="The entry in /proc goes away with the process. A command that ran for 20 ms is long gone after 100."
      />

      <div className="pg-card">
        <span className="label">1 · How it is done</span>
        <div className="pek-rows">
          <span>The kernel records</span>
          <PgChoice<Record_> label="The kernel records" value={s.record} onChange={(x) => dispatch({ type: "set", value: { record: x } })}
            options={[{ value: "pid", label: "Process number" }, { value: "cgroup", label: "Cgroup number" }]} />
          <span>The agent looks after</span>
          <PgChoice label="The agent looks after" value={String(s.delay)} onChange={(x) => dispatch({ type: "set", value: { delay: Number(x) as Delay } })}
            options={[{ value: "100", label: "100 ms" }, { value: "10000", label: "10 seconds" }]} />
          {s.record === "cgroup" && <>
            <span>Cgroups that are gone</span>
            <PgChoice label="Cgroups that are gone" value={s.remember ? "y" : "n"} onChange={(x) => dispatch({ type: "set", value: { remember: x === "y" } })}
              options={[{ value: "n", label: "Forget" }, { value: "y", label: "Remember for 10 minutes" }]} />
          </>}
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "look" })} disabled={st.looked}>Look up the names</PgButton></div>
      </div>

      <div className="pg-card">
        <span className="label">2 · What the agent prints</span>
        <ul className="pek-list">
          {CONNS.map((c) => {
            const r = resolve(c, s);
            return (
              <li key={c.id} className={(st.looked ? (r.ok ? "ok" : "bad") : "") + (c.id === SUSPECT ? " suspect" : "")}>
                <code>{c.proc}</code><span className="pek-to">{c.to}</span>
                <b>{st.looked ? r.name : "?"}</b>
                {st.looked && <small>{r.why}</small>}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your agent</span>
        <p>{!st.looked ? "Press Look up the names." : `${n} of ${CONNS.length} connections have a name. The strange one ${hit ? "came from the pod nightly-export." : "is still without a name."}`}</p>
        <p className="pg-takeaway">Record in the kernel what will still mean something later. A process number is soon worthless. A cgroup number lasts as long as the container, and longer if the agent remembers it.</p>
      </div>

      <PgSources links={[
        { title: "eBPF Docs, bpf_get_current_cgroup_id", href: "https://docs.ebpf.io/linux/helper-function/bpf_get_current_cgroup_id/" },
        { title: "Inspektor Gadget", href: "https://inspektor-gadget.io/docs/latest/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pek-rows { display: grid; grid-template-columns: 11em minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; font-size: .9rem; }
.pek-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.pek-list li { display: grid; grid-template-columns: 4.2em 9.5em minmax(0, 1fr); gap: 2px 8px; align-items: baseline; border: 1px solid var(--line); border-left-width: 4px; background: var(--surface); padding: 4px 8px; font-size: .86rem; }
.pek-list li code { background: none; padding: 0; }
.pek-list li b { overflow-wrap: anywhere; }
.pek-list li small { grid-column: 3; color: var(--ink-2); font-size: .76rem; }
.pek-list li.suspect .pek-to { color: var(--accent); font-weight: 600; }
.pek-list li.ok { border-left-color: var(--good); }
.pek-list li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.pek-to { font-family: var(--f-code); font-size: .74rem; }
@media (max-width: 520px) {
  .pek-rows { grid-template-columns: 1fr; gap: 3px; } .pek-rows > .pg-choice { margin-bottom: 6px; }
  .pek-list li { grid-template-columns: 4.2em minmax(0, 1fr); } .pek-list li b, .pek-list li small { grid-column: 1 / -1; }
}
`;
