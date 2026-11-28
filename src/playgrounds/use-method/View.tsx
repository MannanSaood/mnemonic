"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, COST, INCIDENTS, METRICS, METRIC_NAME, RESOURCES, TOOLS, WRONG_FIX_MIN,
  cell, incidentOf, init, nameOf, nextUseCell, parseCell, step, streetlightPath, summary, usePath,
  type PathResult, type ResourceId,
} from "./model";

const GUESSES = RESOURCES.map((r) => ({ value: r.id, label: r.name }));
const STATUS_WORD = { ok: "fine", busy: "high, not saturated", bad: "problem" } as const;

function Path({ label, path }: { label: string; path: PathResult }) {
  return (
    <div className="use-path">
      <span className="label">{label}</span>
      <ol>
        {path.steps.map((p, i) => (
          <li key={i} className={`use-${p.status}` + (p.kind === "fix" ? " use-fix" : "")}>
            <span>{p.text}</span><b>{p.minutes}m</b>
          </li>
        ))}
      </ol>
      <p className={"use-verdict" + (path.found ? " found" : "")}>
        {path.found
          ? `Found the ${nameOf(path.blamed!)}: ${path.checks} checks, ${path.minutes} min.`
          : `Not found after ${path.minutes} min.`}
      </p>
    </div>
  );
}

export default function UseMethodPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const inc = incidentOf(st);
  const started = st.guess !== null;
  const next = st.guide && !st.solved ? nextUseCell(st) : null;
  const lastText = (() => {
    if (st.solved) return `Fixed: the ${nameOf(inc.culprit)} was the bottleneck.`;
    if (!st.last) return started ? "Pick a cell to check. The clock is running." : "Predict first, then the clock starts.";
    if (st.last.kind === "fix") return `You fixed the ${nameOf(st.last.resource)}, waited ${WRONG_FIX_MIN} minutes for the graphs, and p99 did not move. Rolled back.`;
    const [r, m] = parseCell(st.last.cell);
    const rd = inc.readings[r][m];
    return `${nameOf(r)} ${METRIC_NAME[m].toLowerCase()}: ${rd.text} (${STATUS_WORD[rd.status]}).`;
  })();
  const result = summary(st);
  const use = usePath(inc), street = streetlightPath(inc);

  return (
    <PgFrame title="USE board" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        An API got slow. You are on call for its host. Every cell is a question you can ask: <b>errors</b>, <b>utilisation</b> or{" "}
        <b>saturation</b> for one resource. Each check costs minutes ({COST.E} for errors, {COST.U} for the others). When you know
        the culprit, press <b>Fix</b> on its row. A fix on the wrong resource costs {WRONG_FIX_MIN} minutes.
      </p>

      <div className="pg-card use-incident">
        <span className="label">Incident {st.incident + 1} of {INCIDENTS.length} · {inc.title}</span>
        <p>{inc.symptom}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "incident", index: st.incident + 1 })}>Next incident</PgButton>
          <PgButton onClick={() => dispatch({ type: "incident", index: Math.floor(Math.random() * INCIDENTS.length) })}>Random incident</PgButton>
          <PgButton onClick={() => dispatch({ type: "guide", on: !st.guide })} title="Highlight the next cell the USE checklist would read">
            {st.guide ? "Hide USE order" : "Show USE order"}
          </PgButton>
        </div>
      </div>

      <PgPredict<ResourceId>
        question="Before you look: which resource is the bottleneck?"
        options={GUESSES}
        value={st.guess}
        onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={st.solved}
        answer={inc.culprit}
        explain={inc.why}
      />

      <div className="pg-card">
        <span className="label">The host · 8 CPUs, 32 GB, one disk, 10 Gb/s NIC, a pool of 20 DB connections</span>
        <div className="use-head" aria-hidden="true"><span /> {METRICS.map((m) => <span key={m}>{METRIC_NAME[m]}</span>)}<span /></div>
        <div className="use-board">
          {RESOURCES.map((r) => {
            const blamed = st.blamed.includes(r.id);
            const fixed = st.solved && r.id === inc.culprit;
            return (
              <div key={r.id} className={"use-row" + (fixed ? " fixed" : "") + (blamed ? " wrong" : "")}>
                <div className="use-name">
                  <b>{r.name}</b>
                  <span className="use-kind">{r.kind}</span>
                </div>
                {METRICS.map((m) => {
                  const id = cell(r.id, m);
                  const seen = st.checked.includes(id);
                  const rd = inc.readings[r.id][m];
                  return (
                    <button key={m} className={"use-cell" + (seen ? ` seen use-${rd.status}` : "") + (next === id ? " next" : "") + (seen && !reduced ? " fresh" : "")}
                      disabled={!started || st.solved || seen}
                      onClick={() => dispatch({ type: "check", cell: id })}
                      aria-label={seen ? `${r.name} ${METRIC_NAME[m]}: ${rd.text}, ${STATUS_WORD[rd.status]}` : `Check ${r.name} ${METRIC_NAME[m]} with ${TOOLS[r.id][m]}, ${COST[m]} minutes`}>
                      <span className="use-m">{m}</span>
                      {seen
                        ? <span className="use-val">{rd.text}</span>
                        : <span className="use-tool">{TOOLS[r.id][m]} · {COST[m]}m</span>}
                    </button>
                  );
                })}
                <button className="pg-btn use-fixbtn" disabled={!started || st.solved || blamed}
                  onClick={() => dispatch({ type: "blame", resource: r.id })} aria-label={`Fix ${r.name}`}>
                  {fixed ? "Fixed" : blamed ? "No help" : "Fix"}
                </button>
              </div>
            );
          })}
        </div>
        <dl className="pg-stats">
          <div><dt>Clock</dt><dd>{st.minutes} min</dd></div>
          <div><dt>Checks</dt><dd>{st.checked.length} of 18</dd></div>
          <div className={st.blamed.length ? "bad" : ""}><dt>Wrong fixes</dt><dd>{st.blamed.length}</dd></div>
          <div><dt>Resources ruled out</dt><dd>{RESOURCES.filter((r) => METRICS.every((m) => st.checked.includes(cell(r.id, m))) && r.id !== inc.culprit).length}</dd></div>
        </dl>
        <p className="use-last" aria-live="polite">
          {lastText}
        </p>
        <p className="use-key"><i className="use-ok" />fine <i className="use-busy" />high but not saturated <i className="use-bad" />saturated or failing</p>
      </div>

      {st.solved && (
        <div className="pg-card">
          <span className="label">Same incident, two scripted investigators</span>
          <div className="use-paths">
            <Path label="Streetlight: the CPU dashboards" path={street} />
            <Path label="USE: every resource, errors first" path={use} />
          </div>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="use-ch">
          {CHALLENGES.map((ch) => {
            const ok = st.done.includes(ch.id);
            return <li key={ch.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{ch.text}</li>;
          })}
        </ol>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your numbers</span>
        <p>{result ?? `So far: ${st.checked.length} checks, ${st.minutes} minutes.`}</p>
        <p className="pg-takeaway">
          {st.solved
            ? "High utilisation on its own is a clue, not a verdict: saturation or errors confirm a bottleneck. A fixed list of every resource, software ones included, has a known cost and leaves no blind spot."
            : "Stuck? Show the USE order and read the board the way the checklist does: each resource in turn, errors first, then how busy, then how much is waiting."}
        </p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, The USE Method", href: "https://www.brendangregg.com/usemethod.html" },
        { title: "his USE Method Linux checklist", href: "https://www.brendangregg.com/USEmethod/use-linux.html" },
        { title: "Performance Analysis Methodology (the streetlight anti-method)", href: "https://www.brendangregg.com/methodology.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.use-incident p { margin: 0; }
.use-head, .use-row { display: grid; grid-template-columns: 92px repeat(3, minmax(0, 1fr)) 64px; gap: 4px; align-items: stretch; }
.use-head span { font-family: var(--f-code); font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.use-board { display: grid; gap: 4px; }
.use-row { padding: 2px 0; border-top: 1px solid var(--line); }
.use-row.fixed { background: var(--good-bg); }
.use-row.wrong .use-name b { text-decoration: line-through; color: var(--ink-2); }
.use-name { display: grid; align-content: center; gap: 1px; }
.use-name b { font-family: var(--f-code); font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; }
.use-kind { font-family: var(--f-code); font-size: .56rem; color: var(--ink-2); text-transform: uppercase; letter-spacing: .06em; }
.use-cell { display: grid; gap: 2px; text-align: left; align-content: start; min-height: 48px; padding: 4px 6px; border: 1px dashed var(--line); background: var(--surface); color: var(--ink); cursor: pointer; font: inherit; }
.use-cell:not(:disabled):hover { border-color: var(--accent); border-style: solid; }
.use-cell:disabled { cursor: default; }
.use-cell:disabled:not(.seen) { opacity: .55; }
.use-cell.next { outline: 2px solid var(--accent); outline-offset: -2px; }
.use-cell.seen { border-style: solid; }
.use-m { font-family: var(--f-code); font-size: .58rem; font-weight: 700; color: var(--ink-2); }
.use-tool { font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); overflow-wrap: anywhere; }
.use-val { font-size: .8rem; line-height: 1.25; overflow-wrap: anywhere; }
.use-cell.use-ok { border-color: var(--line); }
.use-cell.use-busy { border-color: var(--accent); background: var(--hl); }
.use-cell.use-bad { border-color: var(--pain); background: var(--pain-bg); }
.use-cell.use-bad .use-val { color: var(--pain); font-weight: 700; }
.use-cell.fresh { animation: pg-hop .3s var(--ease) both; }
.use-fixbtn { align-self: center; padding: 4px 6px; font-size: .7rem; }
.use-last { margin: 0; font-size: .92rem; }
.use-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); }
.use-key i { display: inline-block; width: 10px; height: 10px; margin-right: 3px; vertical-align: -1px; border: 1px solid var(--line); }
.use-key i.use-busy { background: var(--hl); border-color: var(--accent); }
.use-key i.use-bad { background: var(--pain-bg); border-color: var(--pain); }
.use-paths { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.use-path { display: grid; gap: 4px; align-content: start; }
.use-path ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; }
.use-path li { display: flex; justify-content: space-between; gap: 6px; font-size: .8rem; padding: 2px 6px; border-left: 3px solid var(--line); background: var(--surface); }
.use-path li.use-busy { border-left-color: var(--accent); }
.use-path li.use-bad { border-left-color: var(--pain); }
.use-path li.use-fix { font-style: italic; }
.use-path li b { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); white-space: nowrap; }
.use-verdict { margin: 0; font-size: .88rem; color: var(--pain); font-weight: 600; }
.use-verdict.found { color: var(--good); }
.use-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.use-ch li.done { color: var(--good); }
@media (max-width: 560px) {
  .use-head { display: none; }
  .use-row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .use-name { grid-column: 1 / 3; grid-auto-flow: column; justify-content: start; align-items: baseline; gap: 6px; }
  .use-fixbtn { grid-column: 3; grid-row: 1; justify-self: end; }
  .use-paths { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) { .use-cell.fresh { animation: none; } }
`;
