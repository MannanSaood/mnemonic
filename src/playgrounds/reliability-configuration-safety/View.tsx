"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, MISTAKES, PER_REGION, REGIONS, SHAPE_NAME, UNDO_MIN, WAITS,
  challengeDone, goodChangeMin, init, mistake, push, step,
  type Guards, type MistakeId, type Outcome, type Shape,
} from "./model";

const n = (k: number) => k.toLocaleString("en");
const plural = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

function Lanes({ o, g }: { o: Outcome; g: Guards }) {
  const span = o.stoppedBy ? 10 : Math.max((o.undone ?? 0) + 2, 10);
  const pct = (t: number) => `${(Math.min(t, span) / span) * 100}%`;
  return (
    <div className="rcs-lanes">
      {o.lanes.map((l, i) => {
        const say = l.start === null ? "never got the change" : l.failFrom === null ? `ran the change from minute ${l.start} and nothing failed` : `got the change at minute ${l.start}, ${n(l.failed)} payments failed`;
        return (
          <div className="rcs-lane" key={l.region} role="img" aria-label={`${REGIONS[i]} ${say}.`}>
            <span className="rcs-name">{l.region}</span>
            <span className="rcs-track">
              {l.start !== null && <i className="live" style={{ left: pct(l.start), width: `calc(${pct(l.end)} - ${pct(l.start)})` }} />}
              {l.failFrom !== null && <i className="fail" style={{ left: pct(l.failFrom), width: `calc(${pct(l.end)} - ${pct(l.failFrom)})` }} />}
              {o.noticed !== null && <i className="mark" style={{ left: pct(o.noticed) }} />}
            </span>
            <span className={"rcs-lost" + (l.failed ? " bad" : "")}>{l.failed ? n(l.failed) : l.start === null ? "not reached" : "0"}</span>
          </div>
        );
      })}
      <div className="rcs-lane" aria-hidden="true">
        <span className="rcs-name" />
        <span className="rcs-axis"><b>0 min</b><b>{span} min</b></span>
        <span className="rcs-lost">failed</span>
      </div>
      <p className="rcs-legend"><i className="live" />new value live <i className="fail" />payments failing <i className="mark" />failure noticed{g.noticeMin === 30 ? ", by a customer" : ""}; undone {UNDO_MIN} min later</p>
    </div>
  );
}

function takeaway(o: Outcome, g: Guards, id: MistakeId): string {
  const m = mistake(id);
  if (o.stoppedBy === "schema") return "The strict schema saw it in the file itself, so no customer did. A check can only stop what can be seen before the change is live.";
  if (o.stoppedBy === "replay") return "Every key and type was right. Only running the new value against real traffic showed what it would do, and it cost no customer anything.";
  if (g.noticeMin === 30) return "Nobody was watching between the steps. A rollout without an alarm is the same outage, delivered more slowly.";
  if (g.shape === "all") return `Every region got it in the same minute, so noticing it quickly could only shorten the damage. ${m.caughtBy ? "One of the checks above stops this mistake." : "No check here can see this mistake. A rollout in steps can limit it."}`;
  if (id === "settle" && o.hit > 1) return `Each wait was over before the settlement job used the value, so every step looked healthy. A wait of ${g.wait} min tested nothing. It has to cover the first real use.`;
  if (id === "bank" && o.hit > 1) return "The first region was healthy, because its banks are fast. One region speaks for the others only if it is like them.";
  if (o.hit > 1) return `The rollout moved on every ${g.wait} min and the alarm needs ${g.noticeMin}. It was faster than its own alarm, so the steps protected nobody in between.`;
  return `The first region that could show the fault was the last one to get it. The wait of ${g.wait} min was longer than the damage took to show, and that is what stopped it.`;
}

export default function ConfigurationSafetyPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const g = st.guards;
  const m = mistake(st.mistake);
  const o = push(g, st.mistake);
  const set = (patch: Partial<Guards>) => dispatch({ type: "set", patch });
  const good = goodChangeMin(g);

  return (
    <PgFrame title="How far does a bad setting get?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A limit is typed in the wrong unit. The file is valid, so the schema check passes it. It goes out one region at a time with 1 minute between regions, and the alarm needs 3 minutes to notice. How many of the 6 regions get it?"
        options={[{ value: "1", label: "1" }, { value: "3", label: "3" }, { value: "6", label: "All 6" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.pushed} answer="3"
        explain="Three. They get it at minutes 0, 1 and 2, and the alarm rings at minute 3. The steps were shorter than the time needed to notice, so two of them told nobody anything."
      />
      {!st.pushed ? (
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "push" })}>Push the change</PgButton></div>
      ) : (
        <>
          <div className="pg-card">
            <span className="label">The mistake in the file</span>
            <PgChoice<MistakeId> label="Which mistake is in the change" value={st.mistake} onChange={(id) => dispatch({ type: "mistake", id })}
              options={MISTAKES.map((x) => ({ value: x.id, label: x.name }))} />
            <div className="pgc rcs-diff">
              <div className="pgc-line"><code>- {m.old}</code></div>
              <div className="pgc-line bad"><code>+ {m.next}</code></div>
            </div>
            <p className="pg-note">{m.story}</p>
          </div>

          <div className="pg-card">
            <span className="label">Your guards</span>
            <div className="rcs-ctl">
              <span className="rcs-k">Before</span>
              <span className="pg-actions">
                <label className="rcs-check"><input type="checkbox" checked={g.schema} onChange={(e) => set({ schema: e.target.checked })} /> Strict schema</label>
                <label className="rcs-check"><input type="checkbox" checked={g.replay} onChange={(e) => set({ replay: e.target.checked })} /> Replay yesterday’s traffic</label>
              </span>
              <span className="rcs-k">Rollout</span>
              <PgChoice<Shape> label="Shape of the rollout" value={g.shape} onChange={(shape) => set({ shape })}
                options={(Object.keys(SHAPE_NAME) as Shape[]).map((s) => ({ value: s, label: SHAPE_NAME[s] }))} />
              <span className="rcs-k">Wait</span>
              <PgChoice<string> label="Minutes to wait between steps" value={String(g.wait)} onChange={(v) => set({ wait: Number(v) })}
                options={WAITS.map((w) => ({ value: String(w), label: `${w} min` }))} />
              <span className="rcs-k bad">Break it</span>
              <PgChoice<string> label="How a failure is noticed" value={String(g.noticeMin)} onChange={(v) => set({ noticeMin: Number(v) })}
                options={[{ value: "3", label: "Alarm in 3 min" }, { value: "30", label: "No alarm, a customer calls after 30" }]} />
            </div>
            {g.shape === "all" && <p className="pg-note">All at once has no steps, so the wait has no effect.</p>}
          </div>

          <div className="pg-card">
            <span className="label">What each region saw</span>
            {o.stoppedBy ? (
              <p className="rcs-stop"><b>Refused before the rollout:</b> {m.refusal}. All six regions kept the old value.</p>
            ) : <Lanes o={o} g={g} />}
            <dl className="pg-stats">
              <div><dt>Got the change</dt><dd>{o.reached} of 6</dd></div>
              <div className={o.hit > 1 ? "bad" : ""}><dt>Had failures</dt><dd>{o.hit} of 6</dd></div>
              <div className={o.failed >= 2000 ? "bad" : ""}><dt>Payments failed</dt><dd>{n(o.failed)}</dd></div>
              <div><dt>A good change needs</dt><dd>{good} min</dd></div>
            </dl>
          </div>

          <div className="pg-card">
            <span className="label">The same guards against every mistake</span>
            <div className="rcs-all">
              {MISTAKES.map((x) => {
                const r = push(g, x.id);
                return (
                  <button key={x.id} aria-pressed={x.id === st.mistake} className={"rcs-row" + (r.stoppedBy ? " ok" : r.hit > 1 ? " bad" : "")} onClick={() => dispatch({ type: "mistake", id: x.id })}>
                    <span>{x.name}</span>
                    <span>{r.stoppedBy ? "stopped by a check" : `${plural(r.hit, "region")} hit`}</span>
                    <b>{r.stoppedBy ? "0" : n(r.failed)} failed</b>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="rcs-ch">{CHALLENGES.map((c) => { const d = challengeDone(st, c.id); return <li key={c.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{c.text}</li>; })}</ol>
          </div>

          <div className="pg-result" aria-live="polite">
            <span className="label">What your guards did</span>
            <p>{o.stoppedBy
              ? `“${m.name}” was refused, and no payment failed. A good change needs ${good} min to reach everyone.`
              : `“${m.name}” got to ${plural(o.reached, "region")}, hurt ${o.hit} and failed ${n(o.failed)} payments. A good change needs ${good} min to reach everyone.`}</p>
            <p className="pg-takeaway">{takeaway(o, g, st.mistake)}</p>
          </div>
        </>
      )}
      <p className="pg-note">Simplified: every region takes {PER_REGION} payments a minute, and undoing a change takes {UNDO_MIN} minutes everywhere at once.</p>
      <PgSources links={[
        { title: "the AWS article on safe, hands-off deployments", href: "https://aws.amazon.com/builders-library/automating-safe-hands-off-deployments/" },
        { title: "the SRE Workbook chapter on configuration design", href: "https://sre.google/workbook/configuration-design/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rcs-ctl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 10px; align-items: center; }
.rcs-ctl .pg-choice { justify-self: start; }
.rcs-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.rcs-k.bad { color: var(--pain); }
.rcs-check { display: inline-flex; gap: 6px; align-items: center; font-size: .92rem; }
.rcs-check input { accent-color: var(--accent); width: 16px; height: 16px; }
.rcs-diff code { font-size: .78rem; }
.rcs-lanes { display: grid; gap: 5px; }
.rcs-lane { display: grid; grid-template-columns: 5.6em minmax(0, 1fr) 5.4em; gap: 8px; align-items: center; font-size: .86rem; }
.rcs-name { overflow-wrap: anywhere; }
.rcs-track { position: relative; height: 18px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.rcs-track i { position: absolute; top: 0; bottom: 0; transition: left .3s, width .3s; }
.rcs-track .live, .rcs-legend .live { background: color-mix(in srgb, var(--accent) 38%, var(--surface)); }
.rcs-track .fail, .rcs-legend .fail { background: var(--pain); }
.rcs-track .mark { width: 2px; background: var(--ink); }
.rcs-lost { text-align: right; font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.rcs-lost.bad { color: var(--pain); font-weight: 600; }
.rcs-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
.rcs-axis b { font-weight: 400; }
.rcs-legend { margin: 0; font-size: .82rem; color: var(--ink-2); }
.rcs-legend i { display: inline-block; width: 10px; height: 10px; margin: 0 5px 0 8px; }
.rcs-legend i:first-child { margin-left: 0; }
.rcs-legend .mark { width: 2px; background: var(--ink); }
.rcs-stop { margin: 0; border-left: 3px solid var(--good); background: var(--good-bg); padding: 8px 10px; }
.rcs-all { display: grid; gap: 4px; }
.rcs-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr); gap: 8px; width: 100%; text-align: left; border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 6px 9px; font-size: .88rem; }
.rcs-row b { text-align: right; font-variant-numeric: tabular-nums; }
.rcs-row.ok { border-left-color: var(--good); }
.rcs-row.bad { border-left-color: var(--pain); }
.rcs-row[aria-pressed="true"] { outline: 1px solid var(--accent); }
.rcs-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.rcs-ch li.done { color: var(--good); }
@media (max-width: 560px) { .rcs-ctl { grid-template-columns: 1fr; } .rcs-lane { grid-template-columns: 4.9em minmax(0, 1fr) 4.8em; font-size: .8rem; } .rcs-lost { font-size: .64rem; } }
@media (prefers-reduced-motion: reduce) { .rcs-track i { transition: none; } }
`;
