"use client";
import { PgButton, PgChoice, PgFrame, PgSources, useModel } from "../kit";
import { LINES, WRONG, init, isWrong, readNames, step, verdict, type Style } from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
const SAYS = { silent: "names say nothing", agrees: "names agree", contradicts: "names disagree" } as const;

export default function NamingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = readNames(st.names);
  const picked = LINES.find((l) => l.id === st.picked) ?? null;
  const uniform = LINES.every((l) => st.names[l.id] === st.names[LINES[0].id]) ? st.names[LINES[0].id] : null;
  const changed = uniform !== "vague";

  return (
    <PgFrame title="Find the bug in the names" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>

      <div className={"pg-predict"}>
        <span className="label">Predict first</span>
        <p className="pg-q">Some of these five lines from a payment service are wrong. Flag the ones you think are, using only what you can read here.</p>
        {!st.first ? (
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "submit" })}>{st.flags.length ? `Submit ${n(st.flags.length, "flag")}` : "Submit: I cannot tell"}</PgButton></div>
        ) : (
          <p className="pg-explain" aria-live="polite">
            <b>{WRONG} of the 5 are wrong. You found {st.first.hits}{st.first.falseAlarms ? `, with ${n(st.first.falseAlarms, "false alarm")}` : ""}.</b>{" "}
            {st.first.hits === WRONG && !st.first.falseAlarms ? "A good guess, but the names gave you no way to be sure." : "The names did not give you enough to decide."} Now change the names and read the lines again.
          </p>
        )}
      </div>

      <p className="pg-rule">{st.first ? <><b>Click a highlighted name</b> to see what the value really is and to rename it.</> : <b>Click a line to flag it.</b>}</p>
      <ol className="cn-code">
        {LINES.map((l, i) => {
          const style = st.names[l.id];
          const v = verdict(l, style);
          const flagged = st.flags.includes(l.id);
          const name = l.names[style];
          return (
            <li key={l.id} className={(st.first ? v : flagged ? "flagged" : "") + (st.picked === l.id ? " sel" : "")}>
              {st.first ? (
                <code>{l.pre}<button className={"cn-name " + style} aria-pressed={st.picked === l.id} onClick={() => dispatch({ type: "pick", id: l.id })} aria-label={`Line ${i + 1}: rename ${name}`}>{name}</button>{l.post}</code>
              ) : (
                <button className="cn-flag" aria-pressed={flagged} onClick={() => dispatch({ type: "flag", id: l.id })} aria-label={`Flag line ${i + 1} as wrong: ${l.pre}${name}${l.post}`}>
                  <code>{l.pre}<b>{name}</b>{l.post}</code><span>{flagged ? "⚑ wrong" : "flag"}</span>
                </button>
              )}
              {st.first && <small className={"cn-says " + v}>{SAYS[v]}</small>}
              {st.ran && <p className={"cn-run " + (isWrong(l) ? "bad" : "good")}>{l.run()}</p>}
            </li>
          );
        })}
      </ol>

      {picked && (
        <div className="pg-card" aria-live="polite">
          <span className="label">What this value really is</span>
          <p className="cn-fact">{picked.fact}</p>
          <PgChoice<Style> label={`Name for line ${LINES.indexOf(picked) + 1}`} value={st.names[picked.id]} onChange={(style) => dispatch({ type: "rename", id: picked.id, style })}
            options={(["vague", "false", "honest"] as const).map((s) => ({ value: s, label: picked.names[s] }))} />
          <p className="pg-note">
            {st.names[picked.id] === "vague" ? "This name makes no claim about the unit or the meaning, so there is nothing to compare."
              : st.names[picked.id] === "false" ? `This name claims "${picked.claims.false}", and the value is "${picked.is}". ${isWrong(picked) ? "The line now looks right, and it is wrong." : "The line now looks wrong, and it is right."}`
              : isWrong(picked) ? `True name. The line needs "${picked.needs}" and is given "${picked.is}". You can see it without running anything.` : "True name, and it is what the line needs. This line was fine."}
          </p>
        </div>
      )}

      {st.first && (
        <>
          <div className="pg-actions" role="group" aria-label="Change every name">
            <PgButton primary={uniform !== "honest"} onClick={() => dispatch({ type: "all", style: "honest" })}>Honest names everywhere</PgButton>
            <PgButton onClick={() => dispatch({ type: "all", style: "false" })}>Break it: false names</PgButton>
            <PgButton onClick={() => dispatch({ type: "all", style: "vague" })}>Vague names</PgButton>
            <PgButton onClick={() => dispatch({ type: "run" })} disabled={st.ran}>Run the code</PgButton>
          </div>
          <dl className="pg-stats" aria-live="polite">
            <div><dt>Bugs the names show</dt><dd>{r.found} of {WRONG}</dd></div>
            <div className={r.reassured ? "bad" : ""}><dt>Bugs that look right</dt><dd>{r.reassured}</dd></div>
            <div className={r.falseAlarms ? "bad" : ""}><dt>Good lines that look wrong</dt><dd>{r.falseAlarms}</dd></div>
            <div><dt>Lines with no clue</dt><dd>{r.silent}</dd></div>
          </dl>
        </>
      )}

      {st.first && changed && (
        <div className="pg-result">
          <span className="label">What the names told you</span>
          <p className="pg-takeaway">
            With the vague names you found {st.first.hits} of {WRONG}. With the names you have now, reading alone shows {r.found}
            {r.reassured ? <> and makes {n(r.reassured, "bug")} look correct</> : null}.{" "}
            {r.reassured + r.falseAlarms > 0 ? "A false name is worse than a vague one: it answers the question, and the answer is wrong."
              : r.found === WRONG ? "Only the names changed. Each one states what the value is, so a wrong line contradicts itself."
              : "Each honest name turns one more line into something you can check by reading."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Joel Spolsky, Making Wrong Code Look Wrong", href: "https://www.joelonsoftware.com/2005/05/11/making-wrong-code-look-wrong/" },
        { title: "Ruud van Asseldonk, Please put units in names or use strong types", href: "https://ruuda.nl/2022/please-put-units-in-names-or-use-strong-types" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cn-code { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); background: var(--surface); }
.cn-code li { padding: 7px 10px; border-left: 3px solid transparent; border-bottom: 1px solid var(--line); display: grid; gap: 4px; }
.cn-code li:last-child { border-bottom: 0; }
.cn-code li.flagged, .cn-code li.contradicts { border-left-color: var(--pain); background: var(--pain-bg); }
.cn-code li.agrees { border-left-color: var(--good); }
.cn-code li.sel { outline: 1px solid var(--accent); outline-offset: -1px; }
.cn-code code { background: none; padding: 0; font-size: .8rem; line-height: 1.7; white-space: normal; overflow-wrap: anywhere; }
.cn-flag { border: 0; background: transparent; color: var(--ink); padding: 0; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px; text-align: left; cursor: pointer; }
.cn-flag span { font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; color: var(--ink-2); }
.flagged .cn-flag span { color: var(--pain); }
.cn-name { border: 1px solid var(--accent); background: var(--bg); color: var(--accent); font: inherit; font-weight: 700; padding: 0 5px; cursor: pointer; }
.cn-name[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); }
.cn-says { font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); }
.cn-says.contradicts { color: var(--pain); }
.cn-says.agrees { color: var(--good); }
.cn-run { margin: 0; font-size: .92rem; }
.cn-run::before { content: "When it runs: "; font-weight: 600; }
.cn-run.bad::before { color: var(--pain); }
.cn-run.good::before { color: var(--good); }
.cn-fact { margin: 0; }
`;
