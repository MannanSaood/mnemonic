"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ACCOUNTS, CHANGED, HIT, LINES, PER_LINE, TRIP,
  average, compare, found, init, isChanged, step,
  type Code, type LineState, type Policy, type Prediction,
} from "./model";

const NAMES: Record<LineState, string> = {
  ram: "in RAM", clean: "cached, clean", dirty: "cached, dirty", dropped: "dropped", written: "copied back",
};
const CODES: { value: Code; label: string }[] = [
  { value: "read", label: "Only read" },
  { value: "always", label: "Always store the flag" },
  { value: "check", label: "Store only if different" },
];

export default function SecondTripPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const done = st.cursor >= ACCOUNTS;
  const f = found(st);
  const c = compare(st);
  const missRate = st.cursor ? st.fetches / st.cursor : 0;
  const leaving = st.fetches ? st.backs / st.fetches : 0;
  const now = st.cursor ? average(st, st.cursor) : 0;

  return (
    <PgFrame title="The second trip" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question={`A sweep recomputes the "blocked" flag of ${ACCOUNTS} accounts and stores it. Every flag already has the right value. The accounts fill ${LINES} cache lines. How many lines does the CPU copy back to RAM?`}
        options={[{ value: "none", label: "None, nothing changed" }, { value: "lines", label: `${LINES}, every line` }, { value: "stores", label: `${ACCOUNTS}, one per store` }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.runs.some((r) => r.code === "always" && r.policy === "back" && r.changed === 0)}
        answer="lines"
        explain={`A store marks its line dirty, and the cache does not check whether the value is new. All ${LINES} lines are copied back, although RAM already holds the same bytes.`}
      />

      <div className="pg-req">
        <span className="label">What the loop does to each account</span>
        <PgChoice<Code> label="What the loop does" value={st.code} onChange={(v) => dispatch({ type: "code", value: v })} options={CODES} />
        <span className="label">Flags that really change</span>
        <PgChoice<string> label="Flags that really change" value={String(st.changed)} onChange={(v) => dispatch({ type: "changed", value: Number(v) })}
          options={CHANGED.map((n) => ({ value: String(n), label: String(n) }))} />
        {st.changed > 0 && st.changed < ACCOUNTS && (
          <PgChoice<string> label="Where the changing accounts are" value={st.together ? "t" : "s"} onChange={(v) => dispatch({ type: "together", value: v === "t" })}
            options={[{ value: "s", label: "Spread out" }, { value: "t", label: "Next to each other" }]} />
        )}
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "next" })}>Next account</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the sweep</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">{LINES} cache lines · {PER_LINE} accounts each · room for 4 in the cache</span>
        <div className="camwa-lines" role="list" aria-label="Cache lines">
          {st.lines.map((s, l) => (
            <div key={l} role="listitem" className={`camwa-line ${s}`} aria-label={`Line ${l + 1}: ${NAMES[s]}`}>
              <div className="camwa-cells" aria-hidden="true">
                {Array.from({ length: PER_LINE }, (_, k) => {
                  const i = l * PER_LINE + k;
                  return <i key={k} className={(isChanged(st, i) ? "new" : "") + (i === st.cursor - 1 && !done ? " at" : "")} />;
                })}
              </div>
              <span aria-hidden="true">{NAMES[s]}</span>
            </div>
          ))}
        </div>
        <p className="muted">A filled cell is an account whose flag changes in this sweep.</p>
      </div>

      <dl className="pg-stats">
        <div><dt>Lines fetched</dt><dd>{st.fetches}</dd></div>
        <div className={st.backs > 0 ? "bad" : ""}><dt>Copies back to RAM</dt><dd>{st.backs}</dd></div>
        <div><dt>Stores</dt><dd>{st.stores}</dd></div>
        <div><dt>Average per account</dt><dd>{st.cursor ? `${Math.round(now)} cycles` : "not run"}</dd></div>
      </dl>

      {st.cursor > 0 && (
        <div className="pg-card">
          <span className="label">Average access time, from your run</span>
          <p className="camwa-sum">
            {HIT} + {Math.round(missRate * 100)}% × ({TRIP} in + {Math.round(leaving * TRIP)} out) = <b>{now.toFixed(0)} cycles</b>
          </p>
          <p className="muted">Hit time + miss rate × miss penalty. Each trip counts as {TRIP} cycles here.</p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">What if: when does a store reach RAM?</span>
        <PgChoice<Policy> label="Write policy" value={st.policy} onChange={(v) => dispatch({ type: "policy", value: v })}
          options={[{ value: "back", label: "When the line leaves" }, { value: "through", label: "At once, every store" }]} />
        <span className="label">Try to</span>
        <ul className="camwa-list">
          {([
            [f.saved, "Store only if different, and copy nothing back."],
            [f.useless, `Change fewer than ${ACCOUNTS} flags so that checking first saves nothing.`],
            [f.packed, "Change 16 flags and copy back only 4 lines."],
            [f.through, "Send stores to RAM at once and count the trips."],
          ] as const).map(([ok, text]) => (
            <li key={text} className={ok ? "got" : ""}><span aria-hidden="true">{ok ? "■" : "□"}</span> {text}</li>
          ))}
        </ul>
      </div>

      {c && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your runs show</span>
          <p>
            Storing always made {c.always.stores} stores and {c.always.fetches + c.always.backs} trips to RAM.
            Checking first, with {c.check.changed} flags that changed, made {c.check.stores} stores and {c.check.fetches + c.check.backs} trips.
            The average went from {Math.round(c.always.average)} to {Math.round(c.check.average)} cycles.
          </p>
          <p className="pg-takeaway">A line you only read is dropped for free. A line you write costs a second trip, even if the value is the same. Count the lines you dirty.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the HMC CS105 cache simulator notes", href: "https://www.cs.hmc.edu/courses/2026/spring/cs105/lectures/lec21-caches2/" },
        { title: "Travis Downs on hardware store elimination", href: "https://travisdowns.github.io/blog/2020/05/13/intel-zero-opt.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.camwa-lines { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 6px; }
.camwa-line { border: 1px solid var(--line); padding: 5px; background: var(--surface); font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
.camwa-line.clean { border-color: var(--accent); color: var(--ink); }
.camwa-line.dirty { border-color: var(--pain); background: color-mix(in srgb, var(--pain) 14%, var(--surface)); color: var(--ink); }
.camwa-line.written { border-color: var(--pain); border-style: dashed; }
.camwa-line.dropped { border-style: dashed; }
.camwa-cells { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; margin-bottom: 4px; }
.camwa-cells i { height: 12px; border: 1px solid var(--line); background: var(--surface-2); }
.camwa-cells i.new { background: var(--ink-2); }
.camwa-cells i.at { outline: 2px solid var(--accent); }
.camwa-sum { font-family: var(--f-code); font-size: .85rem; overflow-wrap: anywhere; }
.camwa-list { list-style: none; padding-left: 0 !important; }
.camwa-list li.got { color: var(--good); }
`;
