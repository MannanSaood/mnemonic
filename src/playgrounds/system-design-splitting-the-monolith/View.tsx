"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX_DAYS, OPENED, WRITTEN, answering, canRetire, init, lostDays, missing, missingIfBack, step, type Day, type Reads, type Writes } from "./model";

const ROWS: { id: keyof Day; name: string }[] = [{ id: "shop", name: "Shop database" }, { id: "service", name: "Invoice service" }];

export default function MoveInvoicesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const gone = missing(s), risk = missingIfBack(s), who = answering(s);
  const down = s.load === "down", full = s.days.length >= MAX_DAYS;
  const moved = s.reads === "service" || s.writes !== "shop";

  const news = s.retired ? "The old invoice code is deleted. There is no way back, and none is needed any more."
    : down && moved ? "The new service cannot take the load at the end of the month and answers nothing. Switch back."
    : gone ? `Customers ask the ${who === "shop" ? "shop" : "new service"}, and it has never seen ${gone} of their invoices.`
    : s.rounding === "found" ? (s.wrongShown ? `Customers complain. The new service rounds some amounts wrongly, and ${s.wrongShown} were shown.` : "The comparison found amounts that are rounded differently. No customer has seen one.")
    : s.load === "fixed" && !moved ? "The team has fixed the overload. Go forward again when you like."
    : canRetire(s) ? "Both faults are found and fixed, and nothing is missing. You can delete the old code."
    : full ? "Two weeks are over. Press Reset to plan the move again."
    : s.days.length === 0 ? "All invoices live in the shop, and the new service has a copy. Choose a setting and let a day pass."
    : risk ? `Quiet so far. If you had to go back now, ${risk} invoices would be missing.`
    : "Quiet so far. If you had to go back now, nothing would be missing.";

  return (
    <PgFrame title="Move the invoices out" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="For three days the new service alone has taken every new invoice. On day four it fails, and you switch everything back to the shop. The switch takes one second. What do customers find there?"
        options={[{ value: "same", label: "Everything, as before" }, { value: "missing", label: "Three days of invoices missing" }, { value: "amounts", label: "Wrong amounts" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="missing"
        explain="The switch moves the requests. It does not move the data. The shop never saw what only the new service wrote. Copied back every time, nothing would be missing."
      />

      <div className="sdsplit-main">
        <div className="pg-card">
          <span className="label">Who shows an invoice?</span>
          <PgChoice<Reads> label="Who shows an invoice" value={s.reads} onChange={(value) => dispatch({ type: "reads", value })}
            options={[{ value: "shop", label: "Shop" }, { value: "compare", label: "Shop, and compare" }, { value: "service", label: "New service" }]} />
          <span className="label">Who saves a new invoice?</span>
          <PgChoice<Writes> label="Who saves a new invoice" value={s.writes} onChange={(value) => dispatch({ type: "writes", value })}
            options={[{ value: "shop", label: "Shop" }, { value: "service", label: "New service" }, { value: "both", label: "New service, copied back" }]} />
          <div className="pg-actions">
            <PgButton primary onClick={() => dispatch({ type: "day" })} disabled={full || s.retired}>Next day</PgButton>
            <PgButton onClick={() => dispatch({ type: "back" })} disabled={!moved || s.retired}>Switch back to the shop</PgButton>
            {s.rounding === "found" && <PgButton onClick={() => dispatch({ type: "fix" })}>Fix the rounding</PgButton>}
            {canRetire(s) && !s.retired && <PgButton primary onClick={() => dispatch({ type: "retire" })}>Delete the old code</PgButton>}
          </div>
        </div>

        <div className="pg-card">
          <span className="label">Who has the invoices of which day?</span>
          {ROWS.map((r) => (
            <div key={r.id} className={"sdsplit-row" + (who === r.id ? " on" : "")}>
              <small>{r.name}{who === r.id ? " · customers look here" : ""}</small>
              <div className="sdsplit-cells" role="img" aria-label={`${r.name}: has ${s.days.filter((d) => d[r.id]).length} of ${s.days.length} days` + (who === r.id && gone ? `, ${lostDays(s)} missing for customers` : "")}>
                {Array.from({ length: MAX_DAYS }, (_, i) => {
                  const d = s.days[i];
                  const kind = !d ? "none" : d[r.id] ? "has" : !d.shop && !d.service ? "failed" : who === r.id ? "gone" : "gap";
                  return <span key={i} className={kind}>{d ? (d[r.id] ? "✓" : kind === "failed" ? "–" : "✕") : i + 1}</span>;
                })}
              </div>
            </div>
          ))}
          <p className="sdsplit-key">✓ has the day · ✕ never got it · – nothing could be saved that day</p>
          <dl className="sdsplit-stats">
            <div className={gone ? "bad" : ""}><dt>missing for customers</dt><dd>{gone}</dd></div>
            <div className={s.wrongShown ? "bad" : ""}><dt>wrong amounts shown</dt><dd>{s.wrongShown}</dd></div>
            <div className={s.failed ? "bad" : ""}><dt>failed requests</dt><dd>{s.failed}</dd></div>
          </dl>
        </div>
      </div>
      <p className={"sdsplit-news" + (gone || (down && moved) ? " bad" : "")} aria-live="polite">{news}</p>

      {(s.wentBack > 0 || s.retired || s.worstMissing > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your move</span>
          <p>
            After {s.days.length} day{s.days.length === 1 ? "" : "s"} you have switched back {s.wentBack} time{s.wentBack === 1 ? "" : "s"}. At the worst moment {s.worstMissing} invoices were missing, and customers saw {s.wrongShown} wrong amounts.
            {s.worstMissing > 0 && " With every new invoice copied back to the shop, none would have been missing."}
          </p>
          <p className="pg-takeaway">
            {s.worstMissing > 0
              ? "You can always switch the requests back. The data comes back only if you kept copying it."
              : "The way back stayed open, because the shop kept getting the new invoices. Close it on purpose, when nothing has gone wrong for a while."}
          </p>
        </div>
      )}
      <p className="sdsplit-note">Assumed: customers open {OPENED} invoices a day and cause {WRITTEN} new ones. While the shop saves, the new service gets a copy. The new service has two faults that you do not know about yet.</p>

      <PgSources links={[
        { title: "a write-up of moving live tables in four steps", href: "https://stripe.com/blog/online-migrations" },
        { title: "an article on the temporary parts of a migration", href: "https://martinfowler.com/articles/patterns-legacy-displacement/transitional-architecture.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sdsplit-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 12px; align-items: start; }
.sdsplit-row { display: grid; gap: 3px; border-left: 3px solid transparent; padding-left: 6px; }
.sdsplit-row.on { border-left-color: var(--accent); }
.sdsplit-row small { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); overflow-wrap: anywhere; }
.sdsplit-row.on small { color: var(--accent); }
.sdsplit-cells { display: grid; grid-template-columns: repeat(${MAX_DAYS}, minmax(0, 1fr)); gap: 2px; }
.sdsplit-cells span { display: grid; place-items: center; height: 30px; font-family: var(--f-code); font-size: .72rem; font-weight: 600; border: 1px solid var(--line); transition: background .2s var(--ease); }
.sdsplit-cells .none { color: var(--ink-2); opacity: .55; font-weight: 400; }
.sdsplit-cells .has { background: var(--good-bg); color: var(--good); }
.sdsplit-cells .gap { background: var(--surface-2); color: var(--ink-2); }
.sdsplit-cells .failed { background: var(--pain-bg); color: var(--pain); }
.sdsplit-cells .gone { background: var(--pain); color: var(--bg); }
.sdsplit-key { margin: 0; font-size: .8rem; color: var(--ink-2); }
.sdsplit-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; margin: 0; background: var(--line); border: 1px solid var(--line); }
.sdsplit-stats div { background: var(--surface); padding: 6px 8px; display: flex; flex-direction: column-reverse; justify-content: flex-end; }
.sdsplit-stats dt { font-size: .78rem; line-height: 1.2; color: var(--ink-2); }
.sdsplit-stats dd { margin: 0; font-family: var(--f-code); font-size: 1.15rem; font-variant-numeric: tabular-nums; }
.sdsplit-stats .bad dd { color: var(--pain); }
.sdsplit-news { margin: 0; font-weight: 600; }
.sdsplit-news.bad { color: var(--pain); }
.sdsplit-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (max-width: 760px) { .sdsplit-main { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 420px) { .sdsplit-cells span { font-size: .62rem; height: 26px; } }
@media (prefers-reduced-motion: reduce) { .sdsplit-cells span { transition: none; } }
`;
