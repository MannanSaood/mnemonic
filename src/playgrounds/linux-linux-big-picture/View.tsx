"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  HEALTHY_US, STEPS, SUBS, TICKETS, coresHelped, coresTried, init, ms, solved, solvedCount, step, ticketOf, total, trace,
  type Guess, type Sub, type TicketId,
} from "./model";

export default function BigPicturePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const t = ticketOf(st.ticket);
  const done = solved(st, t.id);
  const cores = st.cores[t.id];
  const tr = trace(t, cores);
  const sum = total(tr);
  const sel = STEPS.find((x) => x.id === st.step)!;
  const looks = st.looks[t.id];
  const last = looks[looks.length - 1];
  const tried = coresTried(st).length;
  const solvedN = solvedCount(st);
  const wrong = TICKETS.reduce((n, x) => n + st.looks[x.id].filter((s) => s !== x.culprit).length, 0);

  return (
    <PgFrame title="One download, four tickets" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Four tickets all say “invoice downloads are slow”. How many of them would four more CPU cores fix?"
        options={[{ value: "0", label: "None" }, { value: "1", label: "One" }, { value: "2", label: "Two" }, { value: "4", label: "All four" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={solvedN === 4 || tried === 4}
        answer="1"
        explain="Cores help only when threads are ready and waiting for one. In the other three, the thread was asleep in a different subsystem, and a sleeping thread does not use a core."
      />

      <div className="pg-req">
        <PgChoice<TicketId> label="Ticket" value={st.ticket} onChange={(id) => dispatch({ type: "ticket", id })}
          options={TICKETS.map((x) => ({ value: x.id, label: `${x.label}${solved(st, x.id) ? " ✓" : ""}` }))} />
        <p>{t.story}</p>
        <p className="pg-note">Download time {ms(total(trace(t, false)))}, normally {ms(HEALTHY_US)}. CPU {t.cpu}% busy.</p>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Which subsystem has it?</span>
          <ul className="lbp-subs">
            {(Object.keys(SUBS) as Sub[]).map((s) => (
              <li key={s} className={(s === sel.lane ? "here " : "") + (looks.includes(s) ? (s === t.culprit ? "hit" : "miss") : "")}>
                <span><b>{SUBS[s].name}</b><small>{SUBS[s].job}</small></span>
                <PgButton onClick={() => dispatch({ type: "look", sub: s })} disabled={done || looks.includes(s)}>{looks.includes(s) ? "looked" : "Look here"}</PgButton>
              </li>
            ))}
          </ul>
          <div aria-live="polite">
            {last && (
              <div className={"lbp-ev" + (done ? " hit" : "")}>
                <code>$ {t.evidence[last].cmd}</code>
                <code>{t.evidence[last].out}</code>
                <p>{t.evidence[last].verdict}</p>
              </div>
            )}
          </div>
        </div>

        <div className="pg-card">
          <span className="label">The request, step by step</span>
          <ol className="lbp-steps">
            {tr.map(({ step: x, us }) => (
              <li key={x.id}>
                <button aria-pressed={x.id === st.step} onClick={() => dispatch({ type: "step", id: x.id })}>
                  <span className="lbp-call">{x.call}</span>
                  <span className={"lbp-lane " + x.lane}>{x.lane === "user" ? "Your code" : SUBS[x.lane].name}</span>
                  <span className="lbp-bar">{done && <i className={x.id === t.step && us > x.us ? "bad" : ""} style={{ width: `${Math.max(1, (100 * us) / sum)}%` }} />}</span>
                  <span className="lbp-us">{done ? ms(us) : "?"}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="pg-note"><b>{sel.call}.</b> {sel.what}</p>
        </div>
      </div>

      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "cores" })} disabled={cores}>Add 4 cores</PgButton>
        {cores && <p className="muted" aria-live="polite">{t.coresUs < t.us ? `${ms(t.us + HEALTHY_US)} became ${ms(sum)}. The thread was waiting for a core.` : `Still ${ms(sum)}. The new cores are idle too.`}</p>}
      </div>

      {(done || tried > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your tickets showed</span>
          {done && <p>{t.fix}</p>}
          <p className="pg-takeaway">
            {solvedN > 0 && `You traced ${solvedN} of 4 tickets to a subsystem, with ${wrong} look${wrong === 1 ? "" : "s"} in the wrong place. `}
            {tried > 0 && `Adding cores fixed ${coresHelped(st)} of the ${tried} you tried it on. `}
            {solvedN === 4 ? "Four tickets had the same symptom and four different owners. Find the step, and the step names the subsystem to ask."
              : "The word slow does not name an owner. The slow step does."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Interactive map of the Linux kernel", href: "https://makelinux.github.io/kernel/map/" },
        { title: "Brendan Gregg: Linux performance", href: "https://www.brendangregg.com/linuxperf.html" },
        { title: "Kernel docs: pressure stall information", href: "https://docs.kernel.org/accounting/psi.html" },
      ]} />

      <style>{`
        .lbp-subs, .lbp-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
        .lbp-subs li { display: flex; justify-content: space-between; align-items: center; gap: 8px; border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 5px 8px; }
        .lbp-subs li.here { border-left-color: var(--accent); background: var(--hl); }
        .lbp-subs li.miss { opacity: .6; }
        .lbp-subs li.hit { border-color: var(--pain); background: var(--pain-bg); }
        .lbp-subs span { display: grid; min-width: 0; }
        .lbp-subs small { color: var(--ink-2); font-size: .8rem; }
        .lbp-ev { border-left: 3px solid var(--line); padding: 4px 10px; display: grid; gap: 3px; }
        .lbp-ev.hit { border-left-color: var(--pain); }
        .lbp-ev code { background: none; padding: 0; font-size: .7rem; overflow-wrap: anywhere; }
        .lbp-ev p { margin: 0; font-size: .92rem; }
        .lbp-steps button { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; }
        .lbp-steps button[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
        .lbp-call { font-family: var(--f-code); font-size: .72rem; }
        .lbp-lane { font-family: var(--f-code); font-size: .6rem; letter-spacing: .04em; text-transform: uppercase; color: var(--accent); }
        .lbp-lane.user { color: var(--ink-2); }
        .lbp-bar { height: 6px; align-self: center; background: var(--surface-2); }
        .lbp-bar i { display: block; height: 100%; background: var(--accent); transition: width .3s var(--ease); }
        .lbp-bar i.bad { background: var(--pain); }
        .lbp-us { font-family: var(--f-code); font-size: .68rem; min-width: 4.5em; text-align: right; }
        @media (prefers-reduced-motion: reduce) { .lbp-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
