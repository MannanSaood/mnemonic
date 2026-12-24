"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CANDIDATES, CHALLENGES, DAY, INFO, MOMENTS, STYLES,
  guards, init, outcome, revealed, step, tally,
  type Config, type Guess, type Moment, type Outcome, type Run, type Style,
} from "./model";

const CSS = `
.pyabc-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pyabc-toggles { display: flex; flex-wrap: wrap; gap: 8px; }
.pyabc-toggles button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.pyabc-range { display: grid; gap: 4px; font-size: .88rem; }
.pyabc-range input { width: 100%; accent-color: var(--accent); }
.pyabc-row { display: grid; gap: 5px; width: 100%; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; color: var(--ink); }
.pyabc-row[aria-pressed="true"] { border-color: var(--accent); }
.pyabc-name { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 8px; font-size: .82rem; }
.pyabc-name b { font-family: var(--f-code); font-size: .78rem; }
.pyabc-name span { color: var(--ink-2); }
.pyabc-row code { font-size: .7rem; overflow-wrap: anywhere; justify-self: start; }
.pyabc-track { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; }
.pyabc-track span { border: 1px solid var(--line); padding: 3px 4px; font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; text-align: center; color: var(--ink-2); overflow-wrap: anywhere; }
.pyabc-track .pass { border-color: var(--good); color: var(--good); }
.pyabc-track .stop { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.pyabc-track .lost { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); font-weight: 700; }
.pyabc-track .off { border-style: dashed; opacity: .7; }
.pyabc-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyabc-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyabc-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyabc-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const STYLE: Record<Style, string> = { duck: "Duck typing", abc: "ABC", protocol: "Protocol" };
const MOMENT: Record<Moment, string> = { ci: "type checker", create: "object created", guard: "isinstance", call: "first call" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "create", label: "When the object is created" },
  { value: "guard", label: "At an isinstance check" },
  { value: "call", label: "At the first call" },
];

function source(c: Config): string {
  const guard = guards(c) ? "\nif not isinstance(backup, Notifier):\n    raise TypeError(...)" : "";
  if (c.style === "duck") return "# no contract is written down\nbackup.send(message)";
  if (c.style === "abc") return `class Notifier(ABC):\n    @abstractmethod\n    def send(self, message: str) -> None: ...\n\nclass PagerNotifier(Notifier): ...${guard}`;
  return `${guards(c) ? "@runtime_checkable\n" : ""}class Notifier(Protocol):\n    def send(self, message: str) -> None: ...\n\nclass PagerNotifier: ...  # does not mention Notifier${guard}`;
}

/** Whether a moment checks anything in this configuration. The call always does. */
const active = (m: Moment, c: Config) => m === "call" || (m === "ci" ? c.checker && c.style !== "duck" : m === "guard" ? guards(c) : c.style === "abc");

function cell(m: Moment, o: Outcome, c: Config): { cls: string; text: string } {
  const at = o.stop ? MOMENTS.indexOf(o.stop) : 99, i = MOMENTS.indexOf(m);
  if (!active(m, c)) return { cls: "off", text: "no check" };
  if (i > at) return { cls: "", text: "–" };
  if (i === at) return m === "call" ? { cls: "lost", text: "fails" } : { cls: "stop", text: "stopped" };
  return { cls: "pass", text: "passes" };
}

function why(o: Outcome, c: Config, day: number): string {
  const n = INFO[o.candidate].name;
  if (!o.stop) return `${n} works on day ${day}. ${c.style === "protocol" && o.candidate === "vendor" ? "A Protocol asks only for the shape, so a class that has never heard of Notifier fits." : c.style === "abc" && o.candidate === "vendor" ? "Nothing tested it: Python does not check annotations when you pass an argument." : "It has the method with the right parameters."}`;
  if (o.refusedGood) return `${n} would have worked, but it does not inherit from Notifier, so it is refused. Notifier.register(${n}) satisfies isinstance. A type checker still wants an adapter or a Protocol.`;
  if (o.stop === "ci") return "The pull request goes red. Nothing was deployed.";
  if (o.stop === "create") return "The new version fails to start, so the deploy stops. An ABC counts the abstract methods that are still missing when you create an object.";
  if (o.stop === "guard") return "The new version fails to start, so the deploy stops. isinstance on a runtime-checkable Protocol looks for a method with that name.";
  if (o.candidate === "sms" && c.style !== "duck") return `There is a method called send, and that is all the runtime ever looks at. The extra parameter shows on day ${day}, during the outage, and the alert is lost.`;
  return `Nothing looked at it before the call. The bug waited ${day} ${day === 1 ? "day" : "days"} and surfaced during the outage, and the alert is lost.`;
}

const label = (c: Config) => `${STYLE[c.style]}${c.checker ? " + type checker" : ""}${guards(c) ? " + isinstance" : ""}`;

function Takeaway({ runs, day }: { runs: Run[]; day: number }) {
  const worst = runs.find((r) => r.tally.lost === 2);
  const others = runs.filter((r) => r.tally.lost < 2);
  const best = [...others].sort((a, b) => a.tally.lost + a.tally.refused - b.tally.lost - b.tally.refused || b.tally.ci - a.tally.ci)[0];
  if (!worst || !best) return <p className="pg-note">Try the ABC and the Protocol, with and without a type checker.</p>;
  const t = best.tally;
  return (
    <p className="pg-takeaway">
      With {label(worst.config)}, both bugs waited {day} {day === 1 ? "day" : "days"} for the outage. Your best setup so far, {label(best.config)}, caught {t.ci} before the deploy and {t.startup} at start-up, left {t.lost} for the outage, and refused {t.refused} good {t.refused === 1 ? "class" : "classes"}. A duck-typed call fails when it runs, an ABC when the object is created, a Protocol when the type checker runs. Pick the moment you want.
    </p>
  );
}

export default function ProtocolsAndAbcs() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config;
  const t = tally(c);
  const picked = outcome(st.picked, c);
  return (
    <PgFrame title="When do you find out?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Your service calls <code>backup.send(message)</code> only when the main alert channel is down. Two of these four classes have a bug. <b>Choose how the contract is written, and see when each bug comes out.</b>
      </p>

      <PgPredict<Guess>
        question="SmsNotifier inherits from an ABC with an abstract send(message), but defines send(to, message). No type checker runs. When does it fail?"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="call"
        explain="The ABC checks that something called send is defined. It does not compare parameters, so the object is created and isinstance is happy." />

      <div className="pg-card">
        <span className="label">The contract</span>
        <PgChoice<Style> label="How the contract is written" value={c.style} onChange={(s) => dispatch({ type: "style", style: s })} options={STYLES.map((s) => ({ value: s, label: STYLE[s] }))} />
        <div className="pyabc-toggles">
          <button className="pg-btn" aria-pressed={c.checker} onClick={() => dispatch({ type: "checker" })}>Type checker in CI: {c.checker ? "on" : "off"}</button>
          <button className="pg-btn" aria-pressed={guards(c)} disabled={c.style === "duck"} onClick={() => dispatch({ type: "guard" })}>isinstance at start-up: {guards(c) ? "on" : "off"}</button>
        </div>
        <pre className="pyabc-code">{source(c)}</pre>
        {c.style === "duck" && c.checker && <p className="pg-note">The checker has nothing to compare: alert() has no type for its parameters.</p>}
        <label className="pyabc-range">
          The main channel goes down on day {st.day}
          <input type="range" min={DAY.min} max={DAY.max} value={st.day} onChange={(e) => dispatch({ type: "day", day: Number(e.target.value) })} />
        </label>
      </div>

      <div className="pg-card">
        <span className="label">Four classes, four moments. Pick one to see its error</span>
        {CANDIDATES.map((k) => {
          const o = outcome(k, c);
          return (
            <button key={k} className="pyabc-row" aria-pressed={st.picked === k} onClick={() => dispatch({ type: "pick", candidate: k })}>
              <span className="pyabc-name"><b>{INFO[k].name}</b><span>{INFO[k].note}</span></span>
              <code>{INFO[k].method}</code>
              <span className="pyabc-track">
                {MOMENTS.map((m) => { const x = cell(m, o, c); return <span key={m} className={x.cls}>{m === "call" ? `day ${st.day} call` : MOMENT[m]}: {x.text}</span>; })}
              </span>
            </button>
          );
        })}
        <div aria-live="polite">
          {picked.error && <pre className="pyabc-code">{picked.error}</pre>}
          <p className="pg-note">{why(picked, c, st.day)}</p>
        </div>
        <dl className="pg-stats">
          <div><dt>Bugs caught in CI</dt><dd>{t.ci} of 2</dd></div>
          <div><dt>Caught at start-up</dt><dd>{t.startup} of 2</dd></div>
          <div className={t.lost ? "bad" : ""}><dt>Alerts lost, day {st.day}</dt><dd>{t.lost}</dd></div>
          <div className={t.refused ? "bad" : ""}><dt>Good classes refused</dt><dd>{t.refused}</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pyabc-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st.runs) ? "met" : ""}>{ch.text}</li>)}</ul>
        <p className="pg-note">Runtime errors are worded as in CPython 3.13. Type checker messages are shortened, and each checker words them its own way.</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway runs={st.runs} day={st.day} />
      </div>

      <PgSources links={[
        { title: "PEP 544 on Protocols", href: "https://peps.python.org/pep-0544/" },
        { title: "the mypy guide to protocols", href: "https://mypy.readthedocs.io/en/stable/protocols.html" },
        { title: "Luciano Ramalho's Fluent Python", href: "https://www.fluentpython.com/" },
      ]} />
    </PgFrame>
  );
}
