"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FOCUS, GOALS, IDS, LENGTH, OWN_EDIT, PREDICT_ANSWER, STALE, STATUS, WIDGETS, init, revealed, simulate, step, type Predict, type Rules, type Store, type WidgetId } from "./model";

/** Turns one value per second into runs of equal value, to draw them as blocks. */
function blocks(shown: (number | null)[], truth: number[]) {
  const out: { from: number; to: number; state: "off" | "right" | "wrong" }[] = [];
  shown.forEach((v, t) => {
    const state = v === null ? "off" : v === truth[t] ? "right" : "wrong";
    const last = out[out.length - 1];
    if (last?.state === state) last.to = t + 1; else out.push({ from: t, to: t + 1, state });
  });
  return out;
}
const pct = (t: number) => `${(t / LENGTH) * 100}%`;

export default function ServerCachePlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const run = simulate(s.rules, s.sentAt);
  const set = (value: Partial<Rules>) => dispatch({ type: "rules", value });
  const shared = s.rules.store === "shared";
  const truth = run.truth[s.at];
  const say = (id: WidgetId) => { const v = run.shows[id][s.at]; return v === null ? null : { text: STATUS[v], bad: v !== truth }; };
  const toggles: { key: "focus" | "invalidate" | "poll"; label: string }[] = [
    { key: "invalidate", label: "Load again after my own change" },
    { key: "focus", label: "Check when I come back to the window" },
    { key: "poll", label: "Load again every 15 s" },
  ];

  return (
    <PgFrame title="Two minutes with one order" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Three widgets show the status of one order. At {OWN_EDIT} s the agent packs it here, in the order panel. At {s.sentAt} s the warehouse sends it, on another computer. This is a small simulation in which replies take no time.</p>
        <p className="pg-rule"><b>Choose the rules. Pay as few requests as you can for as few wrong seconds as you can.</b></p>
      </div>

      <PgPredict<Predict>
        question="Each widget loads the order for itself when it opens. The agent packs the order in the panel. What does the page header show?"
        options={[{ value: "new", label: "packed" }, { value: "old", label: "still new" }, { value: "none", label: "nothing" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>The header has a copy of its own, made at 0 s. Nobody told it that the copy is out of date.</>}
      />
      {!s.played && <PgButton primary onClick={() => dispatch({ type: "play" })}>Run the two minutes</PgButton>}

      {s.played && <>
        <div className="rsc-rules">
          <div><span className="label">Who holds the copy</span><PgChoice<Store> label="Who holds the copy" value={s.rules.store} onChange={(store) => set({ store })}
            options={[{ value: "copies", label: "Each widget" }, { value: "shared", label: "One cache, key order/4821" }]} /></div>
          <div><span className="label">Too old after</span><PgChoice<string> label="Too old after" value={String(s.rules.stale)} onChange={(v) => shared && set({ stale: Number(v) })} disabledOptions={shared ? [] : STALE.map(String)}
            options={STALE.map((v) => ({ value: String(v), label: v === Infinity ? "never" : `${v} s` }))} /></div>
          <div className="rsc-checks">{toggles.map((t) => (
            <label key={t.key}><input type="checkbox" checked={s.rules[t.key]} disabled={!shared} onChange={(e) => set({ [t.key]: e.target.checked })} /> {t.label}</label>
          ))}</div>
        </div>

        <div className={"rsc-line" + (reduced ? "" : " moves")}>
          {IDS.map((id) => (
            <div key={id} className="rsc-row"><span>{WIDGETS[id].name}</span>
              <div>{blocks(run.shows[id], run.truth).map((b) => <i key={b.from} className={b.state} style={{ left: pct(b.from), width: pct(b.to - b.from) }} />)}<b style={{ left: pct(s.at) }} /></div></div>
          ))}
          <div className="rsc-row"><span>Requests</span>
            <div className="rsc-req">{run.requests.map((r, i) => <i key={i} className="req" title={`${r.at} s: ${r.why}`} style={{ left: pct(r.at) }} />)}<b style={{ left: pct(s.at) }} /></div></div>
          <div className="rsc-row rsc-marks"><span>Events</span>
            <div><em style={{ left: pct(OWN_EDIT) }}>packed</em><em style={{ left: pct(s.sentAt) }}>sent</em></div></div>
          <label className="rsc-row"><span>Look at {s.at} s</span><input type="range" min={0} max={LENGTH - 1} value={s.at} onChange={(e) => dispatch({ type: "look", at: Number(e.target.value) })} /></label>
          <label className="rsc-row"><span>Sent at {s.sentAt} s</span><input type="range" min={35} max={115} step={5} value={s.sentAt} onChange={(e) => dispatch({ type: "sent", value: Number(e.target.value) })} /></label>
          <p className="rsc-key"><i className="right" /> right <i className="wrong" /> out of date <i className="off" /> closed. Back in the window at {FOCUS.join(" s and ")} s.</p>
        </div>

        <div className="rsc-screens" aria-live="polite">
          {IDS.map((id) => { const v = say(id); return <div key={id} className={"pg-card" + (v?.bad ? " rsc-bad" : "")}><span className="label">{WIDGETS[id].name}</span><p>{v ? <>Order 4821: <b>{v.text}</b></> : "closed"}</p></div>; })}
          <div className="pg-card"><span className="label">On the server</span><p>Order 4821: <b>{STATUS[truth]}</b></p></div>
        </div>

        <dl className="pg-stats">
          <div><dt>Requests</dt><dd>{run.requests.length}</dd></div>
          <div className={run.wrong > 60 ? "bad" : ""}><dt>Wrong seconds, all widgets</dt><dd>{run.wrong}</dd></div>
          <div className={run.disagree ? "bad" : ""}><dt>Widgets disagree</dt><dd>{run.disagree} s</dd></div>
          <div><dt>Rules tried</dt><dd>{s.tried}</dd></div>
        </dl>
      </>}

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{!s.played ? "Make your guess and run the two minutes." : `Your rules cost ${run.requests.length} ${run.requests.length === 1 ? "request" : "requests"} and left ${run.wrong} seconds of wrong status on the screen. Three separate copies cost 4 requests and ${simulate({ ...s.rules, store: "copies" }, s.sentAt).wrong} wrong seconds.`}</p>
        <p className="pg-takeaway">{!shared ? "Three copies of one order, and no rule that connects them. You already have a cache. It has no name and no rules."
          : s.rules.poll ? "Asking again and again shortens the wrong time and never removes it. The number of requests grows with every open window."
            : !s.rules.invalidate ? "You know when your own change makes the copy wrong. Say so, and no waiting time is needed for it."
              : s.rules.focus ? "Key, age and invalidation. What stays wrong is what others change while you look. Only asking again or a message from the server shortens that."
                : "Your own change is visible at once. A change from somebody else needs a moment at which you look again."}</p>
      </div>

      <div className="rsc-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "TanStack Query: Important Defaults", href: "https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults" },
        { title: "RFC 5861", href: "https://datatracker.ietf.org/doc/html/rfc5861" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rsc-rules { display: grid; gap: 10px; }
.rsc-rules > div { display: grid; gap: 4px; justify-items: start; }
.rsc-checks label { font-size: .92rem; display: flex; gap: 7px; align-items: baseline; }
.rsc-checks input { accent-color: var(--accent); }
.rsc-line { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 7px; }
.rsc-row { display: grid; grid-template-columns: 7.2em minmax(0, 1fr); gap: 8px; align-items: center; font-size: .82rem; }
.rsc-row > div { position: relative; height: 18px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.rsc-row > div > i { position: absolute; top: 0; bottom: 0; }
.rsc-line.moves .rsc-row > div > i { transition: left .25s, width .25s; }
.rsc-line i.right { background: var(--accent); }
.rsc-line i.wrong { background: var(--pain); }
.rsc-line i.off { background: transparent; }
.rsc-row > div > i.req { width: 3px; background: var(--ink); }
.rsc-row > div > b { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--ink-2); }
.rsc-marks > div { border: 0; background: none; }
.rsc-marks em { position: absolute; font-style: normal; font-size: .74rem; color: var(--ink-2); border-left: 2px solid var(--ink-2); padding-left: 3px; white-space: nowrap; }
.rsc-row input { width: 100%; min-width: 0; accent-color: var(--accent); }
.rsc-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
.rsc-key i { display: inline-block; width: 12px; height: 10px; border: 1px solid var(--line); margin: 0 2px 0 6px; }
.rsc-screens { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.rsc-screens p { margin: 0; font-size: .9rem; }
.rsc-bad { border-color: var(--pain); }
.rsc-bad b { color: var(--pain); }
.rsc-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rsc-todo li.done { color: var(--good); }
@media (max-width: 640px) { .rsc-screens { grid-template-columns: 1fr 1fr; } .rsc-row { grid-template-columns: 5.6em minmax(0, 1fr); } }
`;
