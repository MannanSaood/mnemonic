"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { WHO, init, step, type Assets, type Html, type Names, type Outcome, type Who } from "./model";

const PEOPLE: Record<Who, [string, string]> = {
  ana: ["Ana", "was here at 10:00, comes back at 12:05"],
  ben: ["Ben", "is here for the first time"],
  cem: ["Cem", "has had the page open since 11:00"],
  dana: ["Dana", "was here at 10:00, comes back in three days"],
};
const OUT: Record<Outcome, string> = { new: "version 2", old: "version 1, works", mixed: "a mix of 1 and 2", broken: "broken page" };
const bad = (o: Outcome) => o === "broken" || o === "mixed";

export default function CachingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { settings: c, runs } = s;
  const last = runs[runs.length - 1];
  const stale = last && last.settings !== c;
  const shown = last?.visits.find((v) => v.who === s.open);
  const ana = runs[0]?.visits[0];
  const best = runs.filter((r) => r.broken === 0).sort((a, b) => a.kb - b.kb)[0];

  return (
    <PgFrame title="Release version 2" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The HTML may be kept for a day. File names contain a hash, and the release at 12:00 deletes the old files. Ana was here at 10:00. What does she get at 12:05?"
        options={[{ value: "new", label: "Version 2" }, { value: "old", label: "Version 1, and it works" }, { value: "broken", label: "A page that breaks" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={runs.length > 0} answer="broken"
        explain="Her browser uses the HTML from the morning. It works until it needs a file that she has not loaded yet, and that file is deleted."
      />
      <div className="pg-card">
        <span className="label">What the server sends</span>
        <div className="wbc-row"><span>HTML</span><PgChoice<Html> label="Header for the HTML" value={c.html} options={[{ value: "day", label: "max-age=86400" }, { value: "nocache", label: "no-cache" }, { value: "nostore", label: "no-store" }]} onChange={(html) => dispatch({ type: "set", change: { html } })} /></div>
        <div className="wbc-row"><span>Scripts</span><PgChoice<Assets> label="Header for the scripts" value={c.assets} options={[{ value: "year", label: "a year, immutable" }, { value: "nocache", label: "no-cache" }, { value: "nostore", label: "no-store" }]} onChange={(assets) => dispatch({ type: "set", change: { assets } })} /></div>
        <div className="wbc-row"><span>File names</span><PgChoice<Names> label="File names" value={c.names} options={[{ value: "hash", label: "app-7c1.js" }, { value: "plain", label: "app.js" }]} onChange={(names) => dispatch({ type: "set", change: { names } })} /></div>
        <div className="wbc-row"><span>Old files</span><PgChoice<"del" | "keep"> label="Old files after a release" value={c.keepOld ? "keep" : "del"} options={[{ value: "del", label: "delete them" }, { value: "keep", label: "keep them for a week" }]} onChange={(v) => dispatch({ type: "set", change: { keepOld: v === "keep" } })} /></div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "release" })}>Release version 2 at 12:00</PgButton></div>
      </div>

      {last && shown && (
        <div className={"pg-card" + (stale ? " wbc-stale" : "")}>
          <span className="label">Everybody opens the page, then the invoices{stale ? " · before your last change" : ""}</span>
          <div className="wbc-people" role="group" aria-label="Visitors">
            {WHO.map((w) => {
              const v = last.visits.find((x) => x.who === w)!;
              return (
                <button key={w} aria-pressed={s.open === w} className={bad(v.outcome) ? "wbc-bad" : v.outcome === "new" ? "wbc-good" : ""} onClick={() => dispatch({ type: "open", who: w })}>
                  <b>{PEOPLE[w][0]}</b><span>{PEOPLE[w][1]}</span><em>{OUT[v.outcome]}</em><small>{v.kb} kB</small>
                </button>
              );
            })}
          </div>
          <div aria-live="polite">
            <p className="pg-explain"><b>{PEOPLE[s.open][0]}: {OUT[shown.outcome]}.</b></p>
            <ol className="wbc-steps">{shown.steps.map((t, i) => <li key={i}>{t}</li>)}</ol>
            {shown.outcome === "mixed" && <p className="pg-explain">Code of one version runs with parts of another. Sometimes it works, and sometimes it fails in a way that nobody can repeat.</p>}
          </div>
        </div>
      )}

      {runs.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your {runs.length} releases</span>
          <p>In the first one, {runs[0].broken} of 4 visitors got a page that breaks, and Ana was {ana && bad(ana.outcome) ? "one of them" : "fine"}. In the last one it was {last!.broken}, and the four loaded {last!.kb} kB together.</p>
          <p className="pg-takeaway">{best && best.settings.names === "hash" && best.settings.assets === "year" && best.settings.html !== "day"
            ? `With hashed names, a question about the HTML and the old files kept, nobody had a problem and ${best.kb} kB were enough. The name says which version a file is, and the HTML says which version is current.`
            : last!.broken === 0 ? "Nobody has a problem. Can you do it with less than this? Let the browser keep what cannot change."
            : c.names === "plain" && c.assets === "year" ? "A file that keeps its name may not be kept for long. You have no way to call the copies back."
            : c.html === "day" ? "The HTML names the files. If it is old, everything after it is old as well." : "The HTML is current now. Who still needs a file of version 1?"}</p>
        </div>
      )}
      <PgSources links={[
        { title: "MDN, HTTP caching", href: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching" },
        { title: "RFC 9111, HTTP Caching", href: "https://www.rfc-editor.org/rfc/rfc9111" },
      ]} />
      <p className="pg-note">A small simulation with sizes made up for the example. Invoices need one more file, which nobody has loaded before.</p>
    </PgFrame>
  );
}

const CSS = `
.wbc-row { display: grid; grid-template-columns: 6em minmax(0, 1fr); gap: 4px 10px; align-items: center; font-size: .92rem; }
.wbc-row .pg-choice { justify-self: start; }
.wbc-people { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.wbc-people button { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 7px 10px; align-content: start; }
.wbc-people button[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -2px; }
.wbc-people span { grid-column: 1 / -1; font-size: .84rem; color: var(--ink-2); }
.wbc-people em { font-style: normal; font-weight: 600; font-size: .92rem; }
.wbc-people small { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); align-self: center; }
.wbc-people b { grid-column: 1 / -1; }
.wbc-people .wbc-bad em { color: var(--pain); } .wbc-people .wbc-good em { color: var(--good); }
.wbc-steps { margin: 6px 0 0; padding-left: 1.4em; display: grid; gap: 3px; font-size: .92rem; overflow-wrap: anywhere; }
.wbc-stale { opacity: .7; }
@media (max-width: 520px) { .wbc-row, .wbc-people { grid-template-columns: minmax(0, 1fr); } }
`;
