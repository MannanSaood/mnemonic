"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, POSSIBLE, SIGNALS, WAITS, found, handler, init, judge, loader, revealed, signalText, step, swapSeen, usesChannel, waitText,
  type Guess, type Kind, type Line, type Signal, type Wait,
} from "./model";

const CSS = `
.gmm-lanes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(74px, .45fr) minmax(0, 1fr); gap: 8px; align-items: center; }
.gmm-lane { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; align-self: stretch; }
.gmm-name { font-family: var(--f-code); font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; font-weight: 700; }
.gmm-line { font-family: var(--f-code); font-size: .76rem; border: 1px solid var(--line); background: var(--bg); padding: 6px; overflow-wrap: anywhere; }
.gmm-line.data { border-left: 3px solid var(--accent); }
.gmm-line.sync { border-style: dashed; border-color: var(--accent); }
.gmm-line.path { background: var(--good-bg); border-color: var(--good); }
.gmm-line.lost { background: var(--pain-bg); border-color: var(--pain); }
.gmm-mid { text-align: center; font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); display: grid; gap: 4px; justify-items: center; }
.gmm-mid i { display: block; width: 100%; border-top: 2px dashed var(--line); }
.gmm-mid.edge { color: var(--good); } .gmm-mid.edge i { border-top: 3px solid var(--good); }
.gmm-mid.cut { color: var(--pain); } .gmm-mid.cut i { border-top-color: var(--pain); }
.gmm-pick { display: grid; gap: 4px; }
.gmm-out { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
.gmm-out li { border-left: 3px solid var(--good); background: var(--good-bg); padding: 4px 8px; font-size: .94rem; }
.gmm-out li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.gmm-tries { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; }
.gmm-tries li { font-family: var(--f-code); font-size: .68rem; border: 1px solid var(--pain); padding: 2px 6px; overflow-wrap: anywhere; }
.gmm-tries li.ordered { border-color: var(--good); } .gmm-tries li.either { border-color: var(--accent); }
.gmm-fresh { animation: pg-hop .3s var(--ease) both; }
@media (max-width: 640px) {
  .gmm-lanes { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) { .gmm-fresh { animation: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "full", label: "Always the full table" },
  { value: "broken", label: "Perhaps no table, or it loops forever" },
  { value: "arm", label: "Full on x86, perhaps not on Arm" },
];
const HEAD: Record<Kind, string> = {
  ordered: "Guaranteed. The read must see the write.",
  either: "No race, but the order is open.",
  race: "Data race. Nothing orders the read after the write.",
  stuck: "Somebody waits forever.",
  panic: "This can panic.",
};
const SHORT: Record<Kind, string> = { ordered: "guaranteed", either: "either order", race: "race", stuck: "stuck", panic: "panic" };

function Lane({ name, lines, cls }: { name: string; lines: Line[]; cls: (l: Line) => string }) {
  return (
    <div className="gmm-lane">
      <span className="gmm-name">{name}</span>
      {lines.map((l) => <code key={l.id} className={"gmm-line " + (l.id === "write" || l.id === "read" ? "data" : "sync") + " " + cls(l)}>{l.text}</code>)}
    </div>
  );
}

export default function GoMemoryModel() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const v = judge(st);
  const good = v.kind === "ordered" || v.kind === "either";
  const cls = (l: Line) => {
    if (!st.asked) return "";
    if (good) return l.id === "lock" || l.id === "unlock" ? "" : "path";
    return l.id === "write" || l.id === "read" ? "lost" : "";
  };
  const count = (k: Kind) => st.tries.filter((t) => t.kind === k).length;
  return (
    <PgFrame title="Edge finder" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        One goroutine fills a price table. Another prices an order from it. You choose the line that announces the table and the line that waits.{" "}
        <b>Find pairs where Go guarantees that the handler sees the full table.</b>
      </p>

      <PgPredict<Guess>
        question="The loader fills the table and then sets a plain ready = true. The handler loops until ready is true, then reads. What can it get?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="A plain bool draws no edge between the goroutines. Go does not promise the table, and does not promise that the loop ever ends. That is true on every CPU, because the compiler is bound by the same rules."
      />

      <div className="gmm-pick"><span className="label">Loader announces with</span>
        <PgChoice<Signal> label="Loader announces with" value={st.signal} options={SIGNALS.map((x) => ({ value: x, label: signalText[x] }))} onChange={(signal) => dispatch({ type: "set", signal })} /></div>
      <div className="gmm-pick"><span className="label">Handler waits with</span>
        <PgChoice<Wait> label="Handler waits with" value={st.wait} options={WAITS.map((x) => ({ value: x, label: waitText[x] }))} onChange={(wait) => dispatch({ type: "set", wait })} /></div>
      {usesChannel(st) && (
        <div className="gmm-pick"><span className="label">The channel</span>
          <PgChoice<"0" | "1"> label="Channel capacity" value={st.cap === 0 ? "0" : "1"} options={[{ value: "0", label: "unbuffered" }, { value: "1", label: "buffer of 1" }]} onChange={(c) => dispatch({ type: "set", cap: c === "0" ? 0 : 1 })} /></div>
      )}
      <div className="gmm-pick"><span className="label">Order in the loader</span>
        <PgChoice<"first" | "late"> label="Order in the loader" value={st.late ? "late" : "first"} options={[{ value: "first", label: "fill, then announce" }, { value: "late", label: "announce, then fill" }]} onChange={(o) => dispatch({ type: "set", late: o === "late" })} /></div>

      <div className="gmm-lanes">
        <Lane name="Loader goroutine" lines={loader(st)} cls={cls} />
        <div className={"gmm-mid" + (st.asked ? (v.edge ? " edge" : " cut") : "")}>
          <i />{st.asked ? (v.edge ? "synchronized before" : "no edge") : "edge?"}
        </div>
        <Lane name="Handler goroutine" lines={handler(st)} cls={cls} />
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "ask" })}>What does Go promise?</PgButton></div>

      {st.asked && (
        <div className={"pg-card" + (reduced ? "" : " gmm-fresh")} role="status">
          <b>{HEAD[v.kind]}</b>
          <span className="label">The read may return</span>
          <ul className="gmm-out">{v.outcomes.map((o) => <li key={o.text} className={o.bad ? "bad" : ""}>{o.text}</li>)}</ul>
          <p className="pg-note">{v.why}</p>
        </div>
      )}

      {st.tries.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your pairs</span>
          <ul className="gmm-tries">
            {st.tries.map((t) => (
              <li key={t.key} className={t.kind}>{signalText[t.signal]} · {waitText[t.wait]}{usesChannel(t) ? ` · cap ${t.cap}` : ""}{t.late ? " · filled late" : ""}: {SHORT[t.kind]}</li>
            ))}
          </ul>
          <p>
            You asked about {st.tries.length} program{st.tries.length === 1 ? "" : "s"}: {count("ordered")} guaranteed, {count("race")} with a race, {count("stuck") + count("panic") + count("either")} other.
            You have found {found(st)} of the {POSSIBLE} pairs that work.
            {swapSeen(st) && " You also saw one buffer slot remove a guarantee."}
          </p>
          <p className="pg-takeaway">
            {found(st) === 0
              ? "Look for a pair where one line can only finish after the other. That is what draws an edge."
              : "The read is safe when you can trace a path: down the loader from the write to the signal, across one edge, down the handler to the read. Take away any part and Go promises nothing, however long you wait."}
          </p>
        </div>
      )}
      <p className="pg-note">This applies the rules of the Go memory model. It lists what is allowed, not how often it happens. A program with a race can print the right answer for years.</p>

      <PgSources links={[
        { title: "The Go Memory Model", href: "https://go.dev/ref/mem" },
        { title: "Updating the Go Memory Model by Russ Cox", href: "https://research.swtch.com/gomm" },
      ]} />
    </PgFrame>
  );
}
