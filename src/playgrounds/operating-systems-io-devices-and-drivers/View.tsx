"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  COPY, HANDLE, INTERRUPT, LOOK, MODES, RATES, RING, WINDOW, failing, init, simulate, step, us, windowStart,
  type Cell, type Guess, type Mode, type Outcome, type Rate, type State, type Try,
} from "./model";

const CSS = `
.osio-ctl { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.osio-chart { display: grid; gap: 4px; min-width: 0; }
.osio-chart svg { display: block; width: 100%; height: auto; }
.osio-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.osio-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.osio-key i { display: inline-block; width: 14px; height: 9px; margin-right: 5px; border: 1px solid var(--line); }
.osio-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); margin: 0; }
.osio-stats div { background: var(--surface); padding: 6px 8px; }
.osio-stats dt { font-size: .78rem; color: var(--ink-2); }
.osio-stats dd { margin: 0; font-family: var(--f-code); font-weight: 600; font-variant-numeric: tabular-nums; }
.osio-stats div.bad dd { color: var(--pain); }
.osio-t { border-collapse: collapse; width: 100%; font-size: .86rem; }
.osio-t th, .osio-t td { border-top: 1px solid var(--line); padding: 4px 5px; text-align: left; vertical-align: top; font-variant-numeric: tabular-nums; }
.osio-t th { font-weight: 500; color: var(--ink-2); }
.osio-t .bad { color: var(--pain); font-weight: 600; }
`;

const NAMES: Record<Mode, string> = { each: "Interrupt for each packet", poll: "Look all the time", mixed: "Interrupt, then look" };
const WORDS: Record<Mode, string> = {
  each: "The card interrupts the core for every packet. An interrupt goes before all other work.",
  poll: "No interrupts. The driver asks the ring again and again whether something is there.",
  mixed: "The first packet interrupts. Then the driver switches interrupts off, takes packets until the ring is empty, and switches them on again.",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "all", label: "Nearly all" }, { value: "half", label: "About half" }, { value: "none", label: "None" },
];
const FILL: Record<Cell, string> = { free: "var(--surface-2)", interrupt: "var(--pain)", packet: "var(--accent)", look: "url(#osio-look)" };
const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (x: number) => `${Math.round(x * 100)}%`;
const share = (o: Outcome) => (o.handled >= o.arrived - RING / 2 && o.lost === 0 ? "100%" : pct(o.handled / o.arrived));
const name = (t: Try) => NAMES[t.mode] + (t.dma ? "" : ", CPU copies");

function spans(row: Cell[]) {
  const out: { from: number; to: number; kind: Cell }[] = [];
  row.forEach((kind, i) => { const l = out.at(-1); if (l && l.kind === kind) l.to = i + 1; else out.push({ from: i, to: i + 1, kind }); });
  return out.filter((s) => s.kind !== "free");
}

function Chart({ s, o }: { s: State; o: Outcome }) {
  const from = windowStart(s.rate);
  const shown = o.arrivals.filter((t) => t >= from && t < from + WINDOW);
  return (
    <div className="osio-chart">
      <svg viewBox={`0 0 ${WINDOW} 84`} role="img" aria-label={`${us(WINDOW)} µs: ${shown.length} packets arrive. Over the whole run the core spends ${pct(o.onInterrupts)} of its time on interrupts.`}>
        <defs>
          <pattern id="osio-look" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--surface)" /><rect width="1.6" height="6" fill="var(--ink-2)" />
          </pattern>
        </defs>
        <text x={0} y={11} fontSize={11} fill="var(--ink-2)" fontFamily="var(--f-code)">CARD: A PACKET ARRIVES</text>
        <line x1={0} x2={WINDOW} y1={31} y2={31} stroke="var(--line)" />
        {shown.map((t, i) => <rect key={i} x={t - from} y={18} width={3} height={13} fill="var(--good)" />)}
        <text x={0} y={52} fontSize={11} fill="var(--ink-2)" fontFamily="var(--f-code)">CORE</text>
        <rect x={0} y={58} width={WINDOW} height={24} fill={FILL.free} />
        {spans(o.cells.slice(from, from + WINDOW)).map((b) => <rect key={b.from} x={b.from + .5} y={58} width={Math.max(b.to - b.from - 1, 1)} height={24} fill={FILL[b.kind]} />)}
      </svg>
      <div className="osio-axis" aria-hidden="true"><span>0 µs</span><span>{us(WINDOW) / 2}</span><span>{us(WINDOW)} µs</span></div>
      <div className="osio-key">
        <span><i style={{ background: "var(--pain)" }} />interrupt, {us(INTERRUPT)} µs</span>
        <span><i style={{ background: "var(--accent)" }} />handles a packet, {us(HANDLE + (s.dma ? 0 : COPY))} µs</span>
        <span><i style={{ background: "repeating-linear-gradient(135deg, var(--ink-2) 0 1px, var(--surface) 1px 4px)" }} />looks and finds nothing</span>
        <span><i style={{ background: "var(--surface-2)" }} />free for your program</span>
      </div>
    </div>
  );
}

function why(s: State, o: Outcome) {
  if (s.mode === "each" && o.handled === 0) return `The next interrupt is there before the last one is over. The core is busy all the time and never gets to a packet. The ring fills up, and the card throws the rest away.`;
  if (failing(o)) return `The card copies nothing, so the core needs ${us(HANDLE + COPY)} µs for each packet. That is too slow for this traffic, in every way of finding out about packets.`;
  if (s.mode === "poll") return s.rate <= 100_000 ? "Nothing is late, and the core is lost. Nearly all of its time goes into looking at an empty ring." : "Nothing is late, and more and more of the looks find a packet.";
  if (s.mode === "mixed") return s.rate >= 600_000 ? `Only ${fmt(o.interrupts)} interrupts for ${fmt(o.arrived)} packets. While the driver is busy, new packets just join the ring.` : "The ring is nearly always empty after one packet, so this works like an interrupt for each.";
  return s.rate >= 300_000 ? `It works, and ${pct(o.onInterrupts)} of the core goes into interrupts.` : "The core hears about each packet at once and is free the rest of the time.";
}

export default function InterruptsAndPollingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const o = simulate(s.mode, s.rate, s.dma);
  const all = s.tried.map((t) => ({ t, o: simulate(t.mode, t.rate, t.dma) }));
  const worst = all.filter((x) => failing(x.o)).at(-1);
  const calm = worst && all.filter((x) => !failing(x.o) && x.t.rate === worst.t.rate).at(-1);
  return (
    <PgFrame title="Interrupt me, or let me look?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A gateway receives small packets from meters. The card and the core work at the same time, and one core does all the receiving. <b>Turn up the traffic until the gateway stops working. Then change how the core finds out about packets.</b>
      </p>

      <PgPredict<Guess>
        question={`Each packet causes an interrupt of ${us(INTERRUPT)} µs and needs ${us(HANDLE)} µs of work. At 300,000 packets a second all of them get through. How many get through at 600,000?`}
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.collapsed} answer="none"
        explain={`600,000 interrupts of ${us(INTERRUPT)} µs are 1.2 seconds of work in every second. An interrupt goes first, so there is never time for a packet.`}
      />

      <div className="osio-ctl"><span className="label">Packets a second</span>
        <PgChoice label="Packets a second" value={String(s.rate)} onChange={(v) => dispatch({ type: "rate", rate: Number(v) as Rate })}
          options={RATES.map((r) => ({ value: String(r), label: fmt(r) }))} /></div>
      <div className="osio-ctl"><span className="label">How the core finds out</span>
        <PgChoice<Mode> label="How the core finds out" value={s.mode} onChange={(mode) => dispatch({ type: "mode", mode })}
          options={MODES.map((m) => ({ value: m, label: NAMES[m] }))} />
        <p className="pg-note">{WORDS[s.mode]}</p></div>
      <div className="osio-ctl"><span className="label">Who moves a packet into memory</span>
        <PgChoice label="Who moves a packet into memory" value={s.dma ? "dma" : "cpu"} onChange={(v) => dispatch({ type: "dma", on: v === "dma" })}
          options={[{ value: "dma", label: "The card (DMA)" }, { value: "cpu", label: "The CPU copies it" }]} /></div>

      <div className="pg-card">
        <span className="label">{us(WINDOW)} µs of the run</span>
        <Chart s={s} o={o} />
        <dl className="osio-stats">
          <div className={failing(o) ? "bad" : ""}><dt>Packets handled</dt><dd>{share(o)}</dd></div>
          <div className={o.free < 0.05 ? "bad" : ""}><dt>Left for your program</dt><dd>{pct(o.free)}</dd></div>
          <div><dt>Spent on interrupts</dt><dd>{pct(o.onInterrupts)}</dd></div>
          <div className={o.wait === null || o.wait > 50 ? "bad" : ""}><dt>Typical wait</dt><dd>{o.wait === null ? "for ever" : `${o.wait} µs`}</dd></div>
        </dl>
        <p role="status">{why(s, o)}</p>
      </div>

      {s.tried.length > 1 && (
        <table className="osio-t">
          <thead><tr><th scope="col">Packets a second</th><th scope="col">How</th><th scope="col">Handled</th><th scope="col">Left</th></tr></thead>
          <tbody>
            {all.slice(-8).map(({ t, o: q }) => (
              <tr key={`${t.mode}${t.rate}${t.dma}`}><td>{fmt(t.rate)}</td><td>{name(t)}</td><td className={failing(q) ? "bad" : ""}>{share(q)}</td><td>{pct(q.free)}</td></tr>
            ))}
          </tbody>
        </table>
      )}

      {worst && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            At {fmt(worst.t.rate)} packets a second, “{name(worst.t)}” got <b>{share(worst.o)}</b> of them through with a core that was fully busy.
            {calm && <> “{name(calm.t)}” got {share(calm.o)} through on the same core.</>}
          </p>
          <p className="pg-takeaway">
            {calm?.t.mode === "mixed" ? "Let the device call you when it is quiet, and look for yourself when it is busy. The switch happens by itself, because under load the ring is rarely empty."
              : calm?.t.mode === "poll" ? "Looking wins under load. Now go down to 10,000 packets a second and see what it costs when it is quiet."
              : "Stay at this traffic and try the other two ways."}
          </p>
        </div>
      )}
      <p className="pg-note">A model of 4 ms. An interrupt takes {us(INTERRUPT)} µs, a look at an empty ring {us(LOOK)} µs, and copying by the CPU {us(COPY)} µs. The ring holds {RING} packets. Real costs depend on the machine, and the shape stays the same.</p>

      <PgSources links={[
        { title: "the receive livelock lecture of MIT 6.S081", href: "https://pdos.csail.mit.edu/6.S081/2023/lec/l-net.txt" },
        { title: "the kernel's page on NAPI", href: "https://docs.kernel.org/networking/napi.html" },
        { title: "the ixy drivers", href: "https://github.com/ixy-languages/ixy-languages" },
      ]} />
    </PgFrame>
  );
}
