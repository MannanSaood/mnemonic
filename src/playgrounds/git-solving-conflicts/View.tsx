"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CONFLICTS, allAnswered, init, lost, revealed, step, type Conflict, type State } from "./model";

function Card({ s, c, onAnswer }: { s: State; c: Conflict; onAnswer: (i: number) => void }) {
  const a = s.answers[c.id], o = a ? c.options[a.option] : null, good = o && o.keepsOurs && o.keepsTheirs;
  return (
    <div className="pg-card">
      <span className="label">{c.file}</span>
      <pre className="gconf-code">
        <span className="mark">{"<<<<<<< HEAD"}</span>
        <span className="ours">{c.ours}</span>
        {s.showBase && <><span className="mark">{"||||||| base"}</span><span className="base">{c.base}</span></>}
        <span className="mark">=======</span>
        <span className="theirs">{c.theirs}</span>
        <span className="mark">{">>>>>>> fix"}</span>
      </pre>
      <div className="gconf-options">
        {c.options.map((x, i) => <button key={i} aria-pressed={a?.option === i} onClick={() => onAnswer(i)}>{x.ask ? x.code : <code>{x.code}</code>}</button>)}
      </div>
      {o && (
        <p className={"gconf-verdict" + (good ? " ok" : "")} aria-live="polite">
          {good ? (o.ask ? "No line can do both. " : "Both wishes are in. ") : ""}
          We wanted to {c.oursWish}{o.keepsOurs ? "" : ", and that is lost"}. They wanted to {c.theirsWish}{o.keepsTheirs ? "" : ", and that is lost"}.
          {!good && !s.showBase && " Could you have known this from the two lines above?"}
        </p>
      )}
    </div>
  );
}

export default function ConflictsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const gone = lost(s), n = Object.keys(s.answers).length;
  return (
    <PgFrame title="Three conflicts" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A conflict shows retry(5, delay=1) on our side and retry(3, delay=4) on theirs. Which side changed the number of tries?"
        options={[{ value: "ours", label: "Ours" }, { value: "theirs", label: "Theirs" }, { value: "cannot", label: "These two lines cannot tell" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={revealed(s)} answer="cannot"
        explain="We may have gone from 3 to 5, or they from 5 to 3. The base says it was 3, so it was us. Without the base, any answer is a guess."
      />
      <div className="pg-actions">
        <button className="pg-btn primary" aria-pressed={s.showBase} onClick={() => dispatch({ type: "base" })}>{s.showBase ? "conflictStyle zdiff3 is on" : "Switch on conflictStyle zdiff3"}</button>
        <button className="pg-btn" aria-pressed={s.rerere} onClick={() => dispatch({ type: "rerere" })}>rerere: {s.rerere ? "on" : "off"}</button>
      </div>
      <div className="gconf-cards">
        {CONFLICTS.map((c) => <Card key={c.id} s={s} c={c} onAnswer={(option) => dispatch({ type: "answer", id: c.id, option })} />)}
      </div>
      <div className="pg-actions">
        <PgButton disabled={!allAnswered(s)} onClick={() => dispatch({ type: "again" })}>Undo and merge the same branch again</PgButton>
      </div>
      {s.round > 1 && <p className="pg-explain" aria-live="polite">Merge number {s.round}: {s.filled > 0 ? `rerere filled in ${s.filled} answers from last time. ${gone.length ? "It repeats the wrong ones too, so read before you commit." : "You only have to check them."}` : "the same three questions again. Git forgot your answers, because rerere is off."}</p>}
      {n > 0 && (
        <div className="pg-result">
          <span className="label">Your merge</span>
          <p>{n} of 3 solved, {s.typed} answers given by hand. Lost wishes: {gone.length === 0 ? "none" : gone.map((g) => `${g.who} wish to ${g.wish}`).join("; ")}.</p>
          <p className="pg-takeaway">{gone.length > 0 ? "Each lost wish is a change somebody made for a reason, and no test may notice. Say both wishes in words before you write the line." : "Compare each side with the base, say both wishes in words, then write the line. Sometimes the right line is a question to two people."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "Git documentation, How conflicts are presented", href: "https://git-scm.com/docs/git-merge#_how_conflicts_are_presented" },
        { title: "Pro Git, Rerere", href: "https://git-scm.com/book/en/v2/Git-Tools-Rerere" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.gconf-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 10px; }
.gconf-code { margin: 0; font-family: var(--f-code); font-size: .76rem; display: grid; gap: 1px; background: var(--surface); border: 1px solid var(--line); padding: 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.gconf-code span { padding: 1px 5px; }
.gconf-code .mark { color: var(--ink-2); }
.gconf-code .ours { background: var(--hl); }
.gconf-code .theirs { background: var(--surface-2); }
.gconf-code .base { border-left: 3px solid var(--accent); font-weight: 600; }
.gconf-options { display: grid; gap: 4px; }
.gconf-options button { text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; font-size: .84rem; }
.gconf-options code { background: none; padding: 0; overflow-wrap: anywhere; }
.gconf-options button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.gconf-verdict { margin: 0; font-size: .9rem; border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 5px 9px; }
.gconf-verdict.ok { border-left-color: var(--good); background: var(--good-bg); }
`;
