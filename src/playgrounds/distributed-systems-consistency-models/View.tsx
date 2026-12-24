"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CLIENTS, LEN, MODELS, RULES, SPAN, canMove, choices, init, judge, nextValue, op, opName, step, strongest,
  type Client, type Goal, type ModelId, type OpId, type Rule, type State, type Verdict,
} from "./model";

const WHO: Record<Client, string> = { A: "A · risk desk", B: "B · fraud rules", C: "C · payout worker", D: "D · payout worker" };
const NAME: Record<ModelId, string> = { linearizable: "Linearizable", sequential: "Sequential", causal: "Causal", eventual: "Eventual" };
const RULE: Record<ModelId, string> = {
  linearizable: "One order for everyone, and it follows the clock.",
  sequential: "One order for everyone. Each client's own steps stay in order; the clock does not count.",
  causal: "Each client may see its own order, but an effect never comes before its cause.",
  eventual: "The copies agree some time after the writes stop. No promise until then.",
};
const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "fixed", title: "Make every model accept it by moving one bar and changing no value", note: "a read that overlaps a write may return the old value or the new one" },
  { id: "split", title: "Find a history that causal allows and sequential rejects", note: "two readers saw two unrelated writes in opposite orders" },
  { id: "cause", title: "Find a history that even causal rejects", note: "someone saw an effect, then went back to before its cause" },
];
const RULE_NAME: Record<Rule, string> = { majority: "Needs a majority", local: "Always answers" };
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

function why(st: State, m: ModelId, v: Verdict): string {
  const names = (ids: OpId[]) => ids.map((id) => opName(op(st, id)));
  if (m === "eventual") return "Nothing in a finite history can break it.";
  if (!v.ok) return `${v.client ? `Client ${v.client} has no valid order. ` : ""}These cannot be put in order: ${names(v.core).join(", ")}.`;
  if (m === "causal") {
    const c = v.views.find((x) => x.client === "C")!, d = v.views.find((x) => x.client === "D")!;
    const writes = (ids: OpId[]) => ids.filter((id) => op(st, id).kind === "w").map((id) => op(st, id).value).join(", then ");
    return `C can see the writes as ${writes(c.order)}. D can see them as ${writes(d.order)}.`;
  }
  return `One order that works: ${names(v.order).join(", ")}.`;
}

export default function ConsistencyPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<ModelId | null>(null);
  const verdicts = MODELS.map((m) => ({ m, v: judge(st.ops, m) }));
  const failing = st.checked ? verdicts.filter((x) => !x.v.ok) : [];
  const core = new Set(failing.length ? failing[failing.length - 1].v.core : []);
  const sel = op(st, st.selected);
  const { cap } = st;
  const maj = cap.stores.majority, loc = cap.stores.local;
  const top = strongest(st.ops);

  return (
    <PgFrame title="Which models allow this history?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<ModelId>
        question="A payout limit goes from 100 to 500 to 50. The change to 50 is confirmed. After that, payout worker C still reads 500, and later reads 50. What is the strongest model that allows this?"
        options={MODELS.slice(0, 3).map((m) => ({ value: m, label: NAME[m] }))}
        value={guess} onChange={setGuess} revealed={st.checked} answer="sequential"
        explain={<>In the opening history, C&apos;s first read can be placed before the change to 50, so one order explains what everybody saw. By the clock it happened after, so linearizable says no.</>}
      />

      <div className="pg-req">
        <span className="label">The history · click a bar to pick it</span>
        <div className="dscon-lines">
          {CLIENTS.map((c) => (
            <div key={c} className="dscon-row">
              <span className="pg-place">{WHO[c]}</span>
              <div className="dscon-track">
                {st.ops.filter((o) => o.client === c).map((o) => (
                  <button key={o.id} aria-pressed={st.selected === o.id} aria-label={`${opName(o)}, from ${o.start} to ${o.start + LEN}`}
                    className={`dscon-op ${o.kind}${core.has(o.id) ? " bad" : ""}`}
                    style={{ left: `${(o.start / SPAN) * 100}%`, width: `${(LEN / SPAN) * 100}%` }}
                    onClick={() => dispatch({ type: "select", id: o.id })}>{o.kind === "w" ? "W" : "R"}{o.value}</button>
                ))}
              </div>
            </div>
          ))}
          <p className="dscon-small muted">Time runs left to right. W is a write, R is a read, and a bar lasts from the request to the answer. {core.size > 0 && "Red bars cannot be put in any order that fits."}</p>
        </div>
        <div className="pg-actions">
          <span className="dscon-small"><b>{opName(sel)}</b></span>
          <PgButton disabled={!canMove(st, -1)} onClick={() => dispatch({ type: "move", by: -1 })}>◀ Earlier</PgButton>
          <PgButton disabled={!canMove(st, 1)} onClick={() => dispatch({ type: "move", by: 1 })}>Later ▶</PgButton>
          {sel.kind === "r" && <PgChoice<string> label={`Value returned to ${sel.client}`} value={String(sel.value)} options={choices(sel.id).map((v) => ({ value: String(v), label: `returns ${v}` }))} onChange={(v) => dispatch({ type: "value", value: Number(v) })} />}
        </div>
        {!st.checked && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "check" })}>Check the history</PgButton></div>}
      </div>

      {st.checked && (
        <div className="dscon-models" aria-live="polite">
          {verdicts.map(({ m, v }) => (
            <section key={m} className={`dscon-model ${v.ok ? "ok" : "no"}`} aria-label={NAME[m]}>
              <header><b>{NAME[m]}</b><span className={"pg-status" + (v.ok ? " done" : "")}>{v.ok ? "allows it" : "rejects it"}</span></header>
              <p className="dscon-small muted">{RULE[m]}</p>
              <p className="dscon-small">{why(st, m, v)}</p>
            </section>
          ))}
        </div>
      )}

      <div className="pg-req">
        <span className="label">Try to: {st.done.length} of {GOALS.length}</span>
        <ul className="dscon-list">{GOALS.map((g) => {
          const got = st.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
        {st.done.includes("cause") && !st.done.includes("split") && <p className="dscon-small">Now make B read 100. Its write no longer depends on A&apos;s.</p>}
      </div>

      <div className="pg-req">
        <span className="label">Now cut the network · the same requests under two rules</span>
        <p className="dscon-small">The limit has three replicas, two in East and one in West. Cut the link, then change the limit in East and read it in West.</p>
        <div className="pg-actions">
          <PgButton primary={!cap.everCut} onClick={() => dispatch({ type: "link" })}>{cap.cut ? "Reconnect the sites" : "Cut the link"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "request", site: "east", kind: "w" })}>East: set {nextValue(cap)}</PgButton>
          <PgButton onClick={() => dispatch({ type: "request", site: "east", kind: "r" })}>East: read</PgButton>
          <PgButton onClick={() => dispatch({ type: "request", site: "west", kind: "w" })}>West: set {nextValue(cap)}</PgButton>
          <PgButton onClick={() => dispatch({ type: "request", site: "west", kind: "r" })}>West: read</PgButton>
        </div>
      </div>
      <div className="pg-sides">
        {RULES.map((r) => {
          const s = cap.stores[r];
          return (
            <section key={r} className="pg-side" aria-label={RULE_NAME[r]}>
              <header><h4>{RULE_NAME[r]}</h4></header>
              <div className={"dscon-sites" + (cap.cut ? " cut" : "")}>
                <span>East ×2 <b>{s.east.value}</b></span><i aria-hidden="true">{cap.cut ? "✗" : "↔"}</i><span>West ×1 <b>{s.west.value}</b></span>
              </div>
              <p className="dscon-small" aria-live="polite">{s.last}</p>
              <dl className="pg-stats">
                <div><dt>Answered</dt><dd>{s.answered}</dd></div>
                <div className={s.refused ? "bad" : ""}><dt>Refused</dt><dd>{s.refused}</dd></div>
                <div className={s.stale ? "bad" : ""}><dt>Old value</dt><dd>{s.stale}</dd></div>
                <div className={s.dropped ? "bad" : ""}><dt>Lost write</dt><dd>{s.dropped}</dd></div>
              </dl>
            </section>
          );
        })}
      </div>

      {st.checked && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your history shows</span>
          <p>The strongest model that allows your history is {NAME[top].toLowerCase()}, after {n(st.edits, "change")}.
            {cap.everCut && cap.requests > 0 && ` Of your ${n(cap.requests, "request")}, the majority rule refused ${maj.refused} and gave ${n(maj.stale, "old value")}. The rule that always answers refused ${loc.refused}, gave ${n(loc.stale, "old value")} and lost ${n(loc.dropped, "confirmed write")}.`}</p>
          <p className="pg-takeaway">A model is a list of histories you agree to accept. Linearizable accepts the fewest. To keep it while the network is cut, some replicas must refuse to answer. That choice is what CAP is about.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Visualizing Linearizability by Michael Whittaker", href: "https://mwhittaker.github.io/blog/visualizing_linearizability" },
        { title: "Porcupine's history visualiser", href: "https://github.com/anishathalye/porcupine" },
        { title: "Jepsen's map of consistency models", href: "https://jepsen.io/consistency" },
      ]} />
      <style>{`
        .dscon-small { font-size: .88rem; margin: 0; }
        .dscon-lines { display: grid; gap: 8px; }
        .dscon-row { display: grid; gap: 2px; }
        .dscon-track { position: relative; height: 32px; border-bottom: 1px solid var(--line); background: var(--surface); }
        .dscon-op { position: absolute; top: 3px; height: 26px; padding: 0; border: 1px solid var(--ink-2); background: var(--bg); color: var(--ink); font-family: var(--f-code); font-variation-settings: "wdth" 87.5; font-size: .68rem; overflow: hidden; transition: left .2s; }
        .dscon-op.w { border-color: var(--accent); color: var(--accent); }
        .dscon-op.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .dscon-op[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: 1px; }
        .dscon-models { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 8px; }
        .dscon-model { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--bg); padding: 8px 10px; display: grid; gap: 4px; align-content: start; }
        .dscon-model.no { border-left-color: var(--pain); }
        .dscon-model header { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; flex-wrap: wrap; }
        .dscon-list { list-style: none; padding-left: 0 !important; }
        .dscon-list li.got { color: var(--good); }
        .dscon-sites { display: flex; justify-content: space-between; gap: 6px; font-size: .88rem; border: 1px solid var(--line); padding: 6px 8px; background: var(--surface); }
        .dscon-sites i { font-style: normal; color: var(--accent); }
        .dscon-sites.cut i { color: var(--pain); }
        @media (prefers-reduced-motion: reduce) { .dscon-op { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
