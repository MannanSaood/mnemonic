"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, LABEL, ORDERS, hex, init, parts, step, type Kind, type Part } from "./model";

type Guess = "ok" | "undef" | "twice";
const PARTS: Part[] = ["main", "reader", "log"];

export default function LinkerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const ran = st.ran, all = parts(st.vendor);

  return (
    <PgFrame title="Link it yourself" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="main.o needs the reader library, and the reader needs log_write from the log library. You link in the order main.o, liblog.a, libreader.a. What happens?"
        options={[{ value: "ok", label: "It links" }, { value: "undef", label: "log_write is undefined" }, { value: "twice", label: "checksum is defined twice" }]}
        value={guess} onChange={setGuess} revealed={st.goals.order} answer="undef"
        explain="When the linker reads liblog.a, no open name is defined there, so it takes nothing from it. The reader asks for log_write afterwards, and the linker does not go back."
      />

      <div className="selflink-files">
        {PARTS.map((p) => (
          <div key={p}>
            <b>{LABEL[p]}</b>
            {all[p].objs.map((o) => {
              const taken = ran?.taken.includes(o.file);
              return (
                <div key={o.file} className={"selflink-obj" + (ran ? (taken ? " in" : " out") : "")}>
                  <code>{o.file}{ran ? (taken ? " (taken)" : " (left out)") : ""}</code>
                  {o.defs.map((d) => <span key={d.name}>defines {d.name}{d.kind !== "strong" ? ` (${d.kind})` : ""}</span>)}
                  {o.holes.map((h) => <span key={h.name} className="need">needs {h.name}</span>)}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <PgChoice<string> label="Command line" value={st.order.join()} onChange={(v) => dispatch({ type: "order", order: v.split(",") as Part[] })} options={ORDERS.map((o) => ({ value: o.join(), label: o.join(", ") }))} />
      <PgChoice<Kind> label="The vendor's checksum" value={st.vendor} onChange={(vendor) => dispatch({ type: "vendor", vendor })} options={[{ value: "strong", label: "ordinary" }, { value: "weak", label: "weak" }, { value: "static", label: "static" }]} />
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "link" })}>Link</PgButton></div>

      {ran && (
        <div className={"selflink-out" + (ran.outcome === "ok" ? "" : " bad")} aria-live="polite">
          <ol>{ran.lines.map((l) => <li key={l}>{l}</li>)}</ol>
          <p><b>{ran.outcome === "ok" ? `Linked. checksum comes from ${ran.checksum}.` : `Error: ${ran.message}`}</b></p>
          {ran.patches.map((p) => (
            <dl key={p.file}>
              <dt>{p.file}, the 4 bytes at {hex(p.at)}</dt>
              <dd><code>00 00 00 00</code> becomes <code className="new">{p.bytes}</code></dd>
              <dd>{p.name} at {hex(p.target)} minus the end of the call at {hex(p.next)} is {hex(p.value)}</dd>
            </dl>
          ))}
        </div>
      )}

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="selflink-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {ran && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            With {st.order.map((p) => LABEL[p]).join(", ")} the linker took {ran.taken.length} of 4 object files.{" "}
            {ran.outcome === "undefined" ? "A library is read for what is missing at that moment, so it belongs after the file that uses it."
              : ran.outcome === "duplicate" ? "It took log.o for log_write and got its checksum as well. Files are taken whole."
                : "Your checksum stayed in charge, because the vendor's could not compete with it."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "David Drysdale, Beginner's guide to linkers", href: "https://www.lurklurk.org/linkers/linkers.html" },
        { title: "System V ABI, symbol table", href: "https://refspecs.linuxfoundation.org/elf/gabi4+/ch4.symtab.html" },
      ]} />

      <style>{`
        .selflink-files { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); gap: 10px; }
        .selflink-files b { font-family: var(--f-code); font-size: .84rem; }
        .selflink-obj { border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); padding: 6px 8px; margin-top: 5px; display: grid; gap: 2px; font-size: .82rem; }
        .selflink-obj code { background: none; padding: 0; font-size: .8rem; }
        .selflink-obj span { color: var(--ink-2); overflow-wrap: anywhere; }
        .selflink-obj .need { color: var(--accent); }
        .selflink-obj.in { border-left-color: var(--good); }
        .selflink-obj.out { border-style: dashed; }
        .selflink-out { border: 1px solid var(--line); border-left: 4px solid var(--good); background: var(--surface); padding: 8px 12px; font-size: .9rem; }
        .selflink-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .selflink-out ol { margin: 0; padding-left: 1.4em !important; }
        .selflink-out li { margin: 2px 0; }
        .selflink-out p { margin: 6px 0; overflow-wrap: anywhere; }
        .selflink-out dl { margin: 6px 0 0; font-size: .84rem; }
        .selflink-out dt { font-family: var(--f-code); font-size: .8rem; }
        .selflink-out dd { margin: 0; }
        .selflink-out .new { color: var(--good); }
        .selflink-goals { list-style: none !important; padding-left: 0 !important; }
        .selflink-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
