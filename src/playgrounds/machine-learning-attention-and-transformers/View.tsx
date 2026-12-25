"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { IT, LENGTHS, MEANT, blend, init, now, pairs, revealed, step, words, type Ending } from "./model";

const big = (n: number) => n.toLocaleString("en-US");

export default function Attention() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const list = words(s.ending), w = now(s), mix = blend(list, w), meant = MEANT[s.ending], best = w.reduce((a, v, i) => (v > w[a] ? i : a), 0);
  const n = LENGTHS[s.length], flat = s.q.runs === 0 && s.q.size === 0, done = s.solved.includes(s.ending);
  return (
    <PgFrame title="What does “it” look at?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Every word of a text looks at every word. Your text gets twice as long. How many more comparisons is that?"
        options={[{ value: "2", label: "2 times" }, { value: "4", label: "4 times" }, { value: "8", label: "8 times" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={revealed(s)} answer="4"
        explain="Twice as many words ask, and each has twice as many to look at. 9 words make 81 comparisons, 18 make 324." />

      <div className="pg-req">
        <PgChoice label="Sentence" value={s.ending} options={[{ value: "small", label: "… because it was tiny" }, { value: "night", label: "… because it ran late" }]} onChange={(v) => dispatch({ type: "ending", value: v as Ending })} />
        <p><b>Your task:</b> let “it” look at the word that is meant, with at least 80% of its attention. {done && <b className="mlat-ok">Done.</b>}</p>
      </div>

      <div className="pg-grid">
        <ol className={"mlat-words" + (reduced ? "" : " move")} aria-label="Attention of each word">
          {list.map((x, i) => (
            <li key={i} className={i === s.asker ? "asks" : i === best && !flat ? "best" : ""}>
              <button onClick={() => dispatch({ type: "ask", value: i })} aria-pressed={i === s.asker} title="Let this word ask">{x.text}</button>
              <span className="bar"><i style={{ width: `${w[i] * 100}%` }} /></span>
              <b>{s.back && i > s.asker ? "hidden" : `${Math.round(w[i] * 100)}%`}</b>
            </li>
          ))}
        </ol>
        <div className="pg-card">
          <span className="label">The query: “{list[s.asker].text}” looks for</span>
          <label className="mlat-slide"><span>something that runs <b>{s.q.runs}</b></span>
            <input type="range" min={-2} max={5} step={0.5} value={s.q.runs} onChange={(e) => dispatch({ type: "runs", value: +e.target.value })} /></label>
          <label className="mlat-slide"><span>something with a size <b>{s.q.size}</b></span>
            <input type="range" min={-2} max={5} step={0.5} value={s.q.size} onChange={(e) => dispatch({ type: "size", value: +e.target.value })} /></label>
          <label className="mlat-check"><input type="checkbox" checked={s.back} onChange={() => dispatch({ type: "back" })} /> Look back only, as when writing a text</label>
          <p className="mlat-mix" aria-live="polite">What “{list[s.asker].text}” takes along: runs <b>{mix.runs.toFixed(1)}</b>, size <b>{mix.size.toFixed(1)}</b></p>
          <small>For comparison: job is runs 2, size 0.3. Disk is runs 0.2, size 2.</small>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Length of the text, in words</span>
        <PgChoice label="Length" value={String(s.length)} options={LENGTHS.map((v, i) => ({ value: String(i), label: big(v) }))} onChange={(v) => dispatch({ type: "length", value: +v })} />
        <p aria-live="polite">{big(n)} words that ask × {big(n)} words to look at = <b className="mlat-n">{big(pairs(n))}</b> comparisons, for one layer and one kind of question.</p>
      </div>

      {(!flat || revealed(s)) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your lookup</span>
          <p>{flat ? "With an empty query every word gets the same share, and the result is only an average." : `With your query, “${list[s.asker].text}” gives ${Math.round(w[best] * 100)}% to “${list[best].text}” and the rest to the others.`}{s.asker === IT && !flat && (w[meant] >= 0.8 ? " That is the word a reader would pick." : ` A reader would pick “${list[meant].text}”.`)} {n > 9 && `At ${big(n)} words, every layer compares ${big(pairs(n))} pairs.`}</p>
          <p className="pg-takeaway">Attention is a lookup that never says “not found”. It compares with everything and returns a blend, and that is why long texts are expensive.</p>
        </div>
      )}
      <p className="pg-note">A small simulation: the two traits of each word were set by hand. A real model learns them, with hundreds of numbers for each word, and nobody has given them names.</p>
      <PgSources links={[{ title: "Attention Is All You Need", href: "https://arxiv.org/abs/1706.03762" }, { title: "The Illustrated Transformer", href: "https://jalammar.github.io/illustrated-transformer/" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlat-words { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; align-content: start; }
.mlat-words li { display: grid; grid-template-columns: 5.6em minmax(0, 1fr) 3.6em; gap: 8px; align-items: center; margin: 0; }
.mlat-words button { border: 1px solid var(--line); background: var(--surface); padding: 2px 6px; font-size: .92rem; text-align: left; }
.mlat-words .asks button { border-color: var(--accent); background: var(--accent); color: var(--accent-ink); }
.mlat-words .bar { height: 14px; background: var(--surface-2); }
.mlat-words .bar i { display: block; height: 100%; background: var(--ink-2); }
.mlat-words.move .bar i { transition: width .25s; }
.mlat-words .best .bar i { background: var(--good); }
.mlat-words li b { font-family: var(--f-code); font-size: .82rem; text-align: right; font-weight: 500; }
.mlat-slide { display: grid; gap: 2px; font-size: .92rem; }
.mlat-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlat-check { display: flex; gap: 8px; align-items: center; font-size: .92rem; }
.mlat-mix { margin: 0; }
.mlat-ok { color: var(--good); }
.mlat-n { font-family: var(--f-code); overflow-wrap: anywhere; }
`;
