"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GROUP, MAX_KEYS, STEPS, WRITES, blocked, canStep, everyOrder, init, limit, raceDone, stale, step, type State, type Who } from "./model";

type Guess = "same" | "updated" | "old";
const FREE = everyOrder(false);

function Table({ st, dispatch }: { st: State; dispatch: (a: { type: "hold"; key: string }) => void }) {
  const start = st.ranges[0]?.start;
  return (
    <div className="gimp-groups">
      {Array.from({ length: st.slots.length / GROUP }, (_, g) => (
        <div key={g} className="gimp-group" role="group" aria-label={`Group ${g}`}>
          {st.slots.slice(g * GROUP, g * GROUP + GROUP).map((k, i) => {
            const at = g * GROUP + i;
            const held = st.held !== null && st.held.table === st.table && st.held.slot === at;
            const cls = [held && "held", start === at && "start"].filter(Boolean).join(" ");
            return k === null
              ? <span key={i} className={"empty" + (start === at ? " start" : "")} aria-label={`slot ${at}, empty`}>{at}</span>
              : <button key={i} className={cls} onClick={() => dispatch({ type: "hold", key: k })} aria-pressed={held} title={`Hold the address of ${k}'s entry`}>{k}</button>;
          })}
        </div>
      ))}
    </div>
  );
}

function Writer({ st, who, go }: { st: State; who: Who; go: () => void }) {
  const r = st.race, pc = r.pc[who];
  return (
    <div className="pg-side">
      <header><h4>Writer {who}</h4><span className={"pg-status" + (pc === STEPS.length && !r.fatal ? " done" : "")}>{r.fatal === who ? "fatal error" : r.fatal ? "killed" : blocked(r, who) ? "waits for the lock" : pc === STEPS.length ? "done" : ""}</span></header>
      <ol className="gimp-steps">
        {STEPS.map((t, i) => <li key={t} className={i < pc ? (r.fatal === who && i === pc - 1 ? "bad" : "done") : i === pc && !r.fatal ? "next" : ""}>{t}{i === 3 ? `: ${WRITES[who]}` : ""}</li>)}
      </ol>
      <PgButton primary disabled={!canStep(r, who)} onClick={go}>Next step of {who}</PgButton>
    </div>
  );
}

function RaceNote({ st }: { st: State }) {
  const r = st.race;
  const n = r.slots.filter((k) => k !== null).length;
  if (r.fatal) return <p className="gimp-note bad"><b>fatal error: concurrent map writes.</b> Writer {r.fatal} found the flag {r.pc[r.fatal] === 1 ? "already set" : "cleared under it"}. {n === 1 && r.pc.A >= 4 && r.pc.B >= 4 ? "Both writers had picked slot 0, so one entry was already lost. " : ""}The process exits, and recover cannot stop it.</p>;
  if (raceDone(r)) return <p className="gimp-note">Both entries are stored. {r.mutex ? "The mutex let one writer finish before the other began, so the flag was never needed." : `You found one of the ${FREE.orders - FREE.fatal} safe orders. The other ${FREE.fatal} of ${FREE.orders} crash.`}</p>;
  return <p className="gimp-note">Flag: <b>{r.flag}</b>. Slots: {r.slots.slice(0, 3).map((k) => k ?? "empty").join(", ")} …</p>;
}

export default function MapsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const old = stale(st);
  const goals: [string, boolean][] = [
    ["Make the address you hold point at memory the map no longer uses", st.found.stale],
    ["Get two different orders from the same map", st.found.orders],
    ["Crash the process with two writers", st.found.fatal],
    ["Get both writes in with the mutex on", st.found.safe],
  ];
  return (
    <PgFrame title="Inside one small map" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Suppose Go let you keep p, the address of stats[acme]. The map has 8 slots and 6 entries. You insert 3 more tenants, then write through p. What changes?"
        options={[{ value: "same", label: "acme's entry in the map" }, { value: "updated", label: "Go moves p along, so the map" }, { value: "old", label: "Memory the map no longer reads" }]}
        value={guess} onChange={setGuess} revealed={st.found.stale} answer="old"
        explain={<>The ninth entry did not fit. The map allocated a bigger table and copied every entry, so p still names the old slot. Go avoids the problem by making &amp;m[k] a compile error.</>}
      />

      <div className="pg-card">
        <span className="label">The map: {st.used} entries, {st.slots.length} slots, table {st.table}</span>
        <Table st={st} dispatch={dispatch} />
        <div className="pg-actions">
          <PgButton primary disabled={st.used >= MAX_KEYS} onClick={() => dispatch({ type: "insert" })}>Insert a tenant</PgButton>
          <PgButton onClick={() => dispatch({ type: "range" })}>range over it</PgButton>
        </div>
        <p className={"gimp-note" + (old ? " bad" : "")} aria-live="polite">
          {st.held && (old
            ? <>p holds table {st.held.table}, slot {st.held.slot}. {st.held.key} now lives in table {st.table}, slot {st.slots.indexOf(st.held.key)}. <b>p is stale.</b></>
            : <>p points at {st.held.key} in table {st.held.table}, slot {st.held.slot}. Click another entry to hold that one.</>)}
          {" "}{st.used >= limit(st.slots.length) ? "The next insert will not fit." : `Room for ${limit(st.slots.length) - st.used} more before the map moves.`}
        </p>
        {st.ranges.length > 0 && (
          <ol className="gimp-ranges" aria-live="polite">
            {st.ranges.map((r, i) => <li key={st.draws - i}><b>range {st.draws - i}, from slot {r.start}:</b> {r.keys.slice(0, 6).join(", ")}{r.keys.length > 6 ? " …" : ""}</li>)}
          </ol>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Two goroutines write to a new map. You are the scheduler.</span>
        <PgChoice<"off" | "on"> label="Lock" value={st.race.mutex ? "on" : "off"} onChange={(v) => dispatch({ type: "mutex", on: v === "on" })}
          options={[{ value: "off", label: "No lock" }, { value: "on", label: "sync.Mutex around the write" }]} />
        <div className="pg-sides">
          {(["A", "B"] as Who[]).map((w) => <Writer key={w} st={st} who={w} go={() => dispatch({ type: "advance", who: w })} />)}
        </div>
        <div aria-live="polite"><RaceNote st={st} /></div>
        <div className="pg-actions"><PgButton disabled={st.race.order.length === 0} onClick={() => dispatch({ type: "again" })}>Try another order</PgButton></div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your map, in your numbers</span>
        <p>
          {st.used} inserts put the map in table {st.table} with {st.slots.length} slots, and growth copied <b>{st.moved}</b> entries on the way.{" "}
          {st.draws > 0 && <>You ranged {st.draws} {st.draws === 1 ? "time" : "times"}{st.found.orders ? " and got more than one order" : ""}. </>}
          Without a lock, {FREE.fatal} of the {FREE.orders} ways to interleave two writes end the process in this model.
        </p>
        <p className="pg-takeaway">Entries live in slots that the map moves when it grows, so it hands out no addresses, promises no order and allows one writer at a time.</p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="gimp-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "the Go blog on Swiss table maps", href: "https://go.dev/blog/swisstable" },
        { title: "VictoriaMetrics on Go maps", href: "https://victoriametrics.com/blog/go-map/" },
      ]} />
      <style>{`
        .gimp-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 8px; }
        .gimp-group { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2px; border: 1px solid var(--line); padding: 3px; background: var(--surface); }
        .gimp-group > * { font-family: var(--f-code); font-size: .64rem; min-height: 26px; padding: 0 2px; display: grid; place-items: center; overflow: hidden; min-width: 0; border: 1px solid var(--line); background: var(--accent); color: var(--accent-ink); }
        .gimp-group > .empty { background: transparent; border-style: dashed; color: var(--ink-2); }
        .gimp-group > .held { outline: 3px solid var(--ink); outline-offset: -3px; }
        .gimp-group > .start { box-shadow: inset 0 -5px 0 var(--hl); }
        .gimp-note { margin: 0; font-size: .94rem; }
        .gimp-note.bad { color: var(--pain); }
        .gimp-ranges { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-family: var(--f-code); font-size: .7rem; }
        .gimp-steps { margin: 0; padding-left: 1.4em; display: grid; gap: 3px; font-size: .88rem; color: var(--ink-2); }
        .gimp-steps li.next { color: var(--ink); font-weight: 600; }
        .gimp-steps li.done { color: var(--good); }
        .gimp-steps li.bad { color: var(--pain); font-weight: 600; }
        .gimp-goals { list-style: none; padding-left: 0 !important; }
        .gimp-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
