"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CHILDREN, MAX_DEPTH, OPS, at, checks, count, init, run, step, tooDeep,
  type Filter, type Kind, type Op, type State,
} from "./model";

const NAME: Record<Kind, string> = { mine: "merchant = 7", paid: "status = 'paid'", refunded: "status = 'refunded'", and: "AND", or: "OR", not: "NOT" };
const CHILD: Record<Op | "leaf", string> = { leaf: "a comparison", and: "AND", or: "OR", not: "NOT" };

function num(n: number): string {
  if (n >= 1e12) return `${Number((n / 1e12).toPrecision(3))} trillion`;
  if (n >= 1e6) return `${Number((n / 1e6).toPrecision(3))} million`;
  return n.toLocaleString("en");
}

function Node({ f, path, st, pick }: { f: Filter; path: number[]; st: State; pick: (p: number[]) => void }) {
  const on = st.selected.join() === path.join();
  return (
    <li>
      <button className={"msi-node" + (on ? " on" : "") + ("parts" in f ? " op" : "")} aria-pressed={on} onClick={() => pick(path)}>{NAME[f.kind]}</button>
      {"parts" in f && <ul>{f.parts.map((p, i) => <Node key={i} f={p} path={[...path, i]} st={st} pick={pick} />)}</ul>}
    </li>
  );
}

export default function View() {
  const { state: st, dispatch } = useModel(step, init);
  const r = run(st.filter, st.brackets), grid = checks(st.brackets), bad = grid.filter((c) => !c.ok);
  const deep = count(4, st.brackets), wrongShare = ((deep.all - deep.right) / deep.all) * 100;
  const current = at(st.filter, st.selected).kind;
  const missing = r.rows.filter((x) => x.wanted && !x.got).length;
  return (
    <PgFrame title="Which orders come back?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A service turns nested filters into SQL and never writes a bracket. All 24 filters with at most one operator come back right. Filters may nest to any depth. How much must you check before you can trust it for all of them?"
        options={[{ value: "twelve", label: "12 small cases" }, { value: "trillions", label: "15 trillion filters, 4 levels deep" }, { value: "never", label: "It cannot be settled" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="twelve"
        explain={<>There are three operators and four kinds of part that can sit inside one. If each of those 12 pairs is read back right, every bigger filter is too, because it is built from the same pairs.</>}
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">1 · The filter. Click a part, then change it</span>
          <ul className="msi-tree"><Node f={st.filter} path={[]} st={st} pick={(path) => dispatch({ type: "select", path })} /></ul>
          <div className="pg-actions" role="group" aria-label="Change the selected part">
            {(["mine", "paid", "refunded", "and", "or", "not"] as Kind[]).map((k) => (
              <PgButton key={k} onClick={() => dispatch({ type: "turn", kind: k })} disabled={k === current && k !== "not" || tooDeep(st, k)}
                title={tooDeep(st, k) ? `The builder stops at ${MAX_DEPTH} levels` : undefined}>{k === "mine" || k === "paid" || k === "refunded" ? k : `${NAME[k]}…`}</PgButton>
            ))}
          </div>
          <p className="muted">AND, OR and NOT wrap the selected part.</p>
        </div>
        <div className="pg-card">
          <span className="label">2 · The text, and how SQL reads it</span>
          <code className="msi-sql">{r.text}</code>
          <code className={"msi-sql" + (r.same ? "" : " bad")}>{r.readAs}</code>
          <table className="msi-rows">
            <thead><tr><th>Order</th><th>Merchant</th><th>Status</th><th>Wanted</th><th>Returned</th></tr></thead>
            <tbody>
              {r.rows.map(({ order, wanted, got }) => (
                <tr key={order.id} className={got !== wanted ? "bad" : ""}><td>{order.id}</td><td>{order.merchant}</td><td>{order.status}</td><td>{wanted ? "yes" : "–"}</td><td>{got ? "yes" : "–"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">3 · Which operators put brackets round their own text?</span>
        <div className="pg-actions">
          {OPS.map((op) => (
            <button key={op} className={"pg-btn msi-toggle" + (st.brackets[op] ? " on" : "")} aria-pressed={st.brackets[op]} onClick={() => dispatch({ type: "brackets", op })}>
              {st.brackets[op] ? `(${NAME[op]})` : NAME[op]}
            </button>
          ))}
        </div>
        <span className="label">The 12 checks. Click one to see it</span>
        <div className="msi-grid" role="group" aria-label="Checks">
          <span /> {CHILDREN.map((c) => <span key={c} className="msi-h">{CHILD[c]} inside</span>)}
          {OPS.map((p) => [
            <span key={p} className="msi-h">{NAME[p]}</span>,
            ...grid.filter((c) => c.parent === p).map((c) => (
              <button key={p + c.child} className={"msi-cell" + (c.ok ? "" : " bad")} onClick={() => dispatch({ type: "pair", parent: p, child: c.child })}
                aria-label={`${NAME[p]} with ${CHILD[c.child]} inside: ${c.ok ? "right" : "wrong"}. Show it`}>{c.ok ? "right" : "wrong"}</button>
            )),
          ])}
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What you can promise</span>
        <p>
          {r.same ? "This filter is read back as you built it. " : r.leaked.length > 0
            ? <><b>This filter returns {r.leaked.map((o) => `order ${o.id} of merchant ${o.merchant}`).join(" and ")}, which nobody asked for. </b></>
            : missing > 0 ? <><b>This filter misses {missing} {missing === 1 ? "order" : "orders"} it should return. </b></>
            : "SQL reads this filter with a different structure, although these six orders do not show it. "}
          {bad.length === 0
            ? <>All 12 checks pass, so all {num(deep.all)} filters up to four levels deep are right, and so are the deeper ones.</>
            : <>{bad.length} of 12 checks {bad.length === 1 ? "fails" : "fail"}, and {wrongShare >= 99.95 ? "nearly all" : `${wrongShare.toFixed(wrongShare < 10 ? 1 : 0)}%`} of the {num(deep.all)} filters up to four levels deep are read differently from what was built.</>}
        </p>
        <p className="pg-takeaway">Check each way of building a value once, assuming that its parts are right. You never have to look at a big one.</p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="msi-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "The Incredible Proof Machine", href: "https://incredible.pm" },
        { title: "the Natural Number Game", href: "https://adam.math.hhu.de" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.msi-tree, .msi-tree ul { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 4px; }
.msi-tree ul { margin-top: 4px; margin-left: 10px; padding-left: 10px !important; border-left: 1px solid var(--line); }
.msi-tree li { margin: 0; }
.msi-node { font-family: var(--f-code); font-size: .74rem; padding: 4px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); text-align: left; }
.msi-node.op { font-weight: 600; }
.msi-node.on { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.msi-sql { display: block; font-size: .72rem; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); white-space: pre-wrap; overflow-wrap: anywhere; }
.msi-sql.bad { border-color: var(--pain); background: var(--pain-bg); }
.msi-rows { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .68rem; margin: 0; }
.msi-rows th, .msi-rows td { overflow-wrap: anywhere; text-align: left; padding: 3px 4px; border-bottom: 1px solid var(--line); }
.msi-rows th { color: var(--ink-2); font-weight: 400; }
.msi-rows tr.bad td { background: var(--pain-bg); }
.msi-toggle { font-family: var(--f-code); min-width: 5em; }
.msi-toggle.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.msi-grid { display: grid; grid-template-columns: 2.6em repeat(4, minmax(0, 1fr)); gap: 3px; font-family: var(--f-code); font-size: .66rem; }
.msi-h { color: var(--ink-2); align-self: center; line-height: 1.25; }
.msi-cell { border: 1px solid var(--good); background: var(--good-bg); color: var(--good); padding: 6px 2px; font: inherit; min-width: 0; }
.msi-cell.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.msi-list { list-style: none; padding-left: 0 !important; }
.msi-list li.got { color: var(--good); }
`;
