"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BEST, DEPTHS, ITEMS, MEANING, QUESTION, WORDS, final, init, merged, placeOf, step, type Hit, type Merge } from "./model";

const title = (id: string) => ITEMS.find((x) => x.id === id)!.title;
const NAMES: Record<Merge, string> = { words: "words only", meaning: "meaning only", sum: "scores added up", places: "merged by place" };

function List({ name, hits, digits, on }: { name: string; hits: Hit[]; digits: number; on: boolean }) {
  return (
    <div className={`aihy-list ${on ? "" : "off"}`}><span className="label">{name}</span>
      <ol>{hits.map((h) => <li key={h.id} className={h.id === BEST ? "best" : ""}><span>{title(h.id)}</span><em>{h.score.toFixed(digits)}</em></li>)}</ol></div>
  );
}

export default function HybridSearchPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const m = merged(s), f = final(s), place = placeOf(f), depth = Math.min(s.depth, f.length), wait = depth * s.ms;
  return (
    <PgFrame title="Two rankings, one answer" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-card">
        <span className="label">“{QUESTION}”</span>
        <div className="aihy-two">
          <List name="Search for words" hits={WORDS} digits={1} on={s.merge !== "meaning"} />
          <List name="Search by meaning" hits={MEANING} digits={2} on={s.merge !== "words"} />
        </div>
        <p className="pg-note">The marked passage is the one that solves the problem. Word search likes the code, search by meaning likes declined cards.</p>
      </div>
      <PgPredict
        question="The right passage is third in one list and fourth in the other. We merge the two lists by place only and ignore the scores. Where does it land?"
        options={[{ value: "up", label: "Higher than in either list" }, { value: "same", label: "Between the two, third or fourth" }, { value: "down", label: "Lower" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.merged} answer="up"
        explain="Higher, on place 2. It appears in both lists, so it collects points twice. The list of all error codes is first in one list and missing in the other." />
      {!s.merged ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "merge", merge: "places" })}>Merge by place</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">Your search</span>
            <div className="aihy-row"><span className="aihy-k">Ranking</span>
              <PgChoice<Merge> label="How to rank" value={s.merge} onChange={(merge) => dispatch({ type: "merge", merge })} options={[{ value: "words", label: "Words" }, { value: "meaning", label: "Meaning" }, { value: "sum", label: "Add the scores" }, { value: "places", label: "Merge by place" }]} />
              {s.merge === "places" && <><label className="aihy-k" htmlFor="aihy-kk">k = {s.k}</label><input id="aihy-kk" type="range" min={1} max={200} value={s.k} onChange={(e) => dispatch({ type: "k", k: Number(e.target.value) })} /></>}
              <span className="aihy-k">Rerank</span>
              <PgChoice<string> label="How many to rerank" value={String(s.depth)} onChange={(v) => dispatch({ type: "depth", depth: Number(v) })} options={DEPTHS.map((d) => ({ value: String(d), label: d === 0 ? "Nothing" : `First ${d}` }))} />
              <label className="aihy-k" htmlFor="aihy-ms">ms each</label><input id="aihy-ms" type="number" min={0} max={500} value={s.ms} onChange={(e) => dispatch({ type: "ms", ms: Number(e.target.value) })} /></div>
            <ol className="aihy-final">
              {f.map((h, i) => { const was = placeOf(m, h.id), d = was - (i + 1); return (
                <li key={h.id} className={`${h.id === BEST ? "best" : ""}${i < depth ? " re" : ""}${i === 3 ? " cut" : ""}`}><b>{i + 1}</b><span>{title(h.id)}</span><em>{i < depth ? `${ITEMS.find((x) => x.id === h.id)!.fit.toFixed(2)}${d ? (d > 0 ? ` ↑${d}` : ` ↓${-d}`) : ""}` : h.score.toFixed(s.merge === "places" ? 4 : 2)}</em></li>
              ); })}
            </ol>
            <p className="pg-note">The model that answers gets the first three. A teal bar marks passages that the reranker has read together with the question.</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your search</span>
            <p>With {NAMES[s.merge]}{depth ? ` and the first ${depth} reranked` : ""}, the right passage is on place {place}. {depth ? `At ${s.ms} ms each, one after the other, reranking adds ${wait} ms to every question.` : "No time is spent on reranking."}</p>
            <p className="pg-takeaway">{depth > 0 && place > 1 ? `The reranker can only order what it gets. The right passage was on place ${placeOf(m)}, so it never saw it.`
              : depth > 0 ? "The reranker reads question and passage together, so it sees that this one solves the problem. It is slow, so give it only the best few."
              : s.merge === "sum" ? "Word scores run up to 14 and cosines stay below 1. The sum is just the word search again."
              : s.merge === "places" ? (s.k <= 5 ? "With a small k, a first place in one list counts a lot." : "With k around 60, being in both lists counts more than being first in one.")
              : "One search alone sees half of the question: either the code or the declined card."}</p>
          </div>
        </>
      )}
      <p className="pg-note">The two lists and the reranker’s marks were written by hand, and no model is called. Merging and ordering are really computed. A real reranker usually takes several passages at once.</p>
      <PgSources links={[
        { title: "the paper on reciprocal rank fusion", href: "https://cormack.uwaterloo.ca/cormacksigir09-rrf.pdf" },
        { title: "an article with measurements of both steps", href: "https://www.anthropic.com/news/contextual-retrieval" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aihy-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px 18px; } .aihy-list { min-width: 0; transition: opacity .2s; } .aihy-list.off { opacity: .4; } .aihy-list ol { margin: 4px 0 0; padding: 0; list-style: none; counter-reset: n; display: grid; gap: 3px; }
.aihy-list li { counter-increment: n; display: grid; grid-template-columns: 16px minmax(0, 1fr) 38px; gap: 6px; font-size: .86rem; border: 1px solid var(--line); background: var(--surface); padding: 3px 7px; } .aihy-list li::before { content: counter(n); font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); padding-top: 2px; } .aihy-list em, .aihy-final em { font-style: normal; font-family: var(--f-code); font-size: .74rem; text-align: right; padding-top: 2px; }
.aihy-list .best, .aihy-final .best { background: var(--hl); border-color: var(--accent); font-weight: 600; }
.aihy-row { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; } .aihy-row .pg-choice { justify-self: start; } .aihy-row input[type="range"] { width: 100%; max-width: 340px; accent-color: var(--accent); } .aihy-row input[type="number"] { width: 80px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 8px; font: inherit; font-size: .9rem; } .aihy-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.aihy-final { margin: 0; padding: 0; list-style: none; display: grid; gap: 3px; } .aihy-final li { display: grid; grid-template-columns: 20px minmax(0, 1fr) 72px; gap: 8px; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .92rem; } .aihy-final li b { font-family: var(--f-code); font-size: .76rem; padding-top: 2px; } .aihy-final .re { box-shadow: inset 4px 0 0 var(--accent); } .aihy-final .cut { margin-top: 10px; } .aihy-final .cut, .aihy-final .cut ~ li { opacity: .65; }
@media (max-width: 480px) { .aihy-row { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .aihy-list { transition: none; } }
`;
