"use client";
import { memo, useLayoutEffect, useRef, useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, MOVE, NOTES, PREDICT_ANSWER, START, init, judge, keyOf, revealed, step, type Action, type Customer, type KeyKind, type Move, type Predict } from "./model";

/** A real row. The note and its owner are React state, so they follow the identity of the row. */
function CustomerRow({ customer, first, showKey }: { customer: Customer; first: boolean; showKey: string }) {
  const [note, setNote] = useState(first ? NOTES[customer.id] ?? "" : "");
  const [owner, setOwner] = useState<string | null>(first ? customer.name : null);
  const wrong = note !== "" && owner !== null && owner !== customer.name;
  return (
    <li className={wrong ? "wrong" : ""} data-now={customer.name} data-owner={owner ?? ""} data-note={note}>
      <code>{showKey}</code>
      <span><b>{customer.name}</b> <i>{customer.waitMin} min</i></span>
      <input aria-label={`Note for ${customer.name}`} value={note} placeholder="write a note" onChange={(e) => { setNote(e.target.value); setOwner(customer.name); }} />
      <em>{wrong ? `written for ${owner}` : ""}</em>
    </li>
  );
}

/** memo: only a change of the list renders it, not the report that follows. */
const CustomerList = memo(function CustomerList({ list, kind, round, move, send }: { list: Customer[]; kind: KeyKind; round: number; move: Move | null; send: (a: Action) => void }) {
  const box = useRef<HTMLUListElement>(null);
  const read = () => [...box.current!.children].map((li) => { const d = (li as HTMLElement).dataset; return { now: d.now!, owner: d.owner || null, note: d.note! }; });
  const before = useRef<ReturnType<typeof read>>([]);
  const measured = useRef(0);
  useLayoutEffect(() => {
    const rows = read();
    if (round > 0 && measured.current !== round && move) {
      const old = before.current;
      const gone = move === "first" ? old.find((r) => r.owner && !list.some((c) => c.name === r.owner)) : undefined;
      send({ type: "seen", seen: { move, kind, rows, notesBefore: old.filter((r) => r.note).length, removedNote: !!gone?.note } });
    }
    measured.current = round;
    before.current = rows; // what the next change starts from
  }, [round, move, kind, list, send]);
  return (
    // Typing changes a row and not this list, so read the rows again once React has updated them.
    <div onInput={() => requestAnimationFrame(() => { if (box.current) before.current = read(); })}>
      <ul ref={box} className="rkey-list">
        {list.map((c, i) => { const key = keyOf(kind, c, i, round); return <CustomerRow key={key} customer={c} first={round === 0} showKey={kind === "random" ? "random" : key} />; })}
      </ul>
    </div>
  );
});

function MessageForm({ to, send }: { to: Customer; send: (a: Action) => void }) {
  const [draft, setDraft] = useState(`Hello ${to.name}, your refund is on its way.`);
  const [draftFor, setDraftFor] = useState(to.name);
  const [sent, setSent] = useState<string | null>(null);
  const wrong = draftFor !== to.name;
  return (
    <div className={"rkey-form" + (wrong ? " wrong" : "")}>
      <p>To: <b>{to.name}</b></p>
      <textarea aria-label={`Message to ${to.name}`} rows={2} value={draft} onChange={(e) => { setDraft(e.target.value); setDraftFor(to.name); }} />
      <div className="pg-actions"><button className="pg-btn" onClick={() => { setSent(`Sent to ${to.name}: ${draft}`); send({ type: "sent", to: to.name, draftFor }); }}>Send</button></div>
      <p aria-live="polite">{sent ?? (wrong ? `This draft was written for ${draftFor}.` : "")}</p>
    </div>
  );
}

export default function IdentityAndKeysPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [game, setGame] = useState(0);
  const [who, setWho] = useState("c1");
  const v = s.seen ? judge(s.seen) : null;
  const to = START.find((c) => c.id === who)!;

  return (
    <PgFrame title="Whose note is it" onReset={() => { dispatch({ type: "reset" }); setGame((g) => g + 1); setWho("c1"); }}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Four customers wait for support, and there is a note next to each of them. The rows are real React components, and each keeps its note in state. You can type your own.</p>
        <p className="pg-rule"><b>Change the list, then look at whose note stands where.</b></p>
      </div>

      <PgPredict<Predict>
        question="The key is the index. You sort the list by waiting time. What do the notes do?"
        options={[{ value: "follow", label: "They follow the customers" }, { value: "stay", label: "They stay in their places" }, { value: "gone", label: "They disappear" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>Row 0 is still row 0. It keeps its state and gets another customer through its props.</>}
      />

      <div className="rkey-opts">
        <div><span className="label">key=</span>
          <PgChoice<KeyKind> label="Key" value={s.kind} onChange={(value) => dispatch({ type: "kind", value })}
            options={[{ value: "index", label: "{index}" }, { value: "id", label: "{customer.id}" }, { value: "random", label: "{Math.random()}" }]} /></div>
        <div><span className="label">Change the list</span>
          <div className="pg-actions">{(Object.keys(MOVE) as Move[]).map((m) => <button key={m} className="pg-btn" onClick={() => dispatch({ type: "move", move: m })}>{MOVE[m]}</button>)}</div></div>
      </div>

      <CustomerList key={`${game}/${s.kind}`} list={s.list} kind={s.kind} round={s.round} move={s.move} send={dispatch} />
      <p className={"rkey-say" + (v ? (v.wrong || v.lost ? " no" : " ok") : "")} aria-live="polite">{v ? v.text : "The small label on the left of each row is its key."}</p>

      <div className="rkey-reset">
        <span className="label">The same rule for one component</span>
        <div className="rkey-tabs" role="radiogroup" aria-label="Write to">
          {START.map((c) => <button key={c.id} role="radio" aria-checked={who === c.id} onClick={() => { setWho(c.id); if (c.id !== who) dispatch({ type: "switched" }); }}>{c.name}</button>)}
        </div>
        <label><input type="checkbox" checked={s.formKey} onChange={() => dispatch({ type: "formKey" })} /><code>{s.formKey ? "<MessageForm key={customer.id} />" : "<MessageForm />"}</code></label>
        <MessageForm key={`${game}/${s.formKey ? to.id : "form"}`} to={to} send={dispatch} />
      </div>

      <dl className="pg-stats">
        <div><dt>Changes</dt><dd>{s.round}</dd></div>
        <div className={v?.wrong ? "bad" : ""}><dt>Notes at wrong names</dt><dd>{v?.wrong ?? 0}</dd></div>
        <div className={v?.lost ? "bad" : ""}><dt>Notes lost</dt><dd>{v?.lost ?? 0}</dd></div>
        <div className={s.wrongTotal ? "bad" : ""}><dt>Wrong so far</dt><dd>{s.wrongTotal}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{s.seen ? `Your last change left ${v!.wrong} of ${s.seen.rows.length} rows with somebody else's note and lost ${v!.lost}. In all your runs, ${s.wrongTotal} notes ended up at the wrong customer.` : "Nothing has moved yet."}</p>
        <p className="pg-takeaway">{s.kind === "random" ? "A key that changes in every render never matches. React has to start each row from nothing."
          : s.kind === "id" ? "The key says who the row is about. State goes where its key goes."
            : "The index says where a row is. If the state should follow the customer, the key has to be the customer."}</p>
      </div>

      <div className="rkey-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Preserving and Resetting State", href: "https://react.dev/learn/preserving-and-resetting-state" },
        { title: "Rendering Lists", href: "https://react.dev/learn/rendering-lists" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rkey-opts { display: flex; flex-wrap: wrap; gap: 10px 24px; }
.rkey-opts > div { display: grid; gap: 4px; justify-items: start; }
.rkey-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rkey-list li { display: grid; grid-template-columns: 4.6em 8em minmax(0, 1fr) 9.5em; gap: 10px; align-items: center; border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; }
.rkey-list li.wrong { border-left-color: var(--pain); background: var(--pain-bg); }
.rkey-list code { font-size: .72rem; justify-self: start; }
.rkey-list i { font-style: normal; font-size: .8rem; color: var(--ink-2); }
.rkey-list em { font-style: normal; font-size: .82rem; color: var(--pain); }
.rkey-list input, .rkey-form textarea { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--bg); color: var(--ink); padding: 5px 8px; font: inherit; font-size: .9rem; }
.rkey-say { margin: 0; border-left: 3px solid var(--line); padding-left: 10px; font-size: .97rem; min-height: 1.5em; }
.rkey-say.ok { border-left-color: var(--good); }
.rkey-say.no { border-left-color: var(--pain); }
.rkey-reset { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; }
.rkey-reset label { display: flex; gap: 8px; align-items: center; font-size: .9rem; }
.rkey-reset label input { accent-color: var(--accent); }
.rkey-reset label code { font-size: .76rem; overflow-wrap: anywhere; }
.rkey-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
.rkey-tabs button { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 3px 11px; font-size: .88rem; }
.rkey-tabs button[aria-checked="true"] { background: var(--accent); color: var(--accent-ink); }
.rkey-form { border: 1px solid var(--line); background: var(--surface); padding: 10px; display: grid; gap: 6px; }
.rkey-form.wrong { border-color: var(--pain); }
.rkey-form p { margin: 0; font-size: .9rem; min-height: 1.4em; }
.rkey-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rkey-todo li.done { color: var(--good); }
@media (max-width: 640px) { .rkey-list li { grid-template-columns: 4.6em minmax(0, 1fr); } .rkey-list input, .rkey-list em { grid-column: 1 / -1; } }
`;
