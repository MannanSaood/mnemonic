"use client";
import { Fragment } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DOC, FLAT, QUESTIONS, SIZES, chunks, init, judge, rank, step, type Cut, type Verdict } from "./model";

const HEADS = new Set(DOC.sections.map((s) => s.heading));
const lines = (t: string) => t.split("\n").map((l, i) => <Fragment key={i}>{i > 0 && "\n"}{HEADS.has(l.trim()) ? <b>{l}</b> : l}</Fragment>);
const say = (v: Verdict) => v.ok ? "Holds the answer and says what it is about." : v.fact ? "Holds the right sentence, but not what it is about. Which items are meant?" : v.top.text.includes("60 days") ? "Holds another rule. A model would read “60 days” and answer that." : "Does not hold the answer.";

export default function ChunkingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const cs = chunks(s), q = QUESTIONS.find((x) => x.id === s.question)!, ranked = rank(cs, q.text), v = judge(s, q);
  const all = QUESTIONS.map((x) => ({ q: x, v: judge(s, x) })), good = all.filter((x) => x.v.ok).length;
  const chars = Math.round(all.reduce((n, x) => n + x.v.top.text.length + x.v.top.path.length, 0) / all.length);
  const top = Math.max(0.01, ranked[0].score);
  return (
    <PgFrame title="Cut a returns policy" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-card">
        <span className="label">{DOC.title}, {cs.length} {cs.length === 1 ? "passage" : "passages"}</span>
        <div className="aich-doc">{cs.map((c, i) => (
          <div key={c.id} className={`aich-chunk ${s.asked && c.id === v.top.id ? "top" : ""}`}>
            <span className="aich-n">{i + 1}</span>
            {c.path && <em>{c.path}</em>}
            <p>{lines(c.text)}</p>
          </div>
        ))}</div>
      </div>
      <PgPredict
        question="The policy is cut every 200 characters. A customer asks how many days they have to send electronics back. Which passage fits the question best?"
        options={[{ value: "clothes", label: "The one about clothing" }, { value: "elec", label: "The one about electronics" }, { value: "none", label: "None of them" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.asked} answer="clothes"
        explain="The one about clothing. The cut left the heading “Electronics” at the end of passage 1, and the rule under it went into passage 2. So passage 1 has the word and the wrong number of days." />
      {!s.asked ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "ask" })}>Search the passages</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">How to cut</span>
            <div className="aich-row"><span className="aich-k">Cut</span>
              <PgChoice<Cut> label="Where to cut" value={s.cut} onChange={(cut) => dispatch({ type: "cut", cut })} options={[{ value: "size", label: "Every so many characters" }, { value: "heading", label: "At headings and sentences" }]} />
              <span className="aich-k">{s.cut === "size" ? "Length" : "At most"}</span>
              <PgChoice<string> label="Passage length" value={String(s.size)} onChange={(x) => dispatch({ type: "size", size: Number(x) })} options={SIZES.map((x) => ({ value: String(x), label: String(x) }))} />
              <span className="aich-k">In front</span>
              <PgChoice<string> label="Heading in front" value={s.path ? "on" : "off"} onChange={(x) => dispatch({ type: "path", on: x === "on" })} options={[{ value: "off", label: "Nothing" }, { value: "on", label: "Title and heading" }]} /></div>
          </div>
          <div className="pg-card">
            <span className="label">Three questions</span>
            <ul className="aich-qs">{all.map(({ q: x, v: r }) => (
              <li key={x.id}><button aria-pressed={x.id === q.id} className={x.id === q.id ? "on" : ""} onClick={() => dispatch({ type: "question", id: x.id })}>
                <b className={r.ok ? "ok" : "no"}>{r.ok ? "✓" : "✗"}</b><span>{x.text}<small>Passage {r.top.id}. {say(r)}</small></span></button></li>
            ))}</ul>
            <span className="label">Scores for “{q.text}”</span>
            <div className="aich-scores">{ranked.slice(0, 4).map((r) => <div key={r.chunk.id}><span>Passage {r.chunk.id}</span><i><b style={{ width: `${(r.score / top) * 100}%` }} /></i><em>{r.score.toFixed(2)}</em></div>)}</div>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your cut</span>
            <p>{good} of 3 questions get a passage that answers them. Each search sends about {chars} of the document’s {FLAT.length} characters.</p>
            <p className="pg-takeaway">{cs.length === 1 ? "Everything is found because nothing was cut. That is a fair choice for one page. With a thousand pages you would send all of them."
              : good === 3 ? (s.path && s.cut === "heading" ? "Each passage says what it is about. That is why it can be found, and why the model can use it." : "This works for this text at this length. Change one paragraph and the cuts fall elsewhere. Try 200.")
              : s.cut === "heading" && !s.path ? "The cuts are clean, and the passages forgot their heading. “Items” could be anything." : "Cutting by length separates a rule from its heading or its condition. The passage still looks like an answer."}</p>
          </div>
        </>
      )}
      <p className="pg-note">The text is really cut and scored in your browser, with the usual formula for word search. No model is called. An embedding has the same trouble with a passage that does not name its subject.</p>
      <PgSources links={[
        { title: "an article on adding context to passages", href: "https://www.anthropic.com/news/contextual-retrieval" },
        { title: "a guide to file search and its chunk settings", href: "https://developers.openai.com/api/docs/guides/retrieval" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aich-doc { display: grid; gap: 6px; } .aich-chunk { position: relative; border: 1px solid var(--line); background: var(--surface); padding: 7px 10px 7px 34px; } .aich-chunk p { margin: 0; white-space: pre-wrap; font-size: .92rem; line-height: 1.45; } .aich-chunk em { display: block; font-style: normal; font-family: var(--f-code); font-size: .7rem; color: var(--accent); margin-bottom: 3px; }
.aich-chunk.top { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); background: var(--hl); } .aich-n { position: absolute; left: 11px; top: 8px; font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); }
.aich-row { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; } .aich-row .pg-choice { justify-self: start; } .aich-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.aich-qs { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; } .aich-qs button { width: 100%; display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 8px; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 10px; font-size: .94rem; } .aich-qs .on { border-color: var(--accent); } .aich-qs small { display: block; color: var(--ink-2); font-size: .84rem; } .aich-qs .ok { color: var(--good); } .aich-qs .no { color: var(--pain); }
.aich-scores { display: grid; gap: 4px; } .aich-scores div { display: grid; grid-template-columns: 78px minmax(0, 1fr) 40px; gap: 8px; align-items: center; font-size: .84rem; } .aich-scores i { height: 10px; border: 1px solid var(--line); background: var(--surface); } .aich-scores i b { display: block; height: 100%; background: var(--accent); transition: width .2s; } .aich-scores em { font-style: normal; font-family: var(--f-code); font-size: .74rem; text-align: right; }
@media (max-width: 560px) { .aich-row { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .aich-scores i b { transition: none; } }
`;
