"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, EMITTED, KEYWORDS, KEYWORD_LABEL, PREDICT_ANSWER, PROBE, PROBES, SOURCE,
  challengeDone, init, probe, silentLeak, step, type Keyword,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function ClassShapePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const k = st.keyword, now = st.last ? probe(k, st.last) : null;
  const leaks = (kw: Keyword) => st.tried.filter((p) => silentLeak(kw, p)).length;
  return (
    <PgFrame title="Get the token out" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An API client keeps a secret token. Try to get it out from another file. The probes run on real objects in your browser.</p>
      </div>

      <PgPredict
        question="The token is private. A colleague logs JSON.stringify(client) to debug a failed call. What does the log show?"
        options={[{ value: "url", label: "Only the url" }, { value: "error", label: "It does not compile" }, { value: "token", label: "The url and the token" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>Both. private tells the compiler who may write <code>client.token</code>. The compiled class has an ordinary property, and JSON.stringify prints ordinary properties. Now try #token.</>}
      />

      <div className="tscm-bar"><span className="label">How the class declares it</span>
        <PgChoice<Keyword> label="Declaration" value={k} options={KEYWORDS.map((v) => ({ value: v, label: KEYWORD_LABEL[v] }))} onChange={(v) => dispatch({ type: "keyword", keyword: v })} /></div>

      <div className="tscm-pair">
        <figure><figcaption className="label">What you write</figcaption><pre>{SOURCE[k]}</pre></figure>
        <figure><figcaption className="label">What runs</figcaption><pre>{EMITTED[k]}</pre></figure>
      </div>

      <div className="tscm-bar"><span className="label">Try from another file</span>
        <div className="pg-actions" role="group" aria-label="Ways to reach the token">
          {PROBES.map((p) => <PgButton key={p} primary={st.last === p} onClick={() => dispatch({ type: "probe", probe: p })}>{PROBE[p].label}</PgButton>)}
        </div></div>

      <div className="tscm-out" aria-live="polite">
        {!st.last || !now ? <p className="pg-empty">Nothing tried yet.</p> : (
          <>
            <code className="tscm-code">{PROBE[st.last].code}</code>
            <div className={now.compiler ? "stop" : ""}><span className="label">Compiler</span><p>{now.compiler ?? "No complaint."}</p></div>
            <div className={now.leaked || now.broke ? "bad" : "ok"}><span className="label">{now.compiler ? "Program, if JavaScript does it anyway" : "Program"}</span><p>{now.prints}</p></div>
          </>
        )}
      </div>

      {st.tried.length > 0 && (
        <div className="tscm-scroll">
          <table className="tscm-table">
            <caption className="label">What you tried, for each declaration</caption>
            <thead><tr><th scope="col">Attempt</th>{KEYWORDS.map((v) => <th scope="col" key={v}>{KEYWORD_LABEL[v]}</th>)}</tr></thead>
            <tbody>{st.tried.map((p) => (
              <tr key={p}><th scope="row">{PROBE[p].label}</th>{KEYWORDS.map((v) => {
                const o = probe(v, p);
                const word = o.compiler ? "compiler stops it" : o.broke ? "crashes" : o.leaked ? "token shown" : p === "proxy" ? "works" : "nothing shown";
                return <td key={v} className={(v === k ? "on " : "") + ((o.leaked && !o.compiler) || o.broke ? "bad" : "")}>{word}</td>;
              })}</tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="tscm-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.tried.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your attempts</span>
          <p>You tried {plural(st.tried.length, "way")}. Code that compiles showed a private token {plural(leaks("private"), "time")} and a #token {plural(leaks("hash"), "time")}.</p>
          <p className="pg-takeaway">private keeps colleagues from depending on a field. #private keeps the value inside the object. Use # for secrets, and check first whether something wraps your objects.</p>
        </div>
      )}

      <PgSources links={[
        { title: "MDN on private elements", href: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes/Private_elements" },
        { title: "the TypeScript Playground, which shows the emitted code", href: "https://www.typescriptlang.org/play/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tscm-bar { display: grid; gap: 4px; justify-items: start; }
.tscm-pair { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); }
.tscm-pair figure { margin: 0; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; min-width: 0; }
.tscm-pair pre { margin: 6px 0 0; font-size: .78rem; overflow-x: auto; background: none; padding: 0; border: 0; }
.tscm-out { border: 1px solid var(--accent); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; }
.tscm-out p { margin: 2px 0 0; font-family: var(--f-code); font-size: .82rem; overflow-wrap: anywhere; }
.tscm-out > div { border-left: 3px solid var(--line); padding-left: 10px; min-width: 0; }
.tscm-out .stop, .tscm-out .ok { border-left-color: var(--good); }
.tscm-out .bad { border-left-color: var(--pain); }
.tscm-out .bad p { color: var(--pain); font-weight: 600; }
.tscm-code { justify-self: start; font-size: .84rem; overflow-wrap: anywhere; }
.tscm-scroll { overflow-x: auto; min-width: 0; }
.tscm-table { border-collapse: collapse; width: 100%; font-size: .84rem; }
.tscm-table caption { text-align: left; padding-bottom: 6px; }
.tscm-table th, .tscm-table td { border: 1px solid var(--line); padding: 5px 7px; text-align: left; vertical-align: top; }
.tscm-table thead th { font-family: var(--f-code); font-size: .7rem; background: var(--surface-2); font-weight: 500; }
.tscm-table tbody th { font-weight: 500; }
.tscm-table td.on { background: var(--surface-2); }
.tscm-table td.bad { color: var(--pain); font-weight: 600; }
.tscm-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.tscm-ch li.done { color: var(--good); }
`;
