"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, LOCK_MINUTES, MODES, MODE_LABEL, PAUSE_MINUTES, PEOPLE, PREDICT_ANSWER, USERS,
  allowed, challengeDone, init, other, replay, step, time,
  type Action, type Field, type Mode, type Move, type State, type User, type World,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const FIELDS: Field[] = ["address", "phone"];

function Person({ u, w, dispatch }: { u: User; w: World; dispatch: (a: Action) => void }) {
  const p = PEOPLE[u], tab = w.tabs[u], go = (type: Exclude<Move["type"], "pause">) => dispatch({ type: "move", move: { type, user: u } });
  const can = (type: Exclude<Move["type"], "pause">) => allowed(w, { type, user: u });
  const holds = w.mode === "lock" && w.lock?.by === u;
  const status = tab ? (tab.refused ? "save refused" : tab.edited ? "changed, not saved" : "reading") : w.waitingSince[u] !== null ? "waiting" : "closed";
  return (
    <div className={"pg-side ofc-person" + (tab?.refused || w.waitingSince[u] !== null ? " bad" : "")}>
      <header><h4>{p.name}</h4><span className={"pg-status" + (tab && !tab.refused ? " done" : "")}>{status}</span></header>
      <p className="ofc-job">Has one job: {p.name} {p.job}.</p>
      {tab ? (
        <dl className="ofc-form">
          {FIELDS.map((f) => {
            const stale = tab.row[f] !== w.row[f] && f !== p.field;
            return <div key={f} className={f === p.field && tab.edited ? "mine" : stale ? "stale" : ""}><dt>{f}</dt><dd>{tab.row[f]}{stale && <em> old</em>}</dd></div>;
          })}
          <div><dt>read at</dt><dd>version {tab.row.version}{holds ? `, lock until ${time(w.lock!.until)}` : ""}</dd></div>
        </dl>
      ) : <p className="ofc-empty">{w.waitingSince[u] !== null ? `Turned away at ${time(w.waitingSince[u]!)}. Try again later.` : "The form is not open."}</p>}
      <div className="pg-actions">
        {can("open") && <PgButton onClick={() => go("open")}>{w.waitingSince[u] !== null ? "Try to open again" : "Open the customer"}<span className="ofc-sr"> as {p.name}</span></PgButton>}
        {can("edit") && <PgButton onClick={() => go("edit")}>Type the {p.field} ({p.minutes} min)</PgButton>}
        {can("save") && <PgButton primary onClick={() => go("save")}>Save<span className="ofc-sr"> as {p.name}</span></PgButton>}
        {can("redo") && <PgButton primary onClick={() => go("redo")}>Reload and type it again ({p.minutes} min)</PgButton>}
        {can("close") && <PgButton onClick={() => go("close")}>Close<span className="ofc-sr"> {p.name}&apos;s form</span></PgButton>}
      </div>
    </div>
  );
}

function Board({ st }: { st: State }) {
  const cells = (m: Mode) => { const t = replay(m, st.moves); return [
    [t.tally.erased ? plural(t.tally.erased, "change") : "none", t.tally.erased > 0],
    [String(t.tally.refused), t.tally.refused > 0],
    [USERS.filter((u) => t.waitingSince[u] !== null).map((u) => PEOPLE[u].name).join(", ") || "nobody", USERS.some((u) => t.waitingSince[u] !== null)],
  ] as [string, boolean][]; };
  return (
    <div className="ofc-scroll">
      <table className="ofc-table">
        <caption className="label">Your {plural(st.moves.length, "step")}, replayed under each design</caption>
        <thead><tr><th scope="col">Design</th><th scope="col">Erased, no error</th><th scope="col">Saves refused</th><th scope="col">Still turned away</th></tr></thead>
        <tbody>{MODES.map((m) => (
          <tr key={m} className={m === st.world.mode ? "on" : ""}><th scope="row">{MODE_LABEL[m]}</th>
            {cells(m).map(([v, bad], i) => <td key={i} className={bad ? (i === 0 ? "bad" : "warn") : ""}>{v}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function OfflineConcurrencyPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const w = st.world, t = w.tally, none = replay("none", st.moves).tally.erased;
  return (
    <PgFrame title="Two people, one customer" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Ana and Ben both work in support, and both can open the same customer. The form reads the row when it opens and writes all its fields when it is saved. You are both of them.</p>
      </div>

      <PgPredict
        question="Both open the customer. Ana corrects the address and saves. Then Ben adds a phone number and saves. What is in the row?"
        options={[{ value: "both", label: "Both changes" }, { value: "gone", label: "Only Ben's phone number" }, { value: "error", label: "Only Ana's address, and Ben sees an error" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>Only the phone number. Ben&apos;s form still held the address from before Ana&apos;s save, and it wrote that back. Both saves succeeded and each one was correct by itself. Now choose another design and the same steps run again.</>}
      />

      <div className="ofc-bar">
        <div><span className="label">What protects the row</span>
          <PgChoice<Mode> label="Design" value={w.mode} options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))} onChange={(m) => dispatch({ type: "mode", mode: m })} /></div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "morning" })}>Play the morning from the question</PgButton>
          <PgButton onClick={() => dispatch({ type: "move", move: { type: "pause" } })}>{PAUSE_MINUTES} minutes pass</PgButton>
          <PgButton onClick={() => dispatch({ type: "again" })} disabled={!st.moves.length}>Start the day over</PgButton>
        </div>
      </div>

      <div className={"ofc-row" + (t.erased ? " bad" : "")}>
        <span className="label">In the database, {time(w.clock)}</span>
        <dl>
          {FIELDS.map((f) => <div key={f}><dt>{f}</dt><dd>{w.row[f]}</dd></div>)}
          <div><dt>version</dt><dd>{w.row.version}</dd></div>
          {w.mode === "lock" && <div><dt>lock</dt><dd>{w.lock ? `${PEOPLE[w.lock.by].name}, ${w.clock < w.lock.until ? `until ${time(w.lock.until)}` : "run out"}` : "free"}</dd></div>}
        </dl>
      </div>

      <div className="pg-sides">{USERS.map((u) => <Person key={u} u={u} w={w} dispatch={dispatch} />)}</div>

      <div className="pg-log" aria-live="polite">
        {w.log.length === 0 && <p className="pg-empty">Open the customer as Ana to begin. A lock, when you use one, lasts {LOCK_MINUTES} minutes.</p>}
        {w.log.slice(0, 5).map((e, i) => <div key={e.id} className={"pg-entry" + (e.ok ? " ok" : " fail") + (i === 0 && !reduced ? " fresh" : "")}><p><b className="ofc-at">{time(e.at)}</b> {e.text}</p></div>)}
      </div>

      <div className="pg-grid">
        <Board st={st} />
        <div className="pg-card">
          <span className="label">Challenges</span>
          <ol className="ofc-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
        </div>
      </div>

      {st.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your day so far</span>
          <p>
            {none ? `With no protection, your steps erase ${plural(none, "change")} and nobody is told. ` : "Your steps never overlapped, so nothing is erased under any design. "}
            {w.mode === "version" && `With a version number, ${plural(t.refused, "save")} ${t.refused === 1 ? "was" : "were"} refused, and typing again cost ${plural(t.redone, "minute")}.`}
            {w.mode === "lock" && `With the lock, people waited ${plural(t.waited, "minute")} in total${t.refused ? `, and ${plural(t.refused, "save")} still came too late for the lock` : ""}.${USERS.filter((u) => w.waitingSince[u] !== null).map((u) => ` ${PEOPLE[u].name} is still waiting for ${PEOPLE[other(u)].name}.`).join("")}`}
          </p>
          <p className="pg-takeaway">Someone pays when two edits overlap. With no protection it is the person whose work disappears. With a version number it is the second to save. With a lock it is the second to arrive.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Martin Fowler's Optimistic Offline Lock", href: "https://martinfowler.com/eaaCatalog/optimisticOfflineLock.html" },
        { title: "his Pessimistic Offline Lock", href: "https://martinfowler.com/eaaCatalog/pessimisticOfflineLock.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ofc-bar { display: grid; gap: 10px; }
.ofc-bar > div:first-child { display: grid; gap: 4px; justify-items: start; }
.ofc-row { border: 1px solid var(--accent); background: var(--bg); padding: 8px 12px; display: grid; gap: 6px; }
.ofc-row.bad { border-color: var(--pain); }
.ofc-row dl { margin: 0; display: flex; flex-wrap: wrap; gap: 6px 22px; }
.ofc-row dt, .ofc-form dt { font-family: var(--f-code); font-size: .62rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.ofc-row dd, .ofc-form dd { margin: 0; font-family: var(--f-code); font-size: .85rem; }
.ofc-person { border-left-width: 3px; }
.ofc-person.bad { border-left-color: var(--pain); }
.ofc-job, .ofc-empty { margin: 0; font-size: .92rem; }
.ofc-empty { color: var(--ink-2); }
.ofc-form { margin: 0; display: grid; gap: 4px; }
.ofc-form div { display: grid; grid-template-columns: 5.5em minmax(0, 1fr); gap: 8px; align-items: baseline; padding: 2px 6px; }
.ofc-form .mine { background: var(--good-bg); }
.ofc-form .mine dd { color: var(--good); }
.ofc-form .stale { background: var(--pain-bg); }
.ofc-form .stale dd { color: var(--pain); }
.ofc-at { font-family: var(--f-code); font-size: .8rem; }
.ofc-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.ofc-scroll { overflow-x: auto; min-width: 0; }
.ofc-table { border-collapse: collapse; width: 100%; font-size: .84rem; }
.ofc-table caption { text-align: left; padding-bottom: 6px; }
.ofc-table th, .ofc-table td { border: 1px solid var(--line); padding: 5px 7px; text-align: left; vertical-align: top; }
.ofc-table thead th { font-family: var(--f-code); font-size: .62rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); background: var(--surface-2); font-weight: 500; }
.ofc-table tbody th { font-weight: 500; }
.ofc-table tr.on th[scope="row"] { color: var(--accent); font-weight: 600; }
.ofc-table td.bad { color: var(--pain); font-weight: 600; }
.ofc-table td.warn { font-weight: 600; }
.ofc-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.ofc-ch li.done { color: var(--good); }
`;
