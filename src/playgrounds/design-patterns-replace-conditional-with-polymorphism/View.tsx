"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KINDS, OPS, canAdd, cost, init, step, totals, verdict, type Cost, type Miss, type State } from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
const words = (c: Cost) => [c.edited ? `${n(c.edited, "file")} edited` : "nothing edited", c.created ? `${c.created} new` : ""].filter(Boolean).join(", ");
type Guess = "types" | "same" | "switches";

function Table({ st, design }: { st: State; design: "switches" | "types" }) {
  const kinds = KINDS.slice(0, st.kinds), ops = OPS.slice(0, st.ops), last = st.history.at(-1);
  const bySwitch = design === "switches";
  /** The mark on a file name after the last request. */
  const mark = (what: "kind" | "op", id: string) => {
    if (!last) return "";
    if (last.id === id && last.what === what) return "new";
    return (bySwitch && what === "op" && last.what === "kind") || (!bySwitch && what === "kind" && last.what === "op") ? "edit" : "";
  };
  return (
    <div className="rc-scroll">
      <table className={"rc-table " + design}>
        <caption>{bySwitch ? "Each column is a file" : "Each row is a file"}{!bySwitch && last ? <span className="rc-tag edit"> line, edited</span> : null}</caption>
        <thead><tr><td />{ops.map((o) => (
          <th key={o.id} scope="col" className={bySwitch ? mark("op", o.id) : ""}>{o.name}</th>
        ))}</tr></thead>
        <tbody>{kinds.map((k) => (
          <tr key={k.id}>
            <th scope="row" className={bySwitch ? "" : mark("kind", k.id)}>{k.name}</th>
            {ops.map((o) => {
              const hole = bySwitch && st.holes.includes(`${k.id}:${o.id}`);
              const fresh = last && (last.what === "kind" ? last.id === k.id : last.id === o.id);
              return <td key={o.id} className={hole ? "hole" : fresh ? "fresh" : ""}>{hole ? "missing" : fresh ? "new" : "✓"}</td>;
            })}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function SwitchOrTypesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const t = totals(st), last = st.history.at(-1);
  const opDone = st.history.some((r) => r.what === "op");
  const nextKind = KINDS[st.kinds], nextOp = OPS[st.ops];
  const missedOp = last?.missed ? OPS.find((o) => o.id === last.missed)!.name : null;

  return (
    <PgFrame title="One table, two ways to cut it" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="An invoice has three kinds of line. Finance now needs a tax code for every line. Which design has to edit fewer files that already work?"
        options={[{ value: "types", label: "One type per kind" }, { value: "same", label: "Both the same" }, { value: "switches", label: "Switches" }]}
        value={guess}
        onChange={setGuess}
        revealed={opDone}
        answer="switches"
        explain={<>With switches the tax code is one new function, and nothing else is opened. With a type per kind, every type needs a new method, and so does the interface.</>}
      />

      <p className="pg-rule"><b>Send a request to both designs.</b> The table holds the same code in both. They differ in how it is cut into files.</p>

      <div className="rc-ask">
        <PgButton primary disabled={!canAdd(st, "kind")} onClick={() => dispatch({ type: "add", what: "kind" })}>{nextKind ? `New kind: ${nextKind.name}` : "No more kinds"}</PgButton>
        <PgButton primary disabled={!canAdd(st, "op")} onClick={() => dispatch({ type: "add", what: "op" })}>{nextOp ? `New question: ${nextOp.name}` : "No more questions"}</PgButton>
      </div>

      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>Switches</h4><span className="rc-cost">{last ? words(last.switches) : ""}</span></header>
          <Table st={st} design="switches" />
        </div>
        <div className="pg-side">
          <header><h4>One type per kind</h4><span className="rc-cost">{last ? words(last.types) : ""}</span></header>
          <Table st={st} design="types" />
        </div>
      </div>

      <div className="rc-why" aria-live="polite">
        {!last && <p>Next, a new kind would cost: switches, {words(cost(st, "kind").switches)}. Types, {words(cost(st, "kind").types)}.</p>}
        {last?.what === "op" && <p><b>{OPS.find((o) => o.id === last.id)!.name}</b> runs along the columns. The switches gained one function. The types were all opened, and the interface with them.</p>}
        {last?.what === "kind" && <p><b>{KINDS.find((k) => k.id === last.id)!.name}</b> runs along the rows. It is one new type, and one line where lines are created. {last.switches.edited === 1 ? "There is a single switch, so that is one edit too." : `The switch on the kind is in ${last.switches.edited} files, and each needs a case.`}</p>}
        {st.holes.length > 0 && (
          <p className="bad"><b>{n(st.holes.length, "case")} missing in the switches.</b> The build passed and the default branch answered. If it is the refund, the customer gets 0 back.{" "}
            <PgButton onClick={() => dispatch({ type: "fix" })}>Add what is missing</PgButton></p>
        )}
        {missedOp && st.holes.length === 0 && st.miss === "compiler" && <p>You overlooked {missedOp}. The build stopped and named the switch, so you added the case before shipping.</p>}
      </div>

      <div className="rc-set">
        <div><span className="label">If you overlook a switch</span>
          <PgChoice<Miss> label="If you overlook a switch" value={st.miss} onChange={(value) => dispatch({ type: "miss", value })}
            options={[{ value: "silent", label: "Nobody notices" }, { value: "compiler", label: "The compiler stops you" }]} /></div>
        <div><span className="label">Start again with</span>
          <PgChoice<"1" | "3"> label="Start again with" value={String(st.startOps) as "1" | "3"} onChange={(v) => dispatch({ type: "start", ops: v === "1" ? 1 : 3 })}
            options={[{ value: "1", label: "1 switch" }, { value: "3", label: "3 switches" }]} /></div>
      </div>

      <dl className="pg-stats">
        <div><dt>New kinds</dt><dd>{t.kinds}</dd></div>
        <div><dt>New questions</dt><dd>{t.ops}</dd></div>
        <div><dt>Edits, switches</dt><dd>{t.switches.edited}</dd></div>
        <div><dt>Edits, types</dt><dd>{t.types.edited}</dd></div>
      </dl>

      {st.history.length >= 2 && (
        <div className="pg-result">
          <p><b>You sent {n(t.kinds, "new kind")} and {n(t.ops, "new question")}. The switches needed {n(t.switches.edited, "edit")} to working files, and the types {t.types.edited}.</b></p>
          <p className="pg-takeaway">{verdict(st)} Look at your last ten requests and count the two sorts before you choose.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Eli Bendersky, The Expression Problem and its solutions", href: "https://eli.thegreenplace.net/2016/the-expression-problem-and-its-solutions/" },
        { title: "Martin Fowler's catalogue entry", href: "https://refactoring.com/catalog/replaceConditionalWithPolymorphism.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rc-ask { display: flex; flex-wrap: wrap; gap: 8px; }
.rc-cost { font-family: var(--f-code); font-size: .72rem; text-align: right; }
.rc-scroll { overflow-x: auto; }
.rc-table { border-collapse: separate; border-spacing: 3px; width: 100%; font-size: .76rem; }
.rc-table.switches { border-spacing: 6px 0; }
.rc-table.types { border-spacing: 0 6px; }
.rc-table caption { text-align: left; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); padding-bottom: 2px; }
.rc-table th { font-weight: 600; text-align: center; padding: 4px 5px; line-height: 1.2; }
.rc-table tbody th { text-align: left; }
.rc-table td { text-align: center; padding: 4px 5px; color: var(--ink-2); }
.rc-table.switches thead th, .rc-table.switches tbody td { border: 1px solid var(--line); border-width: 0 1px; background: var(--surface); }
.rc-table.switches thead th { border-top-width: 1px; }
.rc-table.switches tbody tr:last-child td { border-bottom-width: 1px; }
.rc-table.types tbody th, .rc-table.types tbody td { border: 1px solid var(--line); border-width: 1px 0; background: var(--surface); }
.rc-table.types tbody th { border-left-width: 1px; }
.rc-table.types tbody td:last-child { border-right-width: 1px; }
.rc-table th.edit { box-shadow: inset 0 0 0 2px var(--pain); }
.rc-table th.new, .rc-table .fresh { color: var(--good); }
.rc-table th.new { box-shadow: inset 0 0 0 2px var(--good); }
.rc-table .fresh { background: var(--good-bg) !important; }
.rc-table .hole { background: var(--pain-bg) !important; color: var(--pain); font-weight: 600; }
.rc-tag.edit { color: var(--pain); }
.rc-why { display: grid; gap: 6px; font-size: .95rem; }
.rc-why p { margin: 0; }
.rc-why p.bad { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 5px 9px; }
.rc-set { display: flex; flex-wrap: wrap; gap: 8px 18px; }
.rc-set > div { display: grid; gap: 3px; justify-items: start; }
`;
