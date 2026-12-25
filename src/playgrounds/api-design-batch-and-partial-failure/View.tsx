"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SIZES, init, result, step, type Rule } from "./model";

const secs = (ms: number) => ms < 1000 ? `${ms} ms` : ms < 90_000 ? `${(ms / 1000).toFixed(1)} s` : `${(ms / 60_000).toFixed(1)} min`;
const num = (n: number) => n.toLocaleString("en-US");

export default function BatchPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), l = r.last;
  const sizes = SIZES.filter((x) => x <= s.rows);
  const missing = l ? l.old + l.wrong : 0;
  return (
    <PgFrame title="A hundred prices, three of them wrong" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="100 prices go out in one call. Row 42 is wrong. The API saves row by row and stops at the first mistake. How many products still have yesterday's price?"
        options={[{ value: "1", label: "1" }, { value: "59", label: "59" }, { value: "100", label: "100" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.sawStop}
        answer="59"
        explain="Rows 1 to 41 were saved before the mistake. Row 42 and everything after it were not. The reply is a single 422 and mentions neither group."
      />
      <div className="pg-card">
        <span className="label">What the API does with a bad row</span>
        <PgChoice<Rule> label="Rule for a bad row" value={s.rule} options={[{ value: "stop", label: "stop at the first mistake" }, { value: "atomic", label: "all or nothing" }, { value: "each", label: "a result for each row" }]} onChange={(value) => dispatch({ type: "rule", value })} />
        <span className="label">Prices to send</span>
        <PgChoice<string> label="Prices to send" value={String(s.rows)} options={[{ value: "100", label: "100" }, { value: "1000", label: "1,000" }, { value: "5000", label: "5,000" }]} onChange={(value) => dispatch({ type: "rows", value: Number(value) })} />
        <label className="abp-slide"><span>{s.size === 1 ? "One price in each call" : `${num(s.size)} prices in each call`}</span>
          <input type="range" min={0} max={sizes.length - 1} value={sizes.indexOf(s.size)} onChange={(e) => dispatch({ type: "size", index: Number(e.target.value) })} />
        </label>
        <label className="abp-slide"><span>{s.bad} wrong {s.bad === 1 ? "row" : "rows"}</span>
          <input type="range" min={0} max={5} value={s.bad} onChange={(e) => dispatch({ type: "bad", value: Number(e.target.value) })} />
        </label>
        <div className="pg-actions"><PgButton primary disabled={r.done} onClick={() => dispatch({ type: "send" })}>{r.done ? "All prices are right" : !l ? "Send the first round" : l.doubt ? "Send the same again" : "Repair what the reply names, send again"}</PgButton></div>
      </div>
      <div className="pg-card">
        <span className="label">The shop{s.rows > 100 ? ` · one square is ${s.rows / 100} products` : " · one square is one product"}</span>
        <div className="abp-grid" role="img" aria-label={l ? `${l.saved} new prices, ${l.old} old ones, ${l.wrong} rejected, ${l.doubt} unknown` : "nothing sent yet"}>{r.cells.map((c, i) => <i key={i} className={c} />)}</div>
        <p className="abp-key"><span><i className="saved" />new price</span><span><i className="old" />still the old price</span><span><i className="wrong" />has a wrong row</span><span><i className="doubt" />nobody knows</span></p>
        {l && (
          <ol className="abp-log" aria-live="polite">
            {r.rounds.map((x, i) => <li key={i}><b>Round {i + 1}</b> {num(x.calls)} {x.calls === 1 ? "call" : "calls"}, {num(x.sent)} rows, {secs(x.ms)}. The reply: {x.reply}.</li>)}
          </ol>
        )}
      </div>
      {l && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your batch</span>
          <p>{l.doubt
            ? `A call with ${num(s.size)} rows needs more than 10 seconds. ${num(l.doubt)} prices may be saved or not, and sending again ends the same way.`
            : r.done ? `Done after ${r.rounds.length} ${r.rounds.length === 1 ? "round" : "rounds"}, with ${num(r.calls)} calls, ${num(r.sent)} rows sent and ${secs(r.ms)} of waiting.`
              : `${num(l.saved)} prices are new. ${num(missing)} are not, and only ${num(l.wrong)} of these ${l.wrong === 1 ? "has" : "have"} a mistake.`}</p>
          <p className="pg-takeaway">{l.doubt
            ? "Batches need a limit. A larger one saves calls, and more is in doubt when its reply is lost."
            : s.size === 1 ? "With one row in each call, every status is clear. The price is the time on the way."
              : s.bad === 0 ? "Without mistakes all three rules are the same. The rule is for the other days."
                : s.rule === "each" ? "Good rows go through and bad ones come back with a reason. The next round sends only those."
                  : s.rule === "atomic" ? "The state is clear at any time. This API names only the first bad row of a call, so each mistake costs another round. It could check all rows and name all of them."
                    : "The error is true and useless. It does not say which row it means, or that some prices have already changed. The job has to send the whole batch again."}</p>
        </div>
      )}
      <PgSources links={[{ title: "AIP-233, batch create", href: "https://google.aip.dev/233" }, { title: "AIP-193, errors", href: "https://google.aip.dev/193" }]} />
      <p className="pg-note">A small simulation. A call takes 115 ms on the way and 5 ms for each row, one call after the other. The limit is 10 seconds. After a 422, someone looks through the batch and finds one bad row.</p>
    </PgFrame>
  );
}

const CSS = `
.abp-slide { display: grid; gap: 3px; font-family: var(--f-code); font-size: .78rem; }
.abp-slide input { width: 100%; accent-color: var(--accent); min-height: 24px; margin: 0; }
.abp-grid { display: grid; grid-template-columns: repeat(25, minmax(0, 1fr)); gap: 3px; }
.abp-grid i { aspect-ratio: 1; }
.abp-grid i, .abp-key i { border: 1px solid var(--line); background: var(--surface); }
.abp-grid i.saved, .abp-key i.saved { background: var(--good); border-color: var(--good); }
.abp-grid i.wrong, .abp-key i.wrong { background: var(--pain); border-color: var(--pain); }
.abp-grid i.old, .abp-key i.old { background: var(--line); }
.abp-grid i.doubt, .abp-key i.doubt { background: repeating-linear-gradient(135deg, var(--pain) 0 2px, transparent 2px 5px); }
.abp-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .8rem; color: var(--ink-2); }
.abp-key span { display: inline-flex; align-items: center; gap: 6px; }
.abp-key i { width: 11px; height: 11px; }
.abp-log { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .88rem; }
.abp-log b { font-family: var(--f-code); font-size: .74rem; }
`;
