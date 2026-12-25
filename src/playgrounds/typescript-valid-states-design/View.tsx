"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, DESIGNS, EVENTS, PARTS, PREDICT_ANSWER, agree, cellKey, cells, counts, handler, impossibleOnPath, init, isReal,
  partValue, path, shown, step, typeText, views, why,
  type Cell, type Design, type Predict, type State,
} from "./model";

const SHORT = { progress: "progress", fileUrl: "file", error: "error" } as const;

function name(c: Cell): string {
  const parts = c.parts.length ? c.parts.map((p) => SHORT[p]).join(" and ") : "no field";
  return `${c.status ? `${c.status}, ` : ""}${parts}${c.label ? ", with a label" : ""}`;
}

function takeaway(s: State): string {
  const { total, real } = counts(s.design, s.label);
  if (s.design === "union") return s.label
    ? "The label can be missing in every state, so it stays optional and all the cells are real. Optional is right for fields that do not depend on the others."
    : "The type now allows exactly what exists. No reader has to rule anything out, and no writer can leave half of an old state behind.";
  if (s.design === "status") return `The status can disagree with the fields next to it, so ${total - real} of ${total} cells are impossible. Tie each status to its own fields, and they are gone.`;
  return `Each optional field doubles the grid. ${real} cells are states of an export, and the readers have to cope with the other ${total - real}.`;
}

export default function ValidStatesPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const all = cells(st.design, st.label);
  const { total, real } = counts(st.design, st.label);
  const been = path(st.design, st.at);
  const here = cellKey(been[st.at]);
  const cell = shown(st);
  const v = views(st.design, cell);
  const bad = impossibleOnPath(st.design, st.at);
  const last = st.at === EVENTS.length;

  return (
    <PgFrame title="Count the states" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An export job is running, ready or failed. The grid has one cell for every combination that the type allows. A dashed cell is one that no real job can be in.</p>
        <p className="pg-rule"><b>Let the export fail, retry it and let it finish. Then try another type.</b></p>
      </div>

      <PgPredict<Predict>
        question="The three optional fields allow 8 combinations. You add status: running, ready or failed, and keep the fields. How many combinations does the type allow then?"
        options={[{ value: "three", label: "3" }, { value: "eight", label: "8" }, { value: "twentyfour", label: "24" }]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>Fields multiply: 3 × 8 = 24. The type does not link the status to the fields, so it allows a ready export without a file.</>}
      />

      <div className="tsvs-row">
        <PgChoice<Design> label="Type of the job" value={st.design} onChange={(value) => dispatch({ type: "design", value })}
          options={DESIGNS.map((d) => ({ value: d.id, label: d.label }))} />
        <button className="pg-btn" aria-pressed={st.label} onClick={() => dispatch({ type: "label" })}>{st.label ? "✓ " : "+ "}optional label</button>
      </div>

      <div className="tsvs-main">
        <pre className="tsvs-type"><code>{typeText(st.design, st.label)}</code></pre>
        <div>
          <span className="label">{total} combinations, {real} real</span>
          <div className="tsvs-grid">
            {all.map((c) => {
              const key = cellKey(c);
              const nth = been.map(cellKey).lastIndexOf(key);
              return (
                <button key={key} aria-pressed={cellKey(cell) === key} onClick={() => dispatch({ type: "pick", key })}
                  aria-label={`${name(c)}: ${isReal(c) ? "real" : "impossible"}${key === here ? ", the job is here" : ""}`}
                  className={(isReal(c) ? "real" : "ghost") + (nth >= 0 ? " been" : "") + (key === here ? " here" : "") + (reduced ? "" : " move")}>
                  {c.status && <b>{c.status}</b>}
                  <span>{c.parts.length ? c.parts.map((p) => SHORT[p]).join(" + ") : "nothing"}</span>
                  {c.label && <span>label</span>}
                  {key === here && <i>job</i>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="tsvs-story">
        <div className="pg-actions">
          <PgButton primary disabled={last} onClick={() => dispatch({ type: "next" })}>{last ? "The export is done" : EVENTS[st.at]}</PgButton>
          {st.at > 0 && <PgButton onClick={() => dispatch({ type: "again" })}>Start again</PgButton>}
        </div>
        <ol>
          {EVENTS.slice(0, st.at).map((e, i) => (
            <li key={e} className={isReal(been[i + 1]) ? "" : "bad"}><span>{e}</span><code>job = {handler(st.design, i)}</code></li>
          ))}
        </ol>
      </div>

      <div className={"tsvs-views" + (agree(v) ? "" : " bad")} aria-live="polite">
        <span className="label">{st.picked ? "The cell you picked" : "The job now"}: {name(cell)}</span>
        <p>{why(cell)}{cell.parts.length > 0 && <> <code>{PARTS.filter((p) => cell.parts.includes(p)).map((p) => `${p}: ${partValue(p)}`).join(", ")}</code></>}</p>
        <dl>
          <div><dt>Page</dt><dd>{v.page}</dd></div>
          <div><dt>Email</dt><dd>{v.email}</dd></div>
          <div><dt>Support</dt><dd>{v.support}</dd></div>
        </dl>
        <p><b>{agree(v) ? (isReal(cell) ? "All three tell the same story." : "The three happen to agree about a job that cannot exist. The next reader may not.") : "The three do not fit together."}</b></p>
      </div>

      <div className="pg-result">
        <span className="label">What your type did</span>
        <p>It allows {total} combinations for {real} real ones. After {st.at} event{st.at === 1 ? "" : "s"}, your export went through {bad === 0 ? "no impossible cell" : `${bad} impossible cell${bad === 1 ? "" : "s"}`}.</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tsvs-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Kent C. Dodds on isLoading booleans", href: "https://kentcdodds.com/blog/stop-using-isloading-booleans" },
        { title: "Scott Wlaschin on designing with types", href: "https://fsharpforfunandprofit.com/posts/designing-with-types-making-illegal-states-unrepresentable/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsvs-row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
.tsvs-main { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(250px, 100%), 1fr)); gap: 12px; align-items: start; }
.tsvs-type { margin: 0; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; }
.tsvs-type code, .tsvs-story code { font-size: .76rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; border: 0; padding: 0; }
.tsvs-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 5px; margin-top: 5px; }
.tsvs-grid button { border: 1px solid var(--good); background: var(--good-bg); color: var(--ink); padding: 4px 6px; display: grid; gap: 1px; align-content: start; justify-items: start; text-align: left; min-height: 46px; font-family: var(--f-code); font-size: .68rem; line-height: 1.25; }
.tsvs-grid button.ghost { border: 1px dashed var(--line); background: var(--surface); color: var(--ink-2); }
.tsvs-grid button.ghost.been { border-color: var(--pain); background: var(--pain-bg); color: var(--ink); }
.tsvs-grid button[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: 1px; }
.tsvs-grid i { font-style: normal; font-weight: 700; background: var(--ink); color: var(--bg); padding: 0 5px; }
.tsvs-grid .here.move i { animation: pg-hop .3s var(--ease) both; }
.tsvs-story { display: grid; gap: 8px; }
.tsvs-story ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 5px; }
.tsvs-story li { border-left: 3px solid var(--good); padding: 2px 10px; display: grid; }
.tsvs-story li.bad { border-left-color: var(--pain); }
.tsvs-views { border: 1px solid var(--good); background: var(--bg); padding: 10px 12px; display: grid; gap: 6px; }
.tsvs-views.bad { border-color: var(--pain); }
.tsvs-views p { margin: 0; font-size: .95rem; }
.tsvs-views dl { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 6px; }
.tsvs-views dt { font-size: .8rem; color: var(--ink-2); }
.tsvs-views dd { margin: 0; font-weight: 600; }
.tsvs-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsvs-todo li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tsvs-grid .here.move i { animation: none; } }
`;
