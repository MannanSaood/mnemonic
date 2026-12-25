"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BUFFER, CELLS, CHALLENGES, DEFENCES, END_NAME, LAYOUT, challengeDone, harmed, init, step, sweep, type Defence } from "./model";

export default function MemorySafetyPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = s.result, all = sweep(s.on), quiet = all.filter((e) => e === "changed").length, taken = all.filter((e) => e === "taken").length, ended = all.filter((e) => e === "stopped" || e === "crash").length;
  let at = 0;
  return (
    <PgFrame title="Eight bytes and their neighbours" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A C program copies 10 bytes into a buffer of 8. It has a guard value, non-executable memory and random addresses, but no bounds check. What happens?"
        options={[{ value: "stop", label: "A defence stops it" }, { value: "crash", label: "It crashes" }, { value: "on", label: "It goes on with changed data" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.seen.length > 0} answer="on"
        explain="It goes on. Bytes 9 and 10 land in the variable next to the buffer. The guard value lies farther along and is untouched, so nothing raises an alarm." />
      <div className="pg-card">
        <label className="msf-len"><span className="label">Bytes that the sender sends: {s.length}</span>
          <input type="range" min={1} max={CELLS} value={s.length} onChange={(e) => dispatch({ type: "length", n: Number(e.target.value) })} /></label>
        <div className="msf-def">
          {(Object.keys(DEFENCES) as Defence[]).map((d) => <button key={d} aria-pressed={s.on[d]} onClick={() => dispatch({ type: "toggle", defence: d })}><b>{s.on[d] ? "✓ " : ""}{DEFENCES[d].name}</b><span>{DEFENCES[d].note}</span></button>)}
        </div>
        {!s.seen.length && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "copy" })}>Copy the bytes</PgButton></div>}
      </div>
      <div className="pg-card">
        <span className="label">Memory of the function</span>
        <div className="msf-frame">
          {LAYOUT.map((l) => {
            const from = at; at += l.cells;
            const off = l.region === "guard" && !s.on.guard, hit = r?.hit.includes(l.region);
            return (
              <div key={l.region} className={"msf-region" + (hit ? " hit" : "")} style={{ flexGrow: l.cells }}>
                <span>{off ? "unused" : l.name}</span>
                <div>{Array.from({ length: l.cells }, (_, i) => {
                  const n = from + i, full = r ? n < r.written : false;
                  return <i key={n} className={full ? (n < BUFFER ? "ok" : "over") : ""}>{full ? "x" : ""}</i>;
                })}</div>
              </div>
            );
          })}
        </div>
        {r && <p className={"msf-end" + (harmed(r.end) ? " bad" : "")} aria-live="polite"><b>{END_NAME[r.end]}.</b> {r.why}</p>}
      </div>
      {r && <>
        <div className="pg-card"><span className="label">Challenges</span>
          <ol className="msf-ch">{CHALLENGES.map((c) => { const ok = challengeDone(s, c.id); return <li key={c.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{c.text}</li>; })}</ol></div>
        <div className="pg-result" aria-live="polite">
          <span className="label">Your defences against every length from 1 to {CELLS}</span>
          <div className="msf-sweep" role="img" aria-label={`${quiet} lengths change data in silence, ${taken} let the sender decide what runs, ${ended} end the program.`}>{all.map((e, i) => <i key={i} className={`${e}${i + 1 === s.length ? " here" : ""}`} title={`${i + 1}: ${END_NAME[e]}`}>{i + 1}</i>)}</div>
          <p>{s.on.bounds ? `All ${CELLS - BUFFER} lengths that are too long are refused before anything is written.` : `${quiet} lengths change data in silence, ${ended} end the program and ${taken} hand it over.`}</p>
          <p className="pg-takeaway">{s.on.bounds
            ? "The bounds check acts before the damage, so the others have nothing to do. Keep them on anyway, for the check that somebody will forget."
            : taken ? "Each defence you add turns some takeovers into crashes. None of them brings the overwritten data back." : "Nobody can take the program over at once. Data can still be changed without an alarm, and anyone can make it crash. Only the bounds check helps against both."}</p>
        </div>
      </>}
      <PgSources links={[{ title: "Smashing the Stack in the 21st Century", href: "https://thesquareplanet.com/blog/smashing-the-stack-21st-century/" }, { title: "the xkcd explanation of Heartbleed", href: "https://xkcd.com/1354/" }]} />
    </PgFrame>
  );
}

const CSS = `
.msf-len { display: grid; gap: 4px; } .msf-len input { width: 100%; accent-color: var(--accent); }
.msf-def { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 6px; }
.msf-def button { text-align: left; display: grid; gap: 2px; padding: 7px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .9rem; }
.msf-def span { font-size: .8rem; color: var(--ink-2); } .msf-def button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.msf-frame { display: flex; flex-wrap: wrap; gap: 8px; }
.msf-region { display: grid; gap: 4px; flex-basis: 0; min-width: 108px; } .msf-region > span { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); } .msf-region.hit > span { color: var(--pain); }
.msf-region > div { display: flex; gap: 2px; }
.msf-region i { flex: 1; min-width: 14px; height: 30px; border: 1px solid var(--line); background: var(--surface); display: grid; place-items: center; font-style: normal; font-family: var(--f-code); font-size: .75rem; }
.msf-region i.ok { background: var(--good-bg); color: var(--good); border-color: var(--good); } .msf-region i.over { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); }
.msf-end { margin: 0; padding-left: 10px; border-left: 3px solid var(--good); } .msf-end.bad { border-color: var(--pain); }
.msf-sweep { width: 100%; display: grid; grid-template-columns: repeat(auto-fill, minmax(26px, 1fr)); gap: 2px; }
.msf-sweep i { font-style: normal; font-family: var(--f-code); font-size: .7rem; text-align: center; padding: 4px 0; border: 1px solid var(--line); background: var(--surface); }
.msf-sweep .fine, .msf-sweep .refused { background: var(--good-bg); color: var(--good); } .msf-sweep .changed, .msf-sweep .taken { background: var(--pain); color: var(--bg); } .msf-sweep .stopped, .msf-sweep .crash { background: var(--pain-bg); color: var(--pain); }
.msf-sweep .here { outline: 2px solid var(--ink); outline-offset: -2px; }
.msf-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .msf-ch li.done { color: var(--good); }
`;
