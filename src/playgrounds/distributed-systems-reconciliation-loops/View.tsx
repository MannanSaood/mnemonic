"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BOOT, KINDS, LAG, MAX_MINUTE, MAX_WANT, bootingOf, init, isReady, readyOf, step, stuck, type Goal, type Kind } from "./model";

const INFO: Record<Kind, { name: string; how: string }> = {
  ready: { name: "Counts what is ready", how: "Every minute it counts the ready machines and orders or deletes the difference." },
  memory: { name: "Keeps a count", how: "It holds a number in memory and changes it when a message says that a machine stopped." },
  compare: { name: "Compares names", how: "Every minute it compares the wanted names with all names in the provider's list, booting ones too." },
};
const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "swing", title: "Make the first one order far too many", note: "it does not see machines that are still booting" },
  { id: "short", title: "Leave the second one short for good", note: "its count is wrong and nothing checks it" },
  { id: "extra", title: "Make the second one keep too many", note: "after the restart it forgot its own orders" },
  { id: "refused", title: "Make the third one repeat an order", note: "the name is taken, so the provider refuses" },
  { id: "steady", title: "Kill, lose a message and restart, with the third one still right", note: "it had nothing to lose" },
];
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

export default function ReconciliationPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<"2" | "4" | "8" | null>(null);
  const over = s.minute >= MAX_MINUTE;
  const { ready, memory, compare } = s.fleets;
  const off = stuck(s);

  return (
    <PgFrame title="Three controllers, the same bad day" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<"2" | "4" | "8">
        question={`Six machines are wanted and two stop. A new one takes ${BOOT} minutes to boot. A controller counts the ready machines every minute and orders the difference. How many does it order?`}
        options={[{ value: "2", label: "2" }, { value: "4", label: "4" }, { value: "8", label: "8" }]}
        value={guess} onChange={setGuess} revealed={s.killed > 0 && ready.ordered >= 2 * BOOT} answer="8"
        explain={`For ${BOOT} minutes the new machines are booting and it does not count them. Each time it sees the same gap of two and orders two more.`}
      />

      <div className="pg-req">
        <span className="label">Minute {s.minute} · {s.want} machines wanted</span>
        <div className="pg-actions">
          <PgButton primary={s.killed === 0} disabled={over} onClick={() => dispatch({ type: "kill", n: 2 })}>Kill 2 machines</PgButton>
          <PgButton disabled={over} onClick={() => dispatch({ type: "kill", n: 1 })}>Kill 1</PgButton>
          <PgButton primary={s.killed > 0} disabled={over} onClick={() => dispatch({ type: "run", minutes: 1 })}>Run 1 minute</PgButton>
          <PgButton disabled={over} onClick={() => dispatch({ type: "run", minutes: 5 })}>Run 5 minutes</PgButton>
          <PgButton disabled={over} onClick={() => dispatch({ type: "restart" })}>Restart the controllers</PgButton>
        </div>
        <div className="pg-actions">
          <PgButton disabled={over || s.want <= 1} onClick={() => dispatch({ type: "want", n: s.want - 1 })}>Want one less</PgButton>
          <PgButton disabled={over || s.want >= MAX_WANT} onClick={() => dispatch({ type: "want", n: s.want + 1 })}>Want one more</PgButton>
        </div>
        <label className="dsrecon-small"><input type="checkbox" checked={!s.messages} onChange={() => dispatch({ type: "messages" })} /> Lose the &quot;machine stopped&quot; messages</label>
        <label className="dsrecon-small"><input type="checkbox" checked={s.late} onChange={() => dispatch({ type: "late" })} /> The provider&apos;s list is {LAG} minutes old</label>
        <p className="dsrecon-say" aria-live="polite">{over ? "The hour is over. Reset to start again." : s.last || "All three fleets are complete. Kill two machines, then let time run."}</p>
      </div>

      <div className="dsrecon-fleets">
        {KINDS.map((k) => {
          const f = s.fleets[k], up = readyOf(s, k), boot = bootingOf(s, k), total = f.machines.length;
          const right = total === s.want;
          return (
            <section key={k} className={"dsrecon-fleet" + (right ? "" : " wrong")} aria-label={INFO[k].name}>
              <h4>{INFO[k].name}</h4>
              <p className="muted dsrecon-small">{INFO[k].how}</p>
              <div className="dsrecon-row" role="img" aria-label={`${up} ready, ${boot} booting, ${s.want} wanted`}>
                {Array.from({ length: Math.max(total, s.want) }, (_, i) => {
                  const m = f.machines[i];
                  const c = !m ? "gap" : (isReady(m, s.minute) ? "up" : "boot") + (i >= s.want ? " extra" : "");
                  return <i key={i} className={`dsrecon-m ${c}`}>{m && !isReady(m, s.minute) ? m.readyAt - s.minute : ""}</i>;
                })}
              </div>
              <p className="dsrecon-count">{up} ready, {boot} booting. Ordered {f.ordered}, deleted {f.deleted}{k === "compare" && f.refused > 0 ? `, refused ${f.refused}` : ""}.
                {k === "memory" && <> It believes it has <b className={f.count !== total ? "dsrecon-bad" : ""}>{f.count}</b>.</>}</p>
            </section>
          );
        })}
        <p className="muted dsrecon-small">Filled is ready. A number is the minutes left to boot. An empty outline is a missing machine, and orange is one too many.</p>
      </div>

      <div className="pg-req">
        <span className="label">Try to: {s.done.length} of {GOALS.length}</span>
        <ul className="dsrecon-list">{GOALS.map((g) => {
          const got = s.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {s.killed > 0 && s.minute >= 5 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your {s.minute} minutes</span>
          <p>You killed {n(s.killed, "machine")}, lost {n(s.lost, "message")} and restarted the controllers {n(s.restarts, "time")}. The one that counts ready machines placed {n(ready.ordered, "order")} and deleted {ready.deleted}. The one with a count {off === 0 ? `placed ${n(memory.ordered, "order")}` : `is stuck with ${memory.machines.length} machines and believes it has ${memory.count}`}. The one that compares names placed {n(compare.ordered, "order")} and has {compare.machines.length} of {s.want}{compare.refused > 0 ? `, and the provider refused ${n(compare.refused, "repeat")}` : ""}.</p>
          <p className="pg-takeaway">A controller can forget everything if its work can be read from outside. Its list must include what is still under way, and an order must be safe to repeat.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Tim Hockin's talk on controllers, loops and events", href: "https://speakerdeck.com/thockin/kubernetes-controllers-are-they-loops-or-events" },
        { title: "the EC2 guide to idempotent requests", href: "https://docs.aws.amazon.com/ec2/latest/devguide/ec2-api-idempotency.html" },
      ]} />
      <style>{`
        .dsrecon-small { font-size: .88rem; margin: 0; }
        .dsrecon-say { min-height: 3em; }
        .dsrecon-fleets { display: grid; gap: 8px; }
        .dsrecon-fleet { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--bg); padding: 8px 12px; display: grid; gap: 6px; }
        .dsrecon-fleet.wrong { border-left-color: var(--pain); }
        .dsrecon-fleet h4 { margin: 0; font-family: var(--f-display); font-variation-settings: "wdth" 75; font-size: 1.1rem; text-transform: uppercase; }
        .dsrecon-row { display: flex; flex-wrap: wrap; gap: 4px; min-height: 26px; }
        .dsrecon-m { width: 26px; height: 26px; box-sizing: border-box; border: 1px solid var(--accent); font: 600 .75rem/24px var(--f-code); text-align: center; transition: background-color .25s; }
        .dsrecon-m.up { background: var(--accent); }
        .dsrecon-m.boot { border-style: dashed; color: var(--accent); }
        .dsrecon-m.gap { border-color: var(--line); }
        .dsrecon-m.extra { border-color: var(--pain); color: var(--pain); }
        .dsrecon-m.up.extra { background: var(--pain); }
        .dsrecon-count { margin: 0; font-size: .92rem; }
        .dsrecon-bad { color: var(--pain); }
        .dsrecon-list { list-style: none; padding-left: 0 !important; }
        .dsrecon-list li.got { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .dsrecon-m { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
