"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  DESIGNS, PAIRS, REQUESTS, broken, code, complete, init, probes, step, total,
  type Design, type Pair, type State,
} from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
const money = (c: number) => (c / 100).toFixed(2);
type Guess = "fees" | "vat" | "both" | "neither";
const PAIR_LABEL: Record<Pair, string> = { fees: "Fees: identical lines", vat: "VAT: different lines" };
const NAME: Record<Design, string> = { apart: "Kept apart", merged: "Merged" };

function Side({ pair, d, st, onRepair }: { pair: Pair; d: Design; st: State; onRepair: () => void }) {
  const l = st.lanes[pair];
  const v = l[d];
  const bad = probes(pair, l, d).filter((p) => !p.ok);
  const lost = pair === "fees" && d === "merged";
  return (
    <div className="pg-side">
      <header>
        <h4>{NAME[d]}</h4>
        <span className={"pg-status" + (bad.length ? "" : " done")}>{bad.length ? "broken" : l.done ? "all correct" : "ready"}</span>
      </header>
      <pre className="cd-code" tabIndex={0} aria-label={`${NAME[d]}: current code`}>
        {code(pair, l, d).map((c, i) => <div key={`${i}-${c.text}`} className={c.changed ? "ch" : ""}>{c.text || " "}</div>)}
      </pre>
      <div className={"cd-probe" + (bad.length ? " bad" : "")} aria-live="polite">
        {bad.length > 0 ? (
          <>
            <p><b>{bad[0].label}</b> should be {money(bad[0].want)}, got {money(bad[0].got)}.</p>
            <p>{lost ? "The edit was for one caller. The other caller got it too." : "One copy was edited. The other still has the old rule."}</p>
            <PgButton primary onClick={onRepair}>{lost ? "Repair: add a parameter (3 edits)" : "Repair: edit the other copy (1 edit)"}</PgButton>
          </>
        ) : <p>{l.done ? "Both functions do what was asked." : "Both functions are correct today."}</p>}
      </div>
      <dl className="pg-stats cd-stats">
        <div><dt>Places edited</dt><dd>{v.edits}</dd></div>
        <div className={v.breaks ? "bad" : ""}><dt>Breakages</dt><dd>{v.breaks}</dd></div>
      </dl>
    </div>
  );
}

export default function DuplicationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [pair, setPair] = useState<Pair>("fees");
  const [pick, setPick] = useState<Record<Pair, Design | null>>({ fees: null, vat: null });
  const l = st.lanes[pair];
  const next = REQUESTS[pair][l.done];
  const current = REQUESTS[pair][l.done - 1];
  const stuck = DESIGNS.some((d) => broken(pair, l, d));
  const other: Pair = pair === "fees" ? "vat" : "fees";
  const seen = PAIRS.every((p) => st.lanes[p].done > 0);
  const all = PAIRS.every((p) => complete(p, st.lanes[p]));
  const mine = pick.fees && pick.vat ? total(st, { fees: pick.fees, vat: pick.vat }) : null;
  const best = total(st, { fees: "apart", vat: "merged" });
  const isBest = pick.fees === "apart" && pick.vat === "merged";

  return (
    <PgFrame title="Merge it or leave it" onReset={() => { setGuess(null); setPair("fees"); setPick({ fees: null, vat: null }); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="The refund fee and the payout fee are the same line for line. The VAT rule is written in two different styles. Which pair should become one function?"
        options={[
          { value: "fees", label: "The fees" },
          { value: "vat", label: "VAT" },
          { value: "both", label: "Both" },
          { value: "neither", label: "Neither" },
        ]}
        value={guess}
        onChange={setGuess}
        revealed={seen}
        answer="vat"
        explain="Support decides the refund fee and the bank decides the payout fee, so a request for one is wrong for the other. VAT is one rule, so a request about it is always for both places. How alike the lines look told you nothing."
      />

      <p className="pg-rule"><b>Send each change request to both versions.</b> The obvious edit is made first. Then the code runs on sample amounts, and you repair what broke.</p>

      <div className="pg-actions">
        <PgChoice<Pair> label="Which pair" value={pair} onChange={setPair} options={PAIRS.map((p) => ({ value: p, label: PAIR_LABEL[p] }))} />
      </div>

      <div className="pg-req">
        <span className="label">{next ? `Request ${l.done + 1} of ${REQUESTS[pair].length} · ${next.from}` : "No more requests for this pair"}</span>
        {stuck && current
          ? <p>“{current.text}” <b>Something broke. Repair it below.</b></p>
          : <p>{next ? `“${next.text}”` : complete(other, st.lanes[other]) ? "Both pairs are done." : "Now try the other pair."}</p>}
        <div className="pg-actions">
          {next
            ? <PgButton primary disabled={stuck} onClick={() => dispatch({ type: "apply", pair })}>Apply to both versions</PgButton>
            : !complete(other, st.lanes[other]) && <PgButton primary disabled={stuck} onClick={() => setPair(other)}>Go to {PAIR_LABEL[other]}</PgButton>}
        </div>
      </div>

      <div className="pg-sides cd-sides">
        {DESIGNS.map((d) => <Side key={d} pair={pair} d={d} st={st} onRepair={() => dispatch({ type: "repair", pair, design: d })} />)}
      </div>

      {all && (
        <div className="pg-result">
          <span className="label">Now decide, knowing what happened</span>
          {PAIRS.map((p) => (
            <div key={p} className="cd-pick">
              <span>{PAIR_LABEL[p]}</span>
              <PgChoice<Design | ""> label={PAIR_LABEL[p]} value={pick[p] ?? ""} onChange={(v) => v && setPick({ ...pick, [p]: v })}
                options={DESIGNS.map((d) => ({ value: d, label: NAME[d] }))} />
            </div>
          ))}
          {mine && (
            <p className="pg-takeaway" aria-live="polite">
              Your choice cost {n(mine.edits, "edit")} and {n(mine.breaks, "breakage")} over the same six requests.
              {isBest ? " No other choice does better. " : ` Fees apart and VAT merged costs ${n(best.edits, "edit")} and ${n(best.breaks, "breakage")}. `}
              Merge code when one decision controls it. Leave it apart when two people can change their minds separately.
            </p>
          )}
        </div>
      )}

      <PgSources links={[
        { title: "Sandi Metz, The Wrong Abstraction", href: "https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cd-code { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 6px 0; overflow-x: auto; font-size: .7rem; line-height: 1.55; }
.cd-code div { padding: 0 8px; white-space: pre; width: max-content; min-width: 100%; box-sizing: border-box; }
.cd-code .ch { background: var(--hl); box-shadow: inset 3px 0 0 var(--accent); }
.cd-probe { border-left: 3px solid var(--good); padding: 4px 8px; display: grid; gap: 6px; justify-items: start; font-size: .92rem; }
.cd-probe p { margin: 0; }
.cd-probe.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cd-stats { grid-template-columns: 1fr 1fr; }
.cd-pick { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
@media (max-width: 760px) { .cd-sides { grid-template-columns: minmax(0, 1fr); } }
`;
