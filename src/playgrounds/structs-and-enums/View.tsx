"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AMOUNT_MINOR, ANSWER, COUNT_ANSWER, EVENT_LABEL, FIELD_CODE, LAYOUT, LAYOUTS, OPTION_SIZES, SCENARIOS, SITE, SITES, VARIANT_CODE, ALL_FIELDS,
  buildErrors, census, enumBuilds, eventsFor, explore, fieldsFor, fromKey, init, keyOf, meaning, money, revealed, step, summary,
  variantsFor, violations, type Action, type CountGuess, type DisputeLayout, type Guess, type State,
} from "./model";

const CSS = `
.sae-events { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.sae-events .pg-btn { font-family: var(--f-code); }
.sae-fields { margin: 0; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 10px; font-family: var(--f-code); font-size: .76rem; }
.sae-fields dt { color: var(--ink-2); }
.sae-fields dd { margin: 0; overflow-wrap: anywhere; }
.sae-fields dd.on { color: var(--ink); font-weight: 700; }
.sae-fields dd.changed { background: var(--hl); }
.sae-verdict { margin: 0; padding: 6px 8px; font-family: var(--f-code); font-size: .76rem; border: 1px solid var(--good); background: var(--good-bg); color: var(--good); }
.sae-verdict.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.sae-variant { margin: 0; padding: 8px; border: 2px solid var(--accent); background: var(--surface); font-family: var(--f-code); font-size: .8rem; overflow-wrap: anywhere; }
.sae-log { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; max-height: 260px; overflow-y: auto; }
.sae-log li { display: grid; grid-template-columns: 5.5em minmax(0, 1fr) minmax(0, 1fr); gap: 8px; font-size: .78rem; border-bottom: 1px solid var(--line); padding: 3px 0; }
.sae-log b { font-family: var(--f-code); }
.sae-log .bad { color: var(--pain); font-weight: 600; }
.sae-log .ok { color: var(--good); }
.sae-log .rej { color: var(--ink-2); }
.sae-log code { font-size: .7rem; overflow-wrap: anywhere; }
.sae-fresh { animation: pg-hop .3s var(--ease) both; }
.sae-map { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 3px; }
.sae-map button { min-height: 2.2em; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); cursor: pointer; padding: 0; }
.sae-map button.valid { background: var(--good-bg); border-color: var(--good); color: var(--good); }
.sae-map button.reach { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); font-weight: 700; }
.sae-map button.never { background: repeating-linear-gradient(45deg, var(--surface), var(--surface) 3px, var(--grid) 3px, var(--grid) 6px); }
.sae-map button.you { outline: 2px solid var(--ink); outline-offset: -3px; }
.sae-map button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--accent); }
.sae-legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: .74rem; color: var(--ink-2); }
.sae-legend i { display: inline-block; width: 12px; height: 12px; border: 1px solid var(--line); vertical-align: -2px; margin-right: 4px; }
.sae-legend .valid { background: var(--good-bg); border-color: var(--good); }
.sae-legend .reach { background: var(--pain-bg); border-color: var(--pain); }
.sae-legend .never { background: repeating-linear-gradient(45deg, var(--surface), var(--surface) 3px, var(--grid) 3px, var(--grid) 6px); }
.sae-enum-map { display: flex; flex-wrap: wrap; gap: 3px; }
.sae-enum-map span { border: 1px solid var(--good); background: var(--good-bg); color: var(--good); font-family: var(--f-code); font-size: .66rem; padding: 4px 6px; }
.sae-sites { border-collapse: collapse; width: 100%; font-size: .78rem; }
.sae-sites th, .sae-sites td { border-bottom: 1px solid var(--line); padding: 4px; text-align: left; vertical-align: top; }
.sae-sites th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
.sae-sites code { font-size: .7rem; overflow-wrap: anywhere; }
.sae-sites .bad { color: var(--pain); }
.sae-sites .ok { color: var(--good); }
.sae-scroll { overflow-x: auto; }
.sae-bars { display: grid; gap: 4px; }
.sae-bar { display: grid; grid-template-columns: 6.5em minmax(0, 1fr) 3.5em; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .7rem; }
.sae-bar .track { position: relative; height: 16px; border: 1px solid var(--line); background: var(--surface); }
.sae-bar .fill { position: absolute; inset: 0 auto 0 0; background: var(--hl); border-right: 1px solid var(--accent); transition: width .25s var(--ease); }
.sae-bar .tag { position: absolute; inset: 0 auto 0 0; background: var(--pain-bg); border-right: 1px solid var(--pain); }
.sae-bar.total .fill { background: var(--accent); }
.sae-bar .num { text-align: right; }
.sae-opt { border-collapse: collapse; font-family: var(--f-code); font-size: .72rem; }
.sae-opt th, .sae-opt td { border-bottom: 1px solid var(--line); padding: 2px 8px 2px 0; text-align: left; }
.sae-opt th { font-size: .6rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .sae-fresh { animation: none; } .sae-bar .fill { transition: none; } }
@media (max-width: 520px) { .sae-map { grid-template-columns: repeat(4, minmax(0, 1fr)); } .sae-log li { grid-template-columns: 1fr; gap: 2px; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "both-ok", label: "Both stay valid" },
  { value: "flags-bad", label: "Flags breaks, enum refuses" },
  { value: "both-bad", label: "Both end up invalid" },
];

const counts = (c: { total: number; valid: number; reachable: number; reachableInvalid: number }): { value: CountGuess; label: string }[] => [
  { value: "six", label: `Only the ${c.valid} valid ones` },
  { value: "sixteen", label: `${c.reachable}, and ${c.reachableInvalid} of them invalid` },
  { value: "all", label: `All ${c.total}` },
];

const bits = (k: number, n: number) => k.toString(2).padStart(n, "0");

function Records({ st, reduced }: { st: State; reduced: boolean }) {
  const fields = fieldsFor(st.disputed);
  const bad = violations(st.flags);
  const prev = st.log[0];
  const builds = enumBuilds(st);
  return (
    <div className="pg-sides">
      <div className="pg-side">
        <header><h4>Struct of flags</h4><span className={"pg-status" + (bad.length ? "" : " done")}>{bad.length ? "invalid" : "valid"}</span></header>
        <dl className="sae-fields" aria-label="The flags record">
          {fields.map((f) => (
            <div key={f} style={{ display: "contents" }}>
              <dt>{FIELD_CODE[f].name}</dt>
              <dd className={st.flags[f] ? "on" : ""}>{st.flags[f] ? FIELD_CODE[f].on : FIELD_CODE[f].off}</dd>
            </div>
          ))}
        </dl>
        <p className={"sae-verdict" + (bad.length ? " bad" : "") + (prev && !reduced ? " sae-fresh" : "")} key={`f${st.nextId}`} role="status">
          {bad.length ? `No such payment: ${bad.join("; ")}` : `Means: ${meaning(st.flags)}`}
        </p>
      </div>
      <div className="pg-side">
        <header><h4>Enum</h4><span className={"pg-status" + (builds ? " done" : "")}>{builds ? "builds" : "does not build"}</span></header>
        <p className={"sae-variant" + (prev && !reduced ? " sae-fresh" : "")} key={`e${st.nextId}`} aria-label="The enum record">
          PaymentState::{VARIANT_CODE[st.variant]}
        </p>
        <p className="pg-note">
          {prev ? (prev.enumOk ? "Accepted by the arm " : "") : "Every value is one of the variants, with exactly its fields."}
          {prev && <code>{prev.enumText}</code>}
        </p>
      </div>
    </div>
  );
}

function Log({ st }: { st: State }) {
  if (!st.log.length) return <p className="pg-empty">Fire an event. Both records receive it.</p>;
  return (
    <ul className="sae-log" aria-live="polite" aria-label="Events, newest first">
      {st.log.map((e) => (
        <li key={e.id}>
          <b>{EVENT_LABEL[e.ev]}</b>
          <span className={e.flagsBad.length ? "bad" : "ok"}>flags: {e.flagsBad.length ? e.flagsBad.join("; ") : "valid"}</span>
          <span className={e.enumOk ? "ok" : "rej"}>enum: <code>{e.enumText}</code></span>
        </li>
      ))}
    </ul>
  );
}

function StateMap({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const fields = fieldsFor(st.disputed);
  const total = 1 << fields.length;
  const reach = explore(st.disputed);
  const c = census(st.disputed);
  const you = new Set(st.reached.map((k) => keyOf(fromKey(k, ALL_FIELDS), fields)));
  const sel = st.selected !== null && st.selected < total ? st.selected : null;
  const selFlags = sel !== null ? fromKey(sel, fields) : null;
  return (
    <div className="pg-card">
      <span className="label">Every shape the flags struct can hold</span>
      <PgPredict<CountGuess>
        question={`The struct has ${fields.length} two-way fields, so ${total} shapes. Starting from a new payment, how many can the webhook handler reach?`}
        options={counts(c)}
        value={st.countGuess}
        onChange={(g) => dispatch({ type: "countGuess", guess: g })}
        revealed={st.mapped}
        answer={COUNT_ANSWER}
        explain={`${c.reachable} are reachable and ${c.reachableInvalid} of those break a rule. The other ${c.unreachableInvalid} invalid shapes are never reached, only because capture sets is_paid and capture_id on the same line. Everything else is one webhook away.`}
      />
      {!st.mapped ? (
        <div><PgButton primary onClick={() => dispatch({ type: "map" })}>Map every reachable shape</PgButton></div>
      ) : (
        <>
          <div className="sae-map" role="group" aria-label={`${total} shapes of the flags struct`}>
            {Array.from({ length: total }, (_, k) => {
              const f = fromKey(k, fields);
              const ok = violations(f).length === 0;
              const cls = ok ? "valid" : reach.has(k) ? "reach" : "never";
              const desc = ok ? `valid, ${meaning(f)}` : reach.has(k) ? "invalid, reachable" : "invalid, never reached";
              return (
                <button key={k} className={cls + (you.has(k) ? " you" : "")} aria-pressed={sel === k}
                  onClick={() => dispatch({ type: "select", key: sel === k ? null : k })}
                  aria-label={`Shape ${bits(k, fields.length)}: ${desc}${you.has(k) ? ", you reached it" : ""}`}>
                  {ok ? meaning(f)?.slice(0, 4) : reach.has(k) ? "×" : ""}
                </button>
              );
            })}
          </div>
          <div className="sae-legend">
            <span><i className="valid" />valid ({c.valid})</span>
            <span><i className="reach" />invalid, reachable ({c.reachableInvalid})</span>
            <span><i className="never" />invalid, never reached ({c.unreachableInvalid})</span>
            <span><i style={{ outline: "2px solid var(--ink)", outlineOffset: -3 }} />you reached it</span>
          </div>
          {selFlags && sel !== null && (
            <p className="pg-note" aria-live="polite">
              {fields.filter((f) => selFlags[f]).map((f) => FIELD_CODE[f].name).join(" + ") || "nothing set"}:{" "}
              {violations(selFlags).length ? violations(selFlags).join("; ") : `a real ${meaning(selFlags)} payment`}.{" "}
              {reach.has(sel) ? <>Shortest path: <code>{reach.get(sel)!.length ? reach.get(sel)!.join(" → ") : "a new payment"}</code></> : "No event sequence reaches it."}
            </p>
          )}
          <div>
            <span className="label">The enum, same question</span>
            <div className="sae-enum-map">{variantsFor(st.disputed).map((v) => <span key={v}>{v}</span>)}</div>
            <p className="pg-note">{variantsFor(st.disputed).length} shapes, all valid. There is no value of PaymentState that is not a real payment.</p>
          </div>
        </>
      )}
    </div>
  );
}

function Dispute({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const errs = buildErrors(st);
  return (
    <div className="pg-card">
      <span className="label">Change request: chargebacks</span>
      <p className="pg-note">A captured payment can now be disputed by the cardholder&apos;s bank. Add the state to both designs.</p>
      {!st.disputed ? (
        <div><PgButton primary onClick={() => dispatch({ type: "addDispute" })}>Add disputed</PgButton></div>
      ) : (
        <>
          <p className="pg-note">
            Flags: one new field, <code>disputed_at: Option&lt;Timestamp&gt;</code>. It compiles. Enum: one new variant,{" "}
            <code>Disputed {"{ capture_id, case_id }"}</code>, and one arm in <code>apply</code>.{" "}
            <b>{errs.length ? `cargo build: ${errs.length} error(s)` : "cargo build: ok"}</b>
          </p>
          <div className="sae-scroll">
            <table className="sae-sites">
              <thead><tr><th>function</th><th>flags, for a disputed payment</th><th>enum</th></tr></thead>
              <tbody>
                {SITES.map((id) => {
                  const x = SITE[id];
                  const open = x.enumFlagged && !st.handled.includes(id);
                  return (
                    <tr key={id}>
                      <td><code>{x.fn}</code><br /><span className="pg-note">{x.file}</span></td>
                      <td><code>{x.flagsCode}</code><br /><span className={x.flagsOk ? "ok" : "bad"}>compiles · {x.flagsDoes}</span></td>
                      <td>
                        {!x.enumFlagged && <span className="ok">{x.enumNote}</span>}
                        {open && (
                          <>
                            <span className="bad">{x.enumNote}</span><br />
                            <PgButton onClick={() => dispatch({ type: "handle", site: id })} title={`Add the arm ${x.arm}`}>Add the arm</PgButton>
                          </>
                        )}
                        {x.enumFlagged && !open && <span className="ok">handled: <code>{x.arm}</code></span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="pg-note">Now fire <b>authorise, capture, dispute, refund</b> at a new payment (the enum side needs a clean build first).</p>
        </>
      )}
    </div>
  );
}

function LayoutView({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const l = LAYOUT[st.layout];
  const max = 112;
  const options = LAYOUTS.filter((x) => st.disputed || x === "none").map((x) => ({ value: x, label: x === "none" ? "No Disputed" : x === "caseId" ? "case_id: String" : x === "inline" ? "details inline" : "details boxed" }));
  return (
    <div className="pg-card">
      <span className="label">size_of::&lt;PaymentState&gt;() on x86-64</span>
      {st.disputed && <PgChoice<DisputeLayout> label="What Disputed carries" value={st.layout} options={options} onChange={(v) => dispatch({ type: "layout", layout: v })} />}
      <div className="sae-bars" aria-label="Bytes per variant">
        {l.variants.map((v) => (
          <div className="sae-bar" key={v.name} title={v.fields}>
            <span>{v.name}</span>
            <span className="track"><span className="fill" style={{ width: `${(v.bytes / max) * 100}%` }} /></span>
            <span className="num">{v.bytes} B</span>
          </div>
        ))}
        <div className="sae-bar total">
          <span>every value</span>
          <span className="track">
            <span className="fill" style={{ width: `${(l.size / max) * 100}%` }} />
            {l.tag === "word" && <span className="tag" style={{ width: `${(8 / max) * 100}%` }} title="the tag word" />}
          </span>
          <span className="num">{l.size} B</span>
        </div>
      </div>
      <p className="pg-note" aria-live="polite">{l.note} A Payment (id, amount, state) is {l.payment} bytes: {l.payment} MB per million payments.</p>
      <table className="sae-opt" aria-label="Option sizes">
        <thead><tr><th>T</th><th>T</th><th>Option&lt;T&gt;</th><th /></tr></thead>
        <tbody>
          {OPTION_SIZES.map((o) => (
            <tr key={o.ty}><td>{o.ty}</td><td>{o.t}</td><td>{o.opt}</td><td>{o.sure ? "guaranteed" : o.opt === o.t ? "niche, today" : "no spare bits: tag + padding"}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ st }: { st: State }) {
  const m = summary(st);
  if (m.fired < 3) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        You fired {m.fired} events at both records. The flags struct accepted all {m.fired} and was left invalid after{" "}
        {m.invalidSteps} of them, in {m.distinct} different impossible shape{m.distinct === 1 ? "" : "s"}
        {m.lost ? <>, and refunded {money(m.lost)} that the bank was already taking back for {money(AMOUNT_MINOR)} orders</> : null}. The enum rejected{" "}
        {m.rejected} and was never anything but a real payment.
        {m.census && <> Of the {m.census.total} shapes the flags can hold, {m.census.reachableInvalid} invalid ones are reachable by webhooks.</>}
        {m.flagged > 0 && <> Adding disputed, the compiler pointed at {m.flagged} of 4 functions on the enum side; on the flags side it pointed at none, and {m.misses} answer wrong.</>}
        {m.layout && st.disputed && <> Your Disputed layout makes every payment {m.layout.payment} bytes.</>}
      </p>
      <p className="pg-takeaway">
        Put what every payment has in the struct and what only some states have in the enum&apos;s variants. Then the type has
        one shape per real state, every event handler must say what each (state, event) pair does, and a new state is a compile
        error wherever it is not handled yet.
      </p>
    </div>
  );
}

export default function StructsAndEnums() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  return (
    <PgFrame title="One payment, two models" onReset={() => dispatch({ type: "reset" })}
      toolbar={<PgButton onClick={() => dispatch({ type: "newPayment" })} title="Start a new payment; your numbers are kept">New payment</PgButton>}>
      <style>{CSS}</style>
      <p className="pg-rule">
        The same payment is stored twice: as a <b>struct of flags and optionals</b>, updated by a webhook handler that records
        each event, and as an <b>enum</b> whose <code>apply(self, ev)</code> builds the next variant or rejects the event. Every
        button sends the event to both. Providers do not promise webhook order, so try them in any order.
      </p>

      <PgPredict<Guess>
        question="A payment is authorised and captured. Then a late fail webhook from an earlier attempt arrives. What happens?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="The flags handler sets failure_reason on a payment that has a capture id: support sees Failed, the customer retries and pays twice. The enum has no arm for (Captured, Failed), so apply returns Err and the payment stays Captured. Rejecting it was a decision the enum forced someone to make."
      />

      <div className="sae-events" role="group" aria-label="Events">
        <span className="label">Fire</span>
        {eventsFor(st.disputed).map((ev) => (
          <PgButton key={ev} onClick={() => dispatch({ type: "fire", ev })}>{EVENT_LABEL[ev]}</PgButton>
        ))}
        <span className="label">Replay</span>
        {SCENARIOS.map((sc) => (
          <PgButton key={sc.label} onClick={() => dispatch({ type: "replay", seq: sc.seq })} title={sc.seq.join(" → ")}>{sc.label}</PgButton>
        ))}
      </div>

      <Records st={st} reduced={reduced} />
      <Log st={st} />

      <dl className="pg-stats">
        <div><dt>Events</dt><dd>{st.fired}</dd></div>
        <div className={st.invalidSteps ? "bad" : ""}><dt>Flags invalid</dt><dd>{st.invalidSteps}× · {st.reached.length} shapes</dd></div>
        <div><dt>Enum rejected</dt><dd>{st.rejected}</dd></div>
        <div className={st.lostMinor ? "bad" : ""}><dt>Paid back twice</dt><dd>{money(st.lostMinor)}</dd></div>
      </dl>

      <StateMap st={st} dispatch={dispatch} />

      <div className="pg-grid">
        <Dispute st={st} dispatch={dispatch} />
        <LayoutView st={st} dispatch={dispatch} />
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "Derek Molloy's Rust Enum & Match Lab", href: "https://book.derekmolloy.ie/textbook/edge-programming/chapter8/virtual-lab-enums-closures/" },
        { title: "cheats.rs memory layout diagrams", href: "https://cheats.rs/#data-layout" },
        { title: "The Rust Book, chapter 6", href: "https://doc.rust-lang.org/book/ch06-00-enums.html" },
      ]} />
    </PgFrame>
  );
}
