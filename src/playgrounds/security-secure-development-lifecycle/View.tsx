"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BUDGET, CHALLENGES, FLAWS, MEASURES, ORDER, caught, caughtBy, challengeDone, days, fits, init, reaction, step } from "./model";

export default function SecureDevelopmentPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const used = days(s.picks), found = caught(s.picks), out = FLAWS.filter((f) => !f.later && !caughtBy(f, s.picks)).length;
  const best = Math.max(0, ...s.seen.map(caught));
  return (
    <PgFrame title="Seven days before the release" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Eight flaws are in your release. You have seven days and spend five of them on a penetration test by experts. How many of the eight do they find?"
        options={[{ value: "3", label: "3" }, { value: "5", label: "5" }, { value: "8", label: "All 8" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.released} answer="3"
        explain="Three in this release. From outside they can see an open page, a missing check and a bad query. They cannot see a key in the source code or a reset link that never expires, and nobody can see a flaw that is published in three weeks." />
      <div className="pg-card">
        <span className="label">Your checks: {used} of {BUDGET} days used</span>
        <span className="sdl-bar" role="img" aria-label={`${used} of ${BUDGET} days used`}><i style={{ width: `${(used / BUDGET) * 100}%` }} /></span>
        <div className="sdl-picks">
          {ORDER.map((m) => { const on = s.picks.includes(m), ok = fits(s.picks, m); return (
            <button key={m} aria-pressed={on} disabled={!ok} onClick={() => dispatch({ type: "toggle", measure: m })}>
              <b>{on ? "✓ " : ""}{MEASURES[m].name}</b><span>{MEASURES[m].days} {MEASURES[m].days === 1 ? "day" : "days"}, {MEASURES[m].when}{ok ? "" : ". No time left"}</span>
            </button>); })}
        </div>
        {!s.released && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "release" })}>Release</PgButton></div>}
      </div>
      {s.released && <>
        <div className="pg-card">
          <span className="label">The eight flaws</span>
          <ul className="sdl-flaws">
            {FLAWS.map((f) => { const by = caughtBy(f, s.picks); return (
              <li key={f.id} className={by ? "ok" : f.later && s.picks.includes("inventory") ? "soon" : "out"}>
                <span>{f.name}</span>
                <b>{by ? MEASURES[by].name : f.later ? `located after ${reaction(s.picks)}` : "released"}</b>
              </li>); })}
          </ul>
          <dl className="pg-stats">
            <div><dt>Found in time</dt><dd>{found} of 8</dd></div>
            <div className={out ? "bad" : ""}><dt>Released</dt><dd>{out}</dd></div>
            <div className={s.picks.includes("inventory") ? "" : "bad"}><dt>Find the late one</dt><dd>{reaction(s.picks)}</dd></div>
            <div><dt>Days</dt><dd>{used}</dd></div>
          </dl>
        </div>
        <div className="pg-card"><span className="label">Challenges</span>
          <ol className="sdl-ch">{CHALLENGES.map((c) => { const ok = challengeDone(s, c.id); return <li key={c.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{c.text}</li>; })}</ol></div>
        <div className="pg-result" aria-live="polite">
          <span className="label">What your {used} days bought</span>
          <p>You found {found} flaws before the release. Your best so far is {best}. {s.picks.includes("inventory") ? "When the image library makes the news, you know within an hour where it runs." : "When the image library makes the news, you search for 9 days."}</p>
          <p className="pg-takeaway">{s.picks.length === 0 ? "Without checks, your users find the flaws."
            : s.picks.length === 1 ? "One check sees one kind of flaw, however good it is. Try several small ones for the same number of days."
            : s.picks.includes("inventory") ? "Checks lower the number of flaws you ship. The inventory lowers the time you need when one becomes known. You need both, because no check knows the future."
            : "Different checks see different flaws, and together they find more. None of them saw the last one. Only knowing what you run helps there."}</p>
        </div>
      </>}
      <PgSources links={[{ title: "the NIST Secure Software Development Framework", href: "https://csrc.nist.gov/projects/ssdf" }, { title: "the OWASP list of testing techniques", href: "https://owasp.org/www-project-web-security-testing-guide/" }]} />
    </PgFrame>
  );
}

const CSS = `
.sdl-bar { display: block; width: 100%; height: 10px; border: 1px solid var(--line); background: var(--surface); } .sdl-bar i { display: block; height: 100%; background: var(--accent); }
.sdl-picks { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 6px; }
.sdl-picks button { text-align: left; display: grid; gap: 2px; padding: 7px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .9rem; }
.sdl-picks span { font-size: .8rem; color: var(--ink-2); } .sdl-picks button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); } .sdl-picks button:disabled { opacity: .5; cursor: default; }
.sdl-flaws { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.sdl-flaws li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; padding: 5px 10px; border-left: 3px solid var(--good); background: var(--surface); font-size: .93rem; }
.sdl-flaws b { font-size: .82rem; color: var(--good); } .sdl-flaws .out { border-color: var(--pain); background: var(--pain-bg); } .sdl-flaws .out b { color: var(--pain); } .sdl-flaws .soon { border-color: var(--accent); } .sdl-flaws .soon b { color: var(--accent); }
.sdl-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .sdl-ch li.done { color: var(--good); }
`;
