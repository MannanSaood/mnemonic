"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { bad, fromEnd, fromTop, HOPS, init, MODE_NAME, MODES, PROBES, report, step, TARGET, traffic, truth, type Mode, type State } from "./model";

const at = (hop: number | null) => (hop === null ? "nobody" : `hop ${hop}, ${HOPS[hop - 1].name}`);

function Probe({ st, reduced }: { st: State; reduced: boolean }) {
  const n = st.ttl;
  return (
    <>
      <ol className="nit-path" key={n} aria-hidden="true">
        {HOPS.map((h, i) => {
          const hop = i + 1, seen = hop < n, end = hop === n;
          return (
            <li key={hop} className={(end ? (hop === TARGET ? "target" : "dead") : seen ? "seen" : "") + (reduced ? "" : " move")} style={{ animationDelay: `${i * 90}ms` }}>
              <b>{hop}</b>
              <span>{end ? (hop === TARGET ? "arrived" : `${n - i} → 0`) : seen ? `${n - i} → ${n - hop}` : "·"}</span>
            </li>
          );
        })}
      </ol>
      <p className="pg-note" aria-live="polite">{story(st)}</p>
    </>
  );
}

function story({ ttl, modes }: State): string {
  if (ttl === 0) return "Each cell is a machine on the path. The numbers will show the TTL as it comes in and as it goes out.";
  const name = HOPS[ttl - 1].name;
  if (ttl === TARGET) return `TTL ${ttl} was enough to get to the ${name}. The packet did not die, and the target answered itself. The path has ${TARGET} hops.`;
  const quiet = modes[ttl - 1] === "limit" ? " It does this for only some of the probes, and this one was lucky." : "";
  return `The packet had TTL ${ttl}. Hop ${ttl} took it from 1 to 0, threw it away and wrote back "time exceeded". Now you know hop ${ttl}: ${name}.${quiet}`;
}

export default function TraceroutePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const lines = report(st.modes), real = traffic(st.modes);
  const lost = Math.round(real.loss);

  return (
    <PgFrame title="Blame the right router" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The report says that hop 3 lost 60 % of its probes. Every line after it, up to the card processor, says 0 %. How many of the checkout packets to the processor are lost?"
        options={[{ value: "sixty", label: "60 %" }, { value: "some", label: "Some, fewer than 60 %" }, { value: "none", label: "None" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.measured}
        answer="none"
        explain="All probes to the processor had to pass hop 3, and all came back. Hop 3 passes packets on without trouble. It just does not write an answer for every packet that dies there."
      />

      <div className="pg-card">
        <span className="label">1 · Packets that are meant to die</span>
        {st.ttl === 0
          ? <><ol className="nit-path" aria-hidden="true">{HOPS.map((h, i) => <li key={h.name}><b>{i + 1}</b><span>·</span></li>)}</ol><p className="pg-note">{story(st)}</p></>
          : <Probe st={st} reduced={reduced} />}
        <div className="pg-actions">
          <PgButton primary disabled={st.ttl >= TARGET} onClick={() => dispatch({ type: "probe" })}>{st.ttl >= TARGET ? "You are at the target" : `Send a probe with TTL ${st.ttl + 1}`}</PgButton>
          <PgButton onClick={() => dispatch({ type: "measure" })} disabled={st.measured}>Send {PROBES} probes to every hop</PgButton>
        </div>
      </div>

      {st.measured && (
        <div className="pg-card">
          <span className="label">2 · The report, and what each hop really does</span>
          <div className="nit-row nit-headrow" aria-hidden="true"><span>hop</span><span>no answer</span><span>time</span><span>what it does</span></div>
          {lines.map((l, i) => (
            <div key={l.hop} className={"nit-row" + (bad(l) ? " bad" : "")}>
              <span className="nit-name"><b>{l.hop}</b> {l.name}</span>
              <span className="nit-loss"><i aria-hidden="true"><u style={{ width: `${l.loss}%` }} /></i><code>{l.loss} %</code></span>
              <code>{l.ms === null ? "–" : `${l.ms} ms`}</code>
              <select value={st.modes[i]} aria-label={`What hop ${l.hop}, ${l.name}, does`} onChange={(e) => dispatch({ type: "mode", hop: l.hop, mode: e.target.value as Mode })}>
                {MODES.map((m) => <option key={m} value={m}>{MODE_NAME[m]}</option>)}
              </select>
            </div>
          ))}
          <div className={"nit-real" + (lost || real.ms > 100 ? " bad" : "")}>
            <b>Checkout&apos;s own traffic</b><code>{lost} % lost</code><code>{real.ms} ms</code>
          </div>
        </div>
      )}

      {st.measured && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Who gets the ticket?</span>
          <dl className="nit-verdict">
            <div><dt>First bad line</dt><dd>{at(fromTop(lines))}</dd></div>
            <div><dt>Read from the end</dt><dd>{at(fromEnd(lines))}</dd></div>
            <div><dt>Real trouble</dt><dd>{at(truth(st.modes))}</dd></div>
          </dl>
          <p>{summary(st)}</p>
          <p className="pg-takeaway">{takeaway(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "APNIC, How to properly interpret a traceroute or mtr", href: "https://blog.apnic.net/2022/03/28/how-to-properly-interpret-a-traceroute-or-mtr/" },
      ]} />
      <p className="pg-note">The numbers are exact shares. Real reports vary by a few percent, and loss on the way back looks the same as loss on the way there.</p>
    </PgFrame>
  );
}

function summary(st: State): string {
  const lines = report(st.modes), real = traffic(st.modes), worst = lines.reduce((a, b) => (b.loss > a.loss ? b : a));
  const shown = worst.loss > 0 ? `The worst line is hop ${worst.hop} with ${worst.loss} % unanswered.` : "Every hop answered all probes.";
  return `${shown} Checkout loses ${Math.round(real.loss)} % and has a round trip of ${real.ms} ms.`;
}

function takeaway(st: State): string {
  const lines = report(st.modes), t = truth(st.modes), end = fromEnd(lines), top = fromTop(lines);
  if (t === null && end === null && top === null) return "No line is bad, and nothing is wrong.";
  if (t === null && end === null) return `Hop ${top} looks bad and the target is fine, so the path is fine. Reading from the top would accuse the wrong company.`;
  if (t === null) return "The target does not answer probes well, and checkout does not care. Here the report cannot decide. Connect to the real port.";
  if (end === t) return top === t ? `The trouble starts at hop ${t} and stays in every line behind it. That is how a real fault looks.` : `The trouble starts at hop ${t} and stays in every line behind it. Hop ${top} looks bad alone and is innocent.`;
  return `Hop ${end} answers badly right in front of the real trouble, so the run seems to start too early. Compare the numbers: a real fault shows about the same value in all later lines.`;
}

const CSS = `
.nit-path { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.nit-path li { border: 1px solid var(--line); background: var(--surface); padding: 4px 2px; display: grid; justify-items: center; font-family: var(--f-code); font-size: .7rem; min-width: 0; }
.nit-path li span { color: var(--ink-2); font-size: .64rem; white-space: nowrap; }
.nit-path li.seen { border-color: var(--accent); }
.nit-path li.dead { border-color: var(--pain); background: var(--pain-bg); }
.nit-path li.target { border-color: var(--good); background: var(--good-bg); }
.nit-path li.move.seen, .nit-path li.move.dead, .nit-path li.move.target { animation: pg-hop .3s var(--ease) both; }
.nit-row { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) 4.5em minmax(0, 1.4fr); gap: 4px 10px; align-items: center; font-size: .84rem; }
.nit-headrow { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; color: var(--ink-2); }
.nit-row code, .nit-real code { background: none; padding: 0; font-size: .76rem; white-space: nowrap; }
.nit-name b { font-family: var(--f-code); }
.nit-loss { display: grid; grid-template-columns: minmax(0, 1fr) 3.4em; gap: 6px; align-items: center; }
.nit-loss i { height: 8px; background: var(--line); }
.nit-loss u { display: block; height: 100%; background: var(--ink-2); }
.nit-row.bad .nit-loss u { background: var(--pain); }
.nit-row.bad code { color: var(--pain); }
.nit-row select { font: inherit; font-size: .8rem; min-height: 32px; width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--surface); color: inherit; }
.nit-real { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: baseline; border: 1px solid var(--good); background: var(--good-bg); padding: 6px 10px; }
.nit-real.bad { border-color: var(--pain); background: var(--pain-bg); }
.nit-verdict { margin: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: 100%; }
.nit-verdict div { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; }
.nit-verdict dt { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; color: var(--ink-2); }
.nit-verdict dd { margin: 0; font-size: .88rem; font-weight: 600; }
@media (max-width: 620px) {
  .nit-headrow { display: none; }
  .nit-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 4.5em; border-top: 1px solid var(--line); padding-top: 6px; }
  .nit-row select { grid-column: 1 / -1; }
  .nit-verdict { grid-template-columns: 1fr; }
}
`;
