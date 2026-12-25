"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, CUT, PREDICT_ANSWER, RULES, RULE_LABEL, challengeDone, init, play, step, type Kind, type Outcome, type Rule } from "./model";

const SAYS: Record<Outcome, string> = { ok: "done", refused: "refused, try later", used: "already used", twice: "paid a second time" };
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

export default function SplitPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = play(st.rules, st.cut);
  const pick = (kind: Kind, label: string) => (
    <div><span className="label">{label}</span><PgChoice<Rule> label={label} value={st.rules[kind]} options={RULES.map((x) => ({ value: x, label: RULE_LABEL[x] }))} onChange={(rule) => dispatch({ type: "rule", kind, rule })} /></div>
  );
  return (
    <PgFrame title="An hour without the line" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A shop keeps three copies of every key, two in Paris and one in Madrid. The same ten things happen every time. You decide if the line between the cities fails from {CUT.from} to {CUT.to}, and what Madrid does when it can reach only its own copy.</p>
      </div>

      <PgPredict
        question="The line is cut for an hour, and all machines keep running. Which rule for Madrid refuses nobody, loses nothing and pays no voucher twice?"
        options={[{ value: "majority", label: "Accept only with a majority" }, { value: "accept", label: "Accept everything, join it later" }, { value: "none", label: "No rule does all three" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>None does. Madrid cannot know what Paris is doing. It can say no to people who did nothing wrong, or say yes and risk that Paris says yes to the same thing. You can only choose, and you can choose differently for each kind of data.</>}
      />

      <div className="sdkv-ctl">
        <PgButton primary={!st.cut} onClick={() => dispatch({ type: "cut" })}>{st.cut ? "Repair the line" : "Cut the line at 12:00"}</PgButton>
        {pick("cart", "Rule for carts")}
        {pick("voucher", "Rule for vouchers")}
      </div>

      <ol className="sdkv-log">
        {r.lines.map(({ op, outcome }, i) => {
          const split = st.cut && op.at >= CUT.from && op.at < CUT.to;
          return (
            <li key={i} className={`${outcome}${split ? " split" : ""} ${op.site}`}>
              <span>{op.at}</span><b>{op.site}</b>
              <p>{op.who} {op.kind === "cart" ? `puts a ${op.item} in ${op.key}'s cart` : `redeems voucher ${op.key}`}</p>
              <em>{SAYS[outcome]}</em>
            </li>
          );
        })}
      </ol>
      <dl className="pg-stats sdkv-stats">
        <div className={r.refused ? "bad" : ""}><dt>Refused</dt><dd>{r.refused}</dd></div>
        <div className={r.lost.length ? "bad" : ""}><dt>Lost from carts</dt><dd>{r.lost.length}</dd></div>
        <div className={r.twice ? "bad" : ""}><dt>Vouchers paid twice</dt><dd>{r.twice}</dd></div>
      </dl>
      <p className="sdkv-note" aria-live="polite">
        {r.lost.length > 0 ? `When the line came back, the newest version of each cart replaced the other. Gone: ${r.lost.join(", ")}. ` : ""}
        In the end: {Object.entries(r.carts).map(([k, v]) => `${k} has ${v.join(", ")}`).join("; ")}.
      </p>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="sdkv-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.cut && st.seen.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your rules</span>
          <p>Carts: {RULE_LABEL[st.rules.cart].toLowerCase()}. Vouchers: {RULE_LABEL[st.rules.voucher].toLowerCase()}. In that hour you refused {people(r.refused)}, lost {r.lost.length} from carts and paid {r.twice === 1 ? "1 voucher" : `${r.twice} vouchers`} twice.</p>
          <p className="pg-takeaway">Ask for each kind of data what you could do afterwards. If two versions can be joined, accept and stay open. If a second yes cannot be taken back, refuse on the side without a majority.</p>
        </div>
      )}
      <PgSources links={[
        { title: "The Dynamo paper", href: "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf" },
        { title: "Jepsen on consistency models", href: "https://jepsen.io/consistency" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sdkv-ctl { display: grid; gap: 10px; justify-items: start; }
.sdkv-ctl > div { display: grid; gap: 4px; justify-items: start; }
.sdkv-log { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); background: var(--bg); }
.sdkv-log li { display: grid; grid-template-columns: 3.4em 4.6em minmax(0, 1fr) auto; gap: 8px; align-items: baseline; padding: 6px 10px; border-bottom: 1px solid var(--line); font-size: .9rem; }
.sdkv-log li:last-child { border-bottom: 0; }
.sdkv-log li.split { background: var(--surface-2); }
.sdkv-log span, .sdkv-log b { font-family: var(--f-code); font-size: .76rem; font-weight: 500; }
.sdkv-log p { margin: 0; }
.sdkv-log em { font-style: normal; font-size: .82rem; color: var(--good); text-align: right; }
.sdkv-log .refused em, .sdkv-log .twice em { color: var(--pain); font-weight: 600; }
.sdkv-log .used em { color: var(--ink-2); }
.sdkv-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.sdkv-note { margin: 0; font-size: .92rem; }
.sdkv-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.sdkv-ch li.done { color: var(--good); }
@media (max-width: 520px) { .sdkv-log li { grid-template-columns: 3.4em minmax(0, 1fr); } .sdkv-log p, .sdkv-log em { grid-column: 1 / -1; text-align: left; } }
`;
