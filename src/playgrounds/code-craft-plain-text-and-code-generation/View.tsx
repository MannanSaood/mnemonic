"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COPIES, COPY_NAME, REQUESTS, asText, drift, init, render, stale, step, summary, type Action, type Prediction, type State } from "./model";

export default function OneListThreeCopiesPlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const old = stale(st), open = st.shipped.length < st.done, text = summary(st), last = st.shipped.at(-1);
  return (
    <PgFrame title="One list, three copies" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A service, a dashboard and a table describe the same event. Four changes come in. How many edits by hand does it take when the three descriptions are generated from one list?"
        options={[{ value: "zero", label: "None" }, { value: "four", label: "4" }, { value: "twelve", label: "12" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.done > 0}
        answer="four"
        explain="One edit to the list for each change. By hand it would be 16, one in the list and three in the copies."
      />
      <div className="pg-card">
        <span className="label">Change {Math.min(st.done + (open ? 0 : 1), REQUESTS.length)} of {REQUESTS.length}</span>
        <p className="ccpg-ask">{open ? REQUESTS[st.done - 1].text : st.done < REQUESTS.length ? REQUESTS[st.done].text : "All changes are released."}</p>
        <div className="ccpg-file list"><b>event.txt</b><pre>{asText(st.list).join("\n")}</pre></div>
        <div className="pg-actions">
          {!open && st.done < REQUESTS.length && <PgButton primary onClick={() => dispatch({ type: "request" })}>Change the list</PgButton>}
          {open && <><PgButton primary disabled={!old.length} onClick={() => dispatch({ type: "generate" })}>Run the generator</PgButton><PgButton onClick={() => dispatch({ type: "ship" })}>Release</PgButton></>}
        </div>
        <div className="ccpg-copies">{COPIES.map((c) => { const d = drift(st.list, st.copies[c]), bad = old.includes(c); return (
          <div key={c} className={`ccpg-file${bad ? " bad" : ""}`}>
            <b>{COPY_NAME[c]}</b><pre>{render(c, st.copies[c]).join("\n")}</pre>
            <small>{bad ? [d.missing.length ? `missing: ${d.missing.join(", ")}` : "", d.extra.length ? `old: ${d.extra.join(", ")}` : ""].filter(Boolean).join(" · ") : "same as the list"}</small>
            <PgButton disabled={!bad || !open} onClick={() => dispatch({ type: "copy", copy: c })}>Edit by hand</PgButton>
          </div>
        ); })}</div>
        {last && !open && <p className={`ccpg-say${last.broken ? " bad" : ""}`} aria-live="polite">{last.broken ? `Released. ${last.broken} of 3 programs do not know the new fields, and they do not report it.` : "Released. All three programs agree."}</p>}
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your releases</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "The source of go generate, with the line that marks generated files", href: "https://golang.google.cn/src/cmd/go/internal/generate/generate.go?m=text" },
        { title: "A CI script that checks generated code, from golang/mock", href: "https://sources.debian.org/src/golang-github-golang-mock/1.6.0-2/ci/check_go_generate.sh" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.ccpg-ask { margin: 0; font-size: 1rem; }
.ccpg-file { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; } .ccpg-file b { font-size: .8rem; } .ccpg-file.list { border: 2px solid var(--ink); }
.ccpg-file pre { margin: 0; font-family: var(--f-code); font-size: .74rem; line-height: 1.5; overflow-x: auto; background: none; border: 0; padding: 0; } .ccpg-file small { color: var(--good); } .ccpg-file.bad { border-color: var(--pain); background: var(--pain-bg); } .ccpg-file.bad small { color: var(--pain); }
.ccpg-copies { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
.ccpg-say { margin: 0; border-left: 3px solid var(--good); padding: 4px 10px; } .ccpg-say.bad { border-color: var(--pain); }
`;
