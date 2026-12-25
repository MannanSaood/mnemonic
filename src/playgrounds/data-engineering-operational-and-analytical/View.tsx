"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PLACES, QUESTIONS, RATE, SIZES, SLOW_LIMIT, enough, init, result, step, time, type Place, type Question } from "./model";

const NAME: Record<Place, string> = { live: "Live database", replica: "Read replica", warehouse: "Warehouse" };
const SUB: Record<Place, string> = { live: "the one that serves the shop", replica: "a copy that follows it", warehouse: "stored by column, loaded at 02:00" };

export default function TwoKinds() {
  const { state: s, dispatch } = useModel(step, init);
  const best = enough(s), live = result(s, "live"), q = QUESTIONS[s.question];
  return (
    <PgFrame title="Where should this report run?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="It is 15:00 on the day of a sale, and a checkout takes 100 ms. Someone runs the yearly report on the live database. How long does a checkout take now?"
        options={[{ value: "same", label: "About the same" }, { value: "two", label: "Twice as long" }, { value: "eight", label: "Eight times as long" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.revealed} answer="eight"
        explain="The report changes nothing and holds no lock that matters. It uses the disk, and every checkout now waits in the same queue." />

      <div className="pg-req">
        <span className="label">The question</span>
        <PgChoice<Question> label="Question" value={s.question} options={(["year", "tonight"] as const).map((v) => ({ value: v, label: QUESTIONS[v].label }))} onChange={(value) => dispatch({ type: "question", value })} />
        <label className="deop-size">
          <span><b>{SIZES[s.size]} million</b> orders in the table. Set your own size.</span>
          <input type="range" min={0} max={SIZES.length - 1} value={s.size} aria-valuetext={`${SIZES[s.size]} million orders`} onChange={(e) => dispatch({ type: "size", value: Number(e.target.value) })} />
        </label>
        <PgChoice label="Load on the shop" value={s.sale ? "sale" : "quiet"} options={[{ value: "quiet", label: `Quiet day, ${RATE.quiet} checkouts/s` }, { value: "sale", label: `Sale, ${RATE.sale} checkouts/s` }]} onChange={(v) => dispatch({ type: "sale", on: v === "sale" })} />
        <p className="muted">The answer may be {q.ageText} old. The report should take 5 minutes at most.</p>
      </div>

      <div className="deop-places" aria-live="polite">
        {PLACES.map((p) => {
          const r = result(s, p), ran = s.ran.includes(p);
          return (
            <section key={p} className={"deop-place" + (ran ? (r.ok ? " ok" : " bad") : "")}>
              <h4>{NAME[p]}</h4>
              <p className="muted">{SUB[p]}</p>
              {ran ? (
                <dl>
                  <div className={r.shopOk ? "" : "no"}><dt>Checkout</dt><dd><i style={{ width: `${Math.max(4, r.checkout / 8)}%` }} />{r.checkout} ms{!r.shopOk && ` for ${time(r.seconds)}`}</dd></div>
                  <div className={r.timeOk ? "" : "no"}><dt>Report ready</dt><dd>{time(r.seconds)}</dd></div>
                  <div className={r.ageOk ? "" : "no"}><dt>Data age</dt><dd>{p === "live" ? "now" : p === "replica" ? `up to ${time(r.age)}` : time(r.age)}</dd></div>
                </dl>
              ) : <button className="pg-btn" onClick={() => dispatch({ type: "run", place: p })}>Run it here</button>}
              {ran && <strong>{r.ok ? "Good enough" : "Not good enough"}</strong>}
            </section>
          );
        })}
      </div>

      {s.ran.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>{SIZES[s.size]} million orders, {s.sale ? "during a sale" : "on a quiet day"}. On the live database this report slows {live.slowed.toLocaleString("en")} checkouts{live.shopOk ? `, over ${time(live.seconds)}. Nobody will mind.` : `, from ${live.normal} to ${live.checkout} ms.`} {best ? `The simplest place that is good enough: ${NAME[best].toLowerCase()}.` : "None of the three is good enough. Ask for less data, or accept an older answer."}</p>
          <p className="pg-takeaway">Ask two things: how much does it read, and how old may the answer be? Move the report when it hurts, and only as far as it has to go.</p>
        </div>
      )}
      <PgSources links={[{ title: "Why DuckDB", href: "https://duckdb.org/why_duckdb" }, { title: "Fundamentals of Data Engineering", href: "https://www.oreilly.com/library/view/fundamentals-of-data/9781098108298/" }]} />
      <p className="pg-note">A small simulation of one shared disk, with round numbers of our own. We call the shop hurt when checkouts are slow for more than {SLOW_LIMIT} seconds.</p>
    </PgFrame>
  );
}

const CSS = `
.deop-size { display: grid; gap: 4px; }
.deop-size input { width: 100%; accent-color: var(--accent); }
.deop-places { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.deop-place { border: 1px solid var(--line); background: var(--bg); padding: 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.deop-place.ok { border-color: var(--good); }
.deop-place.bad { border-color: var(--pain); }
.deop-place h4 { margin: 0; }
.deop-place .pg-btn { justify-self: start; }
.deop-place dl { margin: 0; display: grid; gap: 6px; }
.deop-place dl div { display: grid; gap: 1px; }
.deop-place dt { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); }
.deop-place dd { margin: 0; font-family: var(--f-code); font-size: .82rem; }
.deop-place dd i { display: block; height: 6px; background: var(--accent); transition: width .3s; }
.deop-place .no dd { color: var(--pain); }
.deop-place .no dd i { background: var(--pain); }
.deop-place strong { font-size: .86rem; color: var(--good); }
.deop-place.bad strong { color: var(--pain); }
@media (max-width: 640px) { .deop-places { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .deop-place dd i { transition: none; } }
`;
