"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, HAND_SETUP, N, ROUNDS, RUN, STARVE, WAKE, find, init, revealed, simulate, step, total,
  type Guess, type Hold, type Pause, type Policy, type Result,
} from "./model";

const CSS = `
.gmi-tl { width: 100%; height: auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.gmi-tl text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.gmi-tl .on { fill: var(--accent); }
.gmi-tl .row { stroke: var(--line); }
.gmi-tl .ms { stroke: var(--pain); stroke-dasharray: 4 3; }
.gmi-set { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
.gmi-set > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.gmi-q { margin: 0; font-size: .94rem; }
.gmi-q b.late { color: var(--pain); }
.gmi-scroll { overflow-x: auto; }
.gmi-runs { width: 100%; border-collapse: collapse; font-size: .84rem; }
.gmi-runs th, .gmi-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.gmi-runs th:first-child, .gmi-runs td:first-child { text-align: left; }
.gmi-runs th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.gmi-runs td.bad { color: var(--pain); font-weight: 700; }
.gmi-runs tr.cur td { background: var(--hl); }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "same", label: "About the same number" },
  { value: "half", label: "Fewer than half" },
  { value: "more", label: "More, since nobody is stuck" },
];
const PNAME: Record<Policy, string> = { open: "Always leave it open", hand: "Always hand it over", go: "Go's rule" };
const PNOTE: Record<Policy, string> = {
  open: "The goroutine that just let go is running, so it is back at the lock before a sleeper can wake up.",
  hand: `Every turn first waits ${WAKE} µs for a sleeper to get going, and nobody holds the lock meanwhile.`,
  go: "Open while everybody has waited less than 1 ms. Once a waiter has waited longer, the lock is handed over in order until the queue has caught up.",
};
const n = (x: number) => Math.round(x).toLocaleString("en-US");
const time = (us: number) => (us >= 1000 ? `${(us / 1000).toFixed(1)} ms` : `${us} µs`);

function Timeline({ r, to, label }: { r: Result; to: number; label: string }) {
  const W = 560, L = 30, ROW = 20;
  const x = (t: number) => L + (t / to) * (W - L - 6);
  const rects = Array.from({ length: N }, (_, who) => {
    const out: { from: number; to: number }[] = [];
    for (const s of r.spans) {
      if (s.who !== who || s.from >= to) continue;
      const last = out[out.length - 1];
      if (last && s.from - last.to <= 1) last.to = Math.min(s.to, to);
      else out.push({ from: s.from, to: Math.min(s.to, to) });
    }
    return out;
  });
  return (
    <svg className="gmi-tl" viewBox={`0 0 ${W} ${N * ROW + 24}`} role="img" aria-label={label}>
      {rects.map((list, who) => (
        <g key={who}>
          <line className="row" x1={L} x2={W} y1={(who + 1) * ROW} y2={(who + 1) * ROW} />
          <text x={6} y={who * ROW + 14}>G{who + 1}</text>
          {list.map((s) => <rect key={s.from} className="on" x={x(s.from)} y={who * ROW + 4} width={Math.max(0.6, x(s.to) - x(s.from))} height={ROW - 8} />)}
        </g>
      ))}
      {STARVE < to && <><line className="ms" x1={x(STARVE)} x2={x(STARVE)} y1={0} y2={N * ROW} /><text x={x(STARVE)} y={N * ROW + 16} textAnchor="middle">1 ms</text></>}
      <text x={W - 6} y={N * ROW + 16} textAnchor="end">{time(to)}</text>
    </svg>
  );
}

export default function MutexInternals() {
  const { state: st, dispatch } = useModel(step, init);
  const hand = simulate(HAND_SETUP, st.choices, Infinity);
  const front = hand.queue[0];
  const wait = front ? hand.at - front.since : 0;
  const over = st.choices.length >= ROUNDS;
  const shown = st.shown ? simulate(st, st.policy) : null;
  const open = find(st, "open"), given = find(st, "hand"), go = find(st, "go");
  return (
    <PgFrame title="Unlock desk" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Four goroutines loop on one mutex. A goroutine that finds it taken goes to sleep in a queue, and waking it takes {WAKE} µs.{" "}
        <b>At every unlock someone decides: leave the lock open to whoever is quickest, or hand it to the front of the queue. Be that someone.</b>
      </p>

      <div className="pg-card">
        <span className="label">By hand: each turn holds the lock for {HAND_SETUP.hold} µs</span>
        <Timeline r={hand} to={Math.max(1400, hand.at)} label="Who held the lock during your unlocks" />
        <p className="gmi-q" role="status">
          {over ? (
            <>In {st.choices.length} unlocks you handed the lock over {hand.handed} times. {total(hand)} turns took {time(hand.at)}. The longest wait was <b className={hand.worst > STARVE ? "late" : ""}>{time(hand.worst)}</b>, by G{hand.worstWho + 1}.</>
          ) : (
            <>G{hand.holder + 1} is unlocking at {time(hand.at)}. G{front.who + 1} is at the front and has waited <b className={wait > STARVE ? "late" : ""}>{time(wait)}</b>.{wait > STARVE && " Go would hand it over by now."}</>
          )}
        </p>
        <div className="pg-actions">
          {over ? <PgButton onClick={() => dispatch({ type: "again" })}>Try 12 other decisions</PgButton> : (
            <>
              <PgButton onClick={() => dispatch({ type: "choose", choice: "open" })}>Leave it open</PgButton>
              <PgButton onClick={() => dispatch({ type: "choose", choice: "hand" })}>Hand it to G{front.who + 1}</PgButton>
              <span className="muted">unlock {st.choices.length + 1} of {ROUNDS}</span>
            </>
          )}
        </div>
      </div>

      <PgPredict<Guess>
        question="Now the turns are short, 2 µs each. A rule hands the lock over at every unlock, so nobody is ever passed. How many turns fit in 10 ms, compared with always leaving it open?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain={`Each handover leaves the lock idle for ${WAKE} µs while a sleeper wakes, and a turn is only 2 µs of work. Perfect order costs more than the work itself.`}
      />

      <div className="pg-card">
        <span className="label">By rule: {time(RUN)} on the same lock</span>
        <div className="gmi-set">
          <div><span className="label">Lock held</span><PgChoice<string> label="How long each turn holds the lock" value={String(st.hold)} options={[2, 20, 100].map((h) => ({ value: String(h), label: `${h} µs` }))} onChange={(h) => dispatch({ type: "set", hold: Number(h) as Hold })} /></div>
          <div><span className="label">Away before asking again</span><PgChoice<string> label="Time between unlock and the next lock" value={String(st.pause)} options={[1, 10].map((p) => ({ value: String(p), label: `${p} µs` }))} onChange={(p) => dispatch({ type: "set", pause: Number(p) as Pause })} /></div>
        </div>
        <div className="pg-actions">
          {(["open", "hand", "go"] as Policy[]).map((p) => <PgButton key={p} primary={p === "go"} onClick={() => dispatch({ type: "run", policy: p })}>{PNAME[p]}</PgButton>)}
        </div>
        {shown && (
          <>
            <Timeline r={shown} to={2500} label={`${PNAME[st.policy]}: who held the lock in the first 2.5 ms`} />
            <p className="gmi-q" role="status"><b>{PNAME[st.policy]}.</b> {PNOTE[st.policy]} Turns per goroutine: {shown.turns.map(n).join(", ")}.</p>
          </>
        )}
        {st.runs.length > 0 && (
          <div className="gmi-scroll">
            <table className="gmi-runs">
              <thead><tr><th scope="col">Rule · held · away</th><th scope="col">Turns</th><th scope="col">Longest wait</th><th scope="col">Fewest turns</th></tr></thead>
              <tbody>
                {st.runs.map((r) => (
                  <tr key={r.key} className={r.key === st.shown ? "cur" : ""}>
                    <td>{PNAME[r.policy]} · {r.hold} · {r.pause}</td><td>{n(r.turns)}</td>
                    <td className={r.worst > 2 * STARVE ? "bad" : ""}>{time(r.worst)}</td><td className={r.least === 0 ? "bad" : ""}>{n(r.least)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && given && go ? (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            With {st.hold} µs turns and {st.pause} µs away: leaving it open gave {n(open.turns)} turns and a longest wait of {time(open.worst)}. Handing over gave {n(given.turns)} turns and {time(given.worst)}. Go&apos;s rule gave {n(go.turns)} turns and {time(go.worst)}, with {n(go.handed)} handovers.
          </p>
          <p className="pg-takeaway">
            {st.pause === 10
              ? "The goroutine that lets go stays away long enough for a sleeper to wake, so nobody is starved and Go never has to step in. The best cure for an unfair lock is to not come straight back to it."
              : given.turns < open.turns * 0.7
                ? "Go keeps almost all of the speed and puts a limit on the wait. The limit is about 1 ms, not zero, so a hot lock can still add a millisecond to a request."
                : "With long turns, fairness is nearly free, because the wake-up is small beside the work. The waits are long for everybody, so make the turns shorter."}
          </p>
        </div>
      ) : st.runs.length > 0 && <p className="pg-note">Run all three rules on these settings to compare them.</p>}

      <p className="pg-note">
        A model of the rule in Go&apos;s source. The {WAKE} µs wake-up is an assumption, and brief spinning before a goroutine sleeps is left out. Real goroutines are less regular, so real runs are messier.
      </p>
      <PgSources links={[
        { title: "Go's mutex source", href: "https://go.dev/src/internal/sync/mutex.go" },
        { title: "the lock unfairness report, Go issue 13086", href: "https://github.com/golang/go/issues/13086" },
        { title: "Go sync.Mutex: Normal and Starvation Mode", href: "https://victoriametrics.com/blog/go-sync-mutex/" },
      ]} />
    </PgFrame>
  );
}
