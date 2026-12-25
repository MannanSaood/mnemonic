"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SCRIPTS, init, step, wrong, type Cut, type Outcome, type Restart, type Script, type State } from "./model";

type Guess = "works" | "fails" | "lies";
const NAMES: Record<Script, { title: string; rule: string }> = {
  steps: { title: "Runs its steps", rule: "Does every step, every time." },
  skip: { title: "Skips what is there", rule: "Asks of each thing: does it exist?" },
  compare: { title: "Compares", rule: "Asks of each thing: is it as wanted?" },
};
const REPORT: Record<Outcome, string> = { green: "success", failed: "failed", cut: "cut off" };

function takeaway(s: State): string {
  const { skip, compare } = s.sides;
  if (compare.lied > 0 && s.restart === "changed" && wrong(compare.host, s.wanted).length) return "The comparing script was caught by its last step. It restarts only if this run changed a file, and the change was made by the run that was cut. That is a question about history. Let it ask what the service runs with.";
  if (skip.lied > 0) return "Existing is not the same as right. A check for existence turns a loud failure into a quiet one. Compare with the result you want, and any run can be repeated.";
  if (s.sides.steps.last?.outcome === "failed") return "The first script cannot run twice. That is annoying, and at least you can see it.";
  return "Nothing is broken yet, so the three look the same. Cut a run off, or change the setting, and run again.";
}

export default function RerunPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const cutNow = s.runs === 0 && s.cut === "download";
  const goals: [string, boolean][] = [
    ["Get a run that says success and leaves half a program", s.found.lie],
    ["Change the setting and get it into a running service", s.found.follow],
    ["Trick the comparing script: success, and the service still has the old setting", s.found.stale],
    ["Repair that host with one more run, by changing only the script", s.found.healed],
  ];
  const { skip, compare } = s.sides;
  return (
    <PgFrame title="Run it again" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary onClick={() => dispatch({ type: "run" })}>{cutNow ? "First run, cut in the download" : s.cut === "none" ? "Run the setup" : "Run, and cut it off"}</PgButton>}>
      <PgPredict<Guess>
        question="The first run is cut off in the middle of the download. The pipeline runs the setup again, with a script that skips whatever is already there. What do you get?"
        options={[
          { value: "works", label: "A working host" },
          { value: "fails", label: "A second failure" },
          { value: "lies", label: "Success, and a broken host" },
        ]}
        value={guess} onChange={setGuess} revealed={s.predicted} answer="lies"
        explain={<>Half a program is there, so the script skips the download. It starts the service, reports success, and every later run does the same.</>}
      />
      <div className="pg-card">
        <div className="kdecl-row"><span className="label">Wanted timeout</span>
          <PgChoice label="Wanted timeout" value={String(s.wanted)} onChange={(v) => dispatch({ type: "want", timeout: Number(v) })} options={[{ value: "30", label: "30 s" }, { value: "60", label: "60 s" }]} /></div>
        <div className="kdecl-row"><span className="label">The next run</span>
          <PgChoice<Cut> label="The next run" value={s.cut} onChange={(cut) => dispatch({ type: "cut", cut })} options={[
            { value: "none", label: "runs to the end" }, { value: "download", label: "is cut in the download" }, { value: "settings", label: "is cut before the service step" }]} /></div>
        <div className="kdecl-row"><span className="label">By hand</span>
          <PgButton disabled={skip.host.file === null && compare.host.file === null} onClick={() => dispatch({ type: "hand", timeout: 5 })}>Edit the settings file to 5 s</PgButton></div>
      </div>
      <div className="kdecl-sides" aria-live="polite">
        {SCRIPTS.map((k) => {
          const { host: h, last, green, lied } = s.sides[k], faults = wrong(h, s.wanted);
          const parts: [string, string, boolean][] = [
            ["User", h.user ? "payout" : "missing", h.user],
            ["Program", { none: "missing", half: "half a file", whole: "complete" }[h.app], h.app === "whole"],
            ["Settings file", h.file === null ? "missing" : `timeout ${h.file} s`, h.file === s.wanted],
            ["Service", !h.service ? "not running" : h.service.app === "half" ? "crashes at start" : `runs with ${h.service.timeout} s`, !!h.service && h.service.app === "whole" && h.service.timeout === s.wanted],
          ];
          return (
            <section key={k} className="pg-side" aria-label={NAMES[k].title}>
              <header><h4>{NAMES[k].title}</h4></header>
              <p className="pg-note">{NAMES[k].rule}</p>
              {k === "compare" && (
                <div className="kdecl-restart"><span className="label">It restarts the service if</span>
                  <PgChoice<Restart> label="It restarts the service if" value={s.restart} onChange={(restart) => dispatch({ type: "restart", restart })}
                    options={[{ value: "changed", label: "this run changed a file" }, { value: "running", label: "it runs old files" }]} /></div>
              )}
              <dl className="kdecl-host">{parts.map(([name, value, ok]) => <div key={name} className={ok ? "ok" : "bad"}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
              {last ? (
                <div className={"kdecl-run " + (last.outcome === "green" ? (faults.length ? "lie" : "ok") : "bad")}>
                  <b>Last run: {REPORT[last.outcome]}{last.outcome === "green" && faults.length ? ", but the host is wrong" : ""}</b>
                  {last.notes.map((n) => <code key={n}>{n}</code>)}
                  <small>{green} {green === 1 ? "success" : "successes"} so far, {lied} of them on a wrong host</small>
                </div>
              ) : <p className="pg-empty">An empty host. No run yet.</p>}
            </section>
          );
        })}
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your runs, in numbers</span>
        <p>{s.runs === 0 ? "Press the button at the top to start the first run on all three hosts." : <>You ran the setup <b>{s.runs}</b> {s.runs === 1 ? "time" : "times"}. Skipping reported success on a wrong host <b>{skip.lied}</b> {skip.lied === 1 ? "time" : "times"}, comparing <b>{compare.lied}</b>.</>}</p>
        {s.runs > 0 && <p className="pg-takeaway">{takeaway(s)}</p>}
      </div>
      <div className="pg-req"><span className="label">Challenges</span>
        <ul className="kdecl-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "Fatih Arslan's idempotent Bash idioms", href: "https://arslan.io/2019/07/03/how-to-write-idempotent-bash-scripts/" },
        { title: "the Ansible docs on handlers and failure", href: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_error_handling.html" },
      ]} />
      <style>{`
        .kdecl-row { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
        .kdecl-row > .label { min-width: 9em; }
        .kdecl-sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 12px; }
        .kdecl-restart { display: grid; gap: 4px; justify-items: start; }
        .kdecl-host { margin: 0; display: grid; gap: 4px; }
        .kdecl-host div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px; padding: 4px 8px; border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); font-size: .88rem; }
        .kdecl-host div.bad { border-left-color: var(--pain); }
        .kdecl-host dt { color: var(--ink-2); }
        .kdecl-host dd { margin: 0; font-weight: 600; }
        .kdecl-host div.bad dd { color: var(--pain); }
        .kdecl-run { display: grid; gap: 4px; padding: 6px 8px; border: 1px solid var(--line); font-size: .88rem; }
        .kdecl-run.ok b { color: var(--good); }
        .kdecl-run.bad b, .kdecl-run.lie b { color: var(--pain); }
        .kdecl-run.lie { background: var(--pain-bg); border-color: var(--pain); }
        .kdecl-run code { font-size: .7rem; overflow-wrap: anywhere; }
        .kdecl-run small { color: var(--ink-2); }
        .kdecl-goals { list-style: none; padding-left: 0 !important; }
        .kdecl-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
