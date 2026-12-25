"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AFTER_S, GAP_S, HAPPENED, MOMENTS, OBJS, PER_SECOND, RUN_S,
  alive, explain, holders, init, pinCount, report, revealed, solved, step,
  type Guess, type Holder, type Moment, type Obj,
} from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "goes-on", label: "It goes on counting" },
  { value: "loaded-idle", label: "It stays loaded, but no longer runs" },
  { value: "gone", label: "It is removed, and the count with it" },
];
const MOMENT: Record<Moment, string> = { loaded: "1 Loaded", attached: "2 Attached", stopped: "3 Agent stops", back: "4 New agent" };
const OBJ: Record<Obj, { name: string; job: string }> = {
  link: { name: "Link", job: "joins program and hook" },
  prog: { name: "Program", job: "adds 1 per start" },
  map: { name: "Map", job: "keeps the totals" },
};
const HOLDER: Record<Holder, string> = { agent: "agent", link: "link", program: "program", pin: "pin" };

function Timeline({ m, gapCounted, beforeKept }: { m: Moment; gapCounted: boolean; beforeKept: boolean }) {
  const at = MOMENTS.indexOf(m);
  const parts = [
    { key: "run", label: `old agent, ${RUN_S} s`, n: RUN_S * PER_SECOND, on: at >= 1, ok: at < 3 || beforeKept },
    { key: "gap", label: `${GAP_S} s`, n: GAP_S * PER_SECOND, on: at >= 2, ok: gapCounted },
    { key: "after", label: `new agent, ${AFTER_S} s`, n: AFTER_S * PER_SECOND, on: at >= 3, ok: true },
  ];
  return (
    <div className="pel-time" role="img" aria-label={parts.filter((p) => p.on).map((p) => `${p.label}: ${p.n} starts, ${p.ok ? "in the total" : "missing"}`).join("; ") || "nothing has run yet"}>
      {parts.map((p) => (
        <span key={p.key} className={`pel-part ${p.key} ${!p.on ? "off" : p.ok ? "ok" : "bad"}`}>
          <b>{p.n}</b><small>{p.label}</small>
        </span>
      ))}
    </div>
  );
}

export default function WhoHoldsItPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const h = holders(st.pins, st.moment), r = report(st.pins), at = MOMENTS.indexOf(st.moment);
  const done = st.moment === "back";
  return (
    <PgFrame title="Who holds it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">An agent counts every program start on a host, {PER_SECOND} a second. Then it is updated: the old agent stops, and {GAP_S} seconds later a new one starts. <b>The kernel frees an object as soon as nobody holds it.</b></p>

      <PgPredict<Guess>
        question="The agent has loaded and attached its eBPF program. Now the agent stops. What happens to the program in the kernel?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="gone"
        explain="Only the agent's open file descriptors held these objects. When a process ends, the kernel closes them, and everything they held goes with them. A pin changes that."
      />

      <div className="pg-card">
        <span className="label">1 · Move through the update</span>
        <PgChoice<Moment> label="Moment" value={st.moment} onChange={(x) => dispatch({ type: "moment", value: x })}
          options={MOMENTS.map((m) => ({ value: m, label: MOMENT[m] }))} />
        <div className="pel-objs">
          {OBJS.map((o, i) => {
            const on = alive(h, o), born = !(o === "link" && st.moment === "loaded");
            return (
              <div key={o} className={"pel-obj" + (on ? "" : " gone")}>
                {i > 0 && <span className="pel-arrow" aria-hidden="true">holds →</span>}
                <b>{OBJ[o].name}</b>
                <small>{OBJ[o].job}</small>
                <span className="pel-held">{on ? <>held by {h[o].map((x) => <i key={x} className={x}>{HOLDER[x]}</i>)}</> : born ? "nobody holds it · freed" : "not made yet"}</span>
                <button className="pel-pin" aria-pressed={st.pins[o]} onClick={() => dispatch({ type: "pin", obj: o })}>{st.pins[o] ? "Pinned" : "Pin it"}</button>
              </div>
            );
          })}
        </div>
        <Timeline m={st.moment} gapCounted={st.moment === "stopped" ? alive(h, "link") : r.gap > 0} beforeKept={r.before > 0} />
        <p className="pel-why" aria-live="polite">{explain(st.pins, st.moment)}</p>
        <div className="pg-actions">
          {at < 3 ? <PgButton primary onClick={() => dispatch({ type: "moment", value: MOMENTS[at + 1] })}>Next moment</PgButton>
            : <PgButton onClick={() => dispatch({ type: "moment", value: "stopped" })}>Back to the stopped agent</PgButton>}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">2 · Your task</span>
        <p className="pel-task">Make the new agent report all {HAPPENED} starts, with as few pins as you can.</p>
        <dl className="pg-stats pel-stats">
          <div><dt>Starts on the host</dt><dd>{done ? HAPPENED : "–"}</dd></div>
          <div className={done && r.missed ? "bad" : ""}><dt>Agent reports</dt><dd>{done ? r.reported : "–"}</dd></div>
          <div className={done && r.missed ? "bad" : ""}><dt>Missing</dt><dd>{done ? r.missed : "–"}</dd></div>
          <div><dt>Pins</dt><dd>{pinCount(st.pins)}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your update</span>
        <p>
          {!done ? "Go on to the new agent to see what it reports."
            : solved(st.pins) ? `With ${pinCount(st.pins)} pins the new agent reports ${r.reported} of ${HAPPENED}, and the ${GAP_S} seconds without an agent are in it.${pinCount(st.pins) > 2 ? " Two would have been enough." : ""}`
            : `With ${pinCount(st.pins) || "no"} pin${pinCount(st.pins) === 1 ? "" : "s"} the new agent reports ${r.reported} of ${HAPPENED}.${r.stranded ? ` The other ${r.stranded} are counted, in a map it does not read.` : ` ${r.missed} are missing, and nothing in its output says so.`}`}
        </p>
        <p className="pg-takeaway">An eBPF program runs for as long as somebody holds its link. A process holds it until it exits. A pin holds it until the file is deleted.</p>
      </div>

      <PgSources links={[
        { title: "Alexei Starovoitov, Lifetime of BPF objects", href: "https://facebookmicrosites.github.io/bpf/blog/2018/08/31/object-lifetime.html" },
        { title: "eBPF Docs, Pinning", href: "https://docs.ebpf.io/linux/concepts/pinning/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pel-objs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 34px; }
.pel-obj { position: relative; border: 1px solid var(--line); border-top: 3px solid var(--good); background: var(--surface); padding: 8px 10px; display: grid; gap: 5px; align-content: start; justify-items: start; min-width: 0; }
.pel-obj.gone { border-style: dashed; border-top-color: var(--pain); }
.pel-obj.gone > b, .pel-obj.gone > small { opacity: .5; }
.pel-obj small { color: var(--ink-2); font-size: .78rem; }
.pel-arrow { position: absolute; left: -33px; top: 24px; width: 32px; font-family: var(--f-code); font-size: .55rem; text-align: center; color: var(--ink-2); line-height: 1.2; }
.pel-held { font-size: .78rem; min-height: 2.6em; display: flex; flex-wrap: wrap; gap: 4px; align-content: start; color: var(--ink-2); }
.pel-held i { font-style: normal; font-family: var(--f-code); font-size: .68rem; border: 1px solid var(--line); padding: 0 5px; color: var(--ink); }
.pel-held i.pin { border-color: var(--accent); color: var(--accent); }
.pel-pin { border: 1px solid var(--line); background: var(--bg); color: var(--ink); padding: 3px 10px; font-size: .82rem; }
.pel-pin[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.pel-time { display: grid; grid-template-columns: 5fr 2fr 5fr; gap: 2px; }
.pel-part { padding: 5px 7px; border: 1px solid var(--line); display: grid; min-width: 0; font-variant-numeric: tabular-nums; }
.pel-part small { font-size: .7rem; color: var(--ink-2); }
.pel-part.ok { background: var(--good-bg); border-color: var(--good); }
.pel-part.bad { background: var(--pain-bg); border-color: var(--pain); }
.pel-part.bad b { text-decoration: line-through; }
.pel-part.off { opacity: .4; }
.pel-why, .pel-task { margin: 0; }
@media (max-width: 620px) {
  .pel-objs { grid-template-columns: 1fr; gap: 20px; }
  .pel-arrow { left: 10px; top: -18px; width: 70px; text-align: left; }
  .pel-held { min-height: 0; }
}
`;
