"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, ITEMS, MODE, PREDICT_ANSWER, count, init, revealed, settled, shown, step, wrong, type Mode, type Predict } from "./model";

export default function OptimisticPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const list = shown(s), bad = settled(s) ? wrong(s) : [];
  const name = (id: string) => ITEMS.find((i) => i.id === id)!.name;

  return (
    <PgFrame title="You are the server" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A packing list in a warehouse with a slow connection. Each tick is sent to the server. Here you are the server: every save waits until you answer it.</p>
        <p className="pg-rule"><b>Tick all three items. Say yes to the first, no to the second, yes to the third.</b></p>
      </div>

      <PgPredict<Predict>
        question="All three ticks are on the screen. The second save is refused, the other two are saved. If a refusal puts the old list back, how many ticks are left?"
        options={[{ value: "two", label: "2" }, { value: "one", label: "1" }, { value: "none", label: "0" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>The old list was copied before the second tick, so the third tick is not in it. The server has the cable, and the screen has lost it.</>}
      />

      <div className="rou-mode"><span className="label">When the server says no</span>
        <PgChoice<Mode> label="When the server says no" value={s.mode} onChange={(value) => dispatch({ type: "mode", value })}
          options={(["wait", "restore", "drop"] as Mode[]).map((m) => ({ value: m, label: MODE[m] }))} /></div>

      <div className="rou-cols">
        <div className="pg-side">
          <span className="label">The screen</span>
          <ul className="rou-list">{ITEMS.map((i) => {
            const waits = s.pending.some((c) => c.id === i.id);
            return <li key={i.id} className={bad.includes(i.id) ? "bad" : ""}><label><input type="checkbox" checked={list[i.id]} onChange={() => dispatch({ type: "tick", id: i.id })} /> {i.name}</label>{waits && <span>saving</span>}</li>;
          })}</ul>
          <p className="rou-say" aria-live="polite">{s.pending.length ? `${s.pending.length} not answered yet.` : bad.length ? `Different from the server: ${bad.map(name).join(", ")}.` : s.answered ? "The same as on the server." : "Tick an item."}</p>
        </div>
        <div className="pg-side">
          <span className="label">You are the server</span>
          {s.pending.length === 0 && <p className="rou-say">{s.answered ? "Everything is answered." : "Nothing to answer yet."}</p>}
          <ul className="rou-pending">{s.pending.map((c) => (
            <li key={c.n}><span>{c.n}. {name(c.id)}: {c.packed ? "packed" : "not packed"}</span>
              <span className="pg-actions"><PgButton onClick={() => dispatch({ type: "answer", n: c.n, ok: true })}>Yes, saved</PgButton><PgButton onClick={() => dispatch({ type: "answer", n: c.n, ok: false })}>No</PgButton></span></li>
          ))}</ul>
          <p className="rou-have">The server has: <b>{ITEMS.filter((i) => s.server[i.id]).map((i) => i.name).join(", ") || "nothing packed"}</b></p>
          {bad.length > 0 && <PgButton onClick={() => dispatch({ type: "reload" })}>Load the list again</PgButton>}
        </div>
        <div className="pg-side">
          <span className="label">What the program keeps</span>
          <p>{s.mode === "restore" ? "One list. With each save, a copy of the list from before the tick:" : "The confirmed list:"}</p>
          {s.mode !== "restore" && <p className="rou-chips">{ITEMS.map((i) => <code key={i.id} className={s.list[i.id] ? "on" : ""}>{s.list[i.id] ? "✓" : "○"} {i.name}</code>)}</p>}
          {s.mode === "drop" && <p>and the changes that are on their way:</p>}
          {s.mode !== "wait" && (s.pending.length === 0 ? <p className="rou-say">none at the moment</p> : s.pending.map((c) => (
            <p key={c.n} className="rou-chips"><b>{c.n}.</b>{s.mode === "restore"
              ? ITEMS.map((i) => <code key={i.id} className={c.before[i.id] ? "on" : ""}>{c.before[i.id] ? "✓" : "○"} {i.name}</code>)
              : <code className="on">{name(c.id)} {c.packed ? "✓" : "○"}</code>}</p>
          )))}
        </div>
      </div>

      <ol className="rou-log" aria-live="polite">{s.log.map((l) => <li key={l.id} className={l.bad ? "bad" : ""}>{l.text}</li>)}</ol>

      <dl className="pg-stats">
        <div><dt>Ticks on the screen</dt><dd>{count(list)}</dd></div>
        <div><dt>Ticks on the server</dt><dd>{count(s.server)}</dd></div>
        <div><dt>Refused</dt><dd>{s.refused}</dd></div>
        <div className={bad.length ? "bad" : ""}><dt>Wrong at the end</dt><dd>{settled(s) ? bad.length : "not yet"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{s.clicks === 0 ? "No tick yet." : `You clicked ${s.clicks} ${s.clicks === 1 ? "time" : "times"} and refused ${s.refused}. The screen shows ${count(list)} of 3 packed, and the server has ${count(s.server)}.`}</p>
        <p className="pg-takeaway">{s.mode === "wait" ? "Always right, and every tick makes the user wait for the network."
          : s.mode === "restore" ? (bad.length ? "The copy knew nothing about later ticks. It took them back together with the failed one." : "This works as long as only one change is on its way. Try three.")
            : s.refused ? "Only the refused change is gone. The others are still laid over the confirmed list, or have become part of it."
              : "Two things are kept apart: what the server has confirmed, and what you hope for."}</p>
      </div>

      <div className="rou-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "useOptimistic", href: "https://react.dev/reference/react/useOptimistic" },
        { title: "TanStack Query: Optimistic Updates", href: "https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rou-mode { display: grid; gap: 4px; justify-items: start; }
.rou-cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.rou-cols p { margin: 0; font-size: .92rem; }
.rou-list, .rou-pending, .rou-log, .rou-todo ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.rou-list li { display: flex; justify-content: space-between; gap: 8px; border: 1px solid var(--line); padding: 6px 8px; }
.rou-list li.bad { border-color: var(--pain); background: var(--pain-bg); }
.rou-list label { display: flex; gap: 7px; align-items: baseline; }
.rou-list input { accent-color: var(--accent); }
.rou-list span { font-size: .78rem; color: var(--ink-2); }
.rou-say { color: var(--ink-2); min-height: 1.5em; }
.rou-pending li { display: grid; gap: 4px; border-bottom: 1px solid var(--line); padding-bottom: 6px; font-size: .92rem; }
.rou-have { border-top: 1px solid var(--line); padding-top: 6px; }
.rou-chips { display: flex; flex-wrap: wrap; gap: 4px; align-items: baseline; }
.rou-chips code { font-size: .72rem; color: var(--ink-2); }
.rou-chips code.on { color: var(--good); }
.rou-log { gap: 2px; font-size: .86rem; color: var(--ink-2); min-height: 6em; align-content: start; }
.rou-log li.bad { color: var(--pain); }
.rou-todo ul { margin-top: 4px; gap: 3px; font-size: .95rem; }
.rou-todo li.done { color: var(--good); }
@media (max-width: 720px) { .rou-cols { grid-template-columns: minmax(0, 1fr); } }
`;
