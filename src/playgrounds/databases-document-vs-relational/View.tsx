"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL_INSIDE, ALL_OWN, PRODUCT, SIZES, costs, init, phonesOf, step, summary, type Costs, type Guess, type Part, type Place, type Reader } from "./model";

const fmt = (n: number) => n.toLocaleString("en-US");
const ROWS: { key: keyof Costs; label: string }[] = [
  { key: "open", label: "Open order 2" }, { key: "phone", label: "Change the phone" }, { key: "report", label: `Count ${PRODUCT}s` },
];

export default function DocumentVsRelational() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s), numbers = phonesOf(s, "Northbound"), torn = numbers.length > 1;
  const inside = costs(ALL_INSIDE, s.size), mine = costs(s.design, s.size), own = costs(ALL_OWN, s.size);
  const place = (part: Part, label: string) => (
    <div className="dvr-place">
      <span className="label">{label}</span>
      <PgChoice<Place> label={label} value={s.design[part]} onChange={(p) => dispatch({ type: "place", part, place: p })}
        options={[{ value: "inside", label: "Inside the order" }, { value: "own", label: "Own table" }]} />
    </div>
  );
  return (
    <PgFrame title="Inside the document, or next to it?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Each order is one document, with its lines and its carrier's phone number inside. Which request gets more expensive with every order you store?"
        options={[{ value: "open", label: "Opening an order" }, { value: "phone", label: "Changing the carrier's number" }, { value: "both", label: "Both" }]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="phone"
        explain="Opening an order reads one document, however many there are. The number is copied into every order of that carrier, so changing it means writing them all." />

      <div className="pg-req">
        {place("lines", "The lines of an order")}
        {place("carrier", "The carrier and its phone number")}
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "open" })}>Open order 2</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "phone" })}>Northbound changes its number</PgButton>
          <PgButton onClick={() => dispatch({ type: "phoneCrash" })}>The same, with a crash halfway</PgButton>
          <PgButton onClick={() => dispatch({ type: "report" })}>Count the {PRODUCT}s sold</PgButton>
        </div>
      </div>
      <p className="dvr-say" aria-live="polite">{s.said}</p>

      <div className="dvr-orders">
        {s.orders.map((o) => (
          <section key={o.id} className="dvr-doc" aria-label={`Order ${o.id}`}>
            <b>Order {o.id}</b>
            {s.design.carrier === "inside"
              ? <span className={"dvr-part" + (torn && o.carrier === "Northbound" ? " bad" : "")}>{o.carrier} {o.phone}</span>
              : <span className="dvr-key">carrier: {o.carrier}</span>}
            {s.design.lines === "inside" && o.lines.map((l) => <span key={l.product} className={"dvr-part" + (l.field === "units" ? " new" : "")}>{l.product}, {l.field}: {l.count}</span>)}
          </section>
        ))}
      </div>
      {(s.design.carrier === "own" || s.design.lines === "own") && (
        <div className="dvr-tables">
          {s.design.carrier === "own" && <div><span className="label">Table carriers</span><div className="pg-chips">{Object.entries(s.carriers).map(([c, phone]) => <code key={c}>{c} {phone}</code>)}</div></div>}
          {s.design.lines === "own" && <div><span className="label">Table lines</span><div className="pg-chips">{s.orders.flatMap((o) => o.lines.map((l) => <code key={`${o.id}-${l.product}`}>{o.id}, {l.product}, {l.field}: {l.count}</code>))}</div></div>}
        </div>
      )}

      <div className="pg-req">
        <span className="label">A year later</span>
        <div className="pg-actions">
          <PgButton disabled={s.release === 2} onClick={() => dispatch({ type: "release" })}>Release 2 renames qty to units</PgButton>
          <PgButton disabled={s.orders.length >= 9} onClick={() => dispatch({ type: "order" })}>A new order arrives</PgButton>
        </div>
        <span className="label">The report understands</span>
        <PgChoice<Reader> label="The report understands" value={s.reader} onChange={(reader) => dispatch({ type: "reader", reader })}
          options={[{ value: "new", label: "The current name" }, { value: "both", label: "Both names" }]} />
        {s.report && <span className={"dvr-report" + (s.report.counted === s.report.real ? "" : " bad")}>Report: {s.report.counted} of {s.report.real} {PRODUCT}s</span>}
      </div>

      <div className="dvr-place">
        <span className="label">Stored orders</span>
        <PgChoice<string> label="Stored orders" value={String(s.size)} onChange={(v) => dispatch({ type: "size", size: SIZES.find((n) => String(n) === v)! })}
          options={SIZES.map((n) => ({ value: String(n), label: fmt(n) }))} />
      </div>
      <div className="dvr-costs" aria-live="polite">
        <div><span className="label">Records touched</span><span className="label">All inside</span><span className="label">Yours</span><span className="label">All apart</span></div>
        {ROWS.map((r) => (
          <div key={r.key}><span>{r.label}</span><span>{fmt(inside[r.key])}</span><span><b>{fmt(mine[r.key])}</b></span><span>{fmt(own[r.key])}</span></div>
        ))}
      </div>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your design does</span>
          <p>{line}</p>
          <p className="pg-takeaway">Keep inside a document what belongs to it alone and is read with it. Give a part its own place when others share it, change it, or ask for it without the rest.</p>
        </div>
      )}

      <PgSources links={[
        { title: "MongoDB's guide to embedding and references", href: "https://www.mongodb.com/docs/manual/data-modeling/concepts/embedding-vs-references/" },
        { title: "the Normalization Journey simulation", href: "https://dmccreary.github.io/information-systems/sims/normalization-journey-1nf-to-3nf/" },
      ]} />

      <style>{`
        .dvr-say { margin: 0; min-height: 3em; font-weight: 600; }
        .dvr-place { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; justify-content: space-between; }
        .dvr-orders { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
        .dvr-doc { border: 1px solid var(--line); background: var(--bg); padding: 8px; display: grid; gap: 4px; align-content: start; font-size: .84rem; min-width: 0; }
        .dvr-part, .dvr-key { font-family: var(--f-code); font-size: .7rem; padding: 2px 6px; overflow-wrap: anywhere; }
        .dvr-part { border: 1px solid var(--line); background: var(--surface); }
        .dvr-key { border: 1px dashed var(--accent); }
        .dvr-part.new { border-color: var(--good); color: var(--good); }
        .dvr-part.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .dvr-tables { display: grid; gap: 8px; border: 1px dashed var(--accent); padding: 8px 10px; }
        .dvr-report { font-weight: 600; color: var(--good); }
        .dvr-report.bad { color: var(--pain); }
        .dvr-costs { border: 1px solid var(--line); background: var(--bg); }
        .dvr-costs > div { display: grid; grid-template-columns: 1.5fr 1fr 1fr 1fr; gap: 8px; padding: 5px 10px; font-size: .86rem; border-top: 1px solid var(--line); }
        .dvr-costs > div:first-child { border-top: 0; }
        .dvr-costs span { min-width: 0; font-variant-numeric: tabular-nums; }
      `}</style>
    </PgFrame>
  );
}
