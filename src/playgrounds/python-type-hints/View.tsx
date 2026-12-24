"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, FAULTS, FNS, QTY, UNIT,
  check, dollars, hinted, init, run, sameRun, source, step, view,
  type Fault, type Fn, type Guess, type Run, type State,
} from "./model";

const CSS = `
.pyth-fn { display: grid; gap: 5px; border: 1px solid var(--line); background: var(--surface); padding: 8px; min-width: 0; }
.pyth-fn.error { border-color: var(--good); }
.pyth-fn.hole { border-style: dashed; border-color: var(--pain); }
.pyth-code { margin: 0; font-family: var(--f-code); font-size: .72rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.pyth-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; }
.pyth-top b { font-family: var(--f-code); font-size: .8rem; }
.pyth-lanes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
.pyth-lanes div { border: 1px solid var(--line); padding: 4px 6px; font-size: .78rem; overflow-wrap: anywhere; min-width: 0; }
.pyth-lanes span { display: block; font-family: var(--f-code); font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.pyth-lanes .error { background: var(--good-bg); color: var(--good); font-weight: 700; }
.pyth-lanes .hole { color: var(--pain); }
.pyth button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.pyth-range { display: grid; gap: 4px; font-size: .88rem; }
.pyth-range input { width: 100%; accent-color: var(--accent); }
.pyth-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyth-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyth-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyth-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const NAME: Record<Fn, string> = { fetch: "fetch_price", total: "line_total", checkout: "checkout", charge: "charge" };
const FAULT: Record<Fault, string> = { text: "Price is text, typed client", json: "Price is text, raw JSON", swapped: "Arguments swapped" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "crash", label: "Nothing: TypeError in line_total" },
  { value: "right", label: "amount=14700" },
  { value: "repeat", label: "amount=490049004900" },
];

function value(fn: Fn, r: Run): string {
  if (fn === "fetch") return `returns ${r.price}`;
  if (fn === "total") return `returns ${r.total}`;
  if (fn === "checkout") return `passes on ${r.total}`;
  return `sends amount=${r.amount}`;
}

function story(st: State): string {
  const c = st.config, r = run(c), right = dollars(String(UNIT * c.quantity));
  const errors = check(c).length;
  if (r.result === "rejected") return errors ? "The checker sees the swap, because both ends of the call have hints. Without that, the payment API would be the first to notice." : "The payment API refuses an amount of cus_81, in production. The checker compares a call only if the caller and the function it calls both have hints.";
  if (r.luck) return `One item, and the text "${UNIT}" repeated once is still ${UNIT}. A test with one item passes. Raise the quantity.`;
  if (r.result === "right") return "int() at the edge changed the value, so the amount is right with or without hints.";
  const sent = `The customer is charged ${dollars(r.amount)} instead of ${right}. Python repeats text when you multiply it, and price: int did not object.`;
  if (errors) return `If you ship it anyway: ${sent} The checker found it first, in the function where the text comes in.`;
  if (c.fault === "json" && c.hints.fetch) return `${sent} json.loads returns Any, so -> int is a claim that nobody checks. Convert the value at the edge.`;
  return `${sent} The checker had nothing to say: ${c.hints.fetch ? "no function that it reads is wrong on its own" : "fetch_price has no hints, so its result is Any, and Any fits everywhere"}.`;
}

function Takeaway({ st }: { st: State }) {
  if (!st.ran) return <p className="pg-note">Run the order, then switch hints on and off.</p>;
  const same = sameRun(st), r = run(st.config), k = hinted(st.config), e = check(st.config).length;
  return (
    <p className="pg-takeaway">
      {same > 1 ? `You tried ${same} different sets of hints, and Python sent amount=${r.amount} every time.` : `Python sent amount=${r.amount}. Change a hint and see whether that moves.`}{" "}
      With hints on {k} of 4 functions the checker reports {e} {e === 1 ? "error" : "errors"}. Hints change only what the checker can see. Put them first where values come in, and convert there too.
    </p>
  );
}

export default function TypeHints() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config, r = run(c), errors = check(c);
  return (
    <PgFrame title="Find the hole in the hints" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Four functions turn a catalogue price into a charge. One item costs {UNIT} cents. Since the last catalogue release the price arrives as the text <code>&quot;{UNIT}&quot;</code>. Three functions have hints and the checker is green. <b>Run it, then find the hint that stops the mistake.</b>
      </p>

      <PgPredict<Guess>
        question='line_total says price: int and receives "4900" for 3 items. What does charge send?'
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={st.ran} answer="repeat"
        explain='Python does not look at the hint. "4900" * 3 repeats the text three times.' />

      <div className="pg-card pyth">
        <span className="label">What is wrong today</span>
        <PgChoice<Fault> label="What is wrong today" value={c.fault} onChange={(f) => dispatch({ type: "fault", fault: f })} options={FAULTS.map((f) => ({ value: f, label: FAULT[f] }))} />
        <label className="pyth-range">
          Quantity: {c.quantity}
          <input type="range" min={QTY.min} max={QTY.max} value={c.quantity} onChange={(e) => dispatch({ type: "quantity", quantity: Number(e.target.value) })} />
        </label>
        <div className="pg-actions">
          <button className="pg-btn primary" onClick={() => dispatch({ type: "run" })} disabled={st.ran}>{st.ran ? "Running on every change" : "Run the order"}</button>
          <button className="pg-btn" aria-pressed={c.convert} onClick={() => dispatch({ type: "convert" })}>int() in fetch_price: {c.convert ? "on" : "off"}</button>
        </div>
      </div>

      <div className="pg-card pyth">
        <span className="label">The code, as the checker reads it and as Python runs it</span>
        {FNS.map((fn) => {
          const s = source(fn, c), v = view(fn, c);
          return (
            <div key={fn} className={"pyth-fn" + (v.error ? " error" : v.hole ? " hole" : "")}>
              <div className="pyth-top">
                <b>{NAME[fn]}</b>
                <button className="pg-btn" aria-pressed={c.hints[fn]} aria-label={`Hints on ${NAME[fn]}`} onClick={() => dispatch({ type: "hint", fn })}>Hints: {c.hints[fn] ? "on" : "off"}</button>
              </div>
              <pre className="pyth-code">{[s.def, ...s.body.map((l) => `    ${l}`)].join("\n")}</pre>
              <div className="pyth-lanes">
                <div className={v.error ? "error" : v.hole ? "hole" : ""}><span>Checker</span>{v.text}</div>
                <div><span>Python</span>{st.ran ? value(fn, r) : "not run yet"}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">Checker report</span>
        {errors.length === 0 && <p className="pg-note">No errors.</p>}
        {errors.map((e) => <pre key={e.text} className="pyth-code">{NAME[e.fn]}: {e.text}</pre>)}
        {st.ran && (
          <>
            <dl className="pg-stats">
              <div><dt>Functions with hints</dt><dd>{hinted(c)} of 4</dd></div>
              <div><dt>Checker errors</dt><dd>{errors.length}</dd></div>
              <div className={r.result === "right" ? "" : "bad"}><dt>Amount sent</dt><dd style={{ overflowWrap: "anywhere" }}>{r.amount}</dd></div>
              <div><dt>Right amount</dt><dd>{UNIT * c.quantity}</dd></div>
            </dl>
            <p className="pg-note">{story(st)}</p>
          </>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pyth-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st.runs) ? "met" : ""}>{ch.text}</li>)}</ul>
        <p className="pg-note">The checker follows mypy without options. Pyright also reads functions without hints and infers what they return, so it can close the first hole on its own. It cannot see into raw JSON either.</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "the mypy page on dynamically typed code", href: "https://mypy.readthedocs.io/en/stable/dynamic_typing.html" },
        { title: "the typing specification on gradual types", href: "https://typing.python.org/en/latest/spec/concepts.html" },
        { title: "Pyright's comparison with mypy", href: "https://github.com/microsoft/pyright/blob/main/docs/mypy-comparison.md" },
      ]} />
    </PgFrame>
  );
}
