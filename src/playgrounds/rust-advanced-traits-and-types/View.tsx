"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CHALLENGES, FEE, RATE, TYPES, dollars, find, init, isCharge, plain, rightCharge, step, valueOf, type Guess, type Impl, type Op, type Ty } from "./model";

const CSS = `
.ratt-build { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 8px; align-items: start; }
.ratt-pick { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.ratt-line { margin: 0; border: 1px solid var(--ink); background: var(--surface); padding: 8px 10px; font-family: var(--f-code); font-size: .84rem; overflow-wrap: anywhere; }
.ratt-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.ratt-tab th, .ratt-tab td { border: 1px solid var(--line); padding: 4px 7px; text-align: left; }
.ratt-tab th { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.ratt-tab td { font-family: var(--f-code); font-size: .74rem; }
.ratt-tab td.ratt-out { color: var(--accent); font-weight: 700; }
.ratt-tab tr.ratt-hit td { background: var(--good-bg); }
.ratt-tab tr.ratt-clash td { background: var(--pain-bg); }
.ratt-tab .pg-btn { padding: 1px 7px; font-size: .74rem; }
@media (max-width: 480px) { .ratt-tab th, .ratt-tab td { padding: 4px 4px; } .ratt-tab td { font-size: .68rem; } .ratt-tab th { letter-spacing: 0; } .ratt-tab .label { letter-spacing: 0; } .ratt-tab .pg-btn { padding: 1px 4px; font-size: .68rem; } }
.ratt-res { border: 1px solid var(--line); border-left: 3px solid var(--line); padding: 8px 10px; display: grid; gap: 4px; align-content: start; min-width: 0; background: var(--surface); }
.ratt-res p { margin: 0; font-size: .92rem; overflow-wrap: anywhere; }
.ratt-res.good { border-left-color: var(--good); }
.ratt-res.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ratt-res b { font-family: var(--f-code); font-size: .84rem; }
.ratt-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.ratt-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.ratt-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.ratt-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
.ratt-num { width: 5em; font: inherit; padding: 2px 6px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
`;

const inst = (r: Impl) => `impl ${r.op === "*" ? "Mul" : "Add"}<${r.right}> for ${r.left}`;

export default function ImplTable() {
  const { state: st, dispatch } = useModel(step, init);
  const { e, rows, last, minutes } = st;
  const tys = TYPES.map((t) => ({ value: t, label: t }));
  const have = find(rows, e);
  const raw = plain(e, minutes);
  const charge = isCharge(e);
  const over = charge && raw !== rightCharge(minutes);
  const refused = st.tries.filter((t) => !t.ok);
  const lefts = rows.filter((r) => r.left === "PerMinute" && r.op === "*");
  return (
    <PgFrame title="The table of impls" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A call costs {RATE} cents a minute. The phone switch now reports seconds. <b>Compile the line below, then write what is missing.</b>
      </p>

      <PgPredict<Guess>
        question="PerMinute * Minutes already gives Cents. You add two more impls. The first: PerMinute * Seconds gives Cents. The second: PerMinute * Minutes gives Seconds. Which does the compiler accept?"
        options={[{ value: "first", label: "Only the first" }, { value: "second", label: "Only the second" }, { value: "both", label: "Both" }, { value: "neither", label: "Neither" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="Both sides of the operator pick the impl. A new right side is a new row. The same two sides with another output would give one question two answers."
      />

      <div className="pg-card">
        <span className="label">The line in the program</span>
        <p className="ratt-line">let x = {e.left}({valueOf(e.left, minutes)}) {e.op} {e.right}({valueOf(e.right, minutes)});</p>
        <div className="ratt-build">
          <div className="ratt-pick"><span className="label">Left</span><PgChoice<Ty> label="Left type" value={e.left} options={tys} onChange={(ty) => dispatch({ type: "left", ty })} /></div>
          <div className="ratt-pick"><span className="label">Operator</span><PgChoice<Op> label="Operator" value={e.op} options={[{ value: "*", label: "* times" }, { value: "+", label: "+ plus" }]} onChange={(op) => dispatch({ type: "op", op })} /></div>
          <div className="ratt-pick"><span className="label">Right</span><PgChoice<Ty> label="Right type" value={e.right} options={tys} onChange={(ty) => dispatch({ type: "right", ty })} /></div>
        </div>
        <label className="pg-note">The call lasts <input className="ratt-num" type="number" min={1} max={120} value={minutes} onChange={(ev) => dispatch({ type: "minutes", n: Number(ev.target.value) })} /> minutes, {minutes * 60} seconds. The setup fee is {FEE} cents.</label>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "compile" })}>Compile this line</PgButton></div>
      </div>

      <div aria-live="polite">
        {last?.kind === "compile" && (
          <div className="pg-sides">
            <div className={"ratt-res" + (over ? " bad" : "")}>
              <span className="label">All of them u64</span>
              <p><b>compiles: {raw}</b></p>
              <p>{over ? `The customer pays ${dollars(raw)}. Right would be ${dollars(rightCharge(minutes))}. Nobody is told.` : charge ? `${dollars(raw)}, which is right.` : "A number. What it means is up to the reader."}</p>
            </div>
            <div className={"ratt-res " + (last.result.ok ? "good" : "bad")}>
              <span className="label">Four newtypes</span>
              {last.result.ok
                ? <><p><b>compiles: {last.result.out}({last.result.value})</b></p><p>{last.result.out === "Cents" ? `${dollars(last.result.value)}. ` : ""}The row says {last.result.out}, so x is {last.result.out}.</p></>
                : <><p><b>error[{last.result.code}]: {last.result.text}</b></p><p>No row has {e.left} on the left and {e.right} on the right.</p></>}
            </div>
          </div>
        )}
        {last?.kind === "written" && <div className="ratt-res good"><p><b>{inst(last.row)}</b></p><p>Accepted. No row had these two sides. {isCharge(last.row) && last.row.right === "Seconds" && last.row.out === "Cents" ? "Your body divides by 60 and rounds up. " : "Whether the body makes sense, the compiler cannot tell. "}Compile the line again.</p></div>}
        {last?.kind === "conflict" && <div className="ratt-res bad"><p><b>error[E0119]: conflicting implementations of {last.want.op === "*" ? "Mul" : "Add"}&lt;{last.want.right}&gt; for {last.want.left}</b></p><p>{last.have.out === last.want.out ? "This row is in the table already." : `${last.have.left} ${last.have.op} ${last.have.right} already gives ${last.have.out}. The Output is not part of what picks the row, so it cannot tell the two apart.`}</p></div>}
      </div>

      <div className="pg-card">
        <span className="label">The table: which impls exist</span>
        <table className="ratt-tab">
          <thead><tr><th scope="col">Left</th><th scope="col">Op</th><th scope="col">Right</th><th scope="col">Output</th><th scope="col"><span className="label">Row</span></th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.left}${r.op}${r.right}`} className={have === r && last ? (last.kind === "conflict" ? "ratt-clash" : "ratt-hit") : ""}>
                <td>{r.left}</td><td>{r.op}</td><td>{r.right}</td><td className="ratt-out">{r.out}</td>
                <td><button className="pg-btn" onClick={() => dispatch({ type: "remove", i })} aria-label={`Delete ${inst(r)}`}>delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <span className="label">Write an impl for {e.left} {e.op} {e.right} with Output =</span>
        <div className="pg-actions">{TYPES.map((t) => <PgButton key={t} onClick={() => dispatch({ type: "write", out: t })}>{t}</PgButton>)}</div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="ratt-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {st.tries.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            You compiled {st.tries.length} different {st.tries.length === 1 ? "line" : "lines"}. u64 accepted all of them, and the newtypes refused {refused.length}.{" "}
            {st.tries.some((t) => isCharge(t.e) && t.e.right === "Seconds") && <>For your call of {minutes} minutes, u64 would have billed {dollars(RATE * minutes * 60)} instead of {dollars(rightCharge(minutes))}. </>}
            {lefts.length > 1 && <>PerMinute now has {lefts.length} products, one for each right side. </>}
            {st.conflicts > 0 && <>A second row for the same two sides was refused.</>}
          </p>
          <p className="pg-takeaway">The types on both sides find the impl, and the impl alone says what comes out. A newtype starts with no rows, so only the operations you wrote compile.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Rust RFC 195 on input and output types", href: "https://rust-lang.github.io/rfcs/0195-associated-items.html" },
        { title: "The Rust Book on advanced traits", href: "https://doc.rust-lang.org/book/ch20-02-advanced-traits.html" },
      ]} />
    </PgFrame>
  );
}
