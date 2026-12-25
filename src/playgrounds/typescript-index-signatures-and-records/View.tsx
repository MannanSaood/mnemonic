"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, FIRST_TRY, MAX_KEY, NET, PREDICT_ANSWER, PRESETS, TABLES, ask, buildError, builds, init, nans, step, useText, why,
  type Answer, type Predict, type State,
} from "./model";

const text = (a: Answer): string => (a.kind === "total" ? `${a.total}.00` : a.kind === "nan" ? "NaN" : a.kind === "refused" ? "refused" : "no build");

function takeaway(s: State): string {
  if (!builds("union", s)) return "The table with known keys is the only one that connects the list of countries with the rates. It says before the release that the two differ.";
  if (s.asked.length === 0) return "Send a key to see what each table makes of it.";
  if (nans("flag", s) > 0) return "An inherited name has a value, so asking for undefined does not catch it. A Map has no inherited keys, and a list of known keys never lets the name in.";
  if (nans("record", s) > 0) return "The first type promised a number for every key. The other three made you write down what happens when there is none.";
  return "While every key is in the table, the four look the same. The difference is in what they say about the others.";
}

export default function IndexSignaturesPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const latest = st.asked[0];

  return (
    <PgFrame title="Ask four tables" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An invoice over {NET} euros needs the VAT rate of a country. DE has 0.19 and FR has 0.2{st.rated ? ", and AT has 0.2 now" : ""}. Four tables hold the same rates in different types.</p>
        <p className="pg-rule"><b>Send a key, planned or not, and compare the four totals.</b></p>
      </div>

      <PgPredict<Predict>
        question={'VAT is a Record<string, number> with DE and FR. An order comes in with the country AT. What does the customer get?'}
        options={[
          { value: "compile", label: "The code does not compile" },
          { value: "throws", label: "The lookup throws" },
          { value: "nan", label: "An invoice over NaN" },
        ]}
        value={st.predict}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>The type says number for every string. JavaScript gives undefined for a missing key, and 1 + undefined is NaN.</>}
      />

      <form className="tsix-ask" onSubmit={(e) => { e.preventDefault(); dispatch({ type: "ask", code: st.draft }); }}>
        <span className="label">Send a key</span>
        <div className="pg-actions">
          {PRESETS.map((p) => <PgButton key={p} onClick={() => dispatch({ type: "ask", code: p })}>{p}</PgButton>)}
          <input aria-label="A key of your own" placeholder="your own" value={st.draft} maxLength={MAX_KEY} autoComplete="off" autoCapitalize="off" spellCheck={false}
            onChange={(e) => dispatch({ type: "draft", value: e.target.value })} />
          <button type="submit" className="pg-btn primary" disabled={!st.draft.trim()}>Send</button>
        </div>
      </form>

      <div className="pg-actions">
        <button className="pg-btn" aria-pressed={st.offered} onClick={() => dispatch({ type: "offer" })}>{st.offered ? "✓ " : "+ "}offer Austria at the checkout</button>
        <button className="pg-btn" aria-pressed={st.rated} onClick={() => dispatch({ type: "rate" })}>{st.rated ? "✓ " : "+ "}add the rate for AT</button>
      </div>

      <div className="tsix-tables">
        {TABLES.map((t) => {
          const ok = builds(t.id, st);
          return (
            <section key={t.id} className={ok ? "" : "stop"} aria-label={`${t.type}, ${t.note}`}>
              <h4><code>{t.type}</code></h4>
              <p>{t.note}</p>
              <pre><code>{useText(t.id)}</code></pre>
              <p className="tsix-first">{ok
                ? FIRST_TRY[t.id] === null ? "The compiler asks for nothing more." : <>Without the check: <i>{FIRST_TRY[t.id]}{t.id === "union" ? " …" : ""}</i></>
                : <><b>The build fails.</b> <i>{buildError(st)} …</i></>}</p>
              <ul aria-live="polite">
                {st.asked.map((code) => {
                  const a = ask(t.id, code, st);
                  return (
                    <li key={code} className={a.kind + (code === latest && !reduced ? " move" : "")}>
                      <span>{code}</span><b>{text(a)}</b>
                      {code === latest && <small>{why(t.id, code, st)}</small>}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="pg-result">
        <span className="label">What your keys did</span>
        <p>You sent {st.asked.length} key{st.asked.length === 1 ? "" : "s"}. The first table wrote {nans("record", st)} invoice{nans("record", st) === 1 ? "" : "s"} over NaN, the compiler option left {nans("flag", st)}, and known keys and the Map left {nans("union", st) + nans("map", st)}.</p>
        <p className="pg-takeaway">{takeaway(st)}</p>
      </div>

      <div className="tsix-todo">
        <span className="label">Challenges</span>
        <ul>{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "done" : ""}>{st.done.includes(c.id) ? "✓ " : "○ "}{c.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "MDN on objects and maps", href: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map#objects_vs._maps" },
        { title: "the TSConfig reference on noUncheckedIndexedAccess", href: "https://www.typescriptlang.org/tsconfig/noUncheckedIndexedAccess.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsix-ask { display: grid; gap: 5px; }
.tsix-ask input { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 5px 9px; width: 9em; font-family: var(--f-code); font-size: .85rem; }
.tsix-tables { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(270px, 100%), 1fr)); gap: 10px; }
.tsix-tables section { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.tsix-tables section.stop { border-color: var(--good); border-style: dashed; }
.tsix-tables h4 { margin: 0; font-size: .9rem; }
.tsix-tables p { margin: 0; font-size: .88rem; color: var(--ink-2); }
.tsix-tables code { font-size: .76rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; border: 0; padding: 0; }
.tsix-tables h4 code { font-size: .86rem; }
.tsix-tables pre { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; }
.tsix-first b { color: var(--ink); }
.tsix-tables ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.tsix-tables li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; border-left: 3px solid var(--good); padding: 2px 8px; font-family: var(--f-code); font-size: .82rem; }
.tsix-tables li span { overflow-wrap: anywhere; }
.tsix-tables li small { grid-column: 1 / -1; font-family: var(--f-text, inherit); font-size: .85rem; color: var(--ink-2); }
.tsix-tables li.nan { border-left-color: var(--pain); background: var(--pain-bg); }
.tsix-tables li.nan b { color: var(--pain); }
.tsix-tables li.refused, .tsix-tables li.build { border-left-color: var(--line); }
.tsix-tables li.move { animation: pg-hop .3s var(--ease) both; }
.tsix-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.tsix-todo li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .tsix-tables li.move { animation: none; } }
`;
