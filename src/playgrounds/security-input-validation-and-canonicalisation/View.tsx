"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { HOME, REQUESTS, current, goals, init, step, wrongs, type Outcome, type Place, type Run, type State } from "./model";

const WHERE: Record<Place, string> = { raw: "as it arrived", decoded: "after decoding", real: "on the real path" };
const RULE: Record<Place, string> = {
  raw: "Rule: no \"..\" in the name, and no \"/\" at the start.",
  decoded: "Rule: no \"..\" in the name, and no \"/\" at the start.",
  real: `Rule: the path must start with ${HOME}`,
};
const SHORT: Record<Outcome, string> = { sent: "sent", leak: "leaked", refused: "refused", missing: "not found" };

function why(r: Run): string {
  const looked = r.stages.find((x) => x.checked);
  const used = r.stages[r.stages.length - 1];
  switch (r.outcome) {
    case "leak": return `The check approved "${looked?.value}". The server opened "${used.value}". Those are two different values, and only one was checked.`;
    case "refused": return r.wrong ? "The two dots here are part of an ordinary name. A rule about text cannot tell them from a step out of the folder." : looked ? "The check saw where this name was going and stopped it." : "The name is not validly encoded, so there is nothing to check.";
    case "missing": return r.wrong ? "The file exists. A second decode after the check changed its name, or broke it, so the server could not find it." : "The name led to nothing. Encoded dots that nobody decodes are only odd characters in a name.";
    case "sent": return "The value that was checked is the file that was opened, and it belongs to this customer.";
  }
}

function Pipeline({ r }: { r: Run }) {
  return (
    <div aria-live="polite">
      <ol className="sic-pipe">
        {r.stages.map((x, i) => (
          <li key={x.id} className={(x.checked ? "checked" : "") + (r.outcome === "leak" && i === r.stages.length - 1 ? " leak" : "")}>
            <span className="label">{x.label}</span>
            <code>{x.value}</code>
            {x.checked && <b className="sic-mark">checked here</b>}
          </li>
        ))}
      </ol>
      <p className={"sic-out" + (r.wrong ? " bad" : "")}>
        <b>{r.outcome === "leak" ? "Another customer's payroll was sent. " : r.outcome === "sent" ? "File sent. " : r.outcome === "refused" ? "Refused. " : "Not found. "}</b>{why(r)}
      </p>
    </div>
  );
}

function Result({ s }: { s: State }) {
  const parts = s.sweeps.map((w) => `${WHERE[w.place]}${w.twice ? ", with a second decode" : ""}: ${wrongs(w.runs)} of ${w.runs.length} wrong`);
  const leaks = s.log.filter((r) => r.outcome === "leak").length;
  return (
    <p className="pg-takeaway">
      {parts.length > 0 && <>Checking {parts.join("; ")}. </>}
      {leaks > 0 && <>You got the payroll out {leaks === 1 ? "once" : `${leaks} times`} by writing its name another way. </>}
      A check protects only the exact value it looked at. Decode once, check the final value, and open that same value.
    </p>
  );
}

type G = "refused" | "missing" | "leak";

export default function CanonicalisationPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s), sweep = current(s), last = s.log[s.log.length - 1];
  const shown = last && last.raw === s.raw && last.place === s.place && last.twice === s.twice ? last : null;

  return (
    <PgFrame title="Checked one thing, opened another" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<G>
        question={'A download endpoint refuses any name that contains "..". It then decodes the name and opens the file. Someone asks for %2e%2e/globex/payroll.csv, where %2e is an encoded dot. What do they get?'}
        options={[
          { value: "refused", label: "Refused" },
          { value: "missing", label: "File not found" },
          { value: "leak", label: "Another customer's payroll" },
        ]}
        value={guess} onChange={setGuess} answer="leak"
        revealed={[...s.log, ...s.sweeps.flatMap((w) => w.runs)].some((r) => r.place === "raw" && r.raw === REQUESTS[4].raw)}
        explain={'The check looked for two dots and found none, because they were still encoded. Decoding came next and made them. Nothing looked again.'}
      />

      <div className="pg-card">
        <span className="label">Ask for a file, as customer acme</span>
        <div className="sic-reqs" role="group" aria-label="Requests to choose from">
          {REQUESTS.map((r) => {
            const got = sweep?.runs.find((x) => x.raw === r.raw);
            return (
              <button key={r.raw} aria-pressed={s.raw === r.raw} onClick={() => dispatch({ type: "raw", value: r.raw })}>
                <code>{r.raw}</code><span>{r.about}</span>
                {got && <b className={got.wrong ? "bad" : "good"}>{SHORT[got.outcome]}{got.wrong ? ", wrong" : ""}</b>}
              </button>
            );
          })}
        </div>
        <label className="sic-own"><span className="label">Or write your own spelling</span>
          <input type="text" value={s.raw} spellCheck={false} autoCapitalize="none" maxLength={80} onChange={(e) => dispatch({ type: "raw", value: e.target.value })} />
        </label>
      </div>

      <div className="sic-controls">
        <div><span className="label">Where does the check stand?</span>
          <PgChoice<Place> label="Where the check stands" value={s.place} onChange={(value) => dispatch({ type: "place", value })}
            options={[{ value: "raw", label: "On the raw name" }, { value: "decoded", label: "After decoding" }, { value: "real", label: "On the real path" }]} />
          <p className="sic-small muted">{RULE[s.place]}</p>
        </div>
        <div><span className="label">After the check, the storage library</span>
          <PgChoice<string> label="What the storage library does" value={s.twice ? "twice" : "once"} onChange={(v) => dispatch({ type: "twice", value: v === "twice" })}
            options={[{ value: "once", label: "Opens the path" }, { value: "twice", label: "Decodes it again" }]} />
        </div>
      </div>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "send" })}>Send this request</PgButton>
        <PgButton onClick={() => dispatch({ type: "all" })}>Send all {REQUESTS.length}</PgButton>
      </div>

      {shown && <Pipeline r={shown} />}
      {sweep && <p className="sic-small" aria-live="polite"><b>{wrongs(sweep.runs) === 0 ? `All ${sweep.runs.length} came out right.` : `${wrongs(sweep.runs)} of ${sweep.runs.length} came out wrong.`}</b> The list above shows which.</p>}

      {(s.sweeps.length > 0 || s.log.length > 0) && <div className="pg-result"><span className="label">What your checks caught</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="sic-goals">
          <li className={g.leak ? "done" : ""}>{g.leak ? "✓" : "○"} Get the payroll past the check on the raw name.</li>
          <li className={g.link ? "done" : ""}>{g.link ? "✓" : "○"} Move the check after decoding and find a request it still gets wrong.</li>
          <li className={g.clean ? "done" : ""}>{g.clean ? "✓" : "○"} Find the design that gets all {REQUESTS.length} right.</li>
          <li className={g.twice ? "done" : ""}>{g.twice ? "✓" : "○"} Now break that design without moving the check.</li>
        </ul>
      </div>

      <p className="muted sic-small">The server and its files are made up and exist only on this page. The folder acme holds a link named shared that leads to globex.</p>

      <PgSources links={[
        { title: "CWE-180: Validate Before Canonicalize", href: "https://cwe.mitre.org/data/definitions/180.html" },
        { title: "Path traversal", href: "https://portswigger.net/web-security/file-path-traversal" },
      ]} />

      <style>{`
        .sic-reqs { display: grid; gap: 4px; }
        .sic-reqs button { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font-size: .8rem; }
        .sic-reqs button[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -2px; }
        .sic-reqs code { font-family: var(--f-code); overflow-wrap: anywhere; }
        .sic-reqs span { color: var(--ink-2); }
        .sic-reqs b { margin-left: auto; }
        .sic-reqs b.good { color: var(--good); }
        .sic-reqs b.bad { color: var(--pain); }
        .sic-own { display: grid; gap: 4px; margin-top: 8px; }
        .sic-own input { font-family: var(--f-code); font-size: .85rem; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); width: 100%; min-width: 0; }
        .sic-controls { display: flex; flex-wrap: wrap; gap: 10px 24px; }
        .sic-controls > * { display: grid; gap: 4px; align-content: start; justify-items: start; }
        .sic-small { font-size: .8rem; margin: 0; }
        .sic-pipe { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 4px; }
        .sic-pipe li { border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; margin: 0; display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; }
        .sic-pipe .label { min-width: 9em; }
        .sic-pipe code { font-family: var(--f-code); font-size: .85rem; overflow-wrap: anywhere; }
        .sic-pipe li.checked { border-color: var(--accent); border-left-width: 4px; }
        .sic-pipe li.leak { border-color: var(--pain); background: var(--pain-bg); }
        .sic-mark { margin-left: auto; font-size: .75rem; color: var(--accent); }
        .sic-out { border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; margin: 8px 0 0; font-size: .95rem; overflow-wrap: anywhere; }
        .sic-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .sic-goals { list-style: none; padding-left: 0 !important; }
        .sic-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
