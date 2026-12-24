"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, LINKS, LINK_CODE, MIXINS,
  classSource, init, mro, nextAfter, refundSource, revealed, step,
  type Guess, type Link, type Name, type Outcome, type Parent, type Run, type State,
} from "./model";

const CSS = `
.pymro-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pymro-bases { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.pymro-bases li { border: 1px solid var(--line); background: var(--surface); padding: 6px; display: grid; gap: 6px; justify-items: center; }
.pymro-bases b { font-family: var(--f-code); font-size: .72rem; }
.pymro-bases li.root { border-color: var(--accent); }
.pymro-bases div { display: flex; gap: 4px; }
.pymro-bases button { border: 1px solid var(--line); background: var(--bg); padding: 2px 10px; font-size: .85rem; }
.pymro-bases button:disabled { opacity: .35; }
.pymro-classes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pymro-class { display: grid; gap: 6px; align-content: start; min-width: 0; }
.pymro-class .pg-choice button { font-family: var(--f-code); font-size: .7rem; }
.pymro-next { font-size: .8rem; margin: 0; color: var(--ink-2); }
.pymro-next code { color: var(--accent); }
.pymro-chain { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pymro-chain li { display: grid; grid-template-columns: 7.2em minmax(0, 1fr); gap: 8px; border-left: 3px solid var(--good); background: var(--surface); padding: 5px 8px; font-size: .84rem; overflow-wrap: anywhere; }
.pymro-chain li.skip { border-left-color: var(--pain); background: var(--pain-bg); }
.pymro-chain li.go { animation: pymro-in .25s ease-out both; }
.pymro-chain b { font-family: var(--f-code); font-size: .74rem; }
@keyframes pymro-in { from { opacity: 0; transform: translateX(-6px); } }
@media (prefers-reduced-motion: reduce) { .pymro-chain li.go { animation: none; } }
.pymro-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pymro-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pymro-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pymro-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (max-width: 640px) { .pymro-classes { grid-template-columns: minmax(0, 1fr); } .pymro-bases { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "Record", label: "Record.save, its parent" },
  { value: "Audited", label: "Audited.save" },
  { value: "object", label: "None, save has already been found" },
];

const names = (l: string[]) => l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`;

function why(r: Run): string {
  const o = r.outcome;
  if (!o.mro) return "Timestamped, Audited and Versioned are subclasses of Record, so they have to come before it. Your list says that Record comes first. Both cannot be true, and the class statement fails.";
  if (o.skipped.length === 0) return "Every class did its part and passed the call on. None of them knows who comes next.";
  const end = o.cutBy === "Record" ? "Record.save does not call super(), because it is meant to be the last one" : `${o.cutBy} did not pass the call on to the next class`;
  const lost = o.written ? "The row was written, so everything looks fine." : "The row was never written, and there is no error.";
  return `${end}. ${names(o.skipped)} never ran. ${lost}`;
}

function auditNote(o: Outcome): string {
  if (!o.audit) return "no entry";
  return o.audit.version ? "new version" : o.skipped.includes("Versioned") ? "version unchanged" : "old version";
}

function Takeaway({ st }: { st: State }) {
  const made = st.runs.filter((r) => r.outcome.mro);
  const broken = made.filter((r) => r.outcome.skipped.length > 0);
  if (st.runs.length < 3) return <p className="pg-note">Save with at least three different settings.</p>;
  const refused = st.runs.length - made.length, lost = broken.filter((r) => !r.outcome.written).length;
  const seen = new Set(made.map((r) => r.outcome.mro![r.outcome.mro!.indexOf("Timestamped") + 1]));
  return (
    <p className="pg-takeaway">
      You saved {st.runs.length} times. {broken.length === 0 ? "No class was skipped so far." : `In ${broken.length} of them some class never ran, and ${lost} lost the row, all without an error.`}
      {refused > 0 && ` ${refused} ${refused === 1 ? "class was" : "classes were"} refused at once, which is the friendly way to fail.`}
      {seen.size > 1 && ` The super() in Timestamped pointed to ${names([...seen])}, although nobody edited that class.`}{" "}
      super() means the next class in the order of this object. Every class in the chain has to call it, except the last.
    </p>
  );
}

export default function Mro() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const c = st.config, last = st.last, order = mro(c);
  return (
    <PgFrame title="Who is next?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A refund is saved. Three small classes each add something, and Record writes the row. <b>Change the order of the base classes and how each class goes on, then save.</b>
      </p>

      <PgPredict<Guess>
        question="Timestamped has one parent, Record, and its save() ends with super().save(). In a Refund with the order below, which save() does that call?"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="Audited"
        explain="super() looks at the order of the Refund that is being saved and takes the class after Timestamped. With the order at the start that is Audited, a class that Timestamped knows nothing about." />

      <div className="pg-card">
        <span className="label">Base classes of Refund, in order</span>
        <ol className="pymro-bases">
          {c.bases.map((n: Name, i) => (
            <li key={n} className={n === "Record" ? "root" : ""}>
              <b>{n}</b>
              <div>
                <button aria-label={`Move ${n} earlier`} disabled={i === 0} onClick={() => dispatch({ type: "move", name: n, by: -1 })}>←</button>
                <button aria-label={`Move ${n} later`} disabled={i === c.bases.length - 1} onClick={() => dispatch({ type: "move", name: n, by: 1 })}>→</button>
              </div>
            </li>
          ))}
        </ol>
        <pre className="pymro-code">{refundSource(c)}</pre>
        <p className="pymro-next" aria-live="polite">{order ? <>Refund.__mro__: <code>{order.join(" → ")}</code></> : "Python cannot build an order from this list."}</p>
        <span className="label">The three small classes inherit from</span>
        <PgChoice<Parent> label="The three small classes inherit from" value={c.parent} onChange={(v) => dispatch({ type: "parent", parent: v })} options={[{ value: "Record", label: "Record" }, { value: "object", label: "nothing" }]} />
      </div>

      <div className="pg-card">
        <span className="label">How each class goes on</span>
        <div className="pymro-classes">
          {MIXINS.map((n) => {
            const next = nextAfter(n, c);
            return (
              <div key={n} className="pymro-class">
                <pre className="pymro-code">{classSource(n, c).join("\n")}</pre>
                <PgChoice<Link> label={`How ${n} goes on`} value={c.links[n]} onChange={(v) => dispatch({ type: "link", name: n, link: v })} options={LINKS.map((l) => ({ value: l, label: LINK_CODE[l] }))} />
                {c.links[n] === "super" && next.inRefund && (
                  <p className="pymro-next">super() here is <code>{next.inRefund}</code> in a Refund, and <code>{next.alone}</code> in a plain {n}.</p>
                )}
              </div>
            );
          })}
        </div>
        <div className="pg-actions"><button className="pg-btn primary" onClick={() => dispatch({ type: "save" })}>refund.save()</button></div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">What ran</span>
        {!last && <p className="pg-empty">Not saved yet with these settings.</p>}
        {last && !last.outcome.mro && (
          <>
            <pre className="pymro-code">TypeError: Cannot create a consistent method resolution order (MRO)</pre>
            <p className="pg-note">{why(last)}</p>
          </>
        )}
        {last && last.outcome.mro && (
          <>
            <ol className="pymro-chain">
              {last.outcome.calls.map((k, i) => (
                <li key={`${st.runs.length}-${k.name}`} className={reduced ? "" : "go"} style={reduced ? undefined : { animationDelay: `${i * 180}ms` }}>
                  <b>{k.name}</b><span>{k.text}{k.how === "direct" && ", called by name"}</span>
                </li>
              ))}
              {last.outcome.skipped.map((n) => (
                <li key={`${st.runs.length}-${n}`} className={"skip" + (reduced ? "" : " go")} style={reduced ? undefined : { animationDelay: `${last.outcome.calls.length * 180}ms` }}>
                  <b>{n}</b><span>never called</span>
                </li>
              ))}
            </ol>
            <dl className="pg-stats">
              <div className={last.outcome.written ? "" : "bad"}><dt>Row written</dt><dd>{last.outcome.written ? "yes" : "no"}</dd></div>
              <div className={last.outcome.skipped.includes("Timestamped") ? "bad" : ""}><dt>updated_at</dt><dd>{last.outcome.skipped.includes("Timestamped") ? "old" : "set"}</dd></div>
              <div className={last.outcome.skipped.includes("Versioned") ? "bad" : ""}><dt>version</dt><dd>{last.outcome.skipped.includes("Versioned") ? "unchanged" : "+1"}</dd></div>
              <div className={last.outcome.audit ? "" : "bad"}><dt>Audit entry says</dt><dd>{auditNote(last.outcome)}</dd></div>
            </dl>
            <p className="pg-note">{why(last)}</p>
          </>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pymro-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st.runs) ? "met" : ""}>{ch.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "Raymond Hettinger's article on super()", href: "https://rhettinger.wordpress.com/2011/05/26/super-considered-super/" },
        { title: "James Knight's reply to the idea", href: "https://fuhm.net/super-harmful/" },
        { title: "Michele Simionato's guide to the MRO", href: "https://docs.python.org/3/howto/mro.html" },
      ]} />
    </PgFrame>
  );
}
