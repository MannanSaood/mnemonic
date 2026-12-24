"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CLAIMS, RULE, USERS, allowed, count, counterexamples, describe, init, judge, mixed, step, text, wrong,
  type State,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function Result({ st }: { st: State }) {
  const all = st.sent.length === USERS.length, bad = wrong(st.guard);
  const seen = st.sent.filter((i) => judge(st.guard, USERS[i]) !== "ok").length;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your requests showed</span>
      {st.sent.length === 0 ? <p>No request sent through this guard yet. Click a user, or check all 8.</p>
        : seen > 0 ? <p>Request {st.disprovedIn} got the wrong answer, so <code>{text(st.guard)}</code> does not enforce the rule. {all
          ? `Over all 8 kinds of user it lets in ${count(st.guard, "leak")} who should be refused and refuses ${count(st.guard, "lockout")} who should get in.`
          : "One counterexample is enough. Nothing you send next can rescue this guard."}</p>
        : all ? <p>All 8 kinds of user got the right answer, so <code>{text(st.guard)}</code> enforces the rule. There is no ninth kind, so this is a proof.</p>
        : <p>{plural(st.sent.length, "request")} so far, all correct. {plural(USERS.length - st.sent.length, "kind")} of user still unchecked, so nothing is proved.</p>}
      <p className="pg-takeaway">
        {all && bad === 0
          ? "To turn “allow when A and B” into “refuse when …”, flip every part and swap && with ||. "
          : "Flipping the parts is only half of a negation. The joiners between them have to swap too. "}
        One wrong answer disproves a claim about every user; right answers prove it only when no case is left.
      </p>
    </div>
  );
}

export default function LogicPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const all = st.sent.length === USERS.length;
  const g = st.guard;

  return (
    <PgFrame title="Guard the export" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="The guard was “if !staff && !mfa, refuse”. A teammate adds suspended accounts in the same style: “&& suspended”. There are 8 kinds of user. How many does the new guard treat wrongly?"
        options={[{ value: "none", label: "None" }, { value: "one", label: "1" }, { value: "six", label: "6" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="six"
        explain={<>Six. With && the guard refuses only someone who fails every check at once: a suspended customer without MFA. The other 7 get in, and only 1 of them should. Each new && makes a refusal rarer.</>}
      />

      <div className="pg-req">
        <span className="label">The rule</span>
        <p>Allow the export when <code>{RULE}</code></p>
        <span className="label">Your guard · click a part to change it</span>
        <div className="mlg-guard">
          <span>if</span>
          <button className={"mlg-tok" + (g.whole ? " on" : " off")} aria-pressed={g.whole} aria-label="Negate the whole condition" onClick={() => dispatch({ type: "whole" })}>!(</button>
          {g.terms.map((t, i) => (
            <span key={t.v} className="mlg-pair">
              {i > 0 && <button className="mlg-tok op" aria-label={`Joiner ${i}: ${g.ops[i - 1]}, click to swap`} onClick={() => dispatch({ type: "op", i: i - 1 })}>{g.ops[i - 1]}</button>}
              <button className="mlg-tok" aria-label={`${t.neg ? "not " : ""}${t.v}, click to flip`} onClick={() => dispatch({ type: "neg", i })}>{t.neg ? "!" : ""}{t.v}</button>
            </span>
          ))}
          {g.whole && <span>)</span>}
          <span>refuse</span>
        </div>
        {mixed(g) && <p className="pg-rule">Mixed joiners: && is evaluated before ||, as if it had its own parentheses.</p>}
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "all" })} disabled={all}>Check all 8</PgButton>
          <PgButton onClick={() => dispatch({ type: "twin" })} disabled={mixed(g)} title={mixed(g) ? "Needs extra parentheses when the joiners differ" : undefined}>Rewrite with De Morgan</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">All 8 kinds of user · click one to send its request</span>
        <div className="mlg-users">
          {USERS.map((u, i) => {
            const sent = st.sent.includes(i), o = judge(g, u);
            return (
              <button key={i} className={"mlg-user" + (sent ? ` ${o}` : "")} onClick={() => dispatch({ type: "send", i })}
                aria-label={`${describe(u)}. Rule: ${allowed(u) ? "allow" : "refuse"}. ${sent ? (o === "ok" ? "Guard agrees" : o === "leak" ? "Guard lets them in, wrong" : "Guard refuses, wrong") : "Not sent"}`}>
                <b>{u.staff ? "Staff" : "Customer"}</b>
                <span>{u.mfa ? "MFA" : "no MFA"} · {u.suspended ? "suspended" : "active"}</span>
                <span>rule: {allowed(u) ? "allow" : "refuse"}</span>
                <em>{!sent ? "send" : o === "ok" ? "✓ correct" : o === "leak" ? "✗ let in" : "✗ locked out"}</em>
              </button>
            );
          })}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Three claims about your guard</span>
        {!all && <p className="pg-empty">Check all 8 users to judge these.</p>}
        <ul className="mlg-claims">
          {CLAIMS.map((c) => {
            const bad = all ? counterexamples(c.id, g) : [];
            return (
              <li key={c.id}>
                <span className="label">{c.kind}</span>
                <span>{c.text}.</span>
                {all && <span className={bad.length ? "bad" : "good"}>{bad.length ? `✗ false: ${describe(bad[0])}` : "✓ true for all 8"}</span>}
              </li>
            );
          })}
        </ul>
        {all && <p className="pg-rule">A claim and its contrapositive always agree. The converse is a separate claim.</p>}
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mlg-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "Stanford CS103's truth table tool", href: "https://web.stanford.edu/class/cs103/tools/truth-table-tool/" },
        { title: "Lehman, Leighton and Meyer, Mathematics for Computer Science", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-spring-2015/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mlg-guard { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-family: var(--f-code); font-size: .82rem; }
.mlg-pair { display: inline-flex; gap: 6px; }
.mlg-tok { font-family: var(--f-code); font-size: .82rem; padding: 4px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
.mlg-tok.op, .mlg-tok.on { border-color: var(--accent); color: var(--accent); }
.mlg-tok.off { border-style: dashed; color: var(--ink-2); }
.mlg-users { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.mlg-user { display: grid; gap: 2px; text-align: left; padding: 8px; border: 1px solid var(--line); border-left-width: 3px; background: var(--surface); color: var(--ink); font-size: .8rem; }
.mlg-user span { color: var(--ink-2); font-size: .74rem; }
.mlg-user em { font-style: normal; font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.mlg-user.ok { border-left-color: var(--good); } .mlg-user.ok em { color: var(--good); }
.mlg-user.leak, .mlg-user.lockout { border-color: var(--pain); background: var(--pain-bg); }
.mlg-user.leak em, .mlg-user.lockout em { color: var(--pain); font-weight: 600; }
.mlg-claims { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; font-size: .92rem; }
.mlg-claims li { display: grid; gap: 1px; }
.mlg-claims .good { color: var(--good); } .mlg-claims .bad { color: var(--pain); }
.mlg-list { list-style: none; padding-left: 0 !important; }
.mlg-list li.got { color: var(--good); }
@media (max-width: 560px) { .mlg-users { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;
