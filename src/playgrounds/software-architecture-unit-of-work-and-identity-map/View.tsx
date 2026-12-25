"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  PREDICT_ANSWER, euros, init, lineText, owner, program, runTo, step, verdict, wanted, writes,
  type Copy, type First, type Row, type Settings, type Snap, type State, type World,
} from "./model";

const describe = (r: Row) => `${euros(r.total)}, ${r.gift ? "gift wrap" : "no gift wrap"}, coupon ${r.used ? "used" : "not used"}`;
const NAME: Record<World, string> = { apart: "Each function saves", session: "One session" };

function Obj({ name, c, lost }: { name: string; c: Copy | null; lost: boolean }) {
  return (
    <div className={"uow-obj" + (c && !lost ? " live" : "")}>
      <span>{name}</span>
      <b>{lost ? "gone" : c ? `${euros(c.total)}${c.gift ? " + gift" : ""}` : "not loaded"}</b>
    </div>
  );
}

function Side({ world, st, onLine }: { world: World; st: State; onLine: (pos: number) => void }) {
  const w: Snap = runTo(world, st.set, st.pos), lines = program(st.set), v = verdict(st.set, w.db), over = st.cut || st.pos === lines.length;
  const status = !over ? "running" : v === "whole" ? "stored whole" : v === "untouched" ? "nothing stored" : "stored wrong";
  return (
    <div className="pg-side">
      <header><h4>{NAME[world]}</h4><span className={"pg-status" + (over && v === "wrong" ? "" : " done")}>{status}</span></header>
      <ol className="uow-lines">
        {lines.map((op, i) => (
          <li key={i}>
            <button className={(i < st.pos ? "ran" : "") + (i === st.pos - 1 ? " now" : "") + (st.cut && i >= st.pos ? " dead" : "")}
              aria-current={i === st.pos - 1 ? "step" : undefined} onClick={() => onLine(i + 1)}>
              <span className="uow-who">{owner(op)}</span><code>{lineText(op, world, st.set)}</code>
            </button>
          </li>
        ))}
      </ol>
      <div className="uow-mem">
        <span className="label">In memory</span>
        {world === "apart"
          ? <><Obj name="edit's copy" c={w.mem.page} lost={st.cut} />{st.set.coupon && <Obj name="redeem's copy" c={w.mem.coupon} lost={st.cut} />}</>
          : <Obj name="order 881, shared" c={w.shared} lost={st.cut} />}
      </div>
      <div className={"uow-db" + (over && v === "wrong" ? " bad" : over && v === "whole" ? " good" : "")}>
        <span className="label">In the database</span>
        <p>{describe(w.db)}</p>
        {w.pending && <p className="uow-pend">{st.cut ? "Written in the open transaction, and rolled back: " : "Written, not committed: "}{describe(w.pending)}</p>}
      </div>
      <p className="uow-sql">{w.sql.length - writes(w)} reads, {writes(w)} writes: {w.sql.length ? w.sql.join(" · ") : "nothing sent yet"}</p>
    </div>
  );
}

function resultText(st: State, a: Snap, s: Snap): string {
  const want = wanted(st.set), va = verdict(st.set, a.db);
  if (st.cut) return `You cut the power after line ${st.pos}. ${va === "wrong" ? `Saving separately left ${describe(a.db)} behind, which nobody asked for.` : va === "untouched" ? "Saving separately had stored nothing yet, or it was rolled back." : "Saving separately had just stored everything."} The session ${verdict(st.set, s.db) === "untouched" ? "had written nothing, so the order is as it was." : "had finished."}`;
  const off = a.db.total - want.total;
  return `The request should store ${euros(want.total)}. Saving separately stored ${euros(a.db.total)}${off ? `, which is ${euros(Math.abs(off))} too ${off > 0 ? "much" : "little"}` : ""}, with ${writes(a)} writes${st.set.tx ? " in one transaction" : ""}. The session stored ${euros(s.db.total)} with ${writes(s)}.`;
}

export default function UnitOfWorkPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const n = program(st.set).length, over = st.cut || st.pos === n, set = (s: Partial<Settings>) => dispatch({ type: "set", set: s });
  const a = runTo("apart", st.set, st.pos), s = runTo("session", st.set, st.pos);
  return (
    <PgFrame title="One request, two copies" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Order 881 costs 80.00. One request adds a gift wrap for 3.00 in <code>edit</code>, and takes 5.00 off for a coupon in <code>redeem</code>.</p>
      </div>

      <PgPredict
        question="edit loads the order and adds the gift wrap. It calls redeem, which loads the order, takes off 5.00 and saves. Then edit saves. Which total is stored?"
        options={[{ value: "78", label: "78.00" }, { value: "83", label: "83.00" }, { value: "75", label: "75.00" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>83.00. <code>edit</code> made its copy before the discount existed, and it saves that copy last. The coupon is used all the same. With a session there is one object, and both changes are in it.</>}
      />

      <div className="uow-set">
        <div><span className="label">Runs first</span>
          <PgChoice<First> label="Runs first" value={st.set.first} options={[{ value: "page", label: "Gift wrap" }, { value: "coupon", label: "Coupon" }]} onChange={(v) => set({ first: v })} /></div>
        <div className="uow-checks">
          <label><input type="checkbox" checked={st.set.tx} onChange={(e) => set({ tx: e.target.checked })} /> One transaction, left side</label>
          <label><input type="checkbox" checked={st.set.wrap} onChange={(e) => set({ wrap: e.target.checked })} /> Gift wrap</label>
          <label><input type="checkbox" checked={st.set.coupon} onChange={(e) => set({ coupon: e.target.checked })} /> Coupon</label>
        </div>
      </div>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "next" })} disabled={over}>Next line</PgButton>
        <PgButton onClick={() => dispatch({ type: "back" })} disabled={st.pos === 0}>Back</PgButton>
        <PgButton onClick={() => dispatch({ type: "end" })} disabled={st.pos === n}>Run to the end</PgButton>
        <PgButton onClick={() => dispatch({ type: "cut" })} disabled={over || st.pos === 0}>Cut the power here</PgButton>
        <PgButton onClick={() => dispatch({ type: "restart" })} disabled={st.pos === 0}>Start over</PgButton>
      </div>

      <div className="pg-sides">
        {(["apart", "session"] as World[]).map((w) => <Side key={w} world={w} st={st} onLine={(pos) => dispatch({ type: "goto", pos })} />)}
      </div>

      {over && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your run stored</span>
          <p>{resultText(st, a, s)}</p>
          <p className="pg-takeaway">A transaction makes the writes one unit. It takes one shared object to keep both changes. A session gives you the two together, for one request.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Martin Fowler's Unit of Work", href: "https://martinfowler.com/eaaCatalog/unitOfWork.html" },
        { title: "his Identity Map", href: "https://martinfowler.com/eaaCatalog/identityMap.html" },
        { title: "the SQLAlchemy session guide", href: "https://docs.sqlalchemy.org/en/20/orm/session_basics.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.uow-set { display: flex; flex-wrap: wrap; gap: 10px 24px; align-items: end; }
.uow-set > div:first-child { display: grid; gap: 4px; justify-items: start; }
.uow-checks { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: .92rem; }
.uow-checks label { display: inline-flex; gap: 6px; align-items: center; }
.uow-checks input { accent-color: var(--accent); }
.uow-lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.uow-lines button { width: 100%; display: grid; grid-template-columns: 4.2em minmax(0, 1fr); gap: 8px; align-items: baseline; text-align: left; border: 0; border-left: 3px solid transparent; background: transparent; padding: 3px 6px; color: var(--ink-2); }
.uow-lines code { font-size: .8rem; background: none; padding: 0; overflow-wrap: anywhere; color: inherit; }
.uow-lines .ran { color: var(--ink); }
.uow-lines .now { border-left-color: var(--accent); background: var(--hl); }
.uow-lines .dead { text-decoration: line-through; opacity: .7; }
.uow-who { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
.uow-mem { display: grid; gap: 4px; }
.uow-obj { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; border: 1px dashed var(--line); padding: 4px 8px; font-size: .88rem; color: var(--ink-2); }
.uow-obj.live { border: 1px solid var(--accent); color: var(--ink); }
.uow-obj b { font-family: var(--f-code); font-size: .82rem; }
.uow-db { border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; display: grid; gap: 2px; }
.uow-db p { margin: 0; font-size: .92rem; }
.uow-db.bad { border-color: var(--pain); background: var(--pain-bg); }
.uow-db.good { border-color: var(--good); background: var(--good-bg); }
.uow-db .uow-pend { font-size: .84rem; color: var(--ink-2); }
.uow-sql { margin: 0; font-size: .82rem; color: var(--ink-2); }
`;
