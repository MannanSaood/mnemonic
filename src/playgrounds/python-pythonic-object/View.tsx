"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, CUSTOMERS, init, source, step, why, type Guess, type Methods, type State } from "./model";

const CSS = `
.pypo-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pypo-row { display: grid; gap: 4px; margin-top: 6px; }
.pypo-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.pypo-list li { display: grid; gap: 3px; border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 7px 9px; min-width: 0; }
.pypo-list li.good { border-left-color: var(--good); }
.pypo-list li.bad { border-left-color: var(--pain); }
.pypo-list strong { font-size: .9rem; display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.pypo-list li.bad strong em { color: var(--pain); }
.pypo-list li.good strong em { color: var(--good); }
.pypo-list em { font-style: normal; }
.pypo-list span { font-size: .82rem; color: var(--ink-2); overflow-wrap: anywhere; }
.pypo-list code { font-size: .74rem; overflow-wrap: anywhere; }
.pypo-err { border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); padding: 7px 9px; font-size: .84rem; overflow-wrap: anywhere; margin: 0; }
.pypo-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pypo-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pypo-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pypo-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "skipped", label: "No, she is skipped" },
  { value: "texted", label: "Yes, she gets it" },
  { value: "error", label: "It stops with an error" },
];

function Takeaway({ st }: { st: State }) {
  if (st.split === null || st.agreed === null) return <p className="pg-note">Write __eq__ from the digits, then run once with each __hash__.</p>;
  return (
    <p className="pg-takeaway">
      With __eq__ from the digits and __hash__ from the text, {st.split} of 2 people who opted out still got the message, and no error was raised. With both from the digits it was {st.agreed}. A set searches by hash and only then asks ==, so equal objects need equal hashes.
    </p>
  );
}

export default function PythonicObject() {
  const { state: st, dispatch } = useModel(step, init);
  const set = (methods: Partial<Methods>) => dispatch({ type: "set", methods });
  const m = st.methods;
  return (
    <PgFrame title="Who still gets the text?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Ana and Cleo have opted out, and their numbers are in a set. The campaign skips everyone whose number is in it. <b>Choose what PhoneNumber can do, then run the campaign.</b>
      </p>

      <PgPredict<Guess>
        question="__eq__ compares the digits. __hash__ uses the text as typed. Ana's number was typed in another form when she opted out. Does she get the message?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer="texted"
        explain="The two texts have different hashes. The set looks by hash, finds nothing, and never gets to __eq__." />

      <div className="pg-card">
        <span className="label">The class</span>
        <pre className="pypo-code">{source(m).join("\n")}</pre>
        <div className="pypo-row">
          <span className="label">__repr__</span>
          <PgChoice<"no" | "yes"> label="__repr__" value={m.repr ? "yes" : "no"} onChange={(v) => set({ repr: v === "yes" })}
            options={[{ value: "no", label: "not written" }, { value: "yes", label: "shows the text" }]} />
        </div>
        <div className="pypo-row">
          <span className="label">__eq__</span>
          <PgChoice<Methods["eq"]> label="__eq__" value={m.eq} onChange={(eq) => set({ eq })}
            options={[{ value: "inherited", label: "not written" }, { value: "digits", label: "same digits" }]} />
        </div>
        <div className="pypo-row">
          <span className="label">__hash__</span>
          <PgChoice<Methods["hash"]> label="__hash__" value={m.hash} onChange={(hash) => set({ hash })}
            options={[{ value: "none", label: "not written" }, { value: "text", label: "from the text" }, { value: "digits", label: "from the digits" }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The campaign</span>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the campaign</PgButton></div>
        <div aria-live="polite">
          {st.last?.error && <p className="pypo-err">{st.last.error}. The set could not be built, and nothing was sent.</p>}
          <ul className="pypo-list">
            {CUSTOMERS.map((c, i) => {
              const r = st.last?.rows[i];
              return (
                <li key={c.name} className={!r ? "" : r.optedOut && r.sent ? "bad" : "good"}>
                  <strong>{c.name}<em>{!r ? "" : r.sent ? (r.optedOut ? "texted after opting out" : "texted") : "skipped"}</em></strong>
                  <span>Customer record <code>{c.phone}</code>{c.optOut && <> · opted out as <code>{c.optOut}</code></>}</span>
                  {r && <span>{why(st.last!.methods, r)}</span>}
                  {r?.sent && <code>{r.log}</code>}
                </li>
              );
            })}
          </ul>
        </div>
        <dl className="pg-stats">
          <div><dt>Messages sent</dt><dd>{st.last ? st.last.rows.filter((r) => r.sent).length : "–"}</dd></div>
          <div className={st.last?.ignored ? "bad" : ""}><dt>Opt-outs ignored</dt><dd>{st.last ? st.last.ignored : "–"}</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pypo-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "Hynek Schlawack on hashes and equality", href: "https://hynek.me/articles/hashes-and-equality/" },
        { title: "the Python reference on __hash__", href: "https://docs.python.org/3/reference/datamodel.html#object.__hash__" },
      ]} />
    </PgFrame>
  );
}
