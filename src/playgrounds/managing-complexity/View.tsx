"use client";
import { useMemo, useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  KNOW, MODULE, REQUESTS, autoRun, cumulative, current, finished, init, knowledgeOf, step, totals,
  type Mode, type ModuleId, type Outcome, type State,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
type Guess = "patch" | "central" | "same";

function ModuleMap({ st, onMark, last }: { st: State; onMark: (m: ModuleId) => void; last: Outcome | null }) {
  const r = current(st);
  return (
    <div className="mc-map" role="group" aria-label="Modules of the notification service. Press one to mark it as a place this request must change.">
      {st.modules.map((id) => {
        const m = MODULE[id];
        const marked = st.marks.includes(id);
        const chips = knowledgeOf(st, id, st.xray);
        const isNew = last?.created.includes(id);
        return (
          <button key={id} className={"mc-mod" + (marked ? " marked" : "") + (isNew ? " new" : "")} aria-pressed={marked}
            onClick={() => onMark(id)} disabled={!r}>
            <span className="mc-name">{marked ? "■ " : ""}{m.name}</span>
            <small className="mc-file">{m.file}</small>
            <span className="mc-chips">
              {chips.length === 0 && <i className="mc-none">sends only</i>}
              {chips.map((c) => (
                <code key={c.k} className={(r && c.k === r.know ? "hot" : "") + (c.hidden ? " hidden" : "")}
                  title={c.hidden ? "hidden: a search from where you stand does not find this copy" : KNOW[c.k].what}>
                  {KNOW[c.k].label}
                </code>
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function LastOutcome({ o }: { o: Outcome }) {
  const r = REQUESTS.find((x) => x.id === o.req)!;
  const accidental = o.places - o.essential;
  return (
    <div className={"mc-out" + (o.bugs.length ? " bad" : " ok")} aria-live="polite">
      <span className="label">Request {REQUESTS.indexOf(r) + 1}, {o.mode === "patch" ? "patched where it was" : "put in one place"}</span>
      <p><b>{n(o.places, "place")} changed, {n(o.lines, "line")}.</b> Essential: {o.essential}. Accidental: {accidental}. You marked {n(o.marked.length, "place")}; it needed {o.required.length}{o.created.length ? ` plus new ${o.created.map((m) => MODULE[m].name).join(" and ")}` : ""}.</p>
      <ul className="mc-req">
        {o.required.map((m) => {
          const missed = o.unmarked.includes(m);
          const cls = missed ? (o.mode === "patch" ? "miss" : "found") : "hit";
          return <li key={m} className={cls}>{missed ? (o.mode === "patch" ? "✗" : "○") : "✓"} {MODULE[m].name}{missed && o.mode === "central" ? ": found by the move" : ""}</li>;
        })}
      </ul>
      {o.bugs.map((b) => <p key={b.m} className="mc-bug"><b>Bug in production:</b> {b.text}</p>)}
      {o.mode === "patch" && o.spread.length > 0 && <p className="mc-spread"><b>New hidden copies:</b> {r.spreadNote}</p>}
      {o.mode === "central" && <p className="mc-spread">The Notifier now owns {KNOW[r.know].what}. The next request about it changes one place.</p>}
    </div>
  );
}

const W = 300, H = 120, PAD = 22;
function Curves({ you, patch, central }: { you: number[]; patch: number[]; central: number[] }) {
  const max = Math.max(1, ...patch, ...central, ...you);
  const x = (i: number) => PAD + (i * (W - PAD - 8)) / (REQUESTS.length - 1);
  const y = (v: number) => H - 16 - (v * (H - 26)) / max;
  const line = (vals: number[]) => vals.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  return (
    <figure className="mc-fig">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Cumulative places touched. You: ${you.join(", ")}. Always patch: ${patch.join(", ")}. Always one place: ${central.join(", ")}.`}>
        <line x1={PAD} y1={H - 16} x2={W - 4} y2={H - 16} className="mc-axis" />
        <line x1={PAD} y1={6} x2={PAD} y2={H - 16} className="mc-axis" />
        <text x={2} y={12} className="mc-tick">{max}</text>
        {REQUESTS.map((_, i) => <text key={i} x={x(i) - 3} y={H - 3} className="mc-tick">{i + 1}</text>)}
        <polyline points={line(patch)} className="mc-l patch" />
        <polyline points={line(central)} className="mc-l central" />
        <polyline points={line(you)} className="mc-l you" />
        {you.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={2.6} className="mc-dot" />)}
      </svg>
      <figcaption>
        <span className="k you">You</span> <span className="k patch">Always patch</span> <span className="k central">Always one place</span>
        <small> · places touched so far, by request</small>
      </figcaption>
    </figure>
  );
}

export default function ManagingComplexityPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const r = current(st);
  const done = finished(st);
  const last = st.history[st.history.length - 1] ?? null;
  const allPatch = useMemo(() => autoRun("patch"), []);
  const allCentral = useMemo(() => autoRun("central"), []);
  const k = st.history.length;
  const t = totals(st.history);
  const P = totals(allPatch), C = totals(allCentral);
  const you = cumulative(st.history, "places");
  const ship = (mode: Mode) => dispatch({ type: "ship", mode });

  return (
    <PgFrame title="Eight change requests to a notification service"
      onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<button className="pg-btn ghost" aria-pressed={st.xray} onClick={() => dispatch({ type: "xray", on: !st.xray })}>{st.xray ? "Hide hidden copies" : "X-ray: show hidden copies"}</button>}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="Over eight requests, which habit changes fewer places in total?"
        options={[
          { value: "patch", label: "Patch each one where it is" },
          { value: "central", label: "Spend a little to put each rule in one place" },
          { value: "same", label: "About the same" },
        ]}
        value={guess}
        onChange={setGuess}
        revealed={done}
        answer="central"
        explain={<>Always patching changes {P.places} places and ships {n(P.bugs, "bug")}. Always putting the knowledge in one place changes {C.places} and ships none, though it costs more on the first request ({allCentral[0].places} places against {allPatch[0].places}). Each patch copies a rule into one more place, so the next request has more to find.</>}
      />

      {r ? (
        <div className="pg-req">
          <span className="label">Request {st.at + 1} of {REQUESTS.length}</span>
          <h3>{r.title}</h3>
          <p className="pg-note">It changes <b>{KNOW[r.know].label}</b>: {KNOW[r.know].what}. Highlighted tags are the copies a search finds.{r.creates ? ` It also needs a new ${MODULE[r.creates].name}, in any design.` : ""}</p>
        </div>
      ) : (
        <p className="pg-rule"><b>All eight requests shipped.</b> Reset to try the other habit, or mix them.</p>
      )}

      <p className="pg-rule"><b>Mark every module you think must change, then ship.</b> A patch edits the copies where they are; any copy you did not mark ships unchanged. One place moves the rule into the Notifier, which finds every copy and costs more lines now.</p>

      <ModuleMap st={st} onMark={(m) => dispatch({ type: "mark", m })} last={last} />

      <div className="pg-actions">
        <PgButton primary onClick={() => ship("patch")} disabled={!r || st.marks.length === 0}>Patch it where it is</PgButton>
        <PgButton onClick={() => ship("central")} disabled={!r || st.marks.length === 0}>Put it in one place</PgButton>
        <span className="mc-count" aria-live="polite">{r ? (st.marks.length ? `${n(st.marks.length, "place")} marked` : "mark at least one place to ship") : ""}</span>
      </div>

      {last && <LastOutcome o={last} />}

      <dl className="pg-stats">
        <div><dt>Places changed</dt><dd>{t.places}</dd></div>
        <div><dt>Lines</dt><dd>{t.lines}</dd></div>
        <div className={t.bugs ? "bad" : ""}><dt>Bugs shipped</dt><dd>{t.bugs}</dd></div>
        <div className={last && last.mustKnow > 3 ? "bad" : ""}><dt>Places to know, last request</dt><dd>{last ? last.mustKnow : "–"}</dd></div>
      </dl>

      {k > 0 && (
        <Curves you={you} patch={cumulative(allPatch, "places").slice(0, k)} central={cumulative(allCentral, "places").slice(0, k)} />
      )}

      {done && last && (
        <div className="pg-result">
          <span className="label">What your eight requests cost</span>
          <p className="pg-takeaway">
            You patched {n(t.patches, "time")} and put a rule in one place {n(t.central, "time")}: {n(t.places, "place")}, {n(t.lines, "line")} and {n(t.bugs, "bug")} in production.
            {" "}Always patching costs {P.places} places and {n(P.bugs, "bug")}; always one place costs {C.places} places and none, after being the dearer choice on request 1.
            {" "}Your last request needed {n(last.mustKnow, "place")} in your head, against {allCentral[allCentral.length - 1].mustKnow} for a rule kept in one place.
            {" "}No single patch was unreasonable. Complexity is the sum of them, and a small investment on each request is what keeps the next one small.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Martin Fowler, Design Stamina Hypothesis", href: "https://martinfowler.com/bliki/DesignStaminaHypothesis.html" },
        { title: "Martin Fowler, Is High Quality Software Worth the Cost?", href: "https://martinfowler.com/articles/is-quality-worth-cost.html" },
        { title: "John Ousterhout, A Philosophy of Software Design", href: "https://web.stanford.edu/~ouster/cgi-bin/book.php" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mc-map { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
.mc-mod { display: grid; gap: 3px; align-content: start; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; color: var(--ink); transition: border-color .2s var(--ease), background-color .2s var(--ease); }
.mc-mod:hover:not(:disabled) { border-color: var(--accent); }
.mc-mod.marked { border-color: var(--accent); background: var(--hl); box-shadow: inset 3px 0 0 var(--accent); }
.mc-mod.new { border-style: dashed; border-color: var(--good); }
.mc-name { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; letter-spacing: .05em; font-weight: 600; }
.mc-file { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
.mc-chips { display: flex; flex-wrap: wrap; gap: 3px; }
.mc-chips code { font-size: .62rem; border: 1px solid var(--line); padding: 0 4px; background: var(--bg); color: var(--ink-2); }
.mc-chips code.hot { border-color: var(--accent); color: var(--ink); font-weight: 700; }
.mc-chips code.hidden { border-style: dashed; opacity: .8; }
.mc-chips code.hot.hidden { border-color: var(--pain); color: var(--pain); }
.mc-none { font-size: .66rem; color: var(--ink-2); }
.mc-count { font-size: .85rem; color: var(--ink-2); align-self: center; }
.mc-out { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 4px; }
.mc-out.bad { border-color: var(--pain); background: var(--pain-bg); }
.mc-out.ok { border-color: var(--good); background: var(--good-bg); }
.mc-out p { margin: 0; font-size: .9rem; }
.mc-req { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; letter-spacing: .04em; }
.mc-req .hit { color: var(--good); }
.mc-req .miss { color: var(--pain); font-weight: 700; }
.mc-req .found { color: var(--ink-2); }
.mc-bug { color: var(--pain); }
.mc-bug b, .mc-spread b { color: var(--ink); }
.mc-fig { margin: 0; display: grid; gap: 4px; }
.mc-fig svg { width: 100%; max-width: 460px; height: auto; background: var(--surface); border: 1px solid var(--line); }
.mc-axis { stroke: var(--line); stroke-width: 1; }
.mc-tick { font-family: var(--f-code); font-size: 8px; fill: var(--ink-2); }
.mc-l { fill: none; stroke-width: 2; }
.mc-l.patch { stroke: var(--pain); stroke-dasharray: 4 3; }
.mc-l.central { stroke: var(--good); stroke-dasharray: 4 3; }
.mc-l.you { stroke: var(--accent); stroke-width: 2.5; }
.mc-dot { fill: var(--accent); }
.mc-fig figcaption { font-size: .8rem; color: var(--ink-2); }
.mc-fig .k { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; letter-spacing: .05em; padding-left: 14px; position: relative; margin-right: 8px; }
.mc-fig .k::before { content: ""; position: absolute; left: 0; top: 50%; width: 10px; border-top: 2px solid; }
.mc-fig .k.you::before { border-color: var(--accent); }
.mc-fig .k.patch::before { border-color: var(--pain); border-top-style: dashed; }
.mc-fig .k.central::before { border-color: var(--good); border-top-style: dashed; }
@media (max-width: 420px) { .mc-map { grid-template-columns: repeat(2, minmax(0, 1fr)); } .mc-mod { overflow-wrap: anywhere; } }
@media (prefers-reduced-motion: reduce) { .mc-mod { transition: none; } }
`;
