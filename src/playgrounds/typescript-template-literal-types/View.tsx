"use client";
import { useId } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, LIMIT, LIMIT_ERROR, LISTS, MAX_PATTERN, PREDICT_ANSWER, PRESETS, READS, address, error, init, known, names, parts, received, step, tooBig, total,
  type Predict, type Source, type State,
} from "./model";

const fmt = (n: number) => n.toLocaleString("en-US");

function takeaway(s: State): string {
  const err = error(s.pattern, s.source, s.read);
  const got = received(s.pattern, s.read);
  if (s.source === "file") return got !== undefined
    ? "The read would have worked, and the compiler refuses it all the same, because it cannot see the text. Check such a value at run time."
    : "The compiler knows nothing about text from a file, so it refuses every name. Here that is right, by chance.";
  if (names(s.pattern).length === 0) return "This route has no parameters, so there is nothing for a handler to read.";
  if (err) return "The loose type allows every name, so the mistake waits for a request. The shaped type compares the name with the text of the route.";
  return "Both handlers work. Only the shaped one will tell you when somebody renames the parameter.";
}

export default function TemplateLiteralPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const uid = useId();
  const err = error(s.pattern, s.source, s.read);
  const got = received(s.pattern, s.read);
  const list = known(s.pattern, s.source);
  const n = total(s.counts);
  const big = tooBig(s.counts);

  return (
    <PgFrame title="The shape of a route" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A router calls a handler with the parameters of the address. Two handlers read the same parameter. One gets any names, the other gets the names that are in the route.</p>
        <p className="pg-rule"><b>Change the route, or type your own, and see which handler notices.</b></p>
      </div>

      <PgPredict<Predict>
        question="The route changes from /invoices/:id to /invoices/:invoiceId. A handler with params: Record<string, string> still reads params.id. Who notices?"
        options={[
          { value: "compiler", label: "The compiler" },
          { value: "log", label: "The router, with an error" },
          { value: "nobody", label: "Nobody" },
        ]}
        value={s.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer={PREDICT_ANSWER}
        explain="Record<string, string> says that every name has a value. The handler reads undefined and passes it on, and nothing on the way complains."
      />

      <div className="tstpl-opts">
        <div>
          <label className="label" htmlFor={`${uid}-route`}>Route</label>
          <input id={`${uid}-route`} className="tstpl-input" value={s.pattern} maxLength={MAX_PATTERN} spellCheck={false} autoComplete="off" autoCapitalize="off"
            onChange={(e) => dispatch({ type: "pattern", value: e.target.value })} />
          <div className="tstpl-presets" role="group" aria-label="Example routes">
            {PRESETS.map((p) => <button key={p} aria-pressed={p === s.pattern} onClick={() => dispatch({ type: "pattern", value: p })}>{p}</button>)}
          </div>
        </div>
        <div><span className="label">Where the text comes from</span>
          <PgChoice<Source> label="Where the text comes from" value={s.source} onChange={(value) => dispatch({ type: "source", value })}
            options={[{ value: "literal", label: "written in the code" }, { value: "file", label: "read from routes.json" }]} /></div>
        <div><span className="label">The handler reads</span>
          <PgChoice<string> label="The handler reads" value={s.read} onChange={(value) => dispatch({ type: "read", value })}
            options={READS.map((r) => ({ value: r, label: `params.${r}` }))} /></div>
      </div>

      <div className="tstpl-parts" aria-live="polite">
        <span className="label">What the compiler takes out of it</span>
        {s.source === "literal"
          ? <p className="tstpl-cut">{parts(s.pattern).map((p, i) => <span key={i} className={p.name === null ? "" : "name"}>{p.text || "∅"}</span>)}</p>
          : <p className="tstpl-cut"><span>string</span></p>}
        <code>{s.source === "literal" ? `Names<${JSON.stringify(s.pattern)}>` : "Names<string>"} = {list.length ? list.map((x) => JSON.stringify(x)).join(" | ") : "never"}</code>
      </div>

      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>Any names</h4></header>
          <code className="tstpl-code">params: Record&lt;string, string&gt;</code>
          <p className="tstpl-good">tsc: no errors</p>
          <p className={got === undefined ? "tstpl-bad" : "tstpl-good"}>A request for <code>{address(s.pattern) || "/"}</code> gives params.{s.read} = <code>{got === undefined ? "undefined" : JSON.stringify(got)}</code></p>
        </div>
        <div className="pg-side">
          <header><h4>Names from the route</h4></header>
          <code className="tstpl-code">params: Params&lt;Path&gt;</code>
          <p className={err ? "tstpl-bad" : "tstpl-good"}>tsc: {err ?? "no errors"}</p>
          <p className={err ? "tstpl-muted" : "tstpl-good"}>{err ? "Not released, so no request reaches it." : <>A request for <code>{address(s.pattern)}</code> gives params.{s.read} = <code>{JSON.stringify(got)}</code></>}</p>
        </div>
      </div>

      <div className="pg-result">
        <span className="label">What your route did</span>
        <p>The route has {names(s.pattern).length} parameter{names(s.pattern).length === 1 ? "" : "s"}, and the handler reads <code>{s.read}</code>. The loose type lets it through and it gets <code>{got ?? "undefined"}</code>. The shaped type {err ? "stops it" : "agrees"}.</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>

      <div className="tstpl-parts">
        <span className="label">The cost: lists multiply</span>
        <p className="tstpl-p">Each notification has a text, stored under a key such as invoice_paid.email.de. The type of the key joins three lists.</p>
        <code>{"type Key = `${Event}.${Channel}.${Language}`;"}</code>
        <div className="tstpl-sliders">
          {LISTS.map((l) => (
            <div key={l.id}>
              <label htmlFor={`${uid}-${l.id}`}>{l.label}: <b>{s.counts[l.id]}</b></label>
              <input id={`${uid}-${l.id}`} type="range" min={1} max={l.max} value={s.counts[l.id]} onChange={(e) => dispatch({ type: "count", id: l.id, value: Number(e.target.value) })} />
            </div>
          ))}
        </div>
        <div className="tstpl-bar" aria-hidden="true"><i className={big ? "bad" : ""} style={{ width: `${Math.min(100, (n / LIMIT) * 100)}%` }} /></div>
        <p className={big ? "tstpl-bad" : "tstpl-p"} aria-live="polite">
          {s.counts.events} × {s.counts.channels} × {s.counts.languages} = <b>{fmt(n)}</b> members in one type. {big
            ? `tsc: ${LIMIT_ERROR}`
            : `The compiler gives up at ${fmt(LIMIT)}. It writes out and compares every one of them until then.`}
        </p>
        <p className="tstpl-p">Kept as three types, the same lists have {fmt(s.counts.events + s.counts.channels + s.counts.languages)} members.</p>
      </div>

      <div className="tstpl-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={s.done.includes(c.id) ? "done" : ""}>{s.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "the TypeScript Handbook on template literal types", href: "https://www.typescriptlang.org/docs/handbook/2/template-literal-types.html" },
        { title: "Exploring Template Literal Types by David Timms", href: "https://davidtimms.github.io/programming-languages/typescript/2020/11/20/exploring-template-literal-types-in-typescript-4.1.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tstpl-opts { display: grid; gap: 10px; }
.tstpl-opts > div { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.tstpl-input { width: 100%; box-sizing: border-box; border: 1px solid var(--accent); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: 1rem; padding: 6px 9px; }
.tstpl-presets { display: flex; flex-wrap: wrap; gap: 6px; }
.tstpl-presets button { border: 1px dashed var(--line); background: transparent; color: var(--ink-2); font-family: var(--f-code); font-size: .72rem; padding: 4px 8px; overflow-wrap: anywhere; text-align: left; }
.tstpl-presets button[aria-pressed="true"] { border-style: solid; border-color: var(--accent); color: var(--ink); }
.tstpl-parts { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; min-width: 0; }
.tstpl-parts code, .tstpl-code { font-size: .78rem; background: none; border: 0; padding: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.tstpl-cut { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; }
.tstpl-cut span { position: relative; border: 1px solid var(--line); background: var(--surface); padding: 3px 8px; font-family: var(--f-code); font-size: .8rem; color: var(--ink-2); overflow-wrap: anywhere; }
.tstpl-cut span + span::before { content: "/"; position: absolute; left: -11px; color: var(--ink-2); }
.tstpl-cut span.name { border-color: var(--accent); color: var(--accent); font-weight: 600; }
.tstpl-good, .tstpl-bad, .tstpl-muted, .tstpl-p { margin: 0; font-size: .92rem; overflow-wrap: anywhere; }
.tstpl-good { color: var(--good); }
.tstpl-bad { color: var(--pain); }
.tstpl-muted { color: var(--ink-2); }
.tstpl-sliders { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.tstpl-sliders div { display: grid; gap: 3px; font-size: .92rem; }
.tstpl-sliders input { width: 100%; accent-color: var(--accent); }
.tstpl-bar { height: 8px; border: 1px solid var(--line); background: var(--surface); }
.tstpl-bar i { display: block; height: 100%; background: var(--accent); transition: width .2s var(--ease); }
.tstpl-bar i.bad { background: var(--pain); }
.tstpl-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tstpl-todo li.done { color: var(--good); }
@media (max-width: 520px) { .tstpl-sliders { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .tstpl-bar i { transition: none; } }
`;
