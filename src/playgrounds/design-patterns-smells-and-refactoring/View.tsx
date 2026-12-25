"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { HABITS, SMELLS, TICKETS, done, init, places, score, step, verdict } from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
type Guess = "ugly" | "dates" | "all";

export default function SmellsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const r = score(st), over = done(st);
  const look = TICKETS.find((t) => t.id === st.looking);
  const last = st.shipped.find((x) => x.ticket === st.looking);

  return (
    <PgFrame title="Four tickets, five smells" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="You have an hour before the four tickets below. Which of the five pieces of code do you clean up first?"
        options={[{ value: "ugly", label: "tax.go, nobody can read it" }, { value: "dates", label: "The due date rule" }, { value: "all", label: "A bit of each" }]}
        value={guess}
        onChange={setGuess}
        revealed={over}
        answer="dates"
        explain={<>Two of the four tickets go through the due date, and one of its three copies is written in another way. None of them goes near tax.go. It is hard to read, it is correct, and it costs nothing while nobody has to change it.</>}
      />

      <p className="pg-rule"><b>Choose a ticket to see which code it goes through.</b> Clean up what you like before you ship it. Tests run after every refactoring step.</p>

      <ol className="sm-tickets">
        {TICKETS.map((t) => {
          const s = st.shipped.find((x) => x.ticket === t.id);
          return (
            <li key={t.id} className={st.looking === t.id ? "on" : ""}>
              <button className="sm-ask" aria-pressed={st.looking === t.id} onClick={() => dispatch({ type: "look", ticket: t.id })}>{t.ask}</button>
              {s ? <span className={"sm-done" + (s.slip ? " bad" : "")}>{n(s.places, "place")}{s.slip ? ", 1 missed" : ""}</span>
                : <PgButton onClick={() => dispatch({ type: "ship", ticket: t.id })}>Ship it</PgButton>}
            </li>
          );
        })}
      </ol>

      <div className="sm-cards">
        {SMELLS.map((s) => {
          const hit = places(st, st.looking, s.id), clean = st.cleaned.includes(s.id);
          return (
            <div key={s.id} className={"sm-card" + (hit ? " hit" : "") + (clean ? " clean" : "")}>
              <div className="sm-name"><b>{s.name}</b><span>{hit ? n(hit, "place") : look ? "not touched" : ""}</span></div>
              <code className="sm-file">{s.file}</code>
              {clean
                ? <ol className="sm-steps">{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>
                : <pre>{s.code.join("\n")}</pre>}
              {clean ? <span className="sm-ok">{s.steps.length} steps, tests green after each</span>
                : <PgButton disabled={over} onClick={() => dispatch({ type: "clean", smell: s.id })}>Clean it up, {s.steps.length} steps</PgButton>}
            </div>
          );
        })}
      </div>

      <p className="sm-why" aria-live="polite">
        {last?.slip ? <><b>Shipped, with a mistake.</b> {last.slip}</>
          : last ? <><b>Shipped in {n(last.places, "place")}.</b> {last.clean ? "The cleanup had made room for it." : "No harm done, and every one of those places had to be found and checked."}</>
            : look ? <><b>{look.ask}.</b> It goes through one of the five. The other four can be as they are.</>
              : "No ticket chosen yet."}
      </p>

      <dl className="pg-stats">
        <div><dt>Tickets shipped</dt><dd>{st.shipped.length} of 4</dd></div>
        <div><dt>Refactoring steps</dt><dd>{r.steps}</dd></div>
        <div><dt>Places edited for tickets</dt><dd>{r.places}</dd></div>
        <div className={r.slips ? "bad" : ""}><dt>Places missed</dt><dd>{r.slips}</dd></div>
      </dl>

      {over && (
        <div className="pg-result">
          <p><b>You took {n(r.steps, "refactoring step")}, then edited {n(r.places, "place")} for the tickets{r.slips ? ` and missed ${r.slips}` : " and missed none"}.</b></p>
          <table className="sm-habits">
            <thead><tr><th>Habit</th><th>Steps</th><th>Places</th><th>Missed</th></tr></thead>
            <tbody>{HABITS.map((h) => <tr key={h.name}><th>{h.name}</th><td>{h.score.steps}</td><td>{h.score.places}</td><td>{h.score.slips}</td></tr>)}</tbody>
          </table>
          <p className="pg-takeaway">{verdict(st)} Name the change first. The smell in its way is the one to clean.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Martin Fowler, An example of preparatory refactoring", href: "https://martinfowler.com/articles/preparatory-refactoring-example.html" },
        { title: "Refactoring.Guru on shotgun surgery and divergent change", href: "https://refactoring.guru/smells/divergent-change" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sm-tickets { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.sm-tickets li { display: flex; justify-content: space-between; align-items: center; gap: 8px; border: 1px solid var(--line); background: var(--bg); padding: 4px 6px 4px 4px; }
.sm-tickets li.on { border-color: var(--accent); }
.sm-ask { border: 0; background: transparent; color: inherit; text-align: left; padding: 4px 6px; font-size: .92rem; flex: 1; min-width: 0; }
.sm-done { font-family: var(--f-code); font-size: .74rem; color: var(--good); text-align: right; }
.sm-done.bad { color: var(--pain); }
.sm-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 8px; }
.sm-card { border: 1px solid var(--line); border-top: 3px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 5px; align-content: start; justify-items: start; min-width: 0; transition: border-color .2s; }
.sm-card.hit { border-color: var(--pain); background: var(--pain-bg); }
.sm-card.hit.clean { border-color: var(--accent); background: var(--bg); }
.sm-name { display: flex; justify-content: space-between; gap: 8px; width: 100%; font-size: .94rem; }
.sm-name span { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); white-space: nowrap; }
.sm-file { font-size: .68rem; color: var(--ink-2); overflow-wrap: anywhere; }
.sm-card pre { margin: 0; width: 100%; font-size: .7rem; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
.sm-steps { margin: 0; padding-left: 1.3em; font-size: .84rem; line-height: 1.45; }
.sm-ok { font-family: var(--f-code); font-size: .7rem; color: var(--good); }
.sm-why { margin: 0; font-size: .95rem; }
.sm-habits { border-collapse: collapse; font-size: .88rem; }
.sm-habits th, .sm-habits td { border: 1px solid var(--line); padding: 3px 9px; text-align: right; font-variant-numeric: tabular-nums; }
.sm-habits th:first-child { text-align: left; font-weight: 400; }
@media (prefers-reduced-motion: reduce) { .sm-card { transition: none; } }
`;
