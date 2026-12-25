"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DAYS, EVERY, PEOPLE, REPAIR, REPLY_NAME, board, init, lostMinutes, mergedOn, step, stopped, type Reply } from "./model";

type Guess = "none" | "some" | "all";
const NAME: Record<number, string> = { 1: "every day", 2: "every 2 days", 5: "once a week", 10: "every 2 weeks" };
const time = (m: number) => (m < 60 ? `${m} min` : `${(m / 60).toFixed(1)} h`);

export default function IntegratingDailyPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const b = board(s), done = s.day === DAYS, runs = Object.entries(s.runs).map(([k, v]) => [Number(k), v] as const);
  const best = runs[0], worst = runs[runs.length - 1];
  const mark = (p: number, d: number) => {
    const hit = [...b.found, ...(s.reveal ? b.hidden : [])].find((f) => (f.a === p && f.dayA === d) || (f.b === p && f.dayB === d));
    return hit ? (b.found.includes(hit) ? "found" : "hidden") : "";
  };
  return (
    <PgFrame title="Six people, ten days" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<><PgButton disabled={done} onClick={() => dispatch({ type: "day" })}>Next day</PgButton><PgButton primary disabled={done} onClick={() => dispatch({ type: "all" })}>Run ten days</PgButton></>}>
      <PgPredict<Guess>
        question="Six people work on their own branches for two weeks. Every build of every branch is green. Five pairs of their changes do not work together. How many of these do the 60 green builds show?"
        options={[{ value: "none", label: "None" }, { value: "some", label: "Two or three" }, { value: "all", label: "All five" }]}
        value={guess} onChange={setGuess} revealed={10 in s.runs} answer="none"
        explain="Each build has one branch in it. The clash needs two. It shows up on the day when both halves are on the main line."
      />
      <div className="did-pick"><span className="label">Everybody merges to the main line</span>
        <PgChoice label="How often people merge" value={String(s.every)} options={EVERY.map((e) => ({ value: String(e), label: NAME[e] }))} onChange={(v) => dispatch({ type: "every", value: Number(v) })} /></div>
      <div className="pg-card">
        <span className="label">Day {s.day} of {DAYS}</span>
        <div className="did-grid" role="img" aria-label={`${b.builds} green builds, ${b.found.length} clashes found`}>
          {PEOPLE.map((name, p) => (
            <div key={name} className="did-row"><span>{name}</span>
              {Array.from({ length: DAYS }, (_, d) => {
                const past = d < s.day, m = past ? mark(p, d) : "";
                return <i key={d} className={(past ? (mergedOn(d, s.every) < s.day ? "main" : "branch") : "") + (m ? ` ${m}` : "")}>{m ? "!" : ""}</i>;
              })}
            </div>
          ))}
        </div>
        <p className="did-key"><i className="main" /> on the main line <i className="branch" /> only on a branch <i className="main found">!</i> clash found</p>
        <dl className="pg-stats">
          <div><dt>Branch builds</dt><dd>{b.builds} green</dd></div>
          <div className={b.found.length ? "bad" : ""}><dt>Clashes found</dt><dd>{b.found.length}</dd></div>
          <div><dt>Hidden now</dt><dd>{s.reveal ? b.hidden.length : "no build knows"}</dd></div>
          <div><dt>Repair so far</dt><dd>{b.found.reduce((a, f) => a + f.hours, 0)} h</dd></div>
        </dl>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "reveal" })}>{s.reveal ? "Hide what nobody can see" : "Show what nobody can see"}</PgButton></div>
        {(b.found.length > 0 || (s.reveal && b.hidden.length > 0)) && (
          <ul className="did-list" aria-live="polite">
            {b.found.map((f) => <li key={f.what} className="found">Day {f.found + 1}: {f.what}. {f.hidden === 0 ? "Found the same day" : `Hidden for ${f.hidden} ${f.hidden === 1 ? "day" : "days"}`}, {f.hours} h to repair.</li>)}
            {s.reveal && b.hidden.map((f) => <li key={f.what}>Hidden: {f.what}.</li>)}
          </ul>
        )}
      </div>
      <div className="pg-card">
        <span className="label">Then the main line turns red at two in the afternoon</span>
        <p className="pg-note">Five others will need it before the day ends at six. What do you do?</p>
        <PgChoice<Reply | "-"> label="What to do with a red main line" value={s.reply ?? "-"} options={(Object.keys(REPAIR) as Reply[]).map((r) => ({ value: r, label: REPLY_NAME[r] }))} onChange={(v) => v !== "-" && dispatch({ type: "reply", value: v })} />
        {s.reply && <p className="pg-note" aria-live="polite">{s.reply === "wait" ? "Green again tomorrow morning." : `Green again after ${REPAIR[s.reply]} minutes.`} {stopped(s.reply)} of 5 people run into it and lose <b>{time(lostMinutes(s.reply))}</b> together. {s.reply === "revert" ? "The author repairs the change in peace and merges it again." : s.reply === "fix" ? "The repair may take an hour and a half, and everybody waits for it." : "The next change that breaks something will not be noticed, because the line is red already."}</p>}
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your two weeks</span>
        {runs.length > 1 ? <p>The same five clashes cost <b>{worst[1]} hours</b> when people merged {NAME[worst[0]]}, and <b>{best[1]} hours</b> when they merged {NAME[best[0]]}.</p> : done ? <p>Five clashes, <b>{runs[0][1]} hours</b> of repair. Try another rhythm.</p> : null}
        <p className="pg-takeaway">{done || runs.length ? "A green branch says that your work fits an old main line. Only the main line can say whether it fits everybody else's." : "Run ten days with branches of two weeks, then with a merge every day."}</p>
      </div>
      <PgSources links={[
        { title: "Continuous Integration by Martin Fowler", href: "https://martinfowler.com/articles/continuousIntegration.html" },
        { title: "DORA on continuous integration", href: "https://dora.dev/capabilities/continuous-integration/" },
      ]} />
      <style>{`
        .did-pick { display: grid; gap: 4px; justify-items: start; }
        .did-grid { display: grid; gap: 3px; }
        .did-row { display: grid; grid-template-columns: 2.6em repeat(10, minmax(0, 1fr)); gap: 3px; align-items: center; font-family: var(--f-code); font-size: .74rem; }
        .did-row i, .did-key i { height: 22px; border: 1px solid var(--line); font-style: normal; text-align: center; line-height: 20px; font-weight: 700; }
        .did-row i.branch, .did-key i.branch { border: 1px dashed var(--accent); }
        .did-row i.main, .did-key i.main { background: var(--good-bg); border-color: var(--good); }
        .did-row i.found, .did-key i.found { background: var(--pain-bg); border: 1px solid var(--pain); color: var(--pain); }
        .did-row i.hidden { border: 2px dotted var(--pain); color: var(--pain); line-height: 18px; }
        .did-key { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0; font-size: .82rem; color: var(--ink-2); }
        .did-key i { width: 22px; }
        .did-list { margin: 0; padding: 0 !important; list-style: none; display: grid; gap: 5px; font-size: .88rem; }
        .did-list li { margin: 0; padding: 4px 8px; border-left: 3px dotted var(--pain); }
        .did-list li.found { border-left-style: solid; background: var(--pain-bg); }
      `}</style>
    </PgFrame>
  );
}
