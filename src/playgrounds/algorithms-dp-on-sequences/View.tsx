"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  LIVE, PRESETS, atEnd, best, canGo, edits, explain, inMemory, init, last, moveOf, pathCost, step, straight, summary, table, traceback,
  type Cell, type Prediction, type Preset, type State,
} from "./model";

const N = LIVE.length + 1;
const mid = (k: number) => k + 0.5;
const line = (p: Cell[]) => p.map(([i, j]) => `${mid(j)},${mid(i)}`).join(" ");

function Grid({ st, onPress }: { st: State; onPress: (i: number, j: number) => void }) {
  const cost = table(LIVE, st.want, st.replace), way = st.filled ? traceback(st, st.twoRows ? 2 : N) : [];
  const on = (p: Cell[], i: number, j: number) => p.some((c) => c[0] === i && c[1] === j);
  const [hi, hj] = last(st);
  const f = st.filled ? st.focus : null; // the cells that the explained number was worked out from
  const sources: Cell[] = !f ? [] : f[0] && f[1] && LIVE[f[0] - 1] === st.want[f[1] - 1] ? [[f[0] - 1, f[1] - 1]] : [[f[0] - 1, f[1] - 1], [f[0] - 1, f[1]], [f[0], f[1] - 1]];
  return (
    <div className="adps-wrap">
      <div className="adps-grid" role="group" aria-label="Edit grid. Rows are live rules, columns are wanted rules.">
        <span className="adps-corner">live ↓ want →</span>
        <span className="adps-head">start</span>
        {st.want.map((w) => <span key={w} className="adps-head">{w}</span>)}
        {Array.from({ length: N }, (_, i) => [
          <span key={`h${i}`} className="adps-head">{i ? LIVE[i - 1] : "start"}</span>,
          ...Array.from({ length: N }, (_, j) => {
            const known = st.filled && inMemory(st, i), go = canGo(st, [i, j]), pair = i > 0 && j > 0 && LIVE[i - 1] === st.want[j - 1];
            const here = !st.filled && hi === i && hj === j, m = go ? moveOf(st.want, last(st), [i, j]) : null;
            const focus = st.filled && st.focus?.[0] === i && st.focus?.[1] === j;
            const from = known && !focus && sources.some((c) => c[0] === i && c[1] === j);
            const name = `${i} live handled, ${j} wanted in place`;
            return (
              <button key={`${i}-${j}`} onClick={() => onPress(i, j)}
                disabled={st.filled ? !known : !go && !on(st.path, i, j)}
                aria-label={known ? `${name}: ${cost[i][j]} calls` : m ? `${m}: ${name}` : here ? `You are here: ${name}` : name}
                className={["adps-cell", pair && "pair", go && "go", here && "here", on(st.path, i, j) && "mine", on(way, i, j) && "best", focus && "focus", from && "from"].filter(Boolean).join(" ")}>
                {known ? cost[i][j] : here ? pathCost(st, st.path) : go ? (m === "keep" ? "0" : `+${m === "replace" ? st.replace : 1}`) : ""}
              </button>
            );
          }),
        ])}
        <svg className="adps-lines" viewBox={`0 0 ${N} ${N}`} preserveAspectRatio="none" aria-hidden="true">
          {way.length > 1 && <polyline className="best" points={line(way)} vectorEffect="non-scaling-stroke" />}
          {st.path.length > 1 && <polyline className="mine" points={line(st.path)} vectorEffect="non-scaling-stroke" />}
        </svg>
      </div>
    </div>
  );
}

export default function EditGridPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const preset = (Object.keys(PRESETS) as Preset[]).find((k) => PRESETS[k].want.join() === st.want.join());
  const done = atEnd(st), low = best(st), pos = pathCost(st, straight()), text = summary(st);
  const plan = st.filled ? (st.twoRows ? null : edits(st.want, traceback(st))) : edits(st.want, st.path);
  return (
    <PgFrame title="Walk the edit grid" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question={`Live rules: ${LIVE.join(", ")}. Wanted: ${PRESETS.top.want.join(", ")}. Order matters, and each insert, delete or replace is one call. How many calls are enough?`}
        options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "5", label: "5, one per position that differs" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="2"
        explain="Insert 25 at the top and delete 9090. The other rules only moved by one place, and they are still in the same order."
      />

      <div className="pg-card">
        <span className="label">Get from the top left to the bottom right</span>
        <p className="adps-text">Right inserts a wanted rule. Down deletes a live one. Diagonal pairs two rules, which is free on a <i className="adps-swatch" /> marked cell and a replacement elsewhere.</p>
        <Grid st={st} onPress={(i, j) => dispatch({ type: "cell", i, j })} />
        <p className="adps-text adps-note" aria-live="polite">
          {st.filled && st.focus ? explain(st, st.focus) : done ? "You arrived. Press any cell on your path to go back to it." : "Press a highlighted cell to step there. The number on it is the price of the step."}
        </p>
        <div className="pg-actions">
          <PgButton primary={!st.filled} disabled={st.filled} onClick={() => dispatch({ type: "fill" })}>Fill the table</PgButton>
          <PgButton disabled={!st.filled && st.path.length === 1} onClick={() => dispatch({ type: "clear" })}>Walk again</PgButton>
        </div>
        <dl className="pg-stats adps-stats">
          <div><dt>Your path</dt><dd>{st.path.length > 1 ? `${pathCost(st, st.path)}${done ? "" : " so far"}` : "none"}</dd></div>
          <div className={pos > low && st.filled ? "bad" : ""}><dt>By position</dt><dd>{pos}</dd></div>
          <div><dt>Table</dt><dd>{st.filled ? low : "?"}</dd></div>
        </dl>
        <p className="pg-note">{plan === null ? "The calls: unknown. The rows that held the choices were overwritten." : `The calls${st.filled ? " on the table's path" : ""}: ${plan.length ? plan.join(", ") : "none yet"}.`}</p>
      </div>

      {text && (
        <div className="pg-result" aria-live="polite">
          <span className="label">{st.filled ? "Your result" : "You arrived"}</span>
          <p className="pg-takeaway">{text}</p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Change the wanted list</span>
        <PgChoice<Preset | "own"> label="Wanted list" value={preset ?? "own"} options={(Object.keys(PRESETS) as Preset[]).map((k) => ({ value: k, label: PRESETS[k].label }))} onChange={(p) => p !== "own" && dispatch({ type: "preset", preset: p })} />
        <p className="pg-rule">Or press a wanted rule to move it to the top:</p>
        <div className="adps-rules">{st.want.map((w, k) => <button key={w} className="pg-btn" disabled={k === 0} onClick={() => dispatch({ type: "front", rule: w })} aria-label={`Move ${w} to the top`}>{w}</button>)}</div>
        <span className="label">A replacement costs</span>
        <PgChoice<"1" | "2"> label="Cost of a replacement" value={st.replace === 1 ? "1" : "2"} options={[{ value: "1", label: "1 call" }, { value: "2", label: "2 calls, like delete and insert" }]} onChange={(v) => dispatch({ type: "replace", cost: v === "1" ? 1 : 2 })} />
        {st.filled && <>
          <span className="label">Break it: save memory</span>
          <PgChoice<"all" | "two"> label="Rows kept" value={st.twoRows ? "two" : "all"} options={[{ value: "all", label: "Keep the whole table" }, { value: "two", label: "Keep only the last two rows" }]} onChange={(v) => dispatch({ type: "twoRows", on: v === "two" })} />
        </>}
      </div>

      <PgSources links={[
        { title: "dpvis", href: "https://dpvis.readthedocs.io/en/latest/examples/edit_distance/" },
        { title: "string2string Studio", href: "https://arxiv.org/abs/2608.03984" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.adps-wrap { width: 100%; max-width: 460px; margin: 0 auto; }
.adps-grid { position: relative; width: 100%; display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); grid-auto-rows: 36px; }
.adps-head, .adps-corner { display: grid; place-items: center; font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .72rem; font-weight: 600; min-width: 0; }
.adps-corner { font-size: .54rem; font-weight: 400; color: var(--ink-2); text-align: center; line-height: 1.3; }
.adps-cell { min-width: 0; padding: 0; margin: 0 -1px -1px 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .82rem; font-weight: 600; opacity: 1; }
.adps-cell:disabled { cursor: default; color: var(--ink-2); }
.adps-cell.pair { background: var(--good-bg); }
.adps-cell.go { border: 2px dashed var(--accent); color: var(--accent); z-index: 2; }
.adps-cell.mine { box-shadow: inset 0 0 0 2px var(--ink); }
.adps-cell.here { background: var(--ink); color: var(--bg); }
.adps-cell.best { box-shadow: inset 0 0 0 2px var(--accent); }
.adps-cell.from { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
.adps-cell.focus { outline: 3px solid var(--accent); outline-offset: -3px; z-index: 2; }
.adps-lines { position: absolute; left: 12.5%; top: 36px; width: 87.5%; height: calc(100% - 36px); pointer-events: none; }
.adps-lines polyline { fill: none; opacity: .45; } .adps-lines .best { stroke: var(--accent); stroke-width: 5px; } .adps-lines .mine { stroke: var(--ink); stroke-width: 2px; stroke-dasharray: 5 4; }
.adps-text { margin: 0; font-size: .95rem; } .adps-note { min-height: 2.9em; }
.adps-swatch { display: inline-block; width: 12px; height: 12px; background: var(--good-bg); border: 1px solid var(--good); vertical-align: -1px; }
.adps-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.adps-rules { display: flex; flex-wrap: wrap; gap: 6px; } .adps-rules button { font-family: var(--f-code); }
`;
