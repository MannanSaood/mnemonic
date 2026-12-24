"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DOORS, FNS, PATHS, RULES, RULE_IDS, checkCount, doorsOf, init, step, tally, type FnId, type Mode, type Outcome, type RuleId } from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
const SHOW: Record<Outcome, string> = { clean: "stopped", half: "half done", leaked: "money moved" };
type Guess = "none" | "some" | "most";

export default function BarricadePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [firstSend, setFirstSend] = useState<{ leaked: number; half: number; total: number } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  const doors = doorsOf(st);
  const fns: FnId[] = [...doors, "create", "ledger"];
  const t = st.sent ? tally(st, st.sent) : null;
  const picked = st.sent?.find((r) => `${r.door}-${r.rule}` === focus) ?? st.sent?.find((r) => r.outcome !== "clean") ?? null;
  const { scattered: a, barricade: b } = st.seen;

  const send = () => {
    if (!firstSend) {
      const now = tally(st, step(st, { type: "send" }).sent!);
      setFirstSend({ leaked: now.leaked, half: now.half, total: now.clean + now.half + now.leaked });
    }
    setFocus(null);
    dispatch({ type: "send" });
  };
  const chip = (on: boolean, rule: RuleId, onClick: () => void, where: string) => (
    <button key={rule} className={"cb-chip" + (on ? " on" : "")} aria-pressed={on} aria-label={`${where} checks ${RULES[rule].label}`} onClick={onClick}>{RULES[rule].label}</button>
  );

  return (
    <PgFrame title="Guard every door" onReset={() => { setGuess(null); setFirstSend(null); setFocus(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="Refunds come in through three doors. Six checks are spread over four functions, and every rule is checked somewhere. Send nine bad requests. How many get through to the money?"
        options={[{ value: "none", label: "None" }, { value: "some", label: "One to three" }, { value: "most", label: "More than three" }]}
        value={guess} onChange={setGuess} revealed={firstSend !== null}
        answer={!firstSend || firstSend.leaked === 0 ? "none" : firstSend.leaked <= 3 ? "some" : "most"}
        explain={firstSend && <>{firstSend.leaked} of {firstSend.total} moved money, and {n(firstSend.half, "more was", "more were")} stopped only after some work was done. {firstSend.leaked > 0 ? "Each rule is checked somewhere, and that is not the same as being checked on every path." : "You closed every path before sending. Now add a door and send again."}</>}
      />

      <div className="cb-row">
        <PgChoice<Mode> label="Design" value={st.mode} onChange={(mode) => dispatch({ type: "mode", mode })}
          options={[{ value: "scattered", label: "Checks spread around" }, { value: "barricade", label: "One barricade" }]} />
        <button className={"pg-btn" + (st.support ? " primary" : "")} aria-pressed={st.support} onClick={() => dispatch({ type: "support" })}>Break it: add a fourth door</button>
      </div>

      <div className="pg-card">
        <span className="label">{st.mode === "scattered" ? "Click a check to add or remove it" : "One function builds a Refund, and every door must call it"}</span>
        {st.mode === "scattered" ? (
          <ul className="cb-fns">
            {fns.map((f) => (
              <li key={f}>
                <code>{FNS[f].label}</code>
                <span className="cb-chips">{RULE_IDS.map((r) => chip(!!st.checks[f]?.includes(r), r, () => dispatch({ type: "check", fn: f, rule: r }), FNS[f].label))}</span>
                {FNS[f].work && <small>then {FNS[f].work}</small>}
              </li>
            ))}
          </ul>
        ) : (
          <ul className="cb-fns wall">
            <li><code>parseRefund</code><span className="cb-chips">{RULE_IDS.map((r) => chip(st.parse.includes(r), r, () => dispatch({ type: "parse", rule: r }), "parseRefund"))}</span><small>before any work</small></li>
            <li><code>createRefund, postLedger, provider</code><small>take a Refund. No checks inside.</small></li>
          </ul>
        )}
        <div className="pg-actions"><PgButton primary onClick={send}>Send {doors.length * RULE_IDS.length} bad requests</PgButton></div>
      </div>

      <div className="cb-table" role="table" aria-label="What happened to each bad request">
        <div role="row" className="cb-tr head">
          <span role="columnheader">Door</span>
          {RULE_IDS.map((r) => <span role="columnheader" key={r}>{RULES[r].bad}</span>)}
        </div>
        {doors.map((d) => (
          <div role="row" className="cb-tr" key={d}>
            <span role="rowheader"><b>{DOORS[d]}</b><small>{(st.mode === "barricade" ? ["parseRefund"] : []).concat(PATHS[d].map((f) => FNS[f].label)).join(" → ")}</small></span>
            {RULE_IDS.map((r) => {
              const res = st.sent?.find((x) => x.door === d && x.rule === r);
              return (
                <span role="cell" key={r}>
                  {res ? <button className={"cb-cell " + res.outcome + (picked === res ? " sel" : "")} aria-pressed={picked === res} onClick={() => setFocus(`${d}-${r}`)}>{SHOW[res.outcome]}</button> : <i className="cb-cell idle">not sent</i>}
                </span>
              );
            })}
          </div>
        ))}
      </div>

      {t && (
        <dl className="pg-stats" aria-live="polite">
          <div><dt>Checks written</dt><dd>{t.checks}</dd></div>
          <div><dt>Stopped in time</dt><dd>{t.clean}</dd></div>
          <div className={t.half ? "bad" : ""}><dt>Half done</dt><dd>{t.half}</dd></div>
          <div className={t.leaked ? "bad" : ""}><dt>Money moved</dt><dd>{t.leaked}</dd></div>
        </dl>
      )}
      {picked && (
        <p className="pg-rule" aria-live="polite">
          <b>{DOORS[picked.door]}, <code>{RULES[picked.rule].bad}</code>:</b>{" "}
          {picked.outcome === "clean" ? `stopped in ${picked.at}, before any work was done.`
            : picked.outcome === "half" ? `stopped in ${picked.at}, but the system already ${picked.did.join(" and ").replace("emails", "emailed").replace("writes", "wrote")}. Someone has to undo that.`
            : `no function on this path checks "${RULES[picked.rule].label}", so ${RULES[picked.rule].harm}.`}
        </p>
      )}

      {t && (
        <div className="pg-result">
          <span className="label">What your checks bought</span>
          <p className="pg-takeaway">
            {st.mode === "scattered"
              ? t.leaked + t.half === 0
                ? <>You closed every path with {checkCount(st)} checks. {st.support ? "Every new door asks for the same work again." : "Now add the fourth door and send again: the new path has none of them."}</>
                : <>{n(t.checks, "check")} spread around let {t.leaked} through and stopped {t.half} too late. Add checks until all are stopped in time, or switch to one barricade.</>
              : t.leaked === 0
                ? <>{n(t.checks, "check")} in one place stopped all {t.clean} before any work was done{a ? <>, where {n(a.checks, "spread check")} let {a.leaked} of {a.doors * RULE_IDS.length} through</> : null}. {st.support ? "The fourth door needed no new checks: it cannot call the inner code without a Refund, and only parseRefund makes one." : "Add the fourth door and send again."}</>
                : <>A rule missing from the barricade is missing at every door: {t.leaked} got through. That is the price of one wall. The fix is also one line.</>}
            {st.mode === "scattered" && b && b.leaked === 0 && <> The barricade needed {b.checks}.</>}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Alexis King, Parse, don't validate", href: "https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/" },
        { title: "OWASP Input Validation Cheat Sheet", href: "https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cb-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.cb-fns { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.cb-fns li { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; border-left: 2px solid var(--line); padding-left: 8px; }
.cb-fns > li > code { min-width: 8.5em; font-size: .78rem; }
.cb-fns small { color: var(--ink-2); font-size: .8rem; }
.cb-fns.wall li:first-child { border-left: 4px solid var(--accent); }
.cb-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.cb-chip { border: 1px dashed var(--line); background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-size: .7rem; padding: 4px 7px; }
.cb-chip.on { border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); }
.cb-table { border: 1px solid var(--line); display: grid; }
.cb-tr { display: grid; grid-template-columns: minmax(0, 1.8fr) repeat(3, minmax(0, 1fr)); gap: 4px; padding: 6px 8px; align-items: center; border-top: 1px solid var(--line); }
.cb-tr.head { border-top: 0; background: var(--bg); font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); overflow-wrap: anywhere; }
.cb-tr small { display: block; font-family: var(--f-code); font-size: .64rem; color: var(--ink-2); overflow-wrap: anywhere; }
.cb-cell { display: block; width: 100%; border: 1px solid var(--line); background: var(--surface); padding: 5px 2px; font-size: .74rem; font-style: normal; text-align: center; color: var(--ink-2); }
.cb-cell.clean { border-color: var(--good); background: var(--good-bg); color: var(--good); }
.cb-cell.half { border: 1px dashed var(--pain); color: var(--pain); }
.cb-cell.leaked { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.cb-cell.sel { outline: 2px solid var(--accent); outline-offset: 1px; }
.cb-cell.idle { opacity: .6; }
@media (max-width: 480px) { .cb-tr { grid-template-columns: repeat(3, minmax(0, 1fr)); } .cb-tr > :first-child { grid-column: 1 / -1; } }
`;
