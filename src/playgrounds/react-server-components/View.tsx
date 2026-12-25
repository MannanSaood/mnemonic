"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, INNER, PARTS, PREDICT_ANSWER, SECRET, bundle, code, crossing, inBrowser, init, leaked, responds, revealed, sentText, step, type Id, type Predict } from "./model";

/** The sent text, with the private fields marked. */
function Sent({ text }: { text: string }) {
  const parts = text.split(new RegExp(`("(?:${SECRET.join("|")})":(?:"[^"]*"|\\d+))`));
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>;
}

export default function ServerComponentsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { setup } = s, kb = bundle(setup), leaks = leaked(setup), on = responds(setup), text = sentText(setup);

  const card = (id: Id) => {
    const p = PARTS[id], here = inBrowser(setup, id), marked = setup.marked.includes(id);
    return (
      <div className={"rsv-part" + (here ? " browser" : "")}>
        <button aria-pressed={marked} onClick={() => dispatch({ type: "mark", id })}><code>{marked ? "✓ " : "+ "}{"\"use client\""}</code></button>
        <b>{p.name}</b><span className="rsv-where">{here ? (marked ? "runs in the browser" : "in the browser, because Layout imports it") : "runs on the server"}</span>
        <p>{p.does}. {p.own} KB{p.lib && `, imports a ${p.lib.name} of ${p.lib.size} KB`}.</p>
        {p.clicks && <p className={on.includes(id) ? "rsv-ok" : "rsv-no"}>{on.includes(id) ? `The ${p.clicks} button works.` : `The ${p.clicks} button cannot have a click handler here.`}</p>}
      </div>
    );
  };

  return (
    <PgFrame title="Draw the line" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A product page whose components all run on the server. Three of them have a button that has to work. This is a small simulation: the sizes are invented, and the rules are those of React.</p>
        <p className="pg-rule"><b>Click &quot;use client&quot; on a component. Watch the code and the data that go to the browser.</b></p>
      </div>

      <PgPredict<Predict>
        question="AccountMenu runs in the browser. It gets the whole user record as a prop and shows only the name. Where is the phone number?"
        options={[{ value: "server", label: "Only on the server" }, { value: "removed", label: "React removed it, as nobody uses it" }, { value: "browser", label: "In the browser, for anybody to read" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>Props to a client component are turned into text and sent. React does not look at which fields the component uses.</>}
      />

      <div className="rsv-set">
        <div><span className="label">How the parts get into Layout</span><PgChoice<string> label="How the parts get into Layout" value={setup.children ? "children" : "imports"} onChange={(v) => dispatch({ type: "children", value: v === "children" })}
          options={[{ value: "imports", label: "Layout imports them" }, { value: "children", label: "The page passes them as children" }]} /></div>
        <div><span className="label">What the page passes on about the user</span><PgChoice<"record" | "name"> label="What the page passes on" value={setup.user} onChange={(value) => dispatch({ type: "user", value })}
          options={[{ value: "record", label: "user={user}" }, { value: "name", label: "name={user.name}" }]} /></div>
      </div>

      <div className="rsv-tree">
        <div className="rsv-part"><b>ProductPage</b><span className="rsv-where">runs on the server</span><p>reads the product and the user from the database. It cannot move.</p></div>
        {card("shop")}
        <div className="rsv-kids">{INNER.map((id) => <div key={id}>{card(id)}</div>)}</div>
      </div>

      <div className="pg-sides">
        <div className="pg-side"><span className="label">Code that is sent, without React itself</span>
          <ul className="rsv-code">{code(setup).map((c) => <li key={c.name}><span>{c.name}</span><i style={{ width: `${Math.max(2, (c.size / 93) * 100)}%` }} /><b>{c.size} KB</b></li>)}{kb === 0 && <li>nothing</li>}</ul></div>
        <div className="pg-side"><span className="label">Props that are sent as data</span>
          <pre className="rsv-sent">{text ? <Sent text={text} /> : "nothing"}</pre></div>
      </div>

      <dl className="pg-stats">
        <div className={kb > 15 ? "bad" : ""}><dt>Code to the browser</dt><dd>{kb} KB</dd></div>
        <div><dt>Data as props</dt><dd>{crossing(setup).reduce((n, c) => n + JSON.stringify(c.props).length, 0)} bytes</dd></div>
        <div className={on.length < 3 ? "bad" : ""}><dt>Buttons that work</dt><dd>{on.length} of 3</dd></div>
        <div className={leaks.length ? "bad" : ""}><dt>Private fields sent</dt><dd>{leaks.length}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p aria-live="polite">With {setup.marked.length} marked {setup.marked.length === 1 ? "file" : "files"}, {kb} KB of code go to the browser and {on.length} of 3 buttons work. {leaks.length ? `Anybody who opens the developer tools can read: ${leaks.join(", ")}.` : "No private field leaves the server."}</p>
        <p className="pg-takeaway">{leaks.length ? "The line is a network call. Whatever you pass across it is public to the person at the other end."
          : setup.marked.includes("shop") && !setup.children ? "A mark at the top takes everything along that the file imports. Mark lower, or pass the parts in as children."
            : on.length === 3 ? "Only the parts that react to the user went to the browser, and they got only what they show."
              : setup.marked.length === 0 ? "Nothing is sent, and nothing reacts. Which parts have to?" : "Mark where something has to react, as low as you can."}</p>
      </div>

      <div className="rsv-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Server Components", href: "https://react.dev/reference/rsc/server-components" },
        { title: "'use client'", href: "https://react.dev/reference/rsc/use-client" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rsv-set { display: flex; flex-wrap: wrap; gap: 10px 24px; }
.rsv-set > div { display: grid; gap: 4px; justify-items: start; }
.rsv-tree { display: grid; gap: 8px; }
.rsv-kids { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding-left: 14px; border-left: 2px solid var(--line); }
.rsv-kids > div { display: grid; }
.rsv-part { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 3px; align-content: start; min-width: 0; }
.rsv-part.browser { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.rsv-part p { margin: 0; font-size: .86rem; color: var(--ink-2); }
.rsv-part button { justify-self: start; border: 1px dashed var(--line); background: var(--surface); padding: 2px 7px; color: var(--ink); }
.rsv-part button[aria-pressed="true"] { border: 1px solid var(--accent); }
.rsv-part button code { font-size: .74rem; background: none; border: 0; padding: 0; }
.rsv-where { font-size: .8rem; color: var(--ink-2); }
.rsv-part.browser .rsv-where { color: var(--accent); }
.rsv-part p.rsv-ok { color: var(--good); }
.rsv-part p.rsv-no { color: var(--pain); }
.rsv-code { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: .84rem; min-height: 8em; align-content: start; }
.rsv-code li { display: grid; grid-template-columns: 9em minmax(0, 1fr) 3.6em; gap: 8px; align-items: center; }
.rsv-code i { display: block; height: 10px; background: var(--accent); }
.rsv-code b { text-align: right; font-weight: 600; }
.rsv-sent { margin: 0; font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; min-height: 8em; }
.rsv-sent mark { background: var(--pain-bg); color: var(--pain); }
.rsv-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rsv-todo li.done { color: var(--good); }
@media (max-width: 560px) { .rsv-kids { grid-template-columns: minmax(0, 1fr); padding-left: 8px; } }
`;
