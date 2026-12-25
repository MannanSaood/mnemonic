"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DAYS, LINE, PER_DAY, RUNS, chance, init, many, revealed, step, test, verdict, type Lift, type Rule } from "./model";

const W = 340, H = 150, TOP = 3.4;
const X = (d: number) => 30 + ((d - 1) / (DAYS - 1)) * (W - 40), Y = (z: number) => 8 + ((TOP - Math.max(-TOP, Math.min(TOP, z))) / (2 * TOP)) * (H - 28);
const NAMES: Record<Rule, string> = { daily: "Look every day, stop at the first good result", end: `Look once, on day ${DAYS}` };

export default function OfflineOnline() {
  const { state: s, dispatch } = useModel(step, init);
  const days = test(s.seed, s.lift), now = days[s.day - 1], last = days[DAYS - 1], v = verdict(now.z), real = s.lift > 0;
  const n = now.n, count = (r: Rule, what: "win" | "loss") => many(s.lift, r).filter((x) => x === what).length;
  const wrong = (r: Rule) => count(r, "win") + count(r, "loss");
  return (
    <PgFrame title="A test between two equal pages" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Both sides of a test are exactly the same. You look every day for 28 days and stop as soon as the gap would happen by chance in less than 5% of cases. How often do you find a “winner”?"
        options={[{ value: "5", label: "about 5%" }, { value: "10", label: "about 10%" }, { value: "25", label: "about 25%" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={revealed(s)} answer="25"
        explain="50 of 200 tests between equal sides had a winner or a loser. 5% holds for one look. You looked up to 28 times, and each look is a new chance to be fooled." />

      <div className="pg-req">
        <PgChoice label="What is true" value={String(s.lift)} options={[{ value: "0", label: "B is the same as A" }, { value: "0.004", label: "B sells 10% more" }]} onChange={(x) => dispatch({ type: "lift", value: +x as Lift })} />
        <svg viewBox={`0 0 ${W} ${H}`} className="mlab-plot" role="img" aria-label={`Day ${s.day}: gap of ${now.z.toFixed(1)} standard errors.`}>
          <rect x={30} width={W - 40} y={Y(TOP)} height={Y(LINE) - Y(TOP)} className="zone" /><rect x={30} width={W - 40} y={Y(-LINE)} height={Y(-TOP) - Y(-LINE)} className="zone" />
          <line x1={30} x2={W - 10} y1={Y(0)} y2={Y(0)} className="axis" />
          <text x={26} y={Y(0) + 3} textAnchor="end">0</text><text x={W - 12} y={Y(LINE) - 4} textAnchor="end">B looks better</text><text x={W - 12} y={Y(-LINE) + 11} textAnchor="end">A looks better</text>
          <text x={30} y={H - 4}>day 1</text><text x={W - 10} y={H - 4} textAnchor="end">day {DAYS}</text>
          {s.stopped && s.day < DAYS && <polyline points={days.slice(s.day - 1).map((d, i) => `${X(s.day + i)},${Y(d.z)}`).join(" ")} className="later" />}
          <polyline points={days.slice(0, s.day).map((d, i) => `${X(i + 1)},${Y(d.z)}`).join(" ")} className="path" />
          <circle cx={X(s.day)} cy={Y(now.z)} r={4} className={v === "none" ? "" : "hot"} />
        </svg>
        <p aria-live="polite">Day {s.day}. A: <b>{now.a.toLocaleString("en-US")}</b> buyers, B: <b>{now.b.toLocaleString("en-US")}</b>, of {n.toLocaleString("en-US")} visitors each. If both were equal, a gap like this would come up in <b>{(chance(now.z) * 100).toFixed(0)}%</b> of tests.{v !== "none" && !s.stopped && ` ${v === "win" ? "B" : "A"} looks like a winner. Stop now?`}</p>
        <div className="pg-actions">
          <PgButton primary disabled={s.stopped} onClick={() => dispatch({ type: "day", by: 1 })}>Next day</PgButton>
          <PgButton disabled={s.stopped} onClick={() => dispatch({ type: "day", by: DAYS })}>Wait until day {DAYS}</PgButton>
          <PgButton disabled={s.stopped} onClick={() => dispatch({ type: "stop" })}>Stop and decide</PgButton>
          <PgButton onClick={() => dispatch({ type: "new" })}>New test</PgButton>
        </div>
        {s.stopped && <p aria-live="polite">{s.day === DAYS ? (v === "none" ? "The test ends without a winner." : `The test ends with ${v === "win" ? "B" : "A"} as the winner.`) : `You stopped on day ${s.day} with ${v === "none" ? "no winner" : v === "win" ? "B as the winner" : "A as the winner"}. The pale line shows what would have come. On day ${DAYS} there is ${verdict(last.z) === "none" ? "no winner" : `a winner: ${last.z > 0 ? "B" : "A"}`}.`} {real ? "In truth B is better." : "In truth both are the same."}</p>}
      </div>

      <div className="pg-sides">
        {(["daily", "end"] as const).map((r) => (
          <div className="pg-side" key={r}>
            <span className="label">{NAMES[r]}</span>
            {s.ran.includes(r) ? <>
              <div className="mlab-runs" aria-hidden="true">{many(s.lift, r).map((x, i) => <i key={i} className={x === "none" ? "" : (real && x === "win") ? "good" : "bad"} />)}</div>
              <p aria-live="polite">{real ? <>B was found in <b>{count(r, "win")}</b> of {RUNS} tests{count(r, "loss") > 0 && <>, and A was called better in <b>{count(r, "loss")}</b></>}.</> : <><b>{wrong(r)}</b> of {RUNS} tests found a winner that does not exist.</>}</p>
            </> : <PgButton onClick={() => dispatch({ type: "run", rule: r })}>Run {RUNS} tests like this</PgButton>}
          </div>
        ))}
      </div>

      {s.ran.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your tests</span>
          <p>{real ? "B is really better." : "Both sides are the same."} {s.ran.map((r) => `${r === "daily" ? "With a daily look" : "With one look at the end"}, ${real ? count(r, "win") : wrong(r)} of ${RUNS} tests had ${real ? "the right winner" : "a false winner"}.`).join(" ")}</p>
          <p className="pg-takeaway">Write down the goal, the number of visitors and the last day before you start. Until then, a good result is only a good day.</p>
        </div>
      )}
      <p className="pg-note">Simulated visitors: {PER_DAY.toLocaleString("en-US")} a day on each side, and 4% of them buy.</p>
      <PgSources links={[{ title: "How Not To Run an A/B Test", href: "https://www.evanmiller.org/how-not-to-run-an-ab-test.html" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlab-plot { width: 100%; max-width: 560px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlab-plot text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlab-plot .zone { fill: var(--pain-bg); }
.mlab-plot .axis { stroke: var(--ink-2); stroke-dasharray: 3 3; }
.mlab-plot polyline { fill: none; stroke-width: 2; }
.mlab-plot .path { stroke: var(--accent); }
.mlab-plot .later { stroke: var(--ink-2); opacity: .45; }
.mlab-plot circle { fill: var(--accent); }
.mlab-plot circle.hot { fill: var(--pain); }
.mlab-runs { display: grid; grid-template-columns: repeat(20, minmax(0, 1fr)); gap: 2px; }
.mlab-runs i { aspect-ratio: 1; background: var(--surface-2); border: 1px solid var(--line); }
.mlab-runs i.bad { background: var(--pain); border-color: var(--pain); }
.mlab-runs i.good { background: var(--good); border-color: var(--good); }
@media (max-width: 560px) { .mlab-plot + p { font-size: .95rem; } }
`;
