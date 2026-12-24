"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ALL, ANSWER, CHALLENGES, INVOICES, LANES, LOOKUP_CENTS, init, run, step, traceOf,
  type Config, type Form, type Guess, type State,
} from "./model";

const CSS = `
.rust-iterators-code { display: grid; gap: 4px; font-family: var(--f-code); font-size: .76rem; }
.rust-iterators-code > div { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 1.9em; overflow-wrap: anywhere; }
.rust-iterators-code .in { padding-left: 1.2em; }
.rust-iterators-t { border: 1px dashed var(--line); background: transparent; color: var(--ink-2); font: inherit; padding: 3px 8px; text-align: left; overflow-wrap: anywhere; }
.rust-iterators-t[aria-pressed="false"] { text-decoration: line-through; }
.rust-iterators-t[aria-pressed="true"] { border: 1px solid var(--accent); color: var(--ink); background: var(--surface); }
.rust-iterators-err { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 8px 10px; display: grid; gap: 4px; }
.rust-iterators-err code { background: none; padding: 0; font-size: .76rem; overflow-wrap: anywhere; }
.rust-iterators-err p { margin: 0; font-size: .92rem; }
.rust-iterators-grid { border-collapse: collapse; width: 100%; table-layout: fixed; font-family: var(--f-code); font-size: .72rem; font-variant-numeric: tabular-nums; }
.rust-iterators-grid th, .rust-iterators-grid td { border: 1px solid var(--line); padding: 2px 4px; text-align: center; height: 1.9em; }
.rust-iterators-grid th { font-weight: 500; color: var(--ink-2); }
.rust-iterators-grid td.on { background: var(--surface); color: var(--ink); font-weight: 600; }
.rust-iterators-grid td.stop { color: var(--ink-2); background: var(--surface); }
.rust-iterators-grid td.paid { box-shadow: inset 3px 0 0 var(--pain); }
.rust-iterators-grid td.held { background: var(--good-bg); color: var(--good); }
.rust-iterators-pop { animation: pg-hop .25s var(--ease) both; }
.rust-iterators-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-iterators-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-iterators-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-iterators-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rust-iterators-pop { animation: none; } }
`;

const money = (n: number) => `$${((n * LOOKUP_CENTS) / 100).toFixed(2)}`;
const pl = (n: number, one: string) => `${n} ${n === 1 ? one : one + "s"}`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "none", label: "None" },
  { value: "some", label: "4, enough to find two" },
  { value: "all", label: "8, one per late invoice" },
];

function Status({ st }: { st: State }) {
  const t = traceOf(st);
  if (st.error) return (
    <div className="rust-iterators-err">
      <code>error[{st.error.code}]: {st.error.text}</code>
      <p>{st.error.why} Nothing ran.</p>
    </div>
  );
  if (!t) return <p className="pg-empty">Not run yet. The numbers in the grid will show the order of work.</p>;
  const last = t.events[t.events.length - 1];
  let line: string;
  if (!st.config.loop) line = t.lists ? "There is no loop, but collect ran everything above it." : "The chain was built and dropped. Nothing asked it for an item, so no step ran.";
  else if (!t.ended) line = `The loop asked once and got invoice ${last.id}. Everything below it in the grid is untouched${t.lists ? ", except what collect ran early" : ""}.`;
  else if (st.config.take && t.held.length === st.config.take) line = `take(${st.config.take}) answered None without asking the steps above it. The loop is over.`;
  else line = "The invoices ran out, so the chain answered None. The loop is over.";
  return <p className="pg-note">{line}</p>;
}

function Result({ st }: { st: State }) {
  if (!st.last || !st.last.config.loop) return null;
  const { config, lookups, held } = st.last;
  const other: Config = { ...config, collectScore: !config.collectScore };
  const o = run(other, ALL);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        Your run bought {pl(lookups, "lookup")} for {money(lookups)} and put {held} on hold. The same chain{" "}
        {other.collectScore ? "with a collect after the credit check" : "without that collect"} buys {o.lookups} for {money(o.lookups)}.
      </p>
      <p className="pg-takeaway">
        A chain works only when something asks it for an item, and then it does just enough to produce that one. A
        collect in the middle asks for everything.
      </p>
    </div>
  );
}

export default function RustIterators() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const c = st.config;
  const set = (patch: Partial<Config>) => dispatch({ type: "set", patch });
  const t = traceOf(st);
  const order = new Map(t?.events.map((e, i) => [`${e.lane}${e.id}`, { n: i + 1, pass: e.pass }]) ?? []);
  const toggle = (on: boolean, code: string, patch: Partial<Config>) => (
    <button className="rust-iterators-t" aria-pressed={on} onClick={() => set(patch)}>{code}</button>
  );
  return (
    <PgFrame title="Who asks for the next invoice" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Find late invoices whose customer has a poor credit score, and put them on hold.{" "}
        <b>Each credit lookup costs {money(1)}.</b> Click a boxed line to add or remove it.
      </p>

      <PgPredict<Guess>
        question="The program below builds the chain and has no loop. How many lookups does it buy when you run it?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="None. filter and take only wrap the iterator before them. They do their work when something asks for an item, and nothing has. Add the loop and run it again."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">The program</span>
          <div className="rust-iterators-code">
            <div>let risky = invoices</div>
            <div className="in">
              <PgChoice<Form> label="How the chain gets the invoices" value={c.form} onChange={(form) => set({ form })}
                options={[{ value: "iter", label: ".iter()" }, { value: "iter_mut", label: ".iter_mut()" }, { value: "into_iter", label: ".into_iter()" }]} />
            </div>
            <div className="in">.filter(|i| i.days_late &gt; 30)</div>
            <div className="in">{toggle(c.collectLate, ".collect::<Vec<_>>().into_iter()", { collectLate: !c.collectLate })}</div>
            <div className="in">.filter(|i| lookup(i) &lt; 500)</div>
            <div className="in">{toggle(c.collectScore, ".collect::<Vec<_>>().into_iter()", { collectScore: !c.collectScore })}</div>
            <div className="in">
              <PgChoice label="How many to take" value={String(c.take) as "0" | "1" | "2" | "3"} onChange={(v) => set({ take: Number(v) as Config["take"] })}
                options={[{ value: "1", label: ".take(1)" }, { value: "2", label: ".take(2)" }, { value: "3", label: ".take(3)" }, { value: "0", label: "no take" }]} />
            </div>
            <div>{toggle(c.loop, `for ${c.form === "into_iter" ? "mut i" : "i"} in risky { i.on_hold = true; }`, { loop: !c.loop })}</div>
            <div>{toggle(c.after, "report(&invoices);", { after: !c.after })}</div>
          </div>
          <div className="pg-actions">
            <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the program</PgButton>
            <PgButton onClick={() => dispatch({ type: "ask" })} disabled={!c.loop || !!t?.ended} title="One turn of the loop">One turn of the loop</PgButton>
          </div>
        </div>

        <div className="pg-card">
          <span className="label">Order of work</span>
          <table className="rust-iterators-grid">
            <thead><tr><th scope="col">inv.</th>{LANES.map((l) => <th key={l.id} scope="col">{l.label}</th>)}</tr></thead>
            <tbody>
              {INVOICES.map((x) => (
                <tr key={x.id}>
                  <th scope="row">{x.id}</th>
                  {LANES.map((l) => {
                    const e = order.get(`${l.id}${x.id}`);
                    if (!e) return <td key={l.id} />;
                    const cls = (e.pass ? "on" : "stop") + (l.id === "score" ? " paid" : "") + (l.id === "loop" ? " held" : "");
                    return (
                      <td key={`${l.id}${st.pulls}`} className={cls + (reduced ? "" : " rust-iterators-pop")} style={{ animationDelay: st.pulls === ALL ? `${e.n * 35}ms` : undefined }}
                        title={e.pass ? "passed on" : "stopped here"}>{e.n}{e.pass ? "" : " ✕"}</td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="pg-stats">
            <div><dt>Lookups</dt><dd>{t?.lookups ?? 0}</dd></div>
            <div><dt>Bill</dt><dd>{money(t?.lookups ?? 0)}</dd></div>
            <div><dt>On hold</dt><dd>{t?.held.length ?? 0}</dd></div>
            <div><dt>Extra lists</dt><dd>{t?.lists ?? 0}</dd></div>
          </dl>
          <div aria-live="polite"><Status st={st} /></div>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-iterators-goals">
          {CHALLENGES.map((x) => <li key={x.id} className={st.done.includes(x.id) ? "met" : ""}>{x.text}</li>)}
        </ul>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "Rust Stream API visualized", href: "https://github.com/alexpusch/rust-magic-patterns/blob/master/rust-stream-visualized/Readme.md" },
        { title: "The Rust Book, chapter 13.2", href: "https://doc.rust-lang.org/book/ch13-02-iterators.html" },
      ]} />
    </PgFrame>
  );
}
