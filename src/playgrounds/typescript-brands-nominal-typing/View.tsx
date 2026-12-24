"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ATTEMPTS, CHALLENGES, PREDICT_ANSWER, count, doorJs, doorText, ids, init, outcome, step,
  type Outcome, type Predict, type State,
} from "./model";

const LABEL: Record<Outcome, string> = { compile: "Does not compile", stopped: "Stopped while running", wrong: "Wrong row stored" };
const GATES: { id: Outcome; label: string }[] = [
  { id: "compile", label: "compiler" }, { id: "stopped", label: "toUserId" }, { id: "wrong", label: "table" },
];

function takeaway(s: State): string {
  if (s.tried.length === 0) return "Press Try on a line to send it on its way.";
  if (s.brand && s.parse) return s.prefix
    ? "The compiler keeps the labels apart, and the door makes sure that each label is true. Two ids of the same kind stay your own responsibility."
    : "The door can only check what the text shows. A UUID does not say what it belongs to, so a prefix or a lookup in the database has to.";
  if (s.brand) return "The compiler trusts every label. With as, any string gets any label, so a wrong label travels as well as a true one.";
  if (s.parse) return "The door checks what goes through it. Without a brand, nothing forces a value to go through, and nothing keeps the results apart.";
  return "Every id is a string, so every call fits.";
}

export default function BrandsPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const v = ids(st.prefix);

  return (
    <PgFrame title="Who checks the label" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p><code>addMember(userId, workspaceId)</code> writes one row. Five lines of code would write a wrong one. A user id looks like <code className="tsbr-id">{v.user}</code> and a workspace id like <code className="tsbr-id">{v.workspace}</code>.</p>
        <p className="pg-rule"><b>Send each line off and see how far it gets. Then change the types and the door.</b></p>
      </div>

      <PgPredict<Predict>
        question="UserId and WorkspaceId are branded. An import does row[0] as UserId and row[1] as WorkspaceId, and the file has the two columns the other way round. What happens?"
        options={[
          { value: "compile", label: "It does not compile" },
          { value: "stopped", label: "It throws while running" },
          { value: "wrong", label: "A wrong row is stored" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>The compiler sees a UserId and a WorkspaceId in the right places. It took your word for both. The program has no brands in it, so nothing looks at the text.</>}
      />

      <div className="tsbr-opts">
        <div><span className="label">Types of the ids</span>
          <PgChoice<"plain" | "brand"> label="Types of the ids" value={st.brand ? "brand" : "plain"} onChange={(x) => dispatch({ type: "set", part: { brand: x === "brand" } })}
            options={[{ value: "plain", label: "plain string" }, { value: "brand", label: "branded" }]} /></div>
        <div><span className="label">The door, toUserId</span>
          <PgChoice<"cast" | "parse"> label="The door" value={st.parse ? "parse" : "cast"} onChange={(x) => dispatch({ type: "set", part: { parse: x === "parse" } })}
            options={[{ value: "cast", label: "only labels" }, { value: "parse", label: "checks first" }]} /></div>
        <div><span className="label">What ids look like</span>
          <PgChoice<"prefix" | "uuid"> label="What ids look like" value={st.prefix ? "prefix" : "uuid"} onChange={(x) => dispatch({ type: "set", part: { prefix: x === "prefix" } })}
            options={[{ value: "prefix", label: "usr_7, wsp_2" }, { value: "uuid", label: "bare UUIDs" }]} /></div>
      </div>

      <ol className="tsbr-list" aria-live="polite">
        {ATTEMPTS.map((a) => {
          const tried = st.tried.includes(a.id);
          const o = outcome(a.id, st);
          const at = GATES.findIndex((g) => g.id === o.result);
          return (
            <li key={a.id} className={tried ? o.result : ""}>
              <div className="tsbr-top"><span>{a.title}</span>{!tried && <PgButton onClick={() => dispatch({ type: "try", id: a.id })}>Try</PgButton>}</div>
              <code>{a.code}</code>
              {tried && <>
                <div className={"tsbr-gates" + (reduced ? "" : " move")} key={o.result} aria-hidden="true">
                  {GATES.map((g, i) => <span key={g.id} className={i < at ? "past" : i === at ? "end" : "ahead"} style={{ animationDelay: `${i * 120}ms` }}>{g.label}{i < at ? " lets it by" : i === at ? (g.id === "wrong" ? " gets it" : " stops it") : ""}</span>)}
                </div>
                <p><b>{LABEL[o.result]}.</b> {o.why}</p>
              </>}
            </li>
          );
        })}
      </ol>
      {st.tried.length < ATTEMPTS.length && <PgButton onClick={() => dispatch({ type: "tryAll" })}>Try all five</PgButton>}

      <div className="tsbr-code">
        <div><span className="label">You write</span><pre><code>{doorText(st)}</code></pre></div>
        <div><span className="label">What runs</span><pre><code>{doorJs(st)}</code></pre></div>
      </div>

      <dl className="pg-stats">
        <div><dt>Do not compile</dt><dd>{count(st, "compile")}</dd></div>
        <div><dt>Stopped while running</dt><dd>{count(st, "stopped")}</dd></div>
        <div><dt>Wrong rows</dt><dd>{count(st, "wrong")}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What your setup did</span>
        <p>You tried {st.tried.length} wrong line{st.tried.length === 1 ? "" : "s"}. The compiler stopped {count(st, "compile")}, the door stopped {count(st, "stopped")}, and {count(st, "wrong")} reached the table.</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tsbr-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "the TypeScript playground example on nominal typing", href: "https://www.typescriptlang.org/play/typescript/language-extensions/nominal-typing.ts.html" },
        { title: "the Effect documentation on branded types", href: "https://effect.website/docs/code-style/branded-types/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsbr-opts { display: flex; flex-wrap: wrap; gap: 10px 20px; }
.tsbr-opts > div { display: grid; gap: 4px; justify-items: start; }
.tsbr-id { overflow-wrap: anywhere; }
.tsbr-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.tsbr-list li { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 5px; }
.tsbr-list li.compile, .tsbr-list li.stopped { border-left-color: var(--good); }
.tsbr-list li.wrong { border-left-color: var(--accent); border-left-style: dashed; }
.tsbr-top { display: flex; justify-content: space-between; gap: 10px; align-items: center; }
.tsbr-list code, .tsbr-code code { font-size: .78rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; padding: 0; border: 0; }
.tsbr-list p { margin: 0; font-size: .92rem; color: var(--ink-2); }
.tsbr-list p b { color: var(--ink); }
.tsbr-gates { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; font-family: var(--f-code); font-size: .72rem; }
.tsbr-gates span { border: 1px solid var(--line); padding: 3px 6px; color: var(--ink-2); overflow-wrap: anywhere; }
.tsbr-gates .past { border-style: dashed; }
.tsbr-gates .ahead { opacity: .5; }
.tsbr-gates .end { border-color: var(--good); color: var(--good); }
.wrong .tsbr-gates .end { border-color: var(--ink); color: var(--ink); }
.tsbr-gates.move span { animation: pg-hop .3s var(--ease) both; }
.tsbr-code { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
.tsbr-code pre { margin: 4px 0 0; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; }
.tsbr-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsbr-todo li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tsbr-gates.move span { animation: none; } }
`;
