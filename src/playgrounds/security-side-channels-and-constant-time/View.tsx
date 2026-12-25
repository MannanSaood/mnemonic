"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL, LEN, SYMBOLS, best, goals, init, step, type Attempt, type Bar, type Compare, type Delay, type State } from "./model";

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const TIMES = [1, 30, 1000];

function Bars({ bars, pick }: { bars: Bar[]; pick: (symbol: string) => void }) {
  const lo = Math.min(...bars.map((b) => b.ns)), hi = Math.max(...bars.map((b) => b.ns));
  const top = best(bars);
  return (
    <div className="ssc-bars" role="group" aria-label="Average reply time for each character. Choose one.">
      {bars.map((b) => (
        <button key={b.symbol} className={b.symbol === top ? "top" : ""} onClick={() => pick(b.symbol)}
          aria-label={`${b.symbol}: ${num(b.ns)} nanoseconds${b.yes ? ", accepted" : b.symbol === top ? ", the slowest" : ""}`}>
          <i style={{ height: `${hi === lo ? 35 : 15 + (85 * (b.ns - lo)) / (hi - lo)}%` }} />
          <b>{b.symbol}</b>
        </button>
      ))}
    </div>
  );
}

function reading(s: State, bars: Bar[]): string {
  const yes = bars.find((b) => b.yes);
  if (yes) return `The server said yes to ${yes.symbol}. For the last character you need no clock.`;
  const ns = bars.map((b) => b.ns).sort((a, b) => b - a);
  if (ns[0] === ns[15]) return s.compare === "constant"
    ? `All 16 took ${num(ns[0])} ns. The server did the same work each time, so there is nothing to read.`
    : `All 16 took ${num(ns[0])} ns. None got further than the others, so an earlier character must be wrong. Take one back.`;
  return `Slowest ${num(ns[0])} ns, next ${num(ns[1])} ns. ${s.delay === "none"
    ? "The slow one was compared for one character longer, because its first characters are all right."
    : s.compare === "constant" ? "The differences are the random delay and nothing else."
      : s.repeat === 1 ? "The random delay is much larger than the 100 ns you are looking for."
        : s.repeat < 1000 ? "Averaging has shrunk the noise, and it is still about as large as the signal." : "The delay has averaged out to about the same for all of them. What is left is the comparison."}`;
}

const setting = (d: Attempt) => `${d.compare === "early" ? "Stops early" : "Same work"}${d.delay === "random" ? ", random delay" : ""}, asked ${d.repeat === 1 ? "once" : `${num(d.repeat)} times`}`;

function Result({ s }: { s: State }) {
  const won = s.done.find((d) => d.yes), slow = s.done.find((d) => d.yes && d.delay === "random"), flat = s.done.find((d) => d.compare === "constant" && !d.yes);
  return (
    <p className="pg-takeaway">
      {won && <>You found the token {won.guess} with {num(won.requests)} requests. Without a clock it could take {num(ALL)}. </>}
      {slow && slow !== won && <>A random delay raised the price to {num(slow.requests)} requests and did not stop you. </>}
      {flat && <>Against the comparison that always does the same work, {num(flat.requests)} requests got you {flat.guess}, which is wrong. </>}
      The time an answer takes is part of the answer. Compare secrets with the function your library offers for it.
    </p>
  );
}

type G = "all" | "half" | "few";

export default function SideChannelPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s), full = s.picked.length === LEN, last = s.done[s.done.length - 1];

  return (
    <PgFrame title="Read a secret from the clock" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<G>
        question={`A server checks a ${LEN}-character token made of 0-9 and a-f. It answers only yes or no, and you can time the answer. How many guesses do you need?`}
        options={[
          { value: "all", label: "Up to 16.7 million" },
          { value: "half", label: "A few thousand" },
          { value: "few", label: "Under a hundred" },
        ]}
        value={guess} onChange={setGuess} answer="few" revealed={s.done.some((d) => d.yes)}
        explain={`The comparison stops at the first wrong character, so a slower "no" means that you got further. You solve one character at a time: 16 guesses, ${LEN} times over.`}
      />

      <div className="ssc-controls">
        <div><span className="label">The comparison</span>
          <PgChoice<Compare> label="How the server compares" value={s.compare} onChange={(value) => dispatch({ type: "compare", value })}
            options={[{ value: "early", label: "Stops at the first wrong one" }, { value: "constant", label: "Always checks all" }]} />
        </div>
        <div><span className="label">Before it answers</span>
          <PgChoice<Delay> label="Delay before the answer" value={s.delay} onChange={(value) => dispatch({ type: "delay", value })}
            options={[{ value: "none", label: "No delay" }, { value: "random", label: "Waits a random time" }]} />
        </div>
        <div><span className="label">You send each guess</span>
          <PgChoice<string> label="Times each guess is sent" value={String(s.repeat)} onChange={(v) => dispatch({ type: "repeat", value: Number(v) })}
            options={TIMES.map((t) => ({ value: String(t), label: t === 1 ? "Once" : `${num(t)} times` }))} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Your token so far</span>
        <div className="ssc-token" aria-label={`Picked so far: ${s.picked || "nothing"}`}>
          {Array.from({ length: LEN }, (_, i) => <span key={i} className={i < s.picked.length ? "set" : i === s.picked.length ? "now" : ""}>{s.picked[i] ?? "?"}</span>)}
          <em>{num(s.requests)} requests</em>
        </div>
        <div className="pg-actions">
          {full
            ? <PgButton primary onClick={() => dispatch({ type: "restart" })}>Start again</PgButton>
            : <PgButton primary onClick={() => dispatch({ type: "measure" })}>Time all 16 at position {s.picked.length + 1}</PgButton>}
          <PgButton onClick={() => dispatch({ type: "finish" })}>Do all six for me</PgButton>
          <PgButton onClick={() => dispatch({ type: "back" })} disabled={full || s.picked.length === 0}>Take one back</PgButton>
        </div>
        <div aria-live="polite">
          {s.bars && <><Bars bars={s.bars} pick={(symbol) => dispatch({ type: "pick", symbol })} /><p className="ssc-small">{reading(s, s.bars)} <b>Pick a bar.</b></p></>}
          {full && last && <p className={"ssc-out" + (last.yes ? " bad" : "")}><b>{last.yes ? "Yes. " : "No. "}</b>{last.yes ? `${last.guess} is the token.` : `${last.guess} is not the token, and the clock gave you no way to know where it went wrong.`}</p>}
        </div>
      </div>

      {s.done.length > 0 && (
        <div className="pg-result">
          <span className="label">Your attempts</span>
          <ul className="ssc-list">
            {s.done.slice(-4).map((d, i) => <li key={s.done.length + "-" + i}><span>{setting(d)}</span><span>{num(d.requests)} requests</span><b className={d.yes ? "bad" : "good"}>{d.yes ? "token found" : "wrong token"}</b></li>)}
          </ul>
          <Result s={s} />
        </div>
      )}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="ssc-goals">
          <li className={g.found ? "done" : ""}>{g.found ? "✓" : "○"} Find the token from reply times alone.</li>
          <li className={g.hidden ? "done" : ""}>{g.hidden ? "✓" : "○"} Add a random delay and fail with one request for each guess.</li>
          <li className={g.averaged ? "done" : ""}>{g.averaged ? "✓" : "○"} Beat the random delay.</li>
          <li className={g.constant ? "done" : ""}>{g.constant ? "✓" : "○"} Make the server safe, and check that you cannot get in.</li>
        </ul>
      </div>

      <p className="muted ssc-small">The server is a function on this page and its times are simulated: 100 ns for each character compared, far more than a real comparison needs. The bars are zoomed in to show the differences. {SYMBOLS.length} characters and {LEN} places keep it short, and real signatures are much longer.</p>

      <PgSources links={[
        { title: "Crypto Lab: Timing Oracle", href: "https://systemslibrarian.github.io/crypto-lab-timing-oracle/" },
        { title: "Remote Timing Attacks are Practical", href: "https://www.usenix.org/legacy/events/sec03/tech/brumley/brumley_html/index.html" },
      ]} />

      <style>{`
        .ssc-controls { display: flex; flex-wrap: wrap; gap: 10px 24px; }
        .ssc-controls > * { display: grid; gap: 4px; align-content: start; justify-items: start; }
        .ssc-token { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; font-family: var(--f-code); margin: 4px 0 8px; }
        .ssc-token span { width: 32px; height: 36px; display: grid; place-items: center; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); }
        .ssc-token span.set { color: var(--ink); font-weight: 700; }
        .ssc-token span.now { outline: 2px solid var(--accent); outline-offset: -2px; }
        .ssc-token em { font-style: normal; font-size: .8rem; margin-left: 8px; }
        .ssc-bars { display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 2px; margin-top: 10px; }
        .ssc-bars button { display: grid; grid-template-rows: 90px auto; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 0 1px 2px; min-width: 0; justify-items: stretch; }
        .ssc-bars i { align-self: end; background: var(--ink-2); opacity: .55; display: block; }
        .ssc-bars .top i { background: var(--accent); opacity: 1; }
        .ssc-bars b { font-family: var(--f-code); font-size: .8rem; text-align: center; }
        .ssc-small { font-size: .8rem; margin: 6px 0 0; }
        .ssc-out { border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; margin: 8px 0 0; font-size: .95rem; }
        .ssc-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .ssc-list { list-style: none; padding: 0 !important; margin: 0 0 8px; font-size: .85rem; }
        .ssc-list li { display: flex; flex-wrap: wrap; gap: 2px 12px; border-bottom: 1px solid var(--line); padding: 4px 0; margin: 0; }
        .ssc-list li b { margin-left: auto; }
        .ssc-list .bad { color: var(--pain); }
        .ssc-list .good { color: var(--good); }
        .ssc-goals { list-style: none; padding-left: 0 !important; }
        .ssc-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
