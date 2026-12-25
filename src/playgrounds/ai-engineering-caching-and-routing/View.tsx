"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BLOCKS, LIFETIME, READ, SMALL_PRICE, STORE, TOTAL, bill, init, reusable, route, step } from "./model";

const n = (x: number) => Math.round(x).toLocaleString("en");
const pct = (x: number) => `${Math.round(x * 100)}%`;

export default function CachingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const b = bill(s.order, s.perHour), keep = reusable(s.order), r = route(s.line), none = route(0);
  let seen = 0;
  return (
    <PgFrame title="Caching is on, the bill did not move" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`Each prompt has ${n(TOTAL)} tokens. 9,000 of them are the same in every call. The first line holds the current time, with seconds. How much can the cache reuse?`}
        options={[{ value: "most", label: "Nearly all, only 20 tokens differ" }, { value: "half", label: "About half" }, { value: "none", label: "Nothing" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.ran} answer="none"
        explain="The cache compares from the first character on and stops at the first difference. The time is on the first line, so nothing before it can be reused." />
      <div className="pg-card">
        <span className="label">The prompt, from top to bottom</span>
        <ol className="aicr-list">
          {s.order.map((id, i) => {
            const from = seen; seen += BLOCKS[id].tokens;
            const hit = s.ran && from < keep;
            return (
              <li key={id} className={hit ? "hit" : ""}>
                <span className="aicr-name">{BLOCKS[id].label}<small>{BLOCKS[id].fixed ? "same in every call" : "changes"}</small></span>
                <span className="aicr-tok">{n(BLOCKS[id].tokens)}{s.ran && <em>{hit ? "can be reused" : "read anew"}</em>}</span>
                {s.ran && <span className="aicr-move">
                  <button type="button" disabled={i === 0} aria-label={`Move ${BLOCKS[id].label} up`} onClick={() => dispatch({ type: "move", id, by: -1 })}>Up</button>
                  <button type="button" disabled={i === s.order.length - 1} aria-label={`Move ${BLOCKS[id].label} down`} onClick={() => dispatch({ type: "move", id, by: 1 })}>Down</button>
                </span>}
              </li>
            );
          })}
        </ol>
        {!s.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Send the calls</PgButton></div>}
        {s.ran && <label className="aicr-s"><span>Calls in an hour</span><input type="number" inputMode="numeric" min={0} max={100000} value={s.perHour} onChange={(e) => dispatch({ type: "perHour", value: Number(e.target.value) })} /></label>}
      </div>
      {s.ran && (
        <>
          <dl className="pg-stats">
            <div><dt>Reusable start</dt><dd>{n(keep)}</dd></div>
            <div><dt>Calls that find it</dt><dd>{keep ? pct(b.hit) : "none"}</dd></div>
            <div><dt>Paid for each call</dt><dd>{n(b.perCall)}</dd></div>
            <div><dt>Input bill</dt><dd>{Math.abs(b.saved) < 0.005 ? "unchanged" : b.saved > 0 ? `${pct(b.saved)} lower` : `${pct(-b.saved)} higher`}</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">The cache</span>
            <p>{keep === 0 ? "The first block changes with every call, so every token is read and paid in full."
              : `The cache can keep the first ${n(keep)} tokens. A call pays for as much as ${n(b.perCall)} tokens at the normal price, instead of ${n(TOTAL)}.`}</p>
            <p className="pg-takeaway">{keep === 0 ? "Move the blocks that change to the end."
              : b.saved < 0.005 ? "The calls are too rare. The entry is gone before the next call, and storing it again costs extra."
              : keep < 9000 ? "One of the big blocks still stands behind a line that changes. Move it up."
              : "Same tokens, same answer, another order. That is all it took."}</p>
          </div>
          <div className="pg-card">
            <span className="label">Then route: which questions go to the small model?</span>
            <p className="aicr-p">100 questions, sorted by a router from easy to hard. The small model costs a tenth. It is wrong more often on hard questions.</p>
            <label className="aicr-r"><span>Small model takes the easiest</span><input type="range" min={0} max={100} step={5} value={s.line} onChange={(e) => dispatch({ type: "line", value: Number(e.target.value) })} /><b>{r.small} of 100</b></label>
            <div className="aicr-two">
              <div><span className="aicr-k">Bill</span><i><u style={{ width: `${r.price}%` }} /></i><b>{pct(r.price / 100)}</b></div>
              <div className="bad"><span className="aicr-k">Wrong answers</span><i><u style={{ width: `${r.wrong}%` }} /></i><b>{r.wrong}</b></div>
            </div>
            <p className="pg-note" aria-live="polite">{s.line === 0 ? "Everything goes to the large model. It is wrong 5 times, too." : r.wrong === none.wrong ? `The bill is ${pct(1 - r.price / 100)} lower and no extra answer is wrong. You can only know this from an evaluation.` : `The bill is ${pct(1 - r.price / 100)} lower, and ${r.wrong - none.wrong} more ${r.wrong - none.wrong === 1 ? "answer is" : "answers are"} wrong. What does a wrong answer cost you?`}</p>
          </div>
        </>
      )}
      <p className="pg-note">Plain arithmetic and made-up questions, no model is called. Example prices: storing costs {STORE} times the normal price, reading from the cache {READ} times, the small model {SMALL_PRICE} times. An entry lives {LIFETIME} minutes after its last use. Look up the values of your provider.</p>
      <PgSources links={[
        { title: "one provider’s page on prompt caching", href: "https://platform.claude.com/docs/en/build-with-claude/prompt-caching" },
        { title: "another provider’s page", href: "https://developers.openai.com/api/docs/guides/prompt-caching" },
        { title: "a paper on cascades of models", href: "https://arxiv.org/abs/2305.05176" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aicr-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.aicr-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 10px; align-items: center; padding: 7px 10px; border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); }
.aicr-list li.hit { border-left-color: var(--accent); background: color-mix(in srgb, var(--accent) 9%, var(--surface)); }
.aicr-name { display: grid; font-size: .92rem; } .aicr-name small { color: var(--ink-2); font-size: .76rem; }
.aicr-tok { display: grid; text-align: right; font-family: var(--f-code); font-size: .8rem; } .aicr-tok em { font-style: normal; font-size: .66rem; color: var(--ink-2); }
.aicr-move { display: flex; gap: 4px; } .aicr-move button { font: inherit; font-size: .76rem; min-height: 32px; padding: 2px 8px; border: 1px solid var(--line); background: none; color: var(--ink); cursor: pointer; } .aicr-move button:disabled { opacity: .35; cursor: default; }
.aicr-s { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: .9rem; } .aicr-s input { width: 110px; font: inherit; padding: 5px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
.aicr-p { margin: 0; font-size: .92rem; }
.aicr-r { display: grid; grid-template-columns: 200px minmax(0, 1fr) 90px; gap: 10px; align-items: center; font-size: .9rem; } .aicr-r input { width: 100%; accent-color: var(--accent); } .aicr-r b { font-family: var(--f-code); font-size: .76rem; text-align: right; }
.aicr-two { display: grid; gap: 6px; } .aicr-two > div { display: grid; grid-template-columns: 110px minmax(0, 1fr) 46px; gap: 8px; align-items: center; } .aicr-two i { height: 14px; border: 1px solid var(--line); background: var(--surface); } .aicr-two u { display: block; height: 100%; background: var(--accent); transition: width .2s; } .aicr-two .bad u { background: var(--pain); } .aicr-two b { font-family: var(--f-code); font-size: .78rem; text-align: right; }
.aicr-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
@media (max-width: 560px) { .aicr-list li { grid-template-columns: minmax(0, 1fr) auto; } .aicr-move { grid-column: 1 / -1; } .aicr-r { grid-template-columns: minmax(0, 1fr) auto; } .aicr-r input { grid-column: 1 / -1; grid-row: 2; } }
@media (prefers-reduced-motion: reduce) { .aicr-two u { transition: none; } }
`;
