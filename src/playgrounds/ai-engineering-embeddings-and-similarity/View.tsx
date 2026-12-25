"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ARTICLES, POINTS, QUERIES, TOPICS, byMeaning, byWords, embed, flat, init, step, type Hit } from "./model";

const title = (id: number) => ARTICLES.find((a) => a.id === id)!.title;

function List({ name, hits, want, unit }: { name: string; hits: Hit[]; want: number | null | undefined; unit: string }) {
  const found = hits.filter((h) => h.score > 0.005).slice(0, 3);
  return (
    <div className="aiem-list">
      <span className="label">{name}</span>
      {found.length === 0 ? <p className="aiem-none">Nothing found.</p> : (
        <ol>{found.map((h) => (
          <li key={h.id} className={want === h.id ? "want" : ""}>
            <span>{title(h.id)}{want === h.id ? " ✓" : ""}</span><i><b style={{ width: `${Math.max(2, h.score * 100)}%` }} /></i><em>{h.score.toFixed(2)}</em>
          </li>
        ))}</ol>
      )}
      <p className="pg-note">{unit}</p>
    </div>
  );
}

function Map({ q }: { q: string }) {
  const v = embed(q), known = v.some((x) => x > 0), me = flat(v), top = byMeaning(q)[0];
  const x = (n: number) => 300 + n * 185, y = (n: number) => 150 + n * 112;
  return (
    <svg viewBox="0 0 600 300" className="aiem-map" role="img" aria-label={known ? `The question lies nearest to “${title(top.id)}”.` : "The question has no known words, so it has no place on the map."}>
      {TOPICS.map((t, i) => { const a = (i / TOPICS.length) * 2 * Math.PI - Math.PI / 2; return <text key={t} className="topic" x={300 + Math.cos(a) * 225} y={150 + Math.sin(a) * 135 + 4} textAnchor="middle">{t}</text>; })}
      {known && <line x1={x(me.x)} y1={y(me.y)} x2={x(POINTS[top.id - 1].x)} y2={y(POINTS[top.id - 1].y)} />}
      {POINTS.map((p) => <g key={p.id} className={known && p.id === top.id ? "near" : ""}><circle cx={x(p.x)} cy={y(p.y)} r="6" /><text x={x(p.x)} y={y(p.y) + 20} textAnchor="middle">{title(p.id)}</text></g>)}
      {known && <rect className="me" x={x(me.x) - 6} y={y(me.y) - 6} width="12" height="12" transform={`rotate(45 ${x(me.x)} ${y(me.y)})`} />}
    </svg>
  );
}

export default function EmbeddingsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const q = QUERIES.find((x) => x.text === s.text), w = byWords(s.text), m = byMeaning(s.text), started = s.asked.length > 0;
  const next = QUERIES.find((x) => !s.asked.includes(x.id));
  return (
    <PgFrame title="Two ways to search eight articles" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The help centre has an article “Cancel your membership”. A customer types “How do I stop my subscription?”. What does a search for the customer’s words find?"
        options={[{ value: "right", label: "The right article" }, { value: "wrong", label: "Another article" }, { value: "none", label: "Nothing" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={started} answer="none"
        explain="Nothing. The article says “cancel” and “membership”, the customer says “stop” and “subscription”. They mean the same and share no word." />
      <div className="pg-card">
        <span className="label">Ask the help centre</span>
        <div className="aiem-qs">{QUERIES.map((x) => <button key={x.id} className={s.text === x.text ? "on" : ""} aria-pressed={s.text === x.text} onClick={() => dispatch({ type: "ask", text: x.text })}>{x.text}{s.asked.includes(x.id) ? " ✓" : ""}</button>)}</div>
        {started ? <input className="aiem-in" value={s.text} maxLength={80} placeholder="or type a question of your own" aria-label="Your question" onChange={(e) => dispatch({ type: "type", text: e.target.value })} />
          : <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "ask", text: QUERIES[0].text })}>Ask the first question</PgButton></div>}
      </div>
      {started && s.text.trim() && (
        <>
          <div className="aiem-two">
            <List name="Search for words" hits={w} want={q?.want} unit="Share of your words that stand in the article" />
            <List name="Search by meaning" hits={m} want={q?.want} unit="Cosine: 1 points the same way, 0 has nothing in common" />
          </div>
          <div className="pg-card">
            <span className="label">Where your question lands</span>
            <Map q={s.text} />
            <p className="pg-note">The diamond is your question. The eight topics are squeezed into a flat picture, so trust the numbers in the list, not the distances here.</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">What happened</span>
            {q ? <><p><b>Words:</b> {q.words}</p><p><b>Meaning:</b> {q.meaning}</p></>
              : <p>{m[0].score > 0.005 ? <>Meaning puts “{title(m[0].id)}” first with {m[0].score.toFixed(2)}. {w[0].score > 0.005 ? <>Words put “{title(w[0].id)}” first.</> : "Your words stand in no article."}</> : "Our small table knows none of your words. A real embedding would still give your text a place, and some article would be the nearest."}</p>}
            <p className="pg-takeaway">{s.asked.length === 3 ? "Meaning wins for paraphrases, words win for codes and names, and neither understands “not”. Use both." : `${s.asked.length} of 3 questions tried.${next ? ` Next: “${next.text}”` : ""}`}</p>
          </div>
        </>
      )}
      <p className="pg-note">A toy. The eight topics and their words were chosen by hand. Real embeddings are learned from text and have hundreds of directions without names. The cosine is computed the real way.</p>
      <PgSources links={[
        { title: "a guide to embeddings", href: "https://developers.openai.com/api/docs/guides/embeddings" },
        { title: "the Sentence-BERT paper", href: "https://arxiv.org/abs/1908.10084" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aiem-qs { display: flex; flex-wrap: wrap; gap: 6px; } .aiem-qs button { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 5px 10px; font-size: .9rem; text-align: left; } .aiem-qs .on { background: var(--accent); color: var(--accent-ink); }
.aiem-in { width: 100%; box-sizing: border-box; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 7px 10px; font: inherit; font-size: 1rem; }
.aiem-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.aiem-list { border: 1px solid var(--line); background: var(--surface-2); padding: 10px 12px; display: grid; gap: 6px; align-content: start; min-width: 0; } .aiem-list ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; } .aiem-none { margin: 0; color: var(--pain); }
.aiem-list li { display: grid; grid-template-columns: minmax(0, 1fr) 70px 34px; gap: 8px; align-items: center; font-size: .9rem; } .aiem-list li.want span { color: var(--good); font-weight: 600; } .aiem-list em { font-style: normal; font-family: var(--f-code); font-size: .74rem; text-align: right; }
.aiem-list i { height: 10px; border: 1px solid var(--line); background: var(--surface); } .aiem-list i b { display: block; height: 100%; background: var(--accent); transition: width .2s; }
.aiem-map { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); } .aiem-map text { font-size: 11.5px; fill: var(--ink); } .aiem-map .topic { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); letter-spacing: .06em; }
.aiem-map circle { fill: var(--surface); stroke: var(--ink-2); stroke-width: 1.5; } .aiem-map .near circle { fill: var(--accent); stroke: var(--accent); } .aiem-map .near text { font-weight: 700; } .aiem-map line { stroke: var(--accent); stroke-dasharray: 4 4; } .aiem-map .me { fill: var(--pain); }
@media (max-width: 480px) { .aiem-map text, .aiem-map .topic { font-size: 16px; } }
@media (prefers-reduced-motion: reduce) { .aiem-list i b { transition: none; } }
`;
