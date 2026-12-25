"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CASES, TOOLS, caseOf, current, found, grew, init, located, looks, revealed, seen, step, total, trail, verdict, type Layer } from "./model";

const ms = (n: number) => `${Math.round(n)} ms`;

export default function FollowTheTimePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = caseOf(st.case);
  const here = current(st), path = trail(st), v = verdict(st), done = revealed(st);
  const parts = here.parts ?? [];
  const max = Math.max(...parts.map((p) => Math.max(p.normal, seen(st, p))), 1);
  const wide = parts.length ? [...parts].sort((a, b) => seen(st, b) - seen(st, a))[0] : null;

  const row = (p: Layer) => {
    const now = seen(st, p), plus = now - p.normal;
    return (
      <li key={p.id}>
        <button className="pim-row" onClick={() => dispatch({ type: "open", id: p.id })}
          aria-label={`Open ${p.name}: ${ms(now)}${st.baseline ? `, normally ${ms(p.normal)}` : ""}`}>
          <span className="pim-name">{p.name}{p.parts ? " ▸" : ""}</span>
          <span className="pim-bars" aria-hidden="true">
            <i className="now" style={{ width: `max(2px, ${(100 * now) / max}%)` }} />
            {st.baseline && <i className="was" style={{ width: `max(2px, ${(100 * p.normal) / max}%)` }} />}
          </span>
          <span className="pim-ms"><b>{ms(now)}</b>{st.baseline && <small className={plus > 0.1 * total(st) ? "up" : ""}>{plus < 0 ? "−" : "+"}{ms(Math.abs(plus))}</small>}</span>
        </button>
      </li>
    );
  };

  return (
    <PgFrame title="Follow the time" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgChoice label="Incident" value={st.case} onChange={(x) => dispatch({ type: "case", value: x })} options={CASES.map((x) => ({ value: x.id, label: x.name }))} />
      <dl className="pim-ask">
        <div><dt>What is slow</dt><dd>{c.what}</dd></div>
        <div><dt>For whom</dt><dd>{c.who}</dd></div>
        <div><dt>Since when</dt><dd>{c.since}</dd></div>
      </dl>

      <PgPredict question={c.ask} options={c.options} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })}
        revealed={done} answer={c.answer} explain={c.explain} />

      <div className="pg-card">
        <span className="label">Way 1 · Check the tools you know</span>
        <div className="pim-tools">{TOOLS.map((t) => <PgButton key={t.id} onClick={() => dispatch({ type: "tool", id: t.id })} disabled={st.tools.includes(t.id)}>{t.name}</PgButton>)}</div>
        <div aria-live="polite">
          {st.tools.map((t) => (
            <p key={t} className={"pim-read" + (c.hit === t ? " hit" : "")}>
              <b>{TOOLS.find((x) => x.id === t)!.name}:</b> {c.tools[t]} <em>{c.hit === t ? "This one points at the slow part." : `Explains 0 of ${total(st)} ms.`}</em>
            </p>
          ))}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Way 2 · Follow the time down</span>
        <nav className="pim-path" aria-label="Layers opened">
          {path.map((l, i) => (
            <span key={l.id}>{i > 0 && " › "}<button onClick={() => dispatch({ type: "up", depth: i })} disabled={i === path.length - 1}>{l.name}</button></span>
          ))}
        </nav>
        {parts.length > 0 && <ul className="pim-list" aria-label={`Parts of ${here.name}`}>{parts.map(row)}</ul>}
        {parts.length > 0 && st.baseline && <p className="pim-key"><i className="now" /> {st.group === "slow" ? "slow requests" : "all requests"} <i className="was" /> normal</p>}
        <p className={"pim-verdict" + (v.ok ? "" : " no")} aria-live="polite">{found(st) && <b>Found it. </b>}{v.text}</p>
        {!v.ok && <PgButton onClick={() => dispatch({ type: "up", depth: path.length - 2 })}>Go back up</PgButton>}
        <div className="pim-row2">
          <span className="pim-k">Average over</span>
          <PgChoice label="Which requests" value={st.group} onChange={(x) => dispatch({ type: "group", value: x })}
            options={[{ value: "slow", label: "The slow group" }, { value: "all", label: "All requests" }]} />
          <span className="pim-k">Compare with</span>
          <PgChoice label="Baseline" value={st.baseline ? "yes" : "no"} onChange={(x) => dispatch({ type: "baseline", value: x === "yes" })}
            options={[{ value: "yes", label: "Before it got slow" }, { value: "no", label: "Nothing" }]} />
        </div>
        {st.group === "all" && <p className="pim-small">Only {Math.round(c.share * 100)}% of requests are in the slow group. Averaged over everyone, {ms(total(st))} of trouble looks like +{ms(seen(st, c.root) - c.root.normal)}.</p>}
        {!st.baseline && wide && <p className="pim-small">Without a baseline you can only follow the widest bar, which here is <b>{wide.name}</b>. {grew(wide) < grew(here) / 2 ? "It was just as wide before." : "Here that is also the one that grew."}</p>}
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your search</span>
        <p>
          {looks(st) === 0 ? "Nothing opened yet."
            : `${st.tools.length} tool${st.tools.length === 1 ? "" : "s"} checked and ${st.opened.length} layer${st.opened.length === 1 ? "" : "s"} opened. You are ${found(st) ? "at" : "inside"} "${here.name}", which holds ${Math.max(0, located(st))} of the ${total(st)} added ms.`}
        </p>
        <p className="pg-takeaway">
          {done
            ? c.hit
              ? "Here the CPU graph would have found it. Following the time finds it too, and it also names the function."
              : "Your usual tools could not see it. Following the time did, because every step showed how many of the added milliseconds were left to explain."
            : "Ask what is slow, for whom and since when. Then open the layer that grew the most, again and again."}
        </p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, Performance analysis methodology", href: "https://www.brendangregg.com/methodology.html" },
        { title: "DebugBear, How to read a request waterfall", href: "https://www.debugbear.com/docs/waterfall" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pim-ask { margin: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pim-ask div { border-left: 3px solid var(--accent); padding: 2px 10px; }
.pim-ask dt, .pim-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.pim-ask dd { margin: 0; }
.pim-tools, .pim-row2 { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.pim-read { margin: 6px 0 0; padding: 4px 10px; border-left: 3px solid var(--line); }
.pim-read.hit { border-left-color: var(--good); }
.pim-read em { color: var(--ink-2); }
.pim-path { font-size: .86rem; line-height: 1.9; }
.pim-path button { border: 0; background: none; padding: 2px; color: var(--accent); text-decoration: underline; font: inherit; }
.pim-path button:disabled { color: var(--ink); text-decoration: none; font-weight: 600; }
.pim-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.pim-row { width: 100%; display: grid; grid-template-columns: 12em minmax(0, 1fr) 5.2em; gap: 4px 10px; align-items: center; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; color: var(--ink); }
.pim-row:hover, .pim-row:focus-visible { border-color: var(--accent); }
.pim-bars { display: grid; gap: 2px; }
.pim-bars i { display: block; height: 10px; }
.pim-list .now, .pim-key .now { background: var(--accent); }
.pim-list .was, .pim-key .was { background: var(--line); }
.pim-bars i.was { height: 6px; }
.pim-ms { display: grid; justify-items: end; font-family: var(--f-code); font-size: .78rem; font-variant-numeric: tabular-nums; }
.pim-ms small { color: var(--ink-2); }
.pim-ms small.up { color: var(--pain); font-weight: 600; }
.pim-key { margin: 0; font-size: .8rem; color: var(--ink-2); }
.pim-key i { display: inline-block; width: 14px; height: 8px; margin: 0 2px 0 6px; }
.pim-verdict { margin: 0; padding: 6px 10px; border-left: 3px solid var(--good); }
.pim-verdict.no { border-left-color: var(--pain); background: var(--pain-bg); }
.pim-small { margin: 0; font-size: .88rem; color: var(--ink-2); }
@media (max-width: 560px) {
  .pim-ask { grid-template-columns: 1fr; }
  .pim-row { grid-template-columns: minmax(0, 1fr) auto; }
  .pim-bars { grid-column: 1 / -1; grid-row: 2; }
}
`;
