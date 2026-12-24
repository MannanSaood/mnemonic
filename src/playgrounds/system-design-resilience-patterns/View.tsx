"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DEPS, actual, broken, info, init, planned, step, total, type Dep, type Plan, type State } from "./model";

const PLAN: Record<Plan, string> = { error: "Error page", copy: "Last good copy", omit: "Leave it out" };
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

/** One line of the page: normal, an old copy, or a note where the part was. */
function Part({ s, dep, name, value, old, gone }: { s: State; dep: Dep; name: string; value: string; old: string; gone: string }) {
  const off = s.off === dep, plan = s.plans[dep];
  return (
    <div className={off ? "rp-off" : ""}>
      <dt>{name}</dt>
      <dd>{!off ? value : plan === "copy" ? old : gone}</dd>
    </div>
  );
}

export default function ResiliencePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const now = s.off ? actual(s, s.off) : null, bug = s.off && broken(s, s.off) ? info(s.off).bug! : null;
  const real = total(s), paper = total(s, planned), start = total(init());
  const untested = DEPS.length - s.tested.length;
  const known = DEPS.filter((d) => broken(s, d.id) && s.tested.includes(d.id));

  return (
    <PgFrame title="Switch off a dependency" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="This checkout page has a written fallback for four of its six dependencies: prices, delivery date, points and suggestions. None of the four has ever been needed. Switch each of them off. How many fallbacks work?"
        options={[{ value: "4", label: "All four" }, { value: "3", label: "Three" }, { value: "2", label: "Two" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="2"
        explain="The copy of the prices went down together with the prices, and the template crashed on the missing date. Both looked fine in the code, and neither had ever run."
      />

      <div className="rp-main">
        <div className="pg-card">
          <span className="label">When this is down, the page shows</span>
          <ul className="rp-deps">
            {DEPS.map((d) => {
              const off = s.off === d.id, tested = s.tested.includes(d.id);
              const state = !tested ? "not tested" : broken(s, d.id) ? "fails" : "tested";
              return (
                <li key={d.id} className={off ? "off" : ""}>
                  <div className="rp-row">
                    <b>{d.name}</b>
                    <span className={`rp-state ${state === "fails" ? "bad" : state === "tested" ? "good" : ""}`}>{state}</span>
                    <button className={"pg-btn" + (off ? " primary" : "")} aria-pressed={off} aria-label={off ? `Switch ${d.name} on` : `Switch ${d.name} off`} onClick={() => dispatch({ type: "switch", dep: d.id })}>{off ? "Switch on" : "Switch off"}</button>
                  </div>
                  <PgChoice label={`When ${d.name} is down`} value={s.plans[d.id]} options={(Object.keys(PLAN) as Plan[]).map((p) => ({ value: p, label: PLAN[p] }))}
                    onChange={(plan) => dispatch({ type: "plan", dep: d.id, plan })} />
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rp-side">
          <div className={"rp-page" + (now && !now.page ? " dead" : "")} aria-live="polite">
            <span className="label">checkout {s.off ? `· ${info(s.off).name} off` : "· all services up"}</span>
            {now && !now.page ? (
              <p className="rp-error">{s.off === "payment" ? "We cannot take payments right now. Your cart is saved." : "500 · Something went wrong"}</p>
            ) : (
              <>
                <dl>
                  <Part s={s} dep="price" name="Total" value="€84.00" old="€84.00, from 6 min ago" gone="no total" />
                  <Part s={s} dep="stock" name="Stock" value="2 of 2 available" old="2 of 2, from 6 min ago" gone="we will confirm" />
                  <Part s={s} dep="delivery" name="Delivery" value="Tuesday" old="Tuesday, from 6 min ago" gone="date follows by email" />
                  <Part s={s} dep="points" name="Points" value="Use 120 points" old="120, from 6 min ago" gone="(nothing here)" />
                  <Part s={s} dep="suggestions" name="You may like" value="3 items" old="3 items, from 1 h ago" gone="(nothing here)" />
                </dl>
                <span className="rp-buy">{s.off === "payment" ? (s.plans.payment === "copy" ? "Paid (says an old answer)" : "Order without paying") : s.off === "price" && s.plans.price === "omit" ? "Pay ?" : "Pay €84.00"}</span>
              </>
            )}
          </div>
          <div className="pg-card" aria-live="polite">
            <span className="label">Half an hour like this</span>
            {!now || !s.off ? <p className="rp-text">Switch something off to see what the page does.</p> : (
              <>
                <p className="rp-text">{now.text}</p>
                <p className={"rp-text" + (now.lost + now.wrong > 20 ? " bad" : "")}><b>{n(now.lost, "order")} lost, {now.wrong} wrong</b></p>
                {bug && <PgButton primary onClick={() => dispatch({ type: "fix", dep: s.off! })}>{bug.fix}</PgButton>}
              </>
            )}
          </div>
        </div>
      </div>

      {s.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">If each of the six is down for half an hour this year</span>
          <p>
            The page as you found it loses {start.lost} orders. Yours loses {real.lost} and gets {real.wrong} wrong.
            {known.length > 0 && ` On paper it would lose ${paper.lost}. The difference is ${n(known.length, "fallback")} that you know to be broken.`}
            {known.length === 0 && untested > 0 && ` ${n(untested, "answer")} of yours ${untested === 1 ? "is" : "are"} not tested, so that number is a hope.`}
            {known.length === 0 && untested === 0 && (real.wrong >= 100 ? " All of it is tested, but goods leave without payment. That is one answer to change."
              : s.plans.payment === "error" && real.lost <= 110 ? " All of it is tested. Nearly all lost orders are from the payment outage, where stopping is the right answer." : " All of it is tested. Look for an error page that a copy or a gap could replace.")}
          </p>
          <p className="pg-takeaway">Ask of each dependency what the page is worth without it. Then switch it off and look, because a fallback that has never run is only a plan.</p>
        </div>
      )}
      <p className="rp-note">Assumed: 100 orders in half an hour, and the losses for each choice. Wrong orders are ones you have to refund, chase or apologise for.</p>

      <PgSources links={[
        { title: "Avoiding fallback in distributed systems", href: "https://builder.aws.com/content/3EuS9Sakq7L3VLQIF3qzfMfke1Y/avoiding-fallback-in-distributed-systems" },
        { title: "a talk on failure experiments in production", href: "https://launchdarkly.com/blog/testing-in-production-the-netflix-way/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rp-main { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.rp-side { display: grid; gap: 12px; min-width: 0; }
.rp-deps { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line); }
.rp-deps li { background: var(--surface); padding: 8px; display: grid; gap: 6px; justify-items: start; border-left: 3px solid transparent; }
.rp-deps li.off { border-left-color: var(--pain); }
.rp-row { display: flex; align-items: center; gap: 8px; width: 100%; }
.rp-row b { flex: 1; font-size: .95rem; }
.rp-state { font-family: var(--f-code); font-size: .62rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); }
.rp-state.good { color: var(--good); }
.rp-state.bad, .rp-text.bad { color: var(--pain); }
.rp-page { border: 1px solid var(--ink); background: var(--surface); padding: 12px; display: grid; gap: 10px; min-height: 236px; align-content: start; }
.rp-page.dead { border-color: var(--pain); background: var(--pain-bg); }
.rp-page dl { margin: 0; display: grid; gap: 6px; }
.rp-page dl div { display: grid; grid-template-columns: 6.6em minmax(0, 1fr); gap: 8px; font-size: .9rem; border-bottom: 1px solid var(--line); padding-bottom: 5px; }
.rp-page dt { color: var(--ink-2); }
.rp-page dd { margin: 0; }
.rp-off dd { font-style: italic; color: var(--accent); }
.rp-error { margin: 0; padding: 40px 0; text-align: center; font-weight: 600; color: var(--pain); }
.rp-buy { justify-self: start; border: 1px solid var(--line); background: var(--surface-2); padding: 5px 12px; font-weight: 600; font-size: .9rem; }
.rp-text { margin: 0; font-size: .95rem; line-height: 1.4; }
.rp-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (max-width: 760px) { .rp-main { grid-template-columns: minmax(0, 1fr); } .rp-side { order: -1; } }
`;
