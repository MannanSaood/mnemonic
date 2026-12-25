"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, INFO, SITES, compiled, copies, init, logCost, step, total,
  type Design, type Guess, type State,
} from "./model";

const CSS = `
.rgn-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); gap: 12px; }
.rgn-sites { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rgn-site { width: 100%; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; display: grid; gap: 1px; color: var(--ink-2); }
.rgn-site[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); color: var(--ink); }
.rgn-site code { background: none; padding: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.rgn-site small { font-family: var(--f-code); font-size: .62rem; letter-spacing: .04em; }
.rgn-fns { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.rgn-fns li { border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; display: grid; gap: 3px; }
.rgn-fns li.core { border-color: var(--good); }
.rgn-fns code { background: none; padding: 0; font-size: .7rem; overflow-wrap: anywhere; }
.rgn-fns small { font-family: var(--f-code); font-size: .64rem; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.rgn-bar { display: block; height: 6px; background: var(--accent); transition: width .25s var(--ease); max-width: 100%; }
.rgn-fns li.core .rgn-bar { background: var(--good); }
.rgn-row { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
@media (prefers-reduced-motion: reduce) { .rgn-bar { transition: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "1", label: "1, all return a Receipt" },
  { value: "3", label: "3, one per place" },
  { value: "502", label: "502, one per call" },
];
const DESIGN: { value: Design; label: string }[] = [
  { value: "generic", label: "All in the generic" },
  { value: "core", label: "Thin generic, shared core" },
  { value: "dyn", label: "&mut dyn FnMut" },
];
const WHY: Record<Design, string> = {
  generic: "Every closure is a type of its own, so each place gets the whole function again. The two calls with ping share one copy.",
  core: "The loop is still copied for each type. Counting, pausing and logging mention no type parameter, so they exist once.",
  dyn: "The closure's type is hidden, so only the result type makes copies. Each try now calls through a table, which usually prevents inlining.",
};
const n = (x: number) => x.toLocaleString("en-US");

function Result({ st }: { st: State }) {
  if (!st.priced.length) return null;
  const k = st.sites.length;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {k} place{k === 1 ? "" : "s"} call retry. Two log lines in the source add {n(logCost("generic", st.sites))} lines of compiler output when everything is generic, and {n(logCost("core", st.sites))} with a shared core.
      </p>
      <p className="pg-takeaway">A generic is compiled once for each set of types it is used with. Keep the part that needs the types small, and put the rest in a plain function.</p>
    </div>
  );
}

export default function Generics() {
  const { state: st, dispatch } = useModel(step, init);
  const fns = compiled(st.design, st.logged, st.sites);
  return (
    <PgFrame title="One source, many copies" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A service has one generic <code>retry</code> helper. <b>Click the places that call it, and watch how many functions the compiler has to build.</b>
      </p>

      <PgPredict<Guess>
        question="checkout.rs, renew.rs and batch.rs each call retry with a closure that returns a Receipt. The one in batch.rs runs for 500 orders. How many copies of retry are compiled?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed}
        answer={ANSWER}
        explain="A copy belongs to a set of types, and each closure in the source has a type nobody else has. How often a call runs makes no difference."
      />

      <div className="rgn-row">
        <span className="label">retry is written as</span>
        <PgChoice<Design> label="How retry is written" value={st.design} options={DESIGN} onChange={(design) => dispatch({ type: "design", design })} />
        <PgButton onClick={() => dispatch({ type: "log" })}>{st.logged ? "Take the 2 log lines out" : "Add 2 log lines to retry"}</PgButton>
      </div>

      <div className="rgn-two">
        <div className="pg-card">
          <div className="rgn-row"><span className="label">Places that call retry</span><PgButton disabled={st.sites.length === SITES.length} onClick={() => dispatch({ type: "all" })}>Use all</PgButton></div>
          <ul className="rgn-sites">
            {SITES.map((s) => (
              <li key={s}>
                <button className="rgn-site" aria-pressed={st.sites.includes(s)} onClick={() => dispatch({ type: "site", site: s })}>
                  <small>{INFO[s].file}, gives {INFO[s].result}</small>
                  <code>{INFO[s].code}</code>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="pg-card">
          <span className="label">What the compiler builds</span>
          <dl className="pg-stats" aria-live="polite">
            <div><dt>places</dt><dd>{st.sites.length}</dd></div>
            <div><dt>body checked</dt><dd>once</dd></div>
            <div><dt>copies of retry</dt><dd>{copies(st.design, st.sites)}</dd></div>
            <div><dt>lines of IR</dt><dd>{n(total(fns))}</dd></div>
          </dl>
          {fns.length === 0 && <p className="pg-empty">Nobody calls retry. Its body is checked, and no code is built for it.</p>}
          <ul className="rgn-fns">
            {fns.map((f) => (
              <li key={f.name} className={f.name.startsWith("retry") ? "" : "core"}>
                <code>{f.name}</code>
                <span className="rgn-bar" style={{ width: `${(f.lines / 240) * 100}%` }} />
                <small>{f.lines} lines{f.sites.length > 1 ? `, shared by ${f.sites.length} places` : ""}</small>
              </li>
            ))}
          </ul>
          {fns.length > 0 && <p className="pg-note">{WHY[st.design]}</p>}
        </div>
      </div>

      <Result st={st} />
      <p className="pg-note">Lines of LLVM IR before optimisation, measured with rustc 1.90. The closures themselves are compiled once each in every design and are not shown. The error type is HttpError everywhere and is left out of the names.</p>
      <PgSources links={[
        { title: "cargo llvm-lines by David Tolnay", href: "https://github.com/dtolnay/cargo-llvm-lines" },
        { title: "The Rust Performance Book on compile times", href: "https://nnethercote.github.io/perf-book/compile-times.html" },
      ]} />
    </PgFrame>
  );
}
