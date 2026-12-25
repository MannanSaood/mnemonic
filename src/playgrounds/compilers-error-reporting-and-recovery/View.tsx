"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, MODES, TOKENS, brokenLines, init, missed, parse, step, type Mode } from "./model";

type Guess = "1" | "2" | "5";
const lines = (ls: number[]) => (ls.length === 1 ? `line ${ls[0]}` : `lines ${ls.join(" and ")}`);

export default function ErrorRecoveryPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const broken = brokenLines(st.gone), shown = parse(st.gone, st.mode);

  return (
    <PgFrame title="One mistake, how many messages?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton onClick={() => dispatch({ type: "repair" })} disabled={!st.gone.length}>Repair the file</PgButton>}>
      <PgPredict<Guess>
        question="The ; at the end of line 2 is missing. A parser reports that and simply goes on at the next token. How many messages does it write in total?"
        options={[{ value: "1", label: "One" }, { value: "2", label: "Two" }, { value: "5", label: "Five" }]}
        value={guess} onChange={setGuess} revealed={st.goals.noise} answer="5"
        explain="It took the word set of line 3 while it looked for the semicolon. After that, no token of line 3 can begin a statement, so each one gets a message."
      />

      <div className="pg-card">
        <span className="label">Press a token to delete it, and again to put it back</span>
        <ol className="errrec-file">
          {[1, 2, 3, 4].map((l) => (
            <li key={l}><i>{l}</i>
              {TOKENS.filter((t) => t.line === l).map((t) => {
                const gone = st.gone.includes(t.id);
                const cls = gone ? "gone" : shown.skipped.includes(t.id) ? "skip" : shown.unread.includes(t.id) ? "unread" : "";
                return <button key={t.id} className={`errrec-tok ${cls}`} aria-pressed={gone} aria-label={`${t.text} on line ${l}${gone ? ", deleted" : cls === "skip" ? ", skipped" : cls === "unread" ? ", not read" : ""}`} onClick={() => dispatch({ type: "toggle", id: t.id })}>{t.text}</button>;
              })}
            </li>
          ))}
        </ol>
        <PgChoice<Mode> label="Parser shown in the file" value={st.mode} onChange={(mode) => dispatch({ type: "mode", mode })} options={MODES.map((m) => ({ value: m.id, label: m.name }))} />
        <p className="errrec-key"><b className="gone">deleted</b> <b className="skip">skipped by this parser</b> <b className="unread">never read</b></p>
      </div>

      <div className="errrec-grid" aria-live="polite">
        {MODES.map((m) => {
          const r = parse(st.gone, m.id), miss = missed(st.gone, r), noise = r.messages.filter((x) => !x.real).length;
          const good = st.gone.length > 0 && !miss.length && !noise;
          return (
            <section key={m.id} className={"errrec-col" + (st.gone.length ? (good ? " good" : " bad") : "")}>
              <h4>{m.name}</h4>
              <p className="errrec-how">{m.how}</p>
              <ul>{r.messages.map((x, i) => <li key={i} className={x.real ? "" : "noise"}>line {x.line}: {x.text}</li>)}</ul>
              <p className="errrec-sum">
                {!st.gone.length ? "No messages. The file is fine." : `${r.messages.length} ${r.messages.length === 1 ? "message" : "messages"}`}
                {noise ? <em>{noise} about correct code or a repeat</em> : null}
                {miss.length ? <em>says nothing about {lines(miss)}</em> : null}
              </p>
            </section>
          );
        })}
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="errrec-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.ran && st.gone.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            You broke {broken.length} {broken.length === 1 ? "line" : "lines"}. The parser that goes on at the next token wrote {parse(st.gone, "next").messages.length} messages, and the one that skips to ; or set wrote {parse(st.gone, "boundary").messages.length}. After an error, a parser has to find a place where a new statement must start.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Crafting Interpreters, Syntax errors", href: "https://craftinginterpreters.com/parsing-expressions.html#syntax-errors" },
        { title: "matklad, Resilient LL parsing tutorial", href: "https://matklad.github.io/2023/05/21/resilient-ll-parsing-tutorial.html" },
      ]} />

      <style>{`
        .errrec-file { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 6px; }
        .errrec-file li { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin: 0; }
        .errrec-file i { font-style: normal; font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); width: 1.2em; }
        .errrec-tok { font-family: var(--f-code); font-size: .84rem; min-height: 32px; min-width: 28px; padding: 2px 7px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; }
        .errrec-tok:hover { border-color: var(--accent); }
        .errrec-tok.gone { border: 1px dashed var(--pain); color: var(--pain); text-decoration: line-through; background: var(--pain-bg); }
        .errrec-tok.skip { background: var(--surface-2); color: var(--ink-2); border-style: dashed; }
        .errrec-tok.unread { opacity: .45; }
        .errrec-key { margin: 0; font-size: .82rem; display: flex; flex-wrap: wrap; gap: 6px; }
        .errrec-key b { font-weight: 400; border: 1px dashed var(--line); padding: 0 6px; }
        .errrec-key .gone { border-color: var(--pain); color: var(--pain); }
        .errrec-key .skip { background: var(--surface-2); color: var(--ink-2); }
        .errrec-key .unread { opacity: .6; border-style: solid; }
        .errrec-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 10px; }
        .errrec-col { border: 1px solid var(--line); border-top: 3px solid var(--line); background: var(--surface); padding: 8px 10px; min-width: 0; }
        .errrec-col.good { border-top-color: var(--good); }
        .errrec-col.bad { border-top-color: var(--pain); }
        .errrec-col h4 { margin: 0; font-size: 1rem; }
        .errrec-col p { margin: 0; }
        .errrec-how { font-size: .84rem; color: var(--ink-2); }
        .errrec-col ul { list-style: none !important; padding: 0 !important; margin: 6px 0; display: grid; gap: 3px; }
        .errrec-col li { font-family: var(--f-code); font-size: .76rem; margin: 0; overflow-wrap: anywhere; border-left: 3px solid var(--good); padding-left: 6px; }
        .errrec-col li.noise { border-left-color: var(--pain); color: var(--pain); }
        .errrec-sum { font-size: .88rem; }
        .errrec-sum em { display: block; font-style: normal; color: var(--pain); }
        .errrec-goals { list-style: none !important; padding-left: 0 !important; }
        .errrec-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
