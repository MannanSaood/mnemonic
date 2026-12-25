"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { init, step, type Run, type Setup, type Way } from "./model";

type Guess = "all" | "tests" | "none";
const WAYS: { value: Way; label: string }[] = [{ value: "rebuild", label: "Build again" }, { value: "promote", label: "Take the same file" }];

function takeaway(r: Run): string {
  if (!r.faults.length) return "One file, seen by every check, with settings that were read and tested before the first payment. There is nothing in production that nobody has looked at.";
  if (r.setup.settings === "inside" && r.setup.production === "promote") return "Promoting was right, and the settings stopped you. As long as they are inside the file, each environment needs its own. Move them out first.";
  if (r.proof.length === 0) return "The file in production is new. Everything you tested was a relative of it.";
  if (r.setup.settings === "outside" && !r.setup.check) return "The file is proven, and the settings are not. They are the one thing that differs in production, so check them when the program starts.";
  return "A check counts only for the file it ran on. Build once, and all of them count.";
}

export default function BuildOncePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const r = s.run, set = (value: Partial<Setup>) => dispatch({ type: "set", value });
  const goals: [string, boolean][] = [
    ["Put a file into production that no check has seen", s.seen.unproven],
    ["Send customers' payments to the practice account", s.seen.wrongSettings],
    ["Reach production with no fault at all", s.seen.clean],
  ];
  return (
    <PgFrame title="From test to production" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary onClick={() => dispatch({ type: "run" })}>Ship it</PgButton>}>
      <PgPredict<Guess>
        question="1,200 tests pass, then a load test in staging passes. For production the pipeline builds the same commit once more. How many of these checks have looked at the file that now serves customers?"
        options={[{ value: "all", label: "All of them" }, { value: "tests", label: "The 1,200 tests" }, { value: "none", label: "None" }]}
        value={guess} onChange={setGuess} revealed={s.seen.unproven} answer="none"
        explain="They looked at other files from the same commit. The one in production was made afterwards."
      />
      <div className="dbo-set">
        <div><span className="label">Settings</span><PgChoice<Setup["settings"]> label="Where the settings are" value={s.setup.settings} options={[{ value: "inside", label: "Inside the file" }, { value: "outside", label: "Given at start" }]} onChange={(settings) => set({ settings })} /></div>
        <div><span className="label">For staging</span><PgChoice<Way> label="For staging" value={s.setup.staging} options={WAYS} onChange={(staging) => set({ staging })} /></div>
        <div><span className="label">For production</span><PgChoice<Way> label="For production" value={s.setup.production} options={WAYS} onChange={(production) => set({ production })} /></div>
        <div><span className="label">Check settings at start</span><PgChoice label="Check settings at start" value={s.setup.check ? "yes" : "no"} options={[{ value: "no", label: "No" }, { value: "yes", label: "Yes" }]} disabledOptions={s.setup.settings === "inside" ? ["yes"] : []} onChange={(v) => set({ check: v === "yes" })} />
          {s.setup.settings === "inside" && s.setup.check && <small>Has no effect while the settings are inside.</small>}</div>
      </div>
      {r ? (
        <div className="dbo-road" aria-live="polite">
          {r.stops.map((x, i) => (
            <section key={x.env} className={"dbo-stop" + (i > 0 && x.file !== r.stops[i - 1].file ? " new" : "")} aria-label={x.env}>
              <span className="label">{x.env}</span>
              <code>{x.file}</code>
              <span className="dbo-how">{x.how}</span>
              <small>Settings: {x.settings}</small>
              <small>{x.checks.length ? `Checked here: ${x.checks.join(", ")}` : `Checks that saw ${x.file}: ${r.proof.length ? r.proof.join(", ") : "none"}`}</small>
            </section>
          ))}
        </div>
      ) : <p className="pg-empty">Press Ship it to send one commit through all three environments.</p>}
      {r && (r.faults.length > 0 || r.blocked) && (
        <div className="pg-card" aria-live="polite"><span className="label">What happens in production</span>
          <ul className="dbo-faults">
            {r.blocked && <li className="held">{r.blocked}</li>}
            {r.faults.map((f) => <li key={f}>{f}</li>)}
          </ul></div>
      )}
      <div className="pg-result" aria-live="polite">
        <span className="label">Your release</span>
        {r && <p><b>{r.builds}</b> {r.builds === 1 ? "build" : "builds"}, <b>{r.proof.length} of 2</b> checks for the file in production, <b>{r.faults.length}</b> {r.faults.length === 1 ? "fault" : "faults"} that reached customers.</p>}
        <p className="pg-takeaway">{r ? takeaway(r) : "A green check belongs to one file."}</p>
      </div>
      <div className="pg-req"><span className="label">Challenges</span><ul className="dbo-goals">{goals.map(([t, ok]) => <li key={t} className={ok ? "ok" : ""}>{ok ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "Build, release, run in The Twelve-Factor App", href: "https://12factor.net/build-release-run" },
        { title: "Continuous Delivery by Martin Fowler", href: "https://martinfowler.com/bliki/ContinuousDelivery.html" },
      ]} />
      <style>{`
        .dbo-set { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); }
        .dbo-set > div { display: grid; gap: 4px; justify-items: start; }
        .dbo-road { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); }
        .dbo-stop { border: 1px solid var(--line); border-top: 4px solid var(--good); background: var(--bg); padding: 10px 12px; display: grid; gap: 4px; align-content: start; min-width: 0; }
        .dbo-stop.new { border-top-color: var(--pain); }
        .dbo-stop code { font-size: 1.15rem; justify-self: start; }
        .dbo-how { color: var(--good); font-size: .88rem; }
        .dbo-stop.new .dbo-how { color: var(--pain); }
        .dbo-stop small { color: var(--ink-2); }
        .dbo-faults { margin: 0; padding: 0 !important; list-style: none; display: grid; gap: 6px; font-size: .92rem; }
        .dbo-faults li { margin: 0; padding: 5px 9px; border-left: 3px solid var(--pain); background: var(--pain-bg); }
        .dbo-faults li.held { border-left-color: var(--good); background: var(--good-bg); }
        .dbo-goals { list-style: none; padding-left: 0 !important; }
        .dbo-goals li.ok { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
