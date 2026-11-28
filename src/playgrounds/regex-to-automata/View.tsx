"use client";
import { useMemo, useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUDGET, N_MAX, N_MIN, PRESETS, attackText, backtrack, compile, estimate, growth, init, parse, shownStates, simulate, spread, step,
  type Attack, type Nfa, type Point,
} from "./model";

/* ---------------- formatting ---------------- */

const fmt = (x: number) => Math.round(x).toLocaleString("en-US");
function big(x: number): string {
  if (x < 1e6) return fmt(x);
  const units: [number, string][] = [[1e15, "quadrillion"], [1e12, "trillion"], [1e9, "billion"], [1e6, "million"]];
  const [d, w] = units.find(([d]) => x >= d)!;
  const v = x / d;
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${w}`;
}
/** A rough wall-clock time, assuming about 100 million engine steps a second. */
function time(steps: number): string {
  const s = steps / 1e8;
  if (s < 1e-3) return `${(s * 1e6).toFixed(s < 1e-5 ? 1 : 0)} µs`;
  if (s < 1) return `${(s * 1e3).toFixed(s < 1e-2 ? 1 : 0)} ms`;
  if (s < 120) return `${s.toFixed(s < 10 ? 1 : 0)} s`;
  if (s < 7200) return `${Math.round(s / 60)} min`;
  if (s < 3 * 86400) return `${Math.round(s / 3600)} hours`;
  if (s < 2 * 365 * 86400) return `${Math.round(s / 86400)} days`;
  return `${Math.round(s / (365 * 86400)).toLocaleString("en-US")} years`;
}
const times = (x: number) => (x < 10 ? x.toFixed(1) : big(x));
const shown = (c: string) => (c === " " ? "·" : c === "\n" ? "↵" : c === "\t" ? "→" : c);
const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

type Guess = "2" | "10" | "1000";

/* ---------------- growth chart ---------------- */

function Chart({ pts, cur, est }: { pts: Point[]; cur: number; est: (k: number) => number | null }) {
  const W = 340, H = 150, L = 34, R = 8, T = 8, B = 22;
  const btVal = (p: Point) => (p.capped ? est(p.n) : p.bt);
  const vals = pts.flatMap((p) => [btVal(p) ?? BUDGET, p.nfa]);
  const top = Math.max(3, Math.ceil(Math.log10(Math.max(...vals, BUDGET) + 1)));
  const x = (k: number) => L + ((k - 1) / (N_MAX - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - Math.log10(Math.max(1, v)) / top) * (H - T - B);
  const line = (vs: [number, number][]) => vs.map(([k, v], i) => `${i ? "L" : "M"}${x(k).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const real = pts.filter((p) => !p.capped).map((p) => [p.n, p.bt] as [number, number]);
  const lastReal = real[real.length - 1];
  const guessed = pts.filter((p) => p.capped).map((p) => [p.n, est(p.n)] as [number, number | null]).filter((q): q is [number, number] => q[1] !== null);
  const ticks = Array.from({ length: top + 1 }, (_, i) => i).filter((i) => i % (top > 9 ? 3 : 2) === 0);
  return (
    <svg className="rta-chart" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Steps by attack length, log scale. Backtracking ${lastReal ? `reaches ${fmt(lastReal[1])} at length ${lastReal[0]}` : ""}; the NFA reaches ${fmt(pts[pts.length - 1].nfa)} at length ${N_MAX}.`}>
      {ticks.map((i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={y(10 ** i)} y2={y(10 ** i)} className="rta-gridline" />
          <text x={L - 4} y={y(10 ** i) + 3} textAnchor="end" className="rta-tick">{i === 0 ? "1" : `1e${i}`}</text>
        </g>
      ))}
      {[1, 10, 20, 30, 40].map((k) => <text key={k} x={x(k)} y={H - 6} textAnchor="middle" className="rta-tick">{k}</text>)}
      <line x1={L} x2={W - R} y1={y(BUDGET)} y2={y(BUDGET)} className="rta-budget" />
      <text x={W - R} y={y(BUDGET) - 3} textAnchor="end" className="rta-tick">step budget</text>
      <line x1={x(cur)} x2={x(cur)} y1={T} y2={H - B} className="rta-cur" />
      {real.length > 0 && <path d={line(real)} className="rta-bt" />}
      {lastReal && guessed.length > 0 && <path d={line([lastReal, ...guessed])} className="rta-bt est" />}
      <path d={line(pts.map((p) => [p.n, p.nfa]))} className="rta-nfa" />
    </svg>
  );
}

/* ---------------- state × position grid ---------------- */

function Grid({ nfa, rows, visits, text, cursor, mode, onCursor, label }: {
  nfa: Nfa; rows: number[]; visits: number[][]; text: string; cursor: number; mode: "heat" | "lit"; onCursor: (i: number) => void; label: string;
}) {
  const max = Math.max(1, ...rows.flatMap((r) => visits[r]));
  const name = (s: number) => { const st = nfa.states[s]; return st.kind === "char" ? st.label : "✓"; };
  return (
    <div className="rta-gridwrap">
      <table className={"rta-grid " + mode} aria-label={label}>
        <thead>
          <tr>
            <th scope="col"><span className="rta-sr">state</span></th>
            {Array.from({ length: text.length + 1 }, (_, i) => (
              <th key={i} scope="col" className={i === cursor ? "cur" : ""}>
                <button tabIndex={-1} onClick={() => onCursor(i)} aria-label={`Position ${i}${i < text.length ? `, before ${JSON.stringify(text[i])}` : ", end of input"}`} aria-pressed={i === cursor}>
                  <b>{i < text.length ? shown(text[i]) : "⊣"}</b><i>{i}</i>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row"><code>{name(r)}</code></th>
              {visits[r].map((v, i) => {
                const heat = mode === "heat" && v > 0 ? 0.15 + 0.85 * (Math.log(v + 1) / Math.log(max + 1)) : 0;
                return (
                  <td key={i} className={(i === cursor ? "cur" : "") + (v > 0 ? " on" : "")}
                    style={mode === "heat" && v > 0 ? { background: `color-mix(in srgb, var(--pain) ${Math.round(heat * 100)}%, var(--surface))` } : undefined}
                    title={`${name(r)} at position ${i}: ${fmt(v)} visit${v === 1 ? "" : "s"}`}>
                    {mode === "heat" ? (v > 0 ? (v >= 1000 ? `${Math.round(v / 1000)}k` : v) : "") : v > 0 ? "●" : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- the playground ---------------- */

export default function RegexPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const text = attackText(st.attack, st.n);
  const parsed = useMemo(() => parse(st.pattern), [st.pattern]);
  const nfa = useMemo(() => (parsed.ok ? compile(parsed.ast) : null), [parsed]);
  const rows = useMemo(() => (nfa ? shownStates(nfa) : []), [nfa]);
  const ran = st.runs.length > 0;
  const live = useMemo(() => (nfa && ran ? { bt: backtrack(nfa, text), sim: simulate(nfa, text) } : null), [nfa, text, ran]);
  const { start, unit, end } = st.attack;
  const pts = useMemo(() => (nfa && ran ? growth(nfa, { start, unit, end }, N_MAX) : []), [nfa, ran, start, unit, end]);
  const est = (k: number) => estimate(pts, k);

  const name0 = PRESETS[0];
  const at10 = useMemo(() => {
    const p = parse(name0.pattern);
    return p.ok ? backtrack(compile(p.ast), attackText(name0.attack, 10)).steps : 0;
  }, [name0]);
  const revealed = st.runs.some((r) => r.pattern === name0.pattern && r.n >= 20 && r.text === attackText(name0.attack, r.n));

  const btSteps = live ? (live.bt.capped ? est(st.n) : live.bt.steps) : null;
  const active = live ? live.sim.active[Math.min(st.cursor, live.sim.active.length - 1)] : [];
  const sp = spread(st.runs, st.pattern);
  const preset = PRESETS.find((p) => p.id === st.preset);
  const setAttack = (part: keyof Attack, value: string) => dispatch({ type: "attack", part, value });

  return (
    <PgFrame title="A validator that hangs on one crafted value" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question={`The display-name check ^(\\w+\\s?)+$ takes ${fmt(at10)} backtracking steps to reject a 10-letter name ending in !. How many at 20 letters?`}
        options={[{ value: "2", label: "About 2 times more" }, { value: "10", label: "About 10 times more" }, { value: "1000", label: "About 1000 times more" }]}
        value={guess} onChange={setGuess} revealed={revealed} answer="1000"
        explain={<>Each extra letter doubles the work. Between any two letters the pattern can either carry on the current word or end it and start a new one, because \s? may match nothing. So n letters can be cut into words in about 2<sup>n</sup> ways, and the backtracker tries every cut before it gives up at the !. Ten more letters is 2<sup>10</sup>, about 1000 times more. The NFA follows every cut at once as one set of states, so ten more letters cost it ten more small steps.</>}
      />
      {!revealed && <p className="rta-small muted">Run the Display name check, then drag the attack length to 20 to check your answer.</p>}

      <div className="pg-card">
        <span className="label">The validator · full match, like fullmatch() or ^…$</span>
        <div className="pg-actions">
          {PRESETS.map((p) => (
            <button key={p.id} className={"pg-btn" + (st.preset === p.id ? " primary" : "")} aria-pressed={st.preset === p.id}
              onClick={() => dispatch({ type: "preset", id: p.id })}>{p.label}</button>
          ))}
        </div>
        <label className="rta-field">
          <span className="rta-k">Pattern</span>
          <input className={"rta-input" + (parsed.ok ? "" : " bad")} spellCheck={false} value={st.pattern}
            aria-invalid={!parsed.ok} aria-describedby="rta-pattern-help"
            onChange={(e) => dispatch({ type: "pattern", pattern: e.target.value })} />
        </label>
        <p id="rta-pattern-help" className={"rta-small" + (parsed.ok ? " muted" : " bad")} aria-live="polite">
          {parsed.ok ? (preset ? preset.note : "Supported: literals, . | * + ? ( ) and \\w \\d \\s.") : `At ${parsed.at + 1}: ${parsed.error}.`}
        </p>

        <div className="rta-attack">
          <label className="rta-field small"><span className="rta-k">Start</span>
            <input className="rta-input" spellCheck={false} value={start} onChange={(e) => setAttack("start", e.target.value)} /></label>
          <label className="rta-field small"><span className="rta-k">Repeat</span>
            <input className="rta-input" spellCheck={false} value={unit} onChange={(e) => setAttack("unit", e.target.value)} /></label>
          <label className="rta-field small"><span className="rta-k">End</span>
            <input className="rta-input" spellCheck={false} value={end} onChange={(e) => setAttack("end", e.target.value)} /></label>
        </div>
        <label className="rta-field">
          <span className="rta-k">Attack length · repeat × {st.n}</span>
          <input type="range" min={N_MIN} max={N_MAX} value={st.n} onChange={(e) => dispatch({ type: "length", n: Number(e.target.value) })}
            aria-valuetext={`${st.n} repeats, ${text.length} characters`} />
        </label>
        <p className="rta-text"><span className="rta-k">Input · {n(text.length, "character")}</span><code>{JSON.stringify(text)}</code></p>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={!nfa}>{ran ? "Run again" : "Run both engines"}</PgButton>
          {ran && <span className="rta-small muted">Both engines now rerun as you change the length.</span>}
        </div>
      </div>

      {live && nfa && (
        <>
          <div className="pg-grid rta-sides">
            <div className={"pg-card rta-engine" + (live.bt.capped ? " bad" : "")}>
              <span className="label">Backtracking · PCRE, Java, JavaScript, Python re</span>
              <p className="rta-num" aria-live="polite">
                {live.bt.capped ? <>over {fmt(BUDGET)}</> : fmt(live.bt.steps)} <small>steps</small>
              </p>
              <p className="rta-small">
                {live.bt.capped
                  ? <>Stopped at the playground&apos;s budget. {btSteps ? <>At this rate it needs about <b>{big(btSteps)}</b> steps, roughly <b>{time(btSteps)}</b> of one CPU core.</> : "It is still searching."}</>
                  : <>{live.bt.matched ? "Match." : "No match."} About {time(live.bt.steps)}. One path at a time; on failure it backs up and tries the next.</>}
              </p>
            </div>
            <div className="pg-card rta-engine good">
              <span className="label">Thompson NFA · Go regexp, RE2, Rust regex</span>
              <p className="rta-num">{fmt(live.sim.steps)} <small>steps</small></p>
              <p className="rta-small">{live.sim.matched ? "Match." : "No match."} About {time(live.sim.steps)}. One pass over the input, carrying a set of at most {n(nfa.states.length, "state")}.</p>
            </div>
          </div>

          <div className="pg-card">
            <span className="label">Where the work went · pattern state × input position</span>
            <p className="rta-small muted">Each row is a state of the automaton built from your pattern; each column is a position in the input. Pick a column, or use the buttons below, to see which states are active there.</p>
            <div className="rta-states" aria-live="polite">
              <span className="rta-k">NFA at position {st.cursor}{st.cursor < text.length ? `, about to read ${JSON.stringify(text[st.cursor])}` : ", end of input"}:</span>
              {rows.map((r) => {
                const s = nfa.states[r];
                const on = active.includes(r);
                return <code key={r} className={"rta-chip" + (on ? " on" : "") + (reduced ? "" : " anim")}>{s.kind === "char" ? s.label : "match"}</code>;
              })}
              <span className="rta-small">{active.length === 0 ? "No state is active: the NFA already knows there is no match and stops." : `${n(active.length, "state")} active.`}</span>
            </div>
            <div className="pg-actions">
              <PgButton onClick={() => dispatch({ type: "cursor", to: st.cursor - 1 })} disabled={st.cursor === 0}>← Previous character</PgButton>
              <PgButton onClick={() => dispatch({ type: "cursor", to: st.cursor + 1 })} disabled={st.cursor >= text.length}>Next character →</PgButton>
            </div>
            <span className="rta-k">Thompson NFA · each cell at most once</span>
            <Grid nfa={nfa} rows={rows} visits={live.sim.visits} text={text} cursor={st.cursor} mode="lit" label="NFA visits per state and position"
              onCursor={(i) => dispatch({ type: "cursor", to: i })} />
            <span className="rta-k">Backtracking · visits per cell{live.bt.capped ? " (until the budget ran out)" : ""}</span>
            <Grid nfa={nfa} rows={rows} visits={live.bt.visits} text={text} cursor={st.cursor} mode="heat" label="Backtracking visits per state and position"
              onCursor={(i) => dispatch({ type: "cursor", to: i })} />
          </div>

          <div className="pg-card">
            <span className="label">Steps by attack length · log scale</span>
            <Chart pts={pts} cur={st.n} est={est} />
            <p className="rta-legend"><span className="rta-sw bt" /> backtracking <span className="rta-sw est" /> estimated past the budget <span className="rta-sw nfa" /> NFA</p>
          </div>

          <dl className="pg-stats">
            <div><dt>Input</dt><dd>{n(text.length, "char")}</dd></div>
            <div className={live.bt.capped ? "bad" : ""}><dt>Backtracking</dt><dd>{btSteps ? (live.bt.capped ? `≈ ${big(btSteps)}` : fmt(btSteps)) : `> ${fmt(BUDGET)}`}</dd></div>
            <div><dt>NFA</dt><dd>{fmt(live.sim.steps)}</dd></div>
            <div className={live.bt.capped ? "bad" : ""}><dt>Ratio</dt><dd>{btSteps ? `${times(btSteps / live.sim.steps)}×` : "?"}</dd></div>
          </dl>

          <div className="pg-result" aria-live="polite">
            <span className="label">What your runs showed</span>
            <p>
              On <code>{st.pattern}</code> with a {text.length}-character input, the backtracker {live.bt.capped ? <>ran out of its {fmt(BUDGET)}-step budget{btSteps ? <> and would need about {big(btSteps)} steps ({time(btSteps)})</> : null}</> : <>took {fmt(live.bt.steps)} steps</>} and
              the NFA took {fmt(live.sim.steps)}.
              {sp && <> Going from {sp.from.text.length} to {sp.to.text.length} characters multiplied the backtracker&apos;s steps by {sp.to.capped ? "more than " : ""}{times(Math.max(sp.to.bt, 1) / Math.max(sp.from.bt, 1))} and the NFA&apos;s by {(sp.to.nfa / sp.from.nfa).toFixed(1)}.</>}
            </p>
            <p className="pg-takeaway">
              A backtracker explores one way of matching at a time, so an ambiguous pattern can make it try exponentially many. An automaton keeps every possibility in one set of states and reads each character once: at most states × characters work, whatever the input. Use a linear-time engine for untrusted input, or rewrite the pattern so each character can match only one way.
            </p>
          </div>
        </>
      )}

      <PgSources links={[
        { title: "Russ Cox, Regular Expression Matching Can Be Simple And Fast", href: "https://swtch.com/~rsc/regexp/regexp1.html" },
        { title: "OWASP, Regular expression Denial of Service", href: "https://owasp.org/www-community/attacks/Regular_expression_Denial_of_Service_-_ReDoS" },
        { title: "Nikhedonia, From regex to automata", href: "https://nikhedonia.github.io/articles/from-regex-to-automata" },
      ]} />

      <style>{`
        .rta-small { font-size: .88rem; margin: 0; }
        .rta-small.muted { color: var(--ink-2); }
        .rta-small.bad { color: var(--pain); }
        .rta-k { font-family: var(--f-code); font-size: .62rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
        .rta-field { display: grid; gap: 3px; }
        .rta-field input[type=range] { width: 100%; accent-color: var(--accent); }
        .rta-input { width: 100%; min-width: 0; font-family: var(--f-code); font-size: .9rem; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 0; }
        .rta-input.bad { border-color: var(--pain); }
        .rta-attack { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
        .rta-text { margin: 0; display: grid; gap: 3px; }
        .rta-text code { word-break: break-all; font-size: .85rem; }
        .rta-engine.bad { border-color: var(--pain); }
        .rta-engine.good { border-color: var(--accent); }
        .rta-num { margin: 0; font-family: var(--f-code); font-size: 1.6rem; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.1; }
        .rta-engine.bad .rta-num { color: var(--pain); }
        .rta-num small { font-size: .7rem; font-weight: 400; color: var(--ink-2); }
        .rta-states { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .rta-chip { border: 1px solid var(--line); background: var(--surface); padding: 2px 8px; font-size: .85rem; }
        .rta-chip.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .rta-chip.anim { transition: background-color .2s var(--ease), color .2s var(--ease); }
        .rta-gridwrap { overflow-x: auto; border: 1px solid var(--line); background: var(--bg); }
        .rta-grid { border-collapse: collapse; font-family: var(--f-code); font-size: .62rem; }
        .rta-grid th, .rta-grid td { border: 1px solid var(--grid); min-width: 26px; height: 22px; text-align: center; padding: 0; font-variant-numeric: tabular-nums; }
        .rta-grid tbody th { position: sticky; left: 0; background: var(--surface); padding: 0 6px; z-index: 1; }
        .rta-grid thead button { border: 0; background: transparent; color: var(--ink); display: grid; justify-items: center; width: 100%; padding: 2px 0; cursor: pointer; font: inherit; }
        .rta-grid thead button b { font-size: .8rem; font-weight: 500; }
        .rta-grid thead button i { font-style: normal; font-size: .5rem; color: var(--ink-2); }
        .rta-grid th.cur, .rta-grid td.cur { box-shadow: inset 0 0 0 2px var(--accent); }
        .rta-grid.lit td.on { background: var(--hl); color: var(--accent); }
        .rta-grid.heat td.on { color: var(--ink); }
        .rta-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
        .rta-chart { width: 100%; height: auto; display: block; background: var(--bg); border: 1px solid var(--line); }
        .rta-gridline { stroke: var(--grid); stroke-width: 1; }
        .rta-tick { font-family: var(--f-code); font-size: 8px; fill: var(--ink-2); }
        .rta-budget { stroke: var(--ink-2); stroke-dasharray: 2 3; }
        .rta-cur { stroke: var(--accent); stroke-width: 1; opacity: .6; }
        .rta-bt { fill: none; stroke: var(--pain); stroke-width: 2; }
        .rta-bt.est { stroke-dasharray: 5 4; stroke-width: 1.5; }
        .rta-nfa { fill: none; stroke: var(--accent); stroke-width: 2; }
        .rta-legend { margin: 0; font-size: .8rem; color: var(--ink-2); display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
        .rta-sw { display: inline-block; width: 18px; height: 0; border-top: 2px solid var(--pain); vertical-align: middle; }
        .rta-sw.est { border-top-style: dashed; }
        .rta-sw.nfa { border-top-color: var(--accent); }
        @media (max-width: 420px) { .rta-attack { grid-template-columns: 1fr 1fr 1fr; gap: 4px; } .rta-num { font-size: 1.3rem; } }
        @media (prefers-reduced-motion: reduce) { .rta-chip.anim { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
