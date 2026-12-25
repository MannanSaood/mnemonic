"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LOAD, TIMEOUT, boot, init, step, type Fault, type Guess, type Kind, type Need, type Result, type Retry, type Setup } from "./model";

const WHY: Record<Result["why"], (r: Result, s: Setup) => string> = {
  up: (r, s) => s.kind === "notify" && s.after && r.tries.length === 1
    ? `The api started once, at ${r.up} s, right after rates had said that it was ready. The two order settings are the same as before. What changed is the meaning of "started".`
    : r.tries.length > 1
      ? `The api was started ${r.tries.length} times and connected at ${r.up} s. It got there without knowing anything about the order. This also helps when rates restarts next month.`
      : `The api connected at ${r.up} s.`,
  "not-pulled-in": () => "Nothing asked for rates, so it never ran. After= only says what comes first if both are being started. It starts nothing itself.",
  "too-early": (r, s) => !s.after
    ? `systemd started both at ${r.tries[0]} s. The api was refused, because rates answers only at ${r.rates.answers} s. Needing a unit does not put it first.`
    : `systemd counted rates as started at ${r.rates.started} s, when its process existed. The api followed at once and was refused. rates answers at ${r.rates.answers} s, and nobody told systemd.`,
  "dependency-failed": (r) => `rates did not reach "started" and was given up at ${r.rates.ends} s. The api requires it and comes after it, so systemd did not start the api at all.`,
  gone: (r) => `rates was gone at ${r.rates.ends} s, and the api found nobody to talk to. ${r.tries.length > 1 ? "Restarting the api cannot repair rates." : "The api was started all the same."}`,
  "start-limit": (r) => `The api was started ${r.tries.length} times in half a second, and then systemd gave up. The default pause of 0.1 s uses up the limit of 5 starts in 10 s.`,
};

export default function SystemdPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, r = boot(s);
  const set = (value: Partial<Setup>) => dispatch({ type: "set", value });
  const end = Math.max(30, (r.rates.ends ?? 0) + 6, (r.tries[r.tries.length - 1] ?? 0) + 6);
  const pct = (t: number) => `${(100 * t) / end}%`;
  const ratesEnd = r.rates.ends ?? end;
  const status = r.up !== null ? "running" : r.tries.length === 0 ? "never started" : "failed";

  return (
    <PgFrame title="Boot the host" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question={`The api needs rates, and rates loads a file for ${LOAD} seconds before it answers. The unit of the api says Requires=rates and After=rates. The host boots. What does the api do?`}
        options={[{ value: "waits", label: `Starts after ${LOAD} seconds and connects` }, { value: "refused", label: "Starts at once and is refused" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.ran}
        answer="refused"
        explain="For a simple service, started means that the process exists. After= waited for that, and it took no time."
      />
      {!st.ran && <div className="pg-actions"><PgButton primary disabled={!st.prediction} onClick={() => dispatch({ type: "boot" })}>Boot</PgButton></div>}

      {st.ran && <>
        <div className="lbs-units">
          <div className="lbs-unit"><b>api.service</b>
            <PgChoice<Need> label="Dependency" value={s.need} onChange={(need) => set({ need })} options={[{ value: "requires", label: "Requires=rates" }, { value: "wants", label: "Wants=rates" }, { value: "none", label: "no line" }]} />
            <PgChoice label="Order" value={s.after ? "on" : "off"} onChange={(v) => set({ after: v === "on" })} options={[{ value: "on", label: "After=rates" }, { value: "off", label: "no line" }]} />
            <PgChoice<Retry> label="Restart" value={s.retry} onChange={(retry) => set({ retry })} options={[{ value: "no", label: "no restart" }, { value: "now", label: "Restart=on-failure" }, { value: "later", label: "the same, RestartSec=5" }]} />
          </div>
          <div className="lbs-unit"><b>rates.service</b>
            <PgChoice<Kind> label="Type" value={s.kind} onChange={(kind) => set({ kind })} options={[{ value: "simple", label: "Type=simple" }, { value: "notify", label: "Type=notify" }]} />
            <span className="label">Break it</span>
            <PgChoice<Fault> label="Fault" value={s.fault} onChange={(fault) => set({ fault })} options={[{ value: "none", label: "works" }, { value: "crash", label: "file is missing" }, { value: "silent", label: "never says ready" }]} />
          </div>
        </div>

        <div className="lbs-time" role="img" aria-label={`rates: ${r.rates.begin === null ? "never started" : `process from ${r.rates.begin} s, answers ${r.rates.answers === null ? "never" : `from ${r.rates.answers} s`}`}. api: ${status}.`}>
          <div className="lbs-lane"><b>rates</b>
            <div>
              {r.rates.begin !== null && <i className="load" style={{ left: pct(r.rates.begin), width: pct((r.rates.answers ?? ratesEnd) - r.rates.begin) }} />}
              {r.rates.answers !== null && <i className="ok" style={{ left: pct(r.rates.answers), width: pct(ratesEnd - r.rates.answers) }} />}
              {r.rates.started !== null && <u style={{ left: pct(r.rates.started) }} />}
            </div></div>
          <div className="lbs-lane"><b>api</b>
            <div>
              {r.tries.filter((t) => t !== r.up).map((t) => <i key={t} className="bad" style={{ left: pct(t), width: "6px" }} />)}
              {r.up !== null && <i className="ok" style={{ left: pct(r.up), width: pct(end - r.up) }} />}
            </div></div>
          <div className="lbs-axis"><span>0 s</span><span>{end} s</span></div>
        </div>
        <p className="lbs-key"><i className="load" /> loading <i className="ok" /> answers <i className="bad" /> refused <u /> systemd counts it as started</p>

        <div className="pg-result" aria-live="polite">
          <span className="label">api: {status}</span>
          <p className="pg-takeaway">{WHY[r.why](r, s)}</p>
          {r.why !== "up" && s.fault === "silent" && s.kind === "notify" && <p>rates would have answered from {r.rates.answers} s on. With Type=notify it must also say so within {TIMEOUT} s, or systemd ends it.</p>}
        </div>
        <p className="pg-note">The api tries to connect once and exits if it is refused. Only these two units are shown. Every change boots the host again.</p>
      </>}

      <PgSources links={[
        { title: "systemd.unit(5)", href: "https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html" },
        { title: "systemd.service(5)", href: "https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html" },
        { title: "systemd-analyze plot", href: "https://www.freedesktop.org/software/systemd/man/latest/systemd-analyze.html" },
      ]} />

      <style>{`
        .lbs-units { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; }
        .lbs-unit { border: 1px solid var(--line); background: var(--bg); padding: 10px; display: grid; gap: 8px; justify-items: start; align-content: start; min-width: 0; }
        .lbs-unit > b, .lbs-unit .pg-choice button { font-family: var(--f-code); font-size: .8rem; }
        .lbs-time { display: grid; gap: 8px; }
        .lbs-lane { display: grid; grid-template-columns: 3.4em minmax(0, 1fr); gap: 8px; align-items: center; }
        .lbs-lane > b { font-family: var(--f-code); font-size: .8rem; }
        .lbs-lane > div { position: relative; height: 26px; border: 1px solid var(--line); background: var(--bg); overflow: hidden; }
        .lbs-lane i { position: absolute; top: 0; height: 100%; transition: left .3s var(--ease), width .3s var(--ease); }
        .lbs-lane u { position: absolute; top: 0; height: 100%; width: 3px; background: var(--ink); }
        .lbs-time i.load, .lbs-key i.load { background: repeating-linear-gradient(135deg, var(--line) 0 4px, transparent 4px 8px); }
        .lbs-time i.ok, .lbs-key i.ok { background: var(--good); }
        .lbs-time i.bad, .lbs-key i.bad { background: var(--pain); }
        .lbs-axis { display: flex; justify-content: space-between; margin-left: calc(3.4em + 8px); font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); }
        .lbs-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
        .lbs-key i { display: inline-block; width: 14px; height: 10px; border: 1px solid var(--line); margin-left: 8px; }
        .lbs-key i:first-child { margin-left: 0; }
        .lbs-key u { display: inline-block; width: 3px; height: 12px; background: var(--ink); margin-left: 8px; }
        @media (prefers-reduced-motion: reduce) { .lbs-lane i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
