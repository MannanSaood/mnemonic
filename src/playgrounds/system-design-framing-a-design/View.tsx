"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AGES, DESIGNS, PATHS, PLACES, READS, SHARDS, SIZES, WRITES, init, judge, nameOf, same, step, summary, winner,
  type Place, type ReadPath, type Req, type Verdict,
} from "./model";

const PATH_NAME: Record<ReadPath, string> = { sum: "Add up on read", cache: "Add up, then cache", total: "Running total on write" };
const PLACE_NAME: Record<Place, string> = { one: "One database", shards: `${SHARDS} shards` };
const readsLabel = (r: number) => (r < 1 ? "1 per 10" : String(r));
const ageLabel = (a: number) => (a ? `${a} s` : "none");
const sizeLabel = (g: number) => (g >= 1000 ? `${g / 1000} TB` : `${g} GB`);
const times = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function reason(v: Verdict): string {
  if (!v.fits) return "data does not fit";
  if (!v.fresh) return "number can be old";
  if (!v.carries) return `needs ${v.use.toFixed(1)}× the capacity`;
  return `${Math.max(1, Math.round(v.use * 100))}% busy`;
}

export default function FramingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const best = winner(s.req), mine = judge(s.built, s.req), sum = summary(s);
  const dial = (d: keyof Req, label: string, opts: readonly number[], show: (n: number) => string) => (
    <div className="fad-dial">
      <span className="pg-place">{label}</span>
      <PgChoice label={label} value={String(s.req[d])} options={opts.map((o) => ({ value: String(o), label: show(o) }))}
        onChange={(v) => dispatch({ type: "set", dial: d, value: Number(v) })} />
    </div>
  );

  return (
    <PgFrame title="One tile, six designs" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A “Sales today” tile is read 20 times per payment and may be 60 s old, so the team drew a cache. Now it must include the payment just taken. What should they do?"
        options={[{ value: "ttl", label: "Shorten the cache time" }, { value: "sum", label: "Add up on every read" }, { value: "total", label: "Keep a running total" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="total"
        explain="No cache time makes an old number exact, and adding up on all those reads needs far more than one database can do. Moving the work to the write meets both requirements."
      />

      <div className="pg-card">
        <span className="label">Requirements · {WRITES} payments/s</span>
        {dial("reads", "Tile reads per payment", READS, readsLabel)}
        {dial("age", "Delay allowed", AGES, ageLabel)}
        {dial("size", "Payments stored", SIZES, sizeLabel)}
      </div>

      <div className="pg-card">
        <span className="label">Designs · press one to make it your sketch</span>
        <div className="fad-map">
          {PLACES.map((p) => <span key={p} className="pg-place">{PLACE_NAME[p]}</span>)}
          {PATHS.flatMap((path) => PLACES.map((place) => {
            const d = { place, path }, v = judge(d, s.req), win = same(d, best), built = same(d, s.built);
            return (
              <button key={place + path} aria-pressed={built} onClick={() => dispatch({ type: "build", design: d })}
                className={"fad-cell" + (win ? " win" : v.ok ? "" : " out") + (built ? " mine" : "")}>
                <b>{PATH_NAME[path]}</b>
                <span className="fad-why">{v.ok ? "✓" : "✕"} {reason(v)}</span>
                <span className="fad-tags">{win && <i className="best">simplest that works</i>}{built && <i>your sketch</i>}</span>
              </button>
            );
          }))}
        </div>
        <p className="fad-now" aria-live="polite">
          {same(best, s.built) ? <><b>Your sketch is the simplest that works.</b> Change one requirement and see if it stays that way.</>
            : mine.ok ? <><b>Your sketch works, with more parts than needed.</b> {cap(nameOf(best))} is enough.</>
              : <><b>Your sketch no longer works: {reason(mine)}.</b> The simplest that does is {nameOf(best)}.</>}
        </p>
      </div>

      {sum.changes > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your run · {sum.found} of {DESIGNS.length} designs have won</span>
          <p>
            You changed a requirement {times(sum.changes, "time")}, and the best design changed {times(sum.flips, "time")}.
            {" "}Your sketch, {nameOf(s.built)}, works for {sum.held} of the {sum.sets} requirement sets you tried and is the simplest choice for {sum.best}.
          </p>
          <p className="pg-takeaway">No design here is best by itself. Settle reads per write, allowed delay and data size first, and the choice is mostly made.</p>
        </div>
      )}
      <p className="fad-note">
        Assumed: adding up a day costs 20 single-row reads, a database does 5,000 of those a second and holds 2 TB, and 2,000 sellers are watching. Measure your own.
      </p>

      <PgSources links={[
        { title: "the Caching Tactic Explorer", href: "https://dmccreary.github.io/atam/sims/caching-tactic-explorer/" },
        { title: "Feeding Frenzy, a paper on when to do work on write", href: "https://sns.cs.princeton.edu/assets/papers/2010-sigmod-silberstein.pdf" },
      ]} />
    </PgFrame>
  );
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

const CSS = `
.fad-dial { display: grid; grid-template-columns: 13em minmax(0, 1fr); gap: 4px 10px; align-items: center; justify-items: start; }
.fad-map { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.fad-cell { display: grid; gap: 3px; align-content: start; text-align: left; padding: 8px 10px; min-width: 0; min-height: 84px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); transition: border-color .25s var(--ease), background .25s var(--ease); }
.fad-cell b { font-size: .92rem; line-height: 1.25; }
.fad-cell.out { background: transparent; border-style: dashed; color: var(--ink-2); }
.fad-cell.out .fad-why { color: var(--pain); }
.fad-cell.win { border-color: var(--good); background: var(--good-bg); }
.fad-cell.mine { outline: 2px solid var(--accent); outline-offset: 1px; }
.fad-why { font-size: .84rem; }
.fad-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.fad-tags i { font-style: normal; font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; letter-spacing: .04em; color: var(--accent); }
.fad-tags i.best { color: var(--good); }
.fad-now { margin: 0; }
.fad-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (max-width: 640px) { .fad-dial { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .fad-cell { transition: none; } }
`;
