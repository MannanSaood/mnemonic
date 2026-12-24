"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { CPUS, CPU_MAX, HOST_GB, MEM_MAX, NAME, PARENT, SLICES, THREADS, WEIGHTS, cpus, init, kids, memOf, run, step, type Guess, type Leaf, type Limits, type NodeId, type Resource } from "./model";

export default function CgroupsPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const r = run(st);
  const cpu = st.resource === "cpu";
  const L = r.leaf.ledger;

  const pick = (id: string, label: string, value: number, options: readonly number[], show: (n: number) => string, onChange: (n: number) => void) => (
    <label className="lcg-pick" htmlFor={id}>
      <code>{label}</code>
      <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((o) => <option key={o} value={o}>{show(o)}</option>)}
      </select>
    </label>
  );
  const set = (node: NodeId, key: keyof Limits) => (value: number) => dispatch({ type: "set", node, key, value });
  const limits = (n: NodeId) => cpu
    ? <>
        {pick(`w-${n}`, "cpu.weight", st.nodes[n].weight, WEIGHTS, String, set(n, "weight"))}
        {pick(`c-${n}`, "cpu.max", st.nodes[n].cpuMax, CPU_MAX, (x) => (x ? cpus(x) : "max"), set(n, "cpuMax"))}
      </>
    : pick(`m-${n}`, "memory.max", st.nodes[n].memMax, MEM_MAX, (x) => (x ? `${x} GB` : "max"), set(n, "memMax"));

  const leaf = (l: Leaf) => {
    const x = r.leaf[l], capped = x.by !== null;
    return (
      <div key={l} className={"lcg-node leaf" + (cpu && st.ran && capped ? " stopped" : "")}>
        <b>{NAME[l]}</b>
        <div className="lcg-picks">
          {cpu
            ? pick(`t-${l}`, "busy threads", st.threads[l], THREADS, String, (value) => dispatch({ type: "threads", leaf: l, value }))
            : <PgButton onClick={() => dispatch({ type: "alloc", leaf: l })}>allocate 1 GB</PgButton>}
          {limits(l)}
        </div>
        {cpu ? st.ran && x.want > 0 && (
          <>
            <div className="lcg-bar" role="img" aria-label={`Runs for the first ${Math.round(x.stopAt)} ms of each 100 ms`}><i style={{ width: `${x.stopAt}%` }} /></div>
            <p className="lcg-out">wants {cpus(x.want)}, gets <b>{cpus(x.got)}</b>{capped ? <> · stopped after {Math.round(x.stopAt)} ms by <b>{x.by === l ? "its own limit" : NAME[x.by!]}</b></> : x.short ? " · shares the CPUs by weight" : ""}</p>
            {capped && <p className="lcg-out muted">cpu.stat: {x.by === l ? "nr_throttled grows" : "nr_throttled stays 0"} · cpu.stat.local: throttled_usec grows</p>}
          </>
        ) : (
          <>
            <div className="lcg-bar" role="img" aria-label={`${st.mem[l]} GB used`}><i style={{ width: `${(100 * st.mem[l]) / HOST_GB}%` }} /></div>
            <p className="lcg-out">memory.current <b>{st.mem[l]} GB</b>{st.kill?.victim === l && st.mem[l] === 0 ? " · killed" : ""}</p>
          </>
        )}
      </div>
    );
  };

  return (
    <PgFrame title="One tree of limits" onReset={() => dispatch({ type: "reset" })}
      toolbar={<PgChoice<Resource> label="Resource" value={st.resource} onChange={(value) => dispatch({ type: "resource", value })} options={[{ value: "cpu", label: "CPU" }, { value: "memory", label: "Memory" }]} />}>
      <PgPredict<Guess>
        question="An 8 CPU host. ledger has cpu.weight 300, export has 100, and each keeps 4 threads busy. Nothing else runs. How much does export get?"
        options={[{ value: "one", label: "1 CPU" }, { value: "two", label: "2 CPUs" }, { value: "four", label: "4 CPUs" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.ran}
        answer="four"
        explain="Eight threads fit on eight CPUs, so nobody waits and there is nothing to divide. A weight is used only when more threads want to run than there are CPUs."
      />
      {!st.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run it</PgButton></div>}

      <div className="lcg-tree">
        <div className="lcg-node">
          <b>{NAME.root}</b>
          <p className="lcg-out">{cpu ? `${CPUS} CPUs${st.ran ? ` · ${cpus(Math.max(0, r.idle))} idle` : ""}` : `${HOST_GB} GB · ${memOf(st, "root")} GB used`}</p>
        </div>
        {SLICES.map((x) => (
          <div key={x} className="lcg-branch">
            <div className={"lcg-node" + (cpu && st.ran && kids(x).some((l) => r.leaf[l].by === x) ? " limit" : "")}>
              <b>{NAME[x]}</b>
              <div className="lcg-picks">{limits(x)}</div>
              <p className="lcg-out">{cpu ? (st.ran ? `all together: ${cpus(kids(x).reduce((n, l) => n + r.leaf[l].got, 0))}` : "") : `memory.current ${memOf(st, x)} GB, the sum of everything below`}</p>
            </div>
            <div className="lcg-kids">{kids(x).map(leaf)}</div>
          </div>
        ))}
      </div>

      {!cpu && <PgLog entries={st.events} reduced={reduced} empty="Give payments.slice a memory.max of 4 GB, then let export and ledger allocate." />}

      {(cpu ? st.ran : st.kill !== null) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your tree did</span>
          <p className="pg-takeaway">
            {!cpu && st.kill
              ? `${NAME[st.kill.asked]} allocated, the limit was at ${NAME[st.kill.at]}, and ${NAME[st.kill.victim]} died. A charge counts at every level, so the lowest limit on the way up decides.`
              : L.by && L.by !== "ledger"
                ? `ledger.service wanted ${cpus(L.want)} and got ${cpus(L.got)}, with ${cpus(Math.max(0, r.idle))} idle on the host. ${st.nodes.ledger.cpuMax ? "Its own limit was not the one it hit" : "Its own cpu.max says max"}. The limit on ${NAME[PARENT.ledger]} stopped it. Check every level.`
                : r.contended
                  ? `${shares(r.leaf.ledger.got, r.leaf.export.got, r.leaf.index.got)} The slices were weighed against each other first, then the services inside each one.`
                  : `ledger.service wanted ${cpus(L.want)} and got ${cpus(L.got)}. Nobody had to wait for a CPU, so no weight was used. ${L.by ? "Its own limit was the only thing that stopped it." : "Set a limit on payments.slice, or give index 8 threads."}`}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Kernel docs: Control Group v2", href: "https://docs.kernel.org/admin-guide/cgroup-v2.html" },
        { title: "man7: systemd.resource-control(5)", href: "https://man7.org/linux/man-pages/man5/systemd.resource-control.5.html" },
      ]} />

      <style>{`
        .lcg-tree { display: grid; gap: 10px; }
        .lcg-branch { display: grid; gap: 8px; margin-left: 10px; padding-left: 10px; border-left: 2px solid var(--line); }
        .lcg-kids { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 8px; margin-left: 10px; padding-left: 10px; border-left: 2px solid var(--line); }
        .lcg-node { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
        .lcg-node > b { font-family: var(--f-code); font-size: .82rem; }
        .lcg-node.limit { border-color: var(--pain); }
        .lcg-node.stopped { background: var(--pain-bg); }
        .lcg-picks { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: end; }
        .lcg-pick { display: grid; gap: 2px; }
        .lcg-pick code { background: none; padding: 0; font-size: .68rem; color: var(--ink-2); }
        .lcg-pick select { font: inherit; font-size: .84rem; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 3px 5px; border-radius: 0; }
        .lcg-bar { height: 10px; border: 1px solid var(--line); background: var(--surface); }
        .lcg-bar i { display: block; height: 100%; background: var(--accent); transition: width .3s var(--ease); }
        .lcg-out { margin: 0; font-size: .84rem; }
        @media (max-width: 520px) { .lcg-branch, .lcg-kids { margin-left: 2px; padding-left: 6px; } }
        @media (prefers-reduced-motion: reduce) { .lcg-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}

const shares = (a: number, b: number, c: number) => `More threads than CPUs, so the weights decided: ledger ${cpus(a)}, export ${cpus(b)}, index ${cpus(c)}.`;
