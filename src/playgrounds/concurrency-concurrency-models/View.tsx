"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CUSTOMERS, REPLY, STOCK,
  finished, init, revealed, run, step, verdict,
  type Guess, type Handled, type Protocol, type Reads, type State,
} from "./model";

const CSS = `
.ccm-row { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.ccm-row > div { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.ccm-top { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); }
.ccm-top div { background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; font-size: .78rem; min-width: 0; }
.ccm-top b { font-family: var(--f-code); font-size: 1.05rem; }
.ccm-top .bad b { color: var(--pain); }
.ccm-list { margin: 0; padding: 0; list-style: none; max-height: 320px; overflow: auto; border: 1px solid var(--line); background: var(--surface); }
.ccm-list li { display: grid; grid-template-columns: 3.4em minmax(0, 1fr) 4.6em; gap: 8px; padding: 4px 8px; border-top: 1px solid var(--line); font-size: .86rem; align-items: baseline; }
.ccm-list li:first-child { border-top: 0; }
.ccm-list li.read { color: var(--ink-2); }
.ccm-list li.sold { background: var(--good-bg); }
.ccm-list li.over { background: var(--pain-bg); }
.ccm-list li.now { outline: 2px solid var(--accent); outline-offset: -2px; }
.ccm-list code { font-size: .72rem; background: none; padding: 0; }
.ccm-list span:last-child { font-family: var(--f-code); font-size: .72rem; text-align: right; }
.ccm-note { margin: 0; font-size: .96rem; border-left: 3px solid var(--good); padding: 4px 8px; background: var(--surface); }
.ccm-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ccm-tried { width: 100%; border-collapse: collapse; font-size: .84rem; }
.ccm-tried th { text-align: left; font-weight: 400; color: var(--ink-2); font-size: .76rem; }
.ccm-tried th, .ccm-tried td { padding: 3px 6px 3px 0; border-top: 1px solid var(--line); vertical-align: top; }
.ccm-tried td.bad { color: var(--pain); font-weight: 600; }
`;

const PROTOCOLS: { value: Protocol; label: string }[] = [{ value: "ask", label: "Ask, then set" }, { value: "decide", label: "Reserve one" }];
const READS: { value: Reads; label: string }[] = [{ value: "none", label: "No page views" }, { value: "owner", label: "Ask the owner" }, { value: "copy", label: "Read a copy" }];
const name = <T extends string>(list: { value: T; label: string }[], v: T) => list.find((x) => x.value === v)!.label;
const GUESSES: { value: Guess; label: string }[] = [{ value: "3", label: "3, one per unit" }, { value: "4", label: "4" }, { value: "6", label: "All 6" }];

function says(h: Handled): string {
  if (h.kind === "read") return "A page asks how many are left";
  if (h.kind === "get") return h.value > 0 ? `Customer ${h.from} asks. ${h.value} left, so customer ${h.from} will buy` : `Customer ${h.from} asks. None left`;
  if (h.kind === "set") return `Customer ${h.from} says: set it to ${h.value}`;
  return h.sold ? `Customer ${h.from} reserves one. Yes` : `Customer ${h.from} reserves one. No, sold out`;
}

function Mailbox({ st }: { st: State }) {
  const list = run(st).handled.slice(0, st.shown);
  const sold = list.map((h, i) => list.slice(0, i + 1).filter((x) => x.sold).length);
  const total = sold.at(-1) ?? 0, last = list.at(-1);
  return (
    <>
      <div className="ccm-top" aria-live="polite">
        <div className={total > STOCK ? "bad" : ""}><span>sold, of {STOCK} units</span><b>{total}</b></div>
        <div><span>the owner&apos;s number</span><b>{last ? last.left : STOCK}</b></div>
        <div><span>in the mailbox</span><b>{last ? last.queue : 0}</b></div>
      </div>
      {list.length === 0 ? <p className="pg-empty">The mailbox is empty. Press Next message to let the first customer in.</p> : (
        <ol className="ccm-list" reversed aria-label="Messages the owner has handled, newest first">
          {list.map((h, i) => (
            <li key={i} className={(h.kind === "read" ? "read" : h.sold ? (sold[i] > STOCK ? "over" : "sold") : "") + (i === list.length - 1 ? " now" : "")}>
              <code>tick {h.tick}</code><span>{says(h)}</span><span>{h.left} left</span>
            </li>
          )).reverse()}
        </ol>
      )}
    </>
  );
}

function Tried({ st }: { st: State }) {
  if (st.tried.length < 2) return null;
  return (
    <div className="pg-card">
      <span className="label">Your sales</span>
      <table className="ccm-tried">
        <thead><tr><th scope="col">Customers</th><th scope="col">Pages</th><th scope="col">Sold</th><th scope="col">Longest wait</th></tr></thead>
        <tbody>
          {st.tried.map((t) => (
            <tr key={t.protocol + t.reads}>
              <td>{name(PROTOCOLS, t.protocol)}</td><td>{name(READS, t.reads)}</td>
              <td className={t.sold > STOCK ? "bad" : ""}>{t.sold} of {STOCK}</td><td className={t.wait > 5 ? "bad" : ""}>{t.wait} ticks</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ st }: { st: State }) {
  const find = (p: Protocol, r?: Reads) => st.tried.find((t) => t.protocol === p && (!r || t.reads === r));
  const ask = find("ask"), decide = find("decide"), slow = find("decide", "owner"), copy = find("decide", "copy");
  if (!ask || !decide) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With &quot;ask, then set&quot;, {ask.sold} customers got one of {STOCK} units, although one thread owned the number. With &quot;reserve one&quot;, {decide.sold} did.
        {slow && copy && <> Page views in the mailbox made a customer wait up to {slow.wait} ticks. With a copy to read from, it was {copy.wait}.</>}
      </p>
      <p className="pg-takeaway">An owner protects its data while it handles one message. So put the whole decision into one message, and let those who only look read a finished copy.</p>
    </div>
  );
}

export default function ConcurrencyModels() {
  const { state: st, dispatch } = useModel(step, init);
  const done = finished(st), v = verdict(st);
  return (
    <PgFrame title="One owner, one mailbox" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        One thread owns the stock count, and it handles one message per tick. {STOCK} units are left, and {CUSTOMERS} customers want one each. An answer takes {REPLY} ticks to come back.{" "}
        <b>Run the sale. Then stop it from selling too much, and add page views.</b>
      </p>
      <PgPredict<Guess>
        question={`Each customer asks how many are left. If there are any, the customer sends the new number. How many of the ${CUSTOMERS} get a unit?`}
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="While one customer's answer is on its way, the owner answers the next one from the same number. Each of them saw stock and decided to buy. The owner did nothing wrong. It was never asked to decide."
      />
      <div className="ccm-row">
        <div><span className="label">What customers send</span>
          <PgChoice<Protocol> label="What customers send" value={st.protocol} options={PROTOCOLS} onChange={(protocol) => dispatch({ type: "set", set: { protocol } })} /></div>
        <div><span className="label">How pages show the stock</span>
          <PgChoice<Reads> label="How pages show the stock" value={st.reads} options={READS} onChange={(reads) => dispatch({ type: "set", set: { reads } })} /></div>
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "next" })} disabled={done}>Next message</PgButton>
        <PgButton onClick={() => dispatch({ type: "end" })} disabled={done}>Run to the end</PgButton>
      </div>
      <Mailbox st={st} />
      {done && <p className={"ccm-note" + (v.good ? "" : " bad")} role="status">{v.text}</p>}
      <Tried st={st} />
      <Result st={st} />
      <p className="pg-note">A model. One message per tick and {REPLY} ticks for an answer are chosen to fit on the screen. A real owner handles far more, and the same gap opens whenever an answer is on its way.</p>
      <PgSources links={[
        { title: "Go's codewalk on sharing memory by communicating", href: "https://go.dev/doc/codewalk/sharemem/" },
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
