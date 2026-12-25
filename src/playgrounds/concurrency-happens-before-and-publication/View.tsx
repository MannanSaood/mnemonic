"use client";
import { PgButton, PgCard, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, HANDOVERS, MOMENT_NAMES, NAMES, WRITES, blocked, explain, half, init, request, source, step, triedNow,
  type Guess, type Handover, type Moment, type State, type Write,
} from "./model";

const CSS = `
.chp-row { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.chp-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(250px, 100%), 1fr)); gap: 10px; min-width: 0; }
.chp-code { margin: 0; padding: 0; list-style: none; font-family: var(--f-code); font-size: .78rem; display: grid; gap: 2px; }
.chp-code li { padding: 2px 6px; border-left: 2px solid var(--line); overflow-wrap: anywhere; }
.chp-code li.sync { border-left-color: var(--accent); background: var(--surface-2); }
.chp-writes { display: grid; gap: 6px; }
.chp-w { display: grid; gap: 1px; text-align: left; font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); padding: 7px 9px; min-height: 44px; cursor: pointer; }
.chp-w b { font-family: var(--f-code); font-size: .8rem; font-weight: 600; }
.chp-w span { font-size: .8rem; color: var(--ink-2); }
.chp-w.in { border-color: var(--accent); background: var(--surface-2); cursor: default; }
.chp-w.held { border-style: dashed; cursor: not-allowed; }
.chp-w:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.chp-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.chp-tab th, .chp-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; font-variant-numeric: tabular-nums; }
.chp-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.chp-tab .bad { color: var(--pain); font-weight: 700; }
.chp-log { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
.chp-log li { border-left: 3px solid var(--good); padding: 3px 8px; background: var(--surface); font-size: .92rem; }
.chp-log li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "no", label: "No, it is shared last" },
  { value: "yes", label: "Yes, it can" },
];
const LINE: Record<Write, string> = { gateway: 't.gateway = "south"', fee: "t.fee = 2.9", ref: "" };
const SHARE: Record<Handover, [string[], string[]]> = {
  plain: [["current = t"], ["t = current"]],
  half: [["lock()", "current = t", "unlock()"], ["t = current"]],
  lock: [["lock()", "current = t", "unlock()"], ["lock()", "t = current", "unlock()"]],
  atomic: [["current.store(t)"], ["t = current.load()"]],
  channel: [["send(ch, t)"], ["t = receive(ch)"]],
};
const isSync = (l: string) => /lock|store|load|send|receive/.test(l);
const WHAT: Record<Write, string> = { gateway: "gateway = south", fee: "fee = 2.9%", ref: "reference to the new table" };

function Code({ lines }: { lines: string[] }) {
  return <ol className="chp-code">{lines.map((l, i) => <li key={i} className={isSync(l) ? "sync" : ""}>{l}</li>)}</ol>;
}

function Result({ st }: { st: State }) {
  if (st.tried.length < 2) return null;
  const safe = st.tried.filter((t) => t.bad === 0), bad = st.tried.filter((t) => t.bad > 0);
  const list = (ts: typeof safe) => ts.map((t) => `“${NAMES[t.hand]}, ${MOMENT_NAMES[t.when]}”`).join(", ");
  const early = st.tried.some((t) => t.when === "early");
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        You tried {st.tried.length} hand-overs. {safe.length ? <>{list(safe)} never showed a half-built table.</> : <>None of them was safe yet.</>}
        {bad.length > 0 && <> {list(bad)} did, in {bad.map((t) => `${t.bad} of ${t.total}`).join(" and ")} runs.</>}
      </p>
      <p className="pg-takeaway">
        Fill the object, hand it over with something both sides take part in, and then leave it alone.{" "}
        {safe.length === 0 ? "Now look for a hand-over that is safe." : !early ? "Now keep a safe hand-over and share the table before the fee is in." : ""}
      </p>
    </div>
  );
}

export default function Publication() {
  const { state: st, dispatch } = useModel(step, init);
  const [put, take] = SHARE[st.setup.hand];
  const now = request(st.landed), done = triedNow(st);
  return (
    <PgFrame title="Hand over a table" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A builder fills a new routing table and shares it. Requests on another core pick it up. You are the machine between them.{" "}
        <b>Let the writes arrive in an order that breaks a payment, then pick a hand-over where you cannot.</b>
      </p>
      <PgPredict<Guess>
        question="The builder sets the gateway, sets the fee, and only then writes the shared reference. Can a request find the new table with an empty gateway?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.caught}
        answer={ANSWER}
        explain="The order of the lines is a promise to the builder's own thread. A plain write says nothing about the order in which another core sees them."
      />
      <div className="chp-row"><span className="label">Hand the table over with</span>
        <PgChoice<Handover> label="Kind of hand-over" value={st.setup.hand} options={HANDOVERS.map((h) => ({ value: h, label: NAMES[h] }))} onChange={(hand) => dispatch({ type: "hand", hand })} /></div>
      <div className="chp-row"><span className="label">The builder shares it</span>
        <PgChoice<Moment> label="When the builder shares the table" value={st.setup.when} options={(["full", "early"] as Moment[]).map((m) => ({ value: m, label: MOMENT_NAMES[m] }))} onChange={(when) => dispatch({ type: "when", when })} /></div>
      <div className="chp-two">
        <PgCard label="Builder"><Code lines={["t = new table", ...source(st.setup).flatMap((w) => (w === "ref" ? put : [LINE[w]]))]} /></PgCard>
        <PgCard label="Request"><Code lines={[...take, "pay(t.gateway, t.fee)"]} /></PgCard>
      </div>
      <div className="chp-two">
        <div className="chp-row" style={{ justifyItems: "stretch" }}>
          <span className="label">Writes on their way: click to let one arrive</span>
          <div className="chp-writes">
            {WRITES.map((w) => {
              const inn = st.landed.includes(w), why = blocked(st.setup, st.landed, w);
              return (
                <button key={w} className={"chp-w" + (inn ? " in" : why ? " held" : "")} aria-disabled={inn || !!why} onClick={() => dispatch({ type: "land", write: w })}>
                  <b>{WHAT[w]}</b><span>{inn ? `Arrived, number ${st.landed.indexOf(w) + 1}` : why ?? "On its way"}</span>
                </button>
              );
            })}
          </div>
        </div>
        <PgCard label="What a request would find now">
          <table className="chp-tab"><tbody>
            <tr><th scope="row">Table</th><td>{now.table}</td></tr>
            <tr><th scope="row">Gateway</th><td className={now.gateway === null ? "bad" : ""}>{now.gateway ?? "empty"}</td></tr>
            <tr><th scope="row">Fee</th><td className={now.fee === null ? "bad" : ""}>{now.fee === null ? "0" : `${now.fee}%`}</td></tr>
          </tbody></table>
        </PgCard>
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "request" })}>Send a request now</PgButton>
        <PgButton onClick={() => dispatch({ type: "again" })} disabled={!st.landed.length && !st.log.length}>Reload again</PgButton>
        <PgButton onClick={() => dispatch({ type: "all" })} disabled={!!done}>Try every order</PgButton>
      </div>
      <ul className="chp-log" aria-live="polite">
        {st.log.map((e) => <li key={e.id} className={half(e.seen) ? "bad" : ""}>Request {e.id}. {explain(e.seen)}</li>)}
      </ul>
      {st.tried.length > 0 && (
        <table className="chp-tab">
          <thead><tr><th scope="col">Hand-over</th><th scope="col">Shared</th><th scope="col">Runs with a half-built table</th></tr></thead>
          <tbody>{st.tried.map((t) => (
            <tr key={t.hand + t.when}><td>{NAMES[t.hand]}</td><td>{MOMENT_NAMES[t.when]}</td><td className={t.bad ? "bad" : ""}>{t.bad} of {t.total}</td></tr>
          ))}</tbody>
        </table>
      )}
      <Result st={st} />
      <p className="pg-note">
        A model: a run is one arrival order mixed with one request&apos;s three reads. The counts show what is allowed. They are not odds, since a real machine picks the bad orders rarely.
      </p>
      <PgSources links={[
        { title: "the incorrect examples in the Go memory model", href: "https://go.dev/ref/mem" },
        { title: "the SEI CERT rule on partially initialized objects", href: "https://wiki.sei.cmu.edu/confluence/display/java/TSM03-J.+Do+not+publish+partially+initialized+objects" },
      ]} />
    </PgFrame>
  );
}
