"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { cellAt, init, LOW, outcome, RESOLVERS, span, step, type Kind, type Lead, type Off, type Ttl } from "./model";

const TTLS = [{ value: "300", label: "5 min" }, { value: "3600", label: "1 h" }, { value: "86400", label: "1 day" }];
const LEADS = [{ value: "0", label: "Never" }, { value: "600", label: "10 min before" }, { value: "3600", label: "1 h before" }, { value: "86400", label: "1 day before" }];
const WORD = { old: "old", dead: "fails", new: "new" } as const;

export default function DnsCopiesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const o = outcome(st);
  const move = st.kind === "move";
  const cells = o.ends.map((e) => cellAt(st, e, st.t));
  const count = (c: "old" | "dead" | "new") => cells.filter((x) => x === c).length;
  const enough = st.lead >= st.ttl;

  return (
    <PgFrame title="Waiting for copies" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A name has a TTL of 1 hour. You lower it to 60 seconds, wait ten minutes and move the name to a new server. For how long after the move can clients still get the old address?"
        options={[{ value: "minute", label: "1 minute" }, { value: "fifty", label: "50 minutes" }, { value: "hour", label: "1 hour" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="fifty"
        explain="A resolver that fetched the name just before you lowered the TTL got a copy for a full hour. Ten minutes of it had passed at the move, so 50 were left."
      />

      <div className="pg-card">
        <PgChoice<Kind> label="What you do" value={st.kind} options={[{ value: "move", label: "Move a name" }, { value: "create", label: "Create a new name" }]} onChange={(value) => dispatch({ type: "kind", value })} />
        <div className="pg-grid">
          <div className="ndc-set">
            <span className="label">{move ? "TTL of the record" : "TTL of “no such name”"}</span>
            <PgChoice<string> label={move ? "TTL of the record" : "TTL of no such name"} value={String(st.ttl)} options={TTLS} onChange={(v) => dispatch({ type: "ttl", value: Number(v) as Ttl })} />
          </div>
          <div className="ndc-set">
            <span className="label">Lowered to {LOW} s</span>
            <PgChoice<string> label="When the TTL is lowered" value={String(st.lead)} options={LEADS} onChange={(v) => dispatch({ type: "lead", value: Number(v) as Lead })} />
          </div>
          {move ? (
            <div className="ndc-set">
              <span className="label">Old server stops after</span>
              <PgChoice<string> label="Old server stops after" value={String(st.off)} options={TTLS} onChange={(v) => dispatch({ type: "off", value: Number(v) as Off })} />
            </div>
          ) : (
            <div className="ndc-set">
              <span className="label">First question for the name</span>
              <PgChoice<string> label="First question for the name" value={st.early ? "early" : "late"} options={[{ value: "early", label: "Before it exists" }, { value: "late", label: "After" }]} onChange={(v) => dispatch({ type: "early", value: v === "early" })} />
            </div>
          )}
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>{move ? "Move the name" : "Create the name"}</PgButton></div>
      </div>

      {st.ran ? (
        <div className="pg-card">
          <label className="ndc-time">
            <span className="label">Time after the {move ? "move" : "creation"}: <b>{span(st.t)}</b></span>
            <input type="range" min={0} max={o.horizon} step={o.horizon / 60} value={st.t} onChange={(e) => dispatch({ type: "time", value: Number(e.target.value) })} aria-valuetext={span(st.t)} />
          </label>
          <p className="ndc-counts" aria-live="polite">
            {move && <span><i className="old" />{count("old")} old address</span>}
            <span><i className="dead" />{count("dead")} {move ? "old address, server gone" : "no such name"}</span>
            <span><i className="new" />{count("new")} {move ? "new address" : "found"}</span>
          </p>
          <ol className="ndc-rows" aria-label="Old copies in twelve resolvers">
            {o.ends.map((end, i) => {
              const dead = move ? Math.max(0, end - st.off) : end;
              return (
                <li key={i} title={`old copy until ${span(end)}`}>
                  <span className="ndc-bar" aria-hidden="true">
                    <i className="old" style={{ width: `${((end - dead) / o.horizon) * 100}%` }} />
                    <i className="dead" style={{ width: `${(dead / o.horizon) * 100}%` }} />
                    <u style={{ left: `${(st.t / o.horizon) * 100}%` }} />
                  </span>
                  <code className={cells[i]}>{WORD[cells[i]]}</code>
                </li>
              );
            })}
          </ol>
          <p className="pg-note">Each row is a resolver. The bar is the old copy it still holds. Drag the time to the right.</p>
        </div>
      ) : <p className="pg-note">{RESOLVERS} busy resolvers hold copies of the current answer. {move ? "Move" : "Create"} the name and see how long the copies last.</p>}

      {st.ran && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your plan did</span>
          <p>
            {o.worst === 0
              ? "Nobody had asked for the name before, so no resolver held an answer. The name worked at once."
              : move
                ? `The last old copy expired ${span(o.worst)} after the move. ${o.down ? `Your old server stopped after ${span(st.off)}, so clients of ${o.hit} of ${RESOLVERS} resolvers failed, some of them for ${span(o.down)}.` : `Your old server ran for ${span(st.off)}, so nobody noticed.`}`
                : `The record was correct from the first second. The last resolver went on saying "no such name" for ${span(o.worst)}.`}
          </p>
          {move && enough && <p>Now raise the TTL again. At {LOW} s a busy resolver asks 1,440 times a day; at {span(st.ttl)} it asks {(86_400 / st.ttl).toLocaleString("en-US")} {st.ttl === 86_400 ? "time" : "times"}.</p>}
          <p className="pg-takeaway">
            {o.worst === 0
              ? "Create a name first and mention it afterwards."
              : enough
                ? "You waited out the old TTL before the change. Only short copies were left."
                : st.lead
                  ? `Lowering came too late for copies made before it. Lower at least ${span(st.ttl)} ahead, one full old TTL.`
                  : "The copies ran for the TTL they were made with. Changing the record does not reach them."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Julia Evans, DNS “propagation” is actually caches expiring", href: "https://jvns.ca/blog/2021/12/06/dns-doesn-t-propagate/" },
        { title: "Mess With DNS", href: "https://messwithdns.net/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ndc-set { display: grid; gap: 6px; align-content: start; min-width: 0; }
.ndc-time { display: grid; gap: 4px; }
.ndc-time input { width: 100%; accent-color: var(--accent); min-height: 28px; margin: 0; }
.ndc-time b { font-family: var(--f-code); }
.ndc-counts { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0; font-size: .84rem; }
.ndc-counts i { display: inline-block; width: 10px; height: 10px; margin-right: 6px; border: 1px solid var(--ink-2); }
.ndc-counts .old, .ndc-bar .old { background: var(--accent); }
.ndc-counts .dead, .ndc-bar .dead { background: var(--pain); }
.ndc-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.ndc-rows li { display: grid; grid-template-columns: minmax(0, 1fr) 44px; gap: 8px; align-items: center; }
.ndc-bar { position: relative; display: flex; height: 13px; border: 1px solid var(--line); background: var(--surface); }
.ndc-bar i { display: block; height: 100%; }
.ndc-bar u { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: var(--ink); }
.ndc-rows code { background: none; padding: 0; font-size: .7rem; }
.ndc-rows code.dead { color: var(--pain); }
.ndc-rows code.new { color: var(--good); }
`;
