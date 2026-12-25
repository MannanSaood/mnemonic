"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BEST, copy, COUNTS, init, SPEED, step, UPLINKS, uplinkOf, type Copy, type State } from "./model";

const secs = (n: number) => `${Math.round(n)} s`;
const gbit = (n: number) => `${Math.round(n)} Gbit/s`;

export default function FabricPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const now = copy(st.ports, st.header, st.work);
  const n = st.ports.length;
  const at = COUNTS.indexOf(n);

  return (
    <PgFrame title="Four paths, one hash" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A host copies 400 GB to another rack over one connection. The switch above it has four uplinks of 10 Gbit/s each, all idle. How fast is the copy?"
        options={[{ value: "forty", label: "40 Gbit/s, over all four" }, { value: "ten", label: "10 Gbit/s, over one of them" }, { value: "share", label: "It starts at 10 and moves to more" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="ten"
        explain="The switch computes a hash of the addresses and ports, and the hash picks the uplink. All packets of a connection have the same ones, so they all take the same uplink. That keeps them in order."
      />

      <div className="pg-card">
        <span className="label">The copy: {n} connection{n === 1 ? "" : "s"}</span>
        <div className="pg-actions" role="group" aria-label="Number of connections">
          <PgButton primary disabled={at === COUNTS.length - 1} onClick={() => dispatch({ type: "count", value: COUNTS[at + 1] })}>Twice as many connections</PgButton>
          <PgButton disabled={at === 0} onClick={() => dispatch({ type: "count", value: COUNTS[at - 1] })}>Half as many</PgButton>
        </div>
        {n > 1 && (
          <PgChoice label="How the work is divided" value={st.work} onChange={(value) => dispatch({ type: "work", value })}
            options={[{ value: "parts", label: "An equal part for each" }, { value: "chunks", label: "Each takes the next chunk" }]} />
        )}
        <span className="label">What the switch can read</span>
        <PgChoice label="What the switch can read" value={st.header} onChange={(value) => dispatch({ type: "header", value })}
          options={[{ value: "plain", label: "Addresses and ports" }, { value: "vxlan", label: "A VXLAN packet" }, { value: "hidden", label: "A tunnel, two addresses only" }]} />
      </div>

      <div className="pg-card">
        <span className="label">Uplinks of the leaf switch</span>
        {now.links.map((list, u) => (
          <div key={u} className="ndc-link">
            <b>uplink {u + 1}</b>
            <div className="ndc-flows">
              {list.map((i) => (
                <button key={i} onClick={() => dispatch({ type: "redial", index: i })}
                  aria-label={`Connection from port ${st.ports[i]} on uplink ${u + 1}. Connect again with another port.`}>:{st.ports[i]}</button>
              ))}
              {list.length === 0 && <span>idle</span>}
            </div>
            <div className="ndc-bar"><i style={{ width: `${(now.busy[u] / now.seconds) * 100}%` }} /></div>
            <span className="ndc-sec">{now.busy[u] ? `busy ${secs(now.busy[u])}` : "–"}</span>
          </div>
        ))}
        <p className="ndc-hint">Click a connection to open it again. It gets another port, so the hash may send it elsewhere.</p>
        <p className="pg-line"><span>copy finished after</span><b>{secs(now.seconds)}</b></p>
        <p className="pg-line"><span>average speed</span><b>{gbit(now.rate)} of {SPEED * UPLINKS}</b></p>
      </div>

      {st.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your copy got</span>
          <p>{summary(st, now)}</p>
          <p className="pg-takeaway">{takeaway(st, now)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Kentik on idle paths in a leaf-spine fabric", href: "https://www.kentik.com/blog/identifying-idle-paths-in-a-data-center-leaf-spine-fabric" },
        { title: "FlowTracer", href: "https://arxiv.org/abs/2410.17078" },
      ]} />
      <p className="pg-note">A simplified model. Nobody else uses the network, and the hosts and disks are fast enough. The hash is ours; each switch model has its own, so your ports land elsewhere.</p>
    </PgFrame>
  );
}

function summary(st: State, c: Copy): string {
  const n = st.ports.length;
  const most = Math.max(...c.links.map((l) => l.length));
  const sharing = n > 1 ? ` The fullest uplink carries ${most} of your ${n} connections.` : ` It went over uplink ${uplinkOf(st.ports[0], st.header) + 1} and left three idle.`;
  return `With ${n} connection${n === 1 ? "" : "s"}, the copy took ${secs(c.seconds)}. Spread evenly over all four uplinks it would take ${secs(BEST)}.${sharing}`;
}

function takeaway(st: State, c: Copy): string {
  const n = st.ports.length;
  if (st.header === "hidden") return n === 1
    ? "One connection takes one path in any case. Now add connections and see whether they spread."
    : `All ${n} connections look the same from outside: one pair of addresses, no ports. The hash gives one answer, and three uplinks stay idle.`;
  if (n === 1) return "Another port can move the connection to another uplink, and it still has only one.";
  if (c.seconds === BEST) return st.work === "chunks"
    ? "Every uplink has a connection, and each connection takes more work when it is done. So all four stay busy to the end."
    : "This time the hash was kind to you.";
  if (c.used < UPLINKS) return `The hash left ${UPLINKS - c.used === 1 ? "an uplink" : `${UPLINKS - c.used} uplinks`} without a connection. Chance spreads things unevenly, above all when there are few of them.`;
  return "All four uplinks have work, and the fullest one finishes last. Let each connection take the next chunk, and the others help it out.";
}

const CSS = `
.ndc-link { display: grid; grid-template-columns: 66px minmax(0, 1fr) 74px; gap: 4px 8px; align-items: center; padding: 6px 0; border-top: 1px solid var(--line); font-family: var(--f-code); font-size: .74rem; }
.ndc-link > b { font-weight: 500; }
.ndc-flows { grid-column: 2 / 4; display: flex; flex-wrap: wrap; gap: 4px; min-height: 26px; align-items: center; color: var(--ink-2); }
.ndc-flows button { min-height: 26px; padding: 0 6px; border: 1px solid var(--accent); background: none; color: var(--ink); font: inherit; font-size: .68rem; cursor: pointer; }
.ndc-flows button:hover { background: var(--accent); color: var(--accent-ink); }
.ndc-bar { grid-column: 1 / 3; height: 8px; background: var(--surface); }
.ndc-bar i { display: block; height: 100%; background: var(--accent); }
.ndc-sec { text-align: right; color: var(--ink-2); }
.ndc-hint { margin: 0; font-size: .84rem; color: var(--ink-2); }
`;
