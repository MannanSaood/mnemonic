"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SAMPLES, bill, count, guess, init, step, tokenize, type Num, type Sample } from "./model";

const n = (k: number) => Math.round(k).toLocaleString("en");
const money = (k: number) => k.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FIELDS: { name: Num; label: string; step: number }[] = [
  { name: "tickets", label: "Tickets a month", step: 10000 },
  { name: "rules", label: "Tokens of fixed rules", step: 50 },
  { name: "answer", label: "Tokens in one answer", step: 20 },
  { name: "inPrice", label: "Input price per million", step: 0.1 },
  { name: "outPrice", label: "Output price per million", step: 0.1 },
];

export default function TokensPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const toks = useMemo(() => tokenize(s.text), [s.text]);
  const english = useMemo(() => count(SAMPLES.en.text), []);
  const b = bill(s, toks.length), g = guess(s);
  const words = s.text.trim() ? s.text.trim().split(/\s+/).length : 0;
  const name = s.sample ? SAMPLES[s.sample].label : "your text";
  return (
    <PgFrame title="Cut the text, then price it" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A customer writes the same ticket in English and in Hindi. This tokenizer learned its pieces from English text. How many tokens does the Hindi ticket need?"
        options={[{ value: "1", label: "About the same" }, { value: "2", label: "About twice as many" }, { value: "5", label: "Five times or more" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.shown} answer="5"
        explain={`Five times or more: ${count(SAMPLES.hi.text)} against ${english}. The tokenizer never saw Hindi, so it falls back to single bytes, and each Hindi character is three bytes. Tokenizers trained on many languages do much better, but differences remain.`} />
      {!s.shown ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "show" })}>Cut the Hindi ticket</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">The ticket</span>
            <PgChoice<Sample | "own"> label="Sample ticket" value={s.sample ?? "own"} onChange={(v) => v !== "own" && dispatch({ type: "sample", sample: v })}
              options={(Object.keys(SAMPLES) as Sample[]).map((k) => ({ value: k, label: SAMPLES[k].label }))} />
            <label className="aitk-lab" htmlFor="aitk-text">Or paste your own (up to 600 characters)</label>
            <textarea id="aitk-text" className="aitk-text" rows={4} value={s.text} onChange={(e) => dispatch({ type: "text", text: e.target.value })} />
            <div className="aitk-toks" aria-label={`${toks.length} tokens`}>
              {toks.map((t, i) => <span key={i} className={"aitk-t" + (i % 2 ? " odd" : "") + (t.bytes === 1 && /^[0-9A-F]{2}$/.test(t.text) ? " raw" : "")}>{t.text.replace(/ /g, "·")}</span>)}
            </div>
            <p className="pg-note">Each box is one token. A dot is a space. Red boxes are single bytes, pieces of one character.</p>
            <dl className="pg-stats">
              <div><dt>Characters</dt><dd>{n(s.text.length)}</dd></div>
              <div><dt>Words</dt><dd>{n(words)}</dd></div>
              <div><dt>Tokens</dt><dd>{n(toks.length)}</dd></div>
              <div className={toks.length > 1.5 * english ? "bad" : ""}><dt>Against English</dt><dd>{(toks.length / english).toFixed(1)}×</dd></div>
            </dl>
          </div>
          <div className="pg-card">
            <span className="label">A month of tickets like this one</span>
            <div className="aitk-form">
              {FIELDS.map((f) => (
                <label key={f.name}><span>{f.label}</span><input type="number" min={0} step={f.step} value={s[f.name]} onChange={(e) => dispatch({ type: "set", name: f.name, value: e.target.valueAsNumber })} /></label>
              ))}
            </div>
            <p className="pg-note">The prices are invented. Enter the ones from your provider’s price page.</p>
            <div className="aitk-bars" role="img" aria-label={`Input ${money(b.input)}, output ${money(b.output)}`}>
              <i style={{ width: `${b.total ? (b.input / b.total) * 100 : 0}%` }} /><i className="out" style={{ width: `${b.total ? (b.output / b.total) * 100 : 0}%` }} />
            </div>
            <dl className="pg-stats">
              <div><dt>Input</dt><dd>{money(b.input)}</dd></div>
              <div><dt>Output</dt><dd>{money(b.output)}</dd></div>
              <div><dt>Together</dt><dd>{money(b.total)}</dd></div>
              <div className="bad"><dt>Characters ÷ 4</dt><dd>{money(g)}</dd></div>
            </dl>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your estimate</span>
            <p>{n(s.tickets)} tickets like {name} come to {money(b.total)} a month. Answers are {b.total ? n((b.output / b.total) * 100) : 0}% of it. Counting characters of the ticket alone would have told you {money(g)}.</p>
            <p className="pg-takeaway">{b.output > b.input
              ? "Most of this bill is text the model writes. Asking for a shorter answer saves more than trimming the ticket."
              : "Most of this bill is text the model reads. Count it with the tokenizer of your model, on real tickets in every language you serve."}</p>
          </div>
        </>
      )}
      <p className="pg-note">The tokenizer is real and runs in your browser. It learned about 300 merges from one page of English, so real models will count fewer tokens.</p>
      <PgSources links={[
        { title: "minbpe, a small byte-pair tokenizer", href: "https://github.com/karpathy/minbpe" },
        { title: "a study of tokenizers across languages", href: "https://arxiv.org/abs/2305.15425" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aitk-lab { font-size: .85rem; color: var(--ink-2); }
.aitk-text { width: 100%; box-sizing: border-box; resize: vertical; font: inherit; font-size: .92rem; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; }
.aitk-toks { display: flex; flex-wrap: wrap; gap: 2px; max-height: 220px; overflow: auto; }
.aitk-t { font-family: var(--f-code); font-size: .74rem; padding: 1px 3px; background: var(--hl); overflow-wrap: anywhere; }
.aitk-t.odd { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--line); }
.aitk-t.raw { background: var(--pain-bg); color: var(--pain); font-size: .62rem; }
.aitk-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.aitk-form label { display: grid; gap: 2px; font-size: .82rem; color: var(--ink-2); min-width: 0; }
.aitk-form input { width: 100%; box-sizing: border-box; min-width: 0; font-family: var(--f-code); font-size: .88rem; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 6px; }
.aitk-bars { display: flex; height: 14px; border: 1px solid var(--line); } .aitk-bars i { background: var(--ink); } .aitk-bars i.out { background: var(--accent); }
`;
