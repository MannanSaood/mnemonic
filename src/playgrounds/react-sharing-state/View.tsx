"use client";
import { createContext, memo, use, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL, GOALS, NEEDS, NODES, PREDICT_ANSWER, READS_BIG, ROWS, VIA, init, matches, passOn, revealed, step, verdict, works, type Action, type NodeId, type Predict, type Via } from "./model";

interface Text { query: string; setQuery: (q: string) => void }
const OwnContext = createContext<Text | null>(null);
const BigContext = createContext<(Text & { user: string }) | null>(null);

/** Which components rendered for the last letter. Written while they commit, shown by Badge only. */
const tally = new Set<NodeId>();
let shown: ReadonlySet<NodeId> = new Set();
const listeners = new Set<() => void>();
const publish = () => { shown = new Set(tally); listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** Listens to the count itself, so that showing a count does not make the counted component render. */
function Badge({ id }: { id: NodeId }) {
  const hit = useSyncExternalStore(subscribe, () => shown.has(id), () => false);
  return <i className={"rshr-badge" + (hit ? " hit" : "")}>{hit ? "rendered" : "quiet"}</i>;
}

function Provider({ via, children }: { via: Via; children: ReactNode }) {
  const [query, setQuery] = useState("");
  return via === "big"
    ? <BigContext value={{ user: "Amara", query, setQuery }}>{children}</BigContext>
    : <OwnContext value={{ query, setQuery }}>{children}</OwnContext>;
}

interface NodeProps { id: NodeId; owner: NodeId; via: Via; passed: Text | null; send: (a: Action) => void }
function Node({ id, owner, via, passed, send }: NodeProps) {
  useLayoutEffect(() => { tally.add(id); });
  const [query, setQuery] = useState("");
  const holds = id === owner;
  // use() may stand in a condition, so a component reads only the context that it needs.
  const context = via === "big" && READS_BIG.includes(id) ? use(BigContext) : via === "own" && NEEDS.includes(id) ? use(OwnContext) : null;
  const text: Text | null = via === "props" ? (holds ? { query, setQuery } : passed) : context;

  function type(next: string) {
    tally.clear();
    flushSync(() => text!.setQuery(next));
    publish();
    send({ type: "typed", ran: ALL.filter((x) => tally.has(x)) });
  }

  const below = NODES[id].kids.map((k) => <Node key={k} id={k} owner={owner} via={via} passed={via === "props" ? text : null} send={send} />);
  return (
    <div className={`rshr-node rshr-is-${id}` + (holds ? " holds" : "")}>
      <button className="rshr-name" aria-pressed={holds} title="Keep the text here" onClick={() => send({ type: "owner", id })}>
        <code>{NODES[id].name}</code>{NEEDS.includes(id) && <span>needs the text</span>}{holds && <b>keeps the text</b>}<Badge id={id} />
      </button>
      {id === "search" && <input type="search" aria-label="Find an order" placeholder={text ? "type here, for example l" : "cannot reach the text"} disabled={!text} value={text?.query ?? ""} onChange={(e) => type(e.target.value)} />}
      {id === "results" && <p>{text ? `${matches(text.query)} of 3 match "${text.query}"` : "Shows all 3 orders. It cannot see the text."}</p>}
      {id === "account" && <p>Signed in as Amara</p>}
      {ROWS[id] && <p>{ROWS[id]}</p>}
      {below.length > 0 && <div className="rshr-kids">{holds && via !== "props" ? <Provider via={via}>{below}</Provider> : below}</div>}
    </div>
  );
}

const Tree = memo(function Tree({ owner, via, send }: { owner: NodeId; via: Via; send: (a: Action) => void }) {
  return <Node id="app" owner={owner} via={via} passed={null} send={send} />;
});

export default function SharingStatePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [game, setGame] = useState(0);
  const clear = () => { tally.clear(); publish(); };
  const send = (a: Action) => { if (a.type !== "typed") clear(); dispatch(a); };
  const middle = passOn(s.owner, s.via);

  return (
    <PgFrame title="Move the state up and down" onReset={() => { send({ type: "reset" }); setGame((g) => g + 1); }}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Ten real React components, one inside the other. The search box writes a text, and the order list needs it.</p>
        <p className="pg-rule"><b>Click a component to keep the text there. Then type and see who rendered.</b></p>
      </div>

      <PgPredict<Predict>
        question="App keeps the text and passes it down as props. You type one letter. How many of the ten components render?"
        options={[{ value: "two", label: "2, the ones that use it" }, { value: "six", label: "6" }, { value: "ten", label: "All 10" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>When a component sets its state, React renders it and everything below it. Below App is the whole page.</>}
      />

      <div className="rshr-via"><span className="label">How the text travels</span>
        <PgChoice<Via> label="How the text travels" value={s.via} onChange={(value) => send({ type: "via", value })}
          options={(Object.keys(VIA) as Via[]).map((v) => ({ value: v, label: VIA[v] }))} /></div>

      <TreeBox key={`${game}/${s.owner}/${s.via}`} owner={s.owner} via={s.via} dispatch={dispatch} clear={clear} />
      <p className={"rshr-say" + (s.last ? (works(s.last.owner) ? " ok" : " no") : "")} aria-live="polite">{s.last ? verdict(s.last) : works(s.owner) ? "The list can see the text. Type a letter." : `${NODES[s.owner].name} keeps the text now.`}</p>

      <dl className="pg-stats">
        <div className={works(s.owner) ? "" : "bad"}><dt>The list works</dt><dd>{works(s.owner) ? "yes" : "no"}</dd></div>
        <div><dt>Rendered, last letter</dt><dd>{s.last ? s.last.ran.length : 0} of 10</dd></div>
        <div><dt>Only pass it on</dt><dd>{middle.length ? middle.map((m) => NODES[m].name).join(", ") : 0}</dd></div>
        <div><dt>Letters typed</dt><dd>{s.letters}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{s.letters === 0 ? "No letter typed yet." : `Your ${s.letters} ${s.letters === 1 ? "letter" : "letters"} made ${s.renders} components render, ${(s.renders / s.letters).toFixed(1)} for each letter. With the text in OrdersPage it is 6 for each letter, and the list works.`}</p>
        <p className="pg-takeaway">{s.via === "big" ? "A context has one value. Whoever reads any part of it renders when any part changes. Keep values that change often out of it."
          : s.via === "own" ? "Only the readers and what is below them render. Here this saves one component, and it adds a context and a provider. It pays off when the way down is long."
            : !works(s.owner) ? "A component can only hand values down. Go up until everybody who needs the text is below."
              : s.done.includes("low") ? "The lowest component above all who need it. Lower does not work, and higher only adds renders."
                : "It works from here. Is there a lower place at which it still works?"}</p>
      </div>

      <div className="rshr-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Sharing State Between Components", href: "https://react.dev/learn/sharing-state-between-components" },
        { title: "Passing Data Deeply with Context", href: "https://react.dev/learn/passing-data-deeply-with-context" },
      ]} />
    </PgFrame>
  );
}

/** Gives the tree a send function that never changes, so that the report does not render it. */
function TreeBox({ owner, via, dispatch, clear }: { owner: NodeId; via: Via; dispatch: (a: Action) => void; clear: () => void }) {
  const [send] = useState(() => (a: Action) => { if (a.type !== "typed") clear(); dispatch(a); });
  return <Tree owner={owner} via={via} send={send} />;
}

const CSS = `
.rshr-via { display: grid; gap: 4px; justify-items: start; }
.rshr-node { border: 1px solid var(--line); background: var(--bg); padding: 7px 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.rshr-node.holds { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.rshr-node p { margin: 0; font-size: .84rem; color: var(--ink-2); overflow-wrap: anywhere; }
.rshr-node input { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 5px 8px; font: inherit; font-size: .9rem; }
.rshr-name { display: flex; flex-wrap: wrap; gap: 3px 8px; align-items: baseline; border: 0; background: none; color: var(--ink); text-align: left; padding: 0; font-size: .8rem; }
.rshr-name:hover code { color: var(--accent); text-decoration: underline; }
.rshr-name code { font-size: .78rem; background: none; border: 0; padding: 0; overflow-wrap: anywhere; }
.rshr-name span { color: var(--ink-2); font-size: .76rem; }
.rshr-name b { color: var(--accent); font-size: .76rem; }
.rshr-badge { font-style: normal; font-family: var(--f-code); font-size: .62rem; border: 1px solid var(--line); color: var(--ink-2); padding: 0 5px; }
.rshr-badge.hit { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.rshr-kids { display: grid; gap: 6px; }
.rshr-is-app > .rshr-kids { grid-template-columns: minmax(0, 1fr) minmax(0, 1.8fr); }
.rshr-is-results > .rshr-kids { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.rshr-say { margin: 0; border-left: 3px solid var(--line); padding-left: 10px; font-size: .97rem; min-height: 2.8em; }
.rshr-say.ok { border-left-color: var(--good); }
.rshr-say.no { border-left-color: var(--pain); }
.rshr-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rshr-todo li.done { color: var(--good); }
@media (max-width: 640px) { .rshr-is-app > .rshr-kids, .rshr-is-results > .rshr-kids { grid-template-columns: minmax(0, 1fr); } }
`;
