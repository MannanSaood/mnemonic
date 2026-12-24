"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, FEATURES, INFO, NOUNS, ONE, ORDER_PATH, PREDICT_ANSWER,
  challengeDone, init, measure, measures, openSlots, passed, services, step,
  type Action, type Feature, type Grouping, type Measure, type Slot, type State,
} from "./model";

/** Why a miss happens, in terms of the reader's own grouping. */
function why(m: Measure, g: Grouping): string {
  const away = (["stock", "pricing", "payments"] as Feature[]).filter((f) => g[f] !== g.orders).map((f) => INFO[f].name);
  switch (m.id) {
    case "latency": return `Orders reaches ${away.join(", ")} over the network, some of them once per order line.`;
    case "half": return "Orders and Stock have two databases, so no transaction covers both.";
    case "together": return "Orders, Stock and Pricing all change for gift wrap, and they are not in one service.";
    case "down": return g.images === g.orders || ORDER_PATH.some((f) => g[f] === g.images)
      ? "When Images crashes on a bad file, it takes the service that places orders with it."
      : `Placing an order needs ${new Set(ORDER_PATH.map((f) => g[f])).size} services, and all of them must be up.`;
    case "memory": return "Every extra copy that Search needs also carries the other features in its service.";
    case "others": return "Search or Images shares a service with the order path, so each of their releases restarts it.";
  }
}

function Services({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const { grouping: g, selected } = st;
  return (
    <div className="grn-svcs">
      {openSlots(g).map(({ slot, empty }) => (
        <div key={slot} className={"grn-svc" + (empty ? " empty" : "")}>
          <span className="label">{empty ? "New service" : `Service ${slot}`}</span>
          {FEATURES.filter((f) => g[f] === slot).map((f) => (
            <button key={f} className="grn-feat" aria-pressed={selected === f} onClick={() => dispatch({ type: "select", feature: f })}>
              <b>{INFO[f].name}</b><small>{INFO[f].note}</small>
            </button>
          ))}
          <PgButton disabled={g[selected] === slot} onClick={() => dispatch({ type: "move", to: slot as Slot })}>
            {g[selected] === slot ? `${INFO[selected].name} is here` : `Move ${INFO[selected].name} here`}
          </PgButton>
        </div>
      ))}
    </div>
  );
}

function Forces({ title, list, g }: { title: string; list: Measure[]; g: Grouping }) {
  return (
    <div className="pg-card">
      <span className="label">{title}</span>
      <ul className="grn-ms">
        {list.map((m) => (
          <li key={m.id} className={m.ok ? "ok" : "bad"}>
            <div><span>{m.ok ? "✓" : "✗"} {m.name}</span><b>{m.text}</b></div>
            <small>{m.ok ? `target: ${m.target}` : why(m, g)}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function GranularityPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const g = st.grouping, ms = measures(g), n = passed(g);
  const count = services(g).length;
  const orderSide = FEATURES.filter((f) => g[f] === g.orders).map((f) => INFO[f].name);
  return (
    <PgFrame title="Where would you cut this shop?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The shop</span>
        <p>Six features run as one service. Placing an order needs Orders, Stock, Pricing and Payments. Search and Images do other work. Select a feature, move it, and watch six measures, three that reward splitting and three that reward keeping together.</p>
      </div>

      <PgPredict
        question="The team makes one service per noun: orders, stock, prices, payments, products to search, images. What happens to the time it takes to place an order?"
        options={[{ value: "same", label: "Stays about the same" }, { value: "half", label: "Gets shorter" }, { value: "double", label: "Doubles" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.sawNouns}
        answer={PREDICT_ANSWER}
        explain={<>It goes from {measure(ONE, "latency").text} to {measure(NOUNS, "latency").text}. An order with 6 lines now makes 13 calls over the network, and it is no longer saved in one transaction.</>}
      />

      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "preset", which: "one" })}>One service</PgButton>
        <PgButton onClick={() => dispatch({ type: "preset", which: "nouns" })}>One per noun</PgButton>
      </div>

      <Services st={st} dispatch={dispatch} />

      <p className={"grn-score" + (n === 6 ? " all" : "")} aria-live="polite">{n} of 6 targets met with {count} {count === 1 ? "service" : "services"}.</p>
      <div className="pg-sides">
        <Forces title="Reasons to split" list={ms.filter((m) => m.force === "split")} g={g} />
        <Forces title="Reasons to keep together" list={ms.filter((m) => m.force === "keep")} g={g} />
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="grn-ch">
          {CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}
        </ol>
      </div>

      {st.moves > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your cut</span>
          <p>
            {count} {count === 1 ? "service" : "services"}, with {orderSide.length === 1 ? "Orders alone" : orderSide.join(", ")} in the one that saves orders. An order takes {measure(g, "latency").text} (one per noun: {measure(NOUNS, "latency").text}), the shop uses {measure(g, "memory").text} at peak (one service: {measure(ONE, "memory").text}), and gift wrap needs {measure(g, "together").value} {measure(g, "together").value === 1 ? "release" : "releases"}.
          </p>
          <p className="pg-takeaway">Split where scaling, change rate or failures differ. Keep together what shares a transaction, talks all the time or changes together. Nouns tell you neither, and one service per noun gives you a monolith with a network in the middle.</p>
        </div>
      )}
      <p className="grn-fine">The numbers are made up to have realistic directions: 8 ms per call, 6 lines per order, 99.9% availability per service. Your own system needs its own.</p>

      <PgSources links={[
        { title: "The Hard Parts, chapter 7 on service granularity", href: "https://www.thoughtworks.com/content/dam/thoughtworks/documents/books/bk_software_architecture_hard_parts_ch7_en.pdf" },
        { title: "Michael Nygard's The Entity Service Antipattern", href: "https://www.michaelnygard.com/blog/2017/12/the-entity-service-antipattern/" },
        { title: "Chris Richardson's More the merrier", href: "https://microservices.io/post/antipatterns/2019/05/21/antipattern-more-the-merrier.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.grn-svcs { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.grn-svc { border: 1px solid var(--ink-2); background: var(--bg); padding: 8px; display: grid; gap: 6px; align-content: start; }
.grn-svc.empty { border-style: dashed; border-color: var(--line); }
.grn-feat { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 5px 8px; text-align: left; display: grid; }
.grn-feat b { font-size: .92rem; }
.grn-feat small { font-size: .76rem; color: var(--ink-2); line-height: 1.3; }
.grn-feat[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.grn-feat[aria-pressed="true"] small { color: inherit; }
.grn-score { margin: 0; font-weight: 600; }
.grn-score.all { color: var(--good); }
.grn-ms { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.grn-ms li { border-left: 3px solid var(--good); padding-left: 8px; display: grid; }
.grn-ms li.bad { border-left-color: var(--pain); }
.grn-ms li div { display: flex; justify-content: space-between; gap: 10px; font-size: .92rem; }
.grn-ms li b { font-family: var(--f-code); font-size: .84rem; white-space: nowrap; }
.grn-ms li.bad b { color: var(--pain); }
.grn-ms small { font-size: .8rem; color: var(--ink-2); line-height: 1.35; }
.grn-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.grn-ch li.done { color: var(--good); }
.grn-fine { margin: 0; font-size: .84rem; color: var(--ink-2); }
`;
