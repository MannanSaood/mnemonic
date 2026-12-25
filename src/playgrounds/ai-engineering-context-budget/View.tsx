"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MODELS, PLACES, cost, init, rate, step, type Docs, type ModelId } from "./model";

const pct = (x: number) => `${Math.round(x)}%`;
const money = (x: number) => x.toLocaleString("en", { maximumFractionDigits: x < 10 ? 2 : 0 });

export default function ContextBudgetPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const m = MODELS[s.model], n = Number(s.docs), r = rate(s.model, s.docs, s.place), here = cost(s.model, s.docs, s.perDay, s.price), one = cost(s.model, "1", s.perDay, s.price);
  const lost = m.only - r;
  const cells = Array.from({ length: n }, (_, i) => i + 1);
  return (
    <PgFrame title="One document among twenty" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A model that got no documents answered 56% of the test questions from memory. Now it gets 20 documents. One of them holds the answer, in the middle of the row. How many does it answer now?"
        options={[{ value: "most", label: "About 90%" }, { value: "more", label: "About 70%" }, { value: "same", label: "Not more than before" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.asked} answer="same"
        explain="54%, a little less than with no documents at all. The answer was in the input, and the 19 others hid it." />
      {!s.asked ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "ask" })}>Ask with 20 documents</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">What the model reads</span>
            <PgChoice<Docs> label="How many documents" value={s.docs} onChange={(docs) => dispatch({ type: "docs", docs })}
              options={[{ value: "0", label: "None" }, { value: "1", label: "Only the right one" }, { value: "10", label: "10" }, { value: "20", label: "20" }, { value: "30", label: "30" }]} />
            {n > 1 && <>
              <div className="aicb-chart">
                {cells.map((c) => { const measured = PLACES[s.docs].includes(c), v = measured ? rate(s.model, s.docs, c) : 0; return measured ? (
                  <button key={c} aria-pressed={s.place === c} aria-label={`Right document at place ${c}: ${pct(v)} right`} className={s.place === c ? "on" : ""} onClick={() => dispatch({ type: "place", place: c })}>
                    <em>{pct(v)}</em><i style={{ height: `${v * 0.94}px` }} /><b>{c}</b></button>
                ) : <span key={c} aria-hidden="true"><b>·</b></span>; })}
                <div className="aicb-base" style={{ bottom: `calc(20px + ${m.none * 0.94}px)` }}><span>no documents {pct(m.none)}</span></div>
              </div>
              <p className="pg-note">Click a bar to put the right document at that place. The test measured these places only.</p>
            </>}
            {n === 1 && <p className="pg-note">The model gets the right document and nothing else.</p>}
            {n === 0 && <p className="pg-note">The model gets only the question and answers from memory.</p>}
          </div>
          <div className="pg-card">
            <span className="label">Model in the test</span>
            <PgChoice<ModelId> label="Model" value={s.model} onChange={(model) => dispatch({ type: "model", model })} options={(Object.keys(MODELS) as ModelId[]).map((id) => ({ value: id, label: MODELS[id].name }))} />
            <div className="aicb-nums">
              <label>Questions a day<input type="number" min={0} value={s.perDay} onChange={(e) => dispatch({ type: "num", name: "perDay", value: Number(e.target.value) })} /></label>
              <label>Your price per million input tokens<input type="number" min={0} step={0.1} value={s.price} onChange={(e) => dispatch({ type: "num", name: "price", value: Number(e.target.value) })} /></label>
            </div>
          </div>
          <dl className="pg-stats">
            <div className={r < m.none ? "bad" : ""}><dt>Right answers</dt><dd>{pct(r)}</dd></div>
            <div><dt>Only the right one</dt><dd>{pct(m.only)}</dd></div>
            <div><dt>Input tokens</dt><dd>{Math.round(m.tokens[s.docs]).toLocaleString("en")}</dd></div>
            <div><dt>Input per month</dt><dd>{money(here)}</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your context</span>
            <p>{n > 1 ? `With ${n} documents and the right one at place ${s.place}, the input costs ${money(here)} a month, against ${money(one)} for the right document alone.` : n === 1 ? `One document, ${pct(r)} right, for ${money(here)} a month.` : `No documents, ${pct(r)} right from memory.`}</p>
            <p className="pg-takeaway">{n > 1 ? `You pay ${(m.tokens[s.docs] / m.tokens["1"]).toFixed(0)} times as much for ${Math.round(lost)} points less. ${r < m.none ? "At this place, sending documents did more harm than good." : "Choose better before you send more."}`
              : n === 1 ? "Nobody knows the right document in advance. Every passage that a good search leaves out brings you closer to this case."
              : "Memory alone misses much, so documents are worth sending. The question is how many."}</p>
          </div>
        </>
      )}
      <p className="pg-note">Recorded results of a study from 2023 with models of that time, not live calls. Newer models differ, some of them a lot. Measure yours the same way.</p>
      <PgSources links={[
        { title: "the study “Lost in the Middle”", href: "https://arxiv.org/abs/2307.03172" },
        { title: "a 2025 report on long inputs in 18 models", href: "https://www.trychroma.com/research/context-rot" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aicb-chart { position: relative; display: flex; align-items: flex-end; height: 134px; width: 100%; gap: 1px; }
.aicb-chart button { flex: 5 1 0; min-width: 0; height: 100%; border: 0; background: none; padding: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: stretch; text-align: center; }
.aicb-chart button i { display: block; flex: none; max-height: 94px; background: var(--surface); border: 1px solid var(--ink-2); transition: height .2s; } .aicb-chart button.on i { background: var(--accent); border-color: var(--accent); }
.aicb-chart em { font-style: normal; font-family: var(--f-code); font-size: .66rem; } .aicb-chart b { font-family: var(--f-code); font-size: .66rem; height: 20px; line-height: 20px; font-weight: 500; color: var(--ink-2); } .aicb-chart button.on b, .aicb-chart button.on em { color: var(--accent); font-weight: 700; }
.aicb-chart > span { flex: 1 1 0; min-width: 0; text-align: center; overflow: hidden; }
.aicb-base { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--pain); pointer-events: none; } .aicb-base span { position: absolute; right: 0; bottom: 1px; font-family: var(--f-code); font-size: .6rem; color: var(--pain); background: var(--bg); padding: 0 3px; }
.aicb-nums { display: flex; flex-wrap: wrap; gap: 8px 18px; } .aicb-nums label { display: grid; gap: 3px; font-size: .84rem; color: var(--ink-2); } .aicb-nums input { width: 120px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 8px; font: inherit; }
@media (prefers-reduced-motion: reduce) { .aicb-chart button i { transition: none; } }
`;
