"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, DECLARATIONS, MODS, SNIPPET, SNIPPETS, candidates, currentKey, init, isRevealed, key, kwApplies, modsFor, outcome, source, step, tally,
  type Action, type Kw, type Mod, type SnippetId, type State, type Status,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

const STATUS: Record<Status, { text: string; good: boolean }> = {
  ok: { text: "compiles", good: true },
  rejected: { text: "correct call rejected", good: false },
  caughtDecl: { text: "caught where it is written", good: true },
  caughtCall: { text: "caught at the call", good: true },
  shipped: { text: "compiles · bug ships", good: false },
};

function Code({ st }: { st: State }) {
  const lines = source(st.snippet, st.kw, st.mod);
  const shown = isRevealed(st);
  const o = outcome(st.snippet, st.kw, st.mod);
  const last = lines.length - 1;
  return (
    <div className="pgc iaw-code" aria-label="Your code">
      <div className="pgc-line file"><code>client.ts</code></div>
      {lines.map((l, i) => {
        const declLine = SNIPPET[st.snippet].fn ? 1 : 0;
        const err = !shown ? null : i === last ? o.callError : i === declLine ? o.declError : null;
        return (
          <div key={i}>
            <div className={"pgc-line" + (i === last ? " head" : "") + (err ? " bad" : "")}><code>{l}</code></div>
            {err && <p className="iaw-err" role="note"><code>{err}</code></p>}
          </div>
        );
      })}
    </div>
  );
}

function Grid({ st, dispatch }: { st: State; dispatch: (a: Action) => void }) {
  const id = st.snippet;
  const kws: Kw[] = SNIPPET[id].fn ? ["let"] : ["let", "const"];
  return (
    <div className="iaw-map" role="group" aria-label="Every way to declare it">
      <span className="label">Every way to declare it · click a cell</span>
      <table>
        <thead>
          <tr><th scope="col">How</th>{kws.map((k) => <th key={k} scope="col">{SNIPPET[id].fn ? "function" : k}</th>)}</tr>
        </thead>
        <tbody>
          {modsFor(id).map((m) => (
            <tr key={m}>
              <th scope="row">{MODS.find((x) => x.value === m)!.label}</th>
              {kws.map((k) => {
                const applies = kwApplies(id, m);
                if (!applies && k === "const") return <td key={k} className="iaw-na" aria-hidden="true">same</td>;
                const kk = key(id, k, m);
                const seen = st.seen.includes(kk);
                const o = outcome(id, k, m);
                const here = currentKey(st) === kk;
                return (
                  <td key={k}>
                    <button className={"iaw-cell" + (seen ? (STATUS[o.status].good ? " good" : " bad") : "")} aria-pressed={here}
                      onClick={() => { dispatch({ type: "mod", mod: m }); dispatch({ type: "kw", kw: k }); }}
                      aria-label={`${m} ${k}: ${seen ? `${o.type}, ${STATUS[o.status].text}` : "not tried"}`}>
                      {seen ? <><code>{o.type}</code><span>{STATUS[o.status].text}</span></> : <span>?</span>}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ st }: { st: State }) {
  const t = tally(st);
  let take: string;
  if (t.seen === 0) take = "Pick a declaration and a way to write it, predict the type, then see what the compiler made of it.";
  else take = "A literal keeps its own type only where it cannot change or where a type around it asks for literals. Everywhere else it widens, and the error shows up at the call. Steer it with const, as const, an annotation or satisfies; never with as.";
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">What your declarations showed</span>
      <p>
        {t.predicted > 0 ? <>You predicted {t.right} of {t.predicted} inferred types. </> : <>Predict a type to start your score. </>}
        {t.seen > 0 && <>Of the {n(t.seen, "setting")} you ran, {n(t.rejected, "correct call")} failed only because a literal widened{t.shipped ? <>, and {t.shipped === 1 ? "one setting" : `${t.shipped} settings`} let the request with no retries ship</> : null}.</>}
      </p>
      <p className="pg-takeaway">{take}</p>
    </div>
  );
}

export default function InferenceAndWideningPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const s = SNIPPET[st.snippet];
  const o = outcome(st.snippet, st.kw, st.mod);
  const k = currentKey(st);
  const pred = st.predictions[k];
  const shown = isRevealed(st);
  const t = tally(st);
  const subject = s.fn ? "defaultOptions() return" : st.mod === "inline" ? (st.snippet === "method" ? "\"GET\" literal" : "literal") : s.name;

  return (
    <PgFrame title="What did the compiler infer?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An HTTP client and a feature-flag rollout. Each value below is correct for the call that uses it, except the POST that forgot its retries. Choose how the value is declared, predict the type TypeScript gives it, then see whether the call compiles.</p>
        <p className="pg-rule"><b>A literal widens to string or number wherever it could later change, unless a type around it asks for the literal.</b></p>
      </div>

      <div className="pgc" aria-label="Declarations">
        <div className="pgc-line file"><code>http.ts</code></div>
        {DECLARATIONS.map((l) => <div key={l} className="pgc-line"><code>{l}</code></div>)}
      </div>

      <div className="iaw-snips" role="group" aria-label="Value">
        {SNIPPETS.map((x, i) => (
          <button key={x.id} className="iaw-snip" aria-pressed={st.snippet === x.id} onClick={() => dispatch({ type: "snippet", id: x.id as SnippetId })}>
            <span className="iaw-num">{i + 1}</span>{x.title}
          </button>
        ))}
      </div>

      <div className="iaw-controls">
        {kwApplies(st.snippet, st.mod)
          ? <PgChoice<Kw> label="Variable keyword" value={st.kw} options={[{ value: "let", label: "let" }, { value: "const", label: "const" }]} onChange={(kw) => dispatch({ type: "kw", kw })} />
          : <p className="iaw-note">{s.fn ? "A return value: no const or let." : "Inline: no variable at all."}</p>}
        <PgChoice<Mod> label="How the value is written" value={st.mod}
          options={MODS.filter((m) => modsFor(st.snippet).includes(m.value))} onChange={(m) => dispatch({ type: "mod", mod: m })} />
      </div>

      <Code st={st} />

      <PgPredict<string>
        key={k}
        question={`What type does the ${subject} get?`}
        options={candidates(st.snippet).map((c) => ({ value: c, label: c }))}
        value={pred?.guess ?? null}
        onChange={(g) => dispatch({ type: "predict", guess: g })}
        revealed={shown}
        answer={o.type}
        explain={<>It is <code>{o.type}</code>. {o.why}</>}
      />
      {!shown && <PgButton onClick={() => dispatch({ type: "reveal" })}>Show me without guessing</PgButton>}

      {shown && (
        <div className={"pg-entry " + (STATUS[o.status].good ? "ok" : "fail") + (reduced ? "" : " iaw-in")} aria-live="polite" key={k}>
          <span className="label">tsc says: {o.declError || o.callError ? "error" : "compiles"} · {STATUS[o.status].text}</span>
          {o.detail && <p className="iaw-detail"><code>{o.detail}</code></p>}
          {o.status === "rejected" && <p className="iaw-harm"><b>The value is right; its inferred type is too wide.</b> The error points at the call, not at the line that caused it.</p>}
          {o.status === "shipped" && <p className="iaw-harm"><b>In production:</b> {s.harm}</p>}
          {o.status === "caughtDecl" && <p className="iaw-saved"><b>Caught on the line that has the bug.</b></p>}
          {o.status === "caughtCall" && <p className="iaw-saved"><b>Caught, but at the call.</b> In a real codebase that may be another file.</p>}
        </div>
      )}

      <Grid st={st} dispatch={dispatch} />

      <dl className="pg-stats">
        <div><dt>Predicted right</dt><dd>{t.right}/{t.predicted}</dd></div>
        <div className={t.rejected ? "bad" : ""}><dt>Correct calls rejected</dt><dd>{t.rejected}</dd></div>
        <div className={t.shipped ? "bad" : ""}><dt>Bugs that compiled</dt><dd>{t.shipped}</dd></div>
      </dl>

      <Result st={st} />

      <div className="iaw-challenges">
        <span className="label">Challenges</span>
        <ul>
          {CHALLENGES.map((c) => <li key={c.id} className={c.done(st) ? "done" : ""}>{c.done(st) ? "✓ " : "○ "}{c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "the TypeScript Handbook on literal inference", href: "https://www.typescriptlang.org/docs/handbook/2/everyday-types.html#literal-inference" },
        { title: "the TypeScript Playground's literals example", href: "https://www.typescriptlang.org/play/typescript/primitives/literals.ts" },
        { title: "the TypeScript 4.9 notes on satisfies", href: "https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.iaw-snips { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
.iaw-snip { display: flex; gap: 8px; align-items: baseline; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; cursor: pointer; font: inherit; font-size: .88rem; }
.iaw-snip[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -1px; background: var(--hl); }
.iaw-num { font-family: var(--f-code); font-weight: 700; }
.iaw-controls { display: grid; gap: 8px; }
.iaw-controls .pg-choice { flex-wrap: wrap; }
.iaw-note { margin: 0; color: var(--ink-2); font-size: .88rem; }
.iaw-code { overflow-x: auto; }
.iaw-err { margin: 0; padding: 2px 8px 4px 20px; font-size: .8rem; color: var(--pain); overflow-wrap: anywhere; }
.iaw-err code { background: none; padding: 0; color: inherit; }
.iaw-detail { margin: 0; font-size: .85rem; color: var(--ink-2); overflow-wrap: anywhere; }
.iaw-harm { margin: 0; color: var(--pain); }
.iaw-saved { margin: 0; color: var(--good); }
.iaw-in { animation: iaw-fade .25s var(--ease); }
@keyframes iaw-fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.iaw-map { min-width: 0; overflow-x: auto; }
.iaw-map table { border-collapse: collapse; width: 100%; margin-top: 4px; font-size: .8rem; }
.iaw-map th { font-family: var(--f-code); font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); text-align: left; padding: 3px 6px; font-weight: 600; white-space: nowrap; }
.iaw-map td { padding: 2px; vertical-align: top; }
.iaw-na { color: var(--ink-2); font-size: .72rem; text-align: center; vertical-align: middle; }
.iaw-cell { display: grid; gap: 1px; width: 100%; min-height: 36px; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); padding: 3px 6px; cursor: pointer; font: inherit; }
.iaw-cell code { background: none; padding: 0; font-size: .72rem; color: var(--ink); overflow-wrap: anywhere; }
.iaw-cell span { font-size: .68rem; font-family: var(--f-code); text-transform: uppercase; letter-spacing: .05em; }
.iaw-cell.good { border-left: 3px solid var(--good); }
.iaw-cell.good span { color: var(--good); }
.iaw-cell.bad { border-left: 3px solid var(--pain); background: var(--pain-bg); }
.iaw-cell.bad span { color: var(--pain); }
.iaw-cell[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -1px; }
.iaw-challenges ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.iaw-challenges li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .iaw-in { animation: none !important; } }
`;
