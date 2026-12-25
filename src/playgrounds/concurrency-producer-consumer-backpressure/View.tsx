"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, MEMORY_EVENTS, SECONDS, SIZES, TRAFFIC_NAMES, clock, init, key, num, outcome, revealed, simulate, sizeName, slowSizes, step, verdict,
  type Full, type Guess, type Run, type Setup, type State, type Traffic,
} from "./model";

const CSS = `
.cpc-row { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.cpc-chart { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 4px; min-width: 0; }
.cpc-chart svg { display: block; width: 100%; height: auto; }
.cpc-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.cpc-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.cpc-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--line); }
.cpc-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.cpc-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cpc-wrap { overflow-x: auto; min-width: 0; }
.cpc-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.cpc-tab th, .cpc-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; font-variant-numeric: tabular-nums; }
.cpc-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cpc-tab .bad { color: var(--pain); font-weight: 700; }
.cpc-tab tr.now td { background: var(--surface-2); }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "2000", label: "2,000 is enough" },
  { value: "8000", label: "8,000 is enough" },
  { value: "none", label: "No length is enough" },
];
const BIN = 10;

function Chart({ run, u }: { run: Run; u: Setup }) {
  const W = 600, H = 120, limit = u.size || MEMORY_EVENTS;
  const top = u.size === 0 && run.crashAt === null ? Math.max(2000, ...run.queue) * 1.1 : limit * 1.08;
  const x = (s: number) => (s / SECONDS) * W, y = (n: number) => H - (n / top) * (H - 6);
  const pts = run.queue.map((n, s) => [s, n] as const).filter(([s]) => s % BIN === 0 || s === run.queue.length - 1);
  const last = pts.at(-1)![0];
  const lost = Array.from({ length: Math.ceil(run.queue.length / BIN) }, (_, i) => (u.full === "drop" ? run.drops : run.held).slice(i * BIN, i * BIN + BIN).some((n) => n > 0));
  return (
    <div className="cpc-chart">
      <span className="label">Events in the queue, {u.size ? `room for ${sizeName(u.size)}` : "no bound"}</span>
      <svg viewBox={`0 0 ${W} ${H + 16}`} role="img" aria-label={verdict(u, run).text}>
        <path d={`M0 ${H} ${pts.map(([s, n]) => `L${x(s)} ${y(n)}`).join(" ")} L${x(last)} ${H} Z`} fill="var(--accent)" opacity={.35} />
        <path d={`M${pts.map(([s, n]) => `${x(s)} ${y(n)}`).join(" L")}`} fill="none" stroke="var(--accent)" strokeWidth={2} />
        {limit <= top && <line x1={0} x2={W} y1={y(limit)} y2={y(limit)} stroke="var(--ink-2)" strokeDasharray="5 4" />}
        <line x1={0} x2={W} y1={H} y2={H} stroke="var(--line)" />
        {lost.map((b, i) => b && <rect key={i} x={x(i * BIN)} y={H + 4} width={x(BIN) + .3} height={10} fill={u.full === "drop" ? "var(--pain)" : "var(--ink-2)"} />)}
        {run.crashAt !== null && <g>
          <rect x={x(run.crashAt)} y={0} width={W - x(run.crashAt)} height={H} fill="var(--pain-bg)" />
          <line x1={x(run.crashAt)} x2={x(run.crashAt)} y1={0} y2={H} stroke="var(--pain)" strokeWidth={3} />
        </g>}
      </svg>
      <div className="cpc-axis"><span>0 min</span><span>15 min</span><span>30 min</span></div>
      <div className="cpc-key">
        <span><i style={{ background: "var(--accent)", opacity: .5 }} />events in the queue</span>
        {limit <= top && <span>dashed: {u.size ? "the bound" : `out of memory at ${num(MEMORY_EVENTS)} events`}</span>}
        {u.size !== 0 && <span><i style={{ background: u.full === "drop" ? "var(--pain)" : "var(--ink-2)" }} />strip below: {u.full === "drop" ? "events dropped" : "producers waiting"}</span>}
      </div>
    </div>
  );
}

function effect(u: Setup, r: Run) {
  switch (outcome(r)) {
    case "crash": return `crash, ${num(r.lostInCrash)} lost`;
    case "drops": return `${num(r.dropped)} dropped`;
    case "waits": return `producers wait up to ${clock(r.longestWait)}`;
    default: return "nothing lost, no waiting";
  }
}

function Tried({ st }: { st: State }) {
  if (st.tried.length < 2) return null;
  return (
    <div className="cpc-wrap">
      <table className="cpc-tab">
        <thead><tr><th scope="col">Traffic</th><th scope="col">Writer</th><th scope="col">Queue</th><th scope="col">Full after</th><th scope="col">Then</th></tr></thead>
        <tbody>{st.tried.map((u) => {
          const r = simulate(u), end = r.crashAt ?? r.fullAt;
          return (
            <tr key={key(u)} className={key(u) === key(st.setup) ? "now" : ""}>
              <td>{u.traffic}</td><td>{u.rate}/s</td><td>{sizeName(u.size)}</td>
              <td>{end === null ? "never" : clock(end)}</td>
              <td className={["crash", "drops"].includes(outcome(r)) ? "bad" : ""}>{effect(u, r)}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!revealed(st)) return null;
  const sizes = slowSizes(st);
  const times = sizes.map((z) => { const r = simulate({ traffic: "steady", size: z, full: "drop", rate: 100 }); return `${sizeName(z)}: ${clock((r.crashAt ?? r.fullAt)!)}`; });
  const burst = st.tried.find((u) => u.traffic === "bursts" && outcome(simulate(u)) === "fits");
  const fast = st.tried.find((u) => u.traffic === "steady" && u.rate === 130);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With 20 events a second too many, your queues lasted: {times.join(", ")}.
        {burst && <> In bursts, a queue of {sizeName(burst.size)} lost nothing.</>}
        {fast && <> With a writer that is fast enough, even {sizeName(fast.size)} did the job in steady traffic.</>}
      </p>
      <p className="pg-takeaway">
        A queue buys time. It pays off when the writer catches up later. If the writer is slower on average, you choose who pays: the producers wait, some events are dropped, or the process dies.
        {!burst && " Now switch to bursts and find the length that loses nothing."}
      </p>
    </div>
  );
}

export default function Backpressure() {
  const { state: st, dispatch } = useModel(step, init);
  const u = st.setup, run = simulate(u), v = verdict(u, run);
  const set = (part: Partial<Setup>) => dispatch({ type: "set", part });
  return (
    <PgFrame title="How long does the queue last?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Requests produce audit events. A queue holds them until a writer has stored them. <b>Make the queue longer and see whether that saves the events.</b>
      </p>
      <PgPredict<Guess>
        question="120 events arrive every second and the writer stores 100. A queue of 500 is full after 25 seconds. How long must it be so that nothing is ever dropped?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="20 events too many arrive every second. A longer queue is full later, and then it is in the same place."
      />
      <div className="cpc-row"><span className="label">Events arrive</span>
        <PgChoice<Traffic> label="Traffic" value={u.traffic} options={(["steady", "bursts"] as Traffic[]).map((t) => ({ value: t, label: TRAFFIC_NAMES[t] }))} onChange={(traffic) => set({ traffic })} /></div>
      <div className="cpc-row"><span className="label">Room in the queue</span>
        <PgChoice<string> label="Length of the queue" value={String(u.size)} options={SIZES.map((z) => ({ value: String(z), label: sizeName(z) }))} onChange={(z) => set({ size: Number(z) as Setup["size"] })} /></div>
      <div className="cpc-row"><span className="label">When it is full</span>
        <PgChoice<Full> label="When the queue is full" value={u.full} disabledOptions={u.size === 0 ? ["wait", "drop"] : []} options={[{ value: "drop", label: "drop the event" }, { value: "wait", label: "make the producer wait" }]} onChange={(full) => set({ full })} /></div>
      <div className="cpc-row"><span className="label">The writer stores</span>
        <PgChoice<string> label="Speed of the writer" value={String(u.rate)} options={[{ value: "100", label: "100 a second" }, { value: "130", label: "130 a second" }]} onChange={(r) => set({ rate: Number(r) as Setup["rate"] })} /></div>
      <Chart run={run} u={u} />
      <p className={"cpc-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>
      <Tried st={st} />
      <Result st={st} />
      <p className="pg-note">
        A model: an event takes 2 KB and the process has 64 MB for them. A burst is 300 a second for 30 seconds, every 5 minutes, with 60 a second in between. Producers that wait make up for it as soon as there is room.
      </p>
      <PgSources links={[
        { title: "Queueing, an interactive study by Sam Rose", href: "https://encore.dev/blog/queueing" },
        { title: "the Node.js guide to stream buffering", href: "https://nodejs.org/api/stream.html#buffering" },
      ]} />
    </PgFrame>
  );
}
