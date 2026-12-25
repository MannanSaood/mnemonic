"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  MATRIX, NAME, TARGETS, THINGS, WHO, damaged, init, sawTrick, step, wasRead,
  type Guess, type State, type Store, type Way,
} from "./model";

const CSS = `
.ospm-scroll { overflow-x: auto; }
.ospm-t { border-collapse: collapse; width: 100%; font-size: .84rem; }
.ospm-t th, .ospm-t td { border: 1px solid var(--line); padding: 0; text-align: center; height: 32px; min-width: 40px; }
.ospm-t th button { width: 100%; min-height: 32px; border: 0; background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .64rem; padding: 4px 3px; cursor: pointer; }
.ospm-t th button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); }
.ospm-t td { font-family: var(--f-code); background: var(--bg); transition: background-color .25s; }
.ospm-t td.read { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--accent); }
.ospm-t td.hit { font-weight: 700; color: var(--accent); }
@media (prefers-reduced-motion: reduce) { .ospm-t td { transition: none; } }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "refused", label: "Refused, Ana may not write there" },
  { value: "saved", label: "Saved next to the log" },
  { value: "overwritten", label: "The usage log is overwritten" },
];
const NEEDS = { q3: "her own file", plan: "Raj's file", usage: "render's billing log", payroll: "neither may" } as const;

function Result({ s }: { s: State }) {
  const byName = s.asks.filter((a) => a.way === "name").length, byHandle = s.asks.length - byName;
  const c = s.costs;
  const all = c["lists-who"] && c["lists-what"] && c["keys-who"] && c["keys-what"];
  if (!s.asks.length && !s.last) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your result</span>
      <p>
        {byName > 0 && <>With a name, <b>{damaged(s, "name")} of {byName}</b> request{byName > 1 ? "s" : ""} damaged a file that Ana may not write. </>}
        {byHandle > 0 && <>With an open handle, <b>{damaged(s, "handle")} of {byHandle}</b> did. </>}
        {all && <>With lists you read {c["lists-who"]} to learn who can open a file, and {c["lists-what"]} to learn what a program can do. With key rings it was {c["keys-who"]} and {c["keys-what"]}.</>}
      </p>
      <p className="pg-takeaway">
        {byHandle > 0 ? "A name says what somebody wants. An open handle also proves that they may. Hand over the right together with the request, and this trick stops working."
          : byName > 0 ? "Render did what it was allowed to do, for someone who was not. Now give it an open handle and send the same requests."
          : "Lists and key rings hold the same facts. Each makes one question cheap and the other one expensive."}
      </p>
    </div>
  );
}

export default function ProtectionPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const last = s.asks.at(-1), a = s.last;
  return (
    <PgFrame title="Whose right is it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Render makes PDF reports. It may write into the report files of all teams, and into its own usage log. <b>You are Ana. Tell render where to save your report, first by name and then with a file you opened yourself.</b>
      </p>
      <PgPredict<Guess>
        question="Ana may not write usage.log, and render may. Ana asks render to save her report as usage.log. What happens?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={sawTrick(s)} answer="overwritten"
        explain="The system asked one question: may render write usage.log? It may. That the wish came from Ana is not part of the question."
      />
      <PgChoice<Way> label="What Ana gives to render" value={s.way} onChange={(way) => dispatch({ type: "way", way })}
        options={[{ value: "name", label: "Give a file name" }, { value: "handle", label: "Give an open file" }]} />
      <div className="pg-card">
        <span className="label">Save my report to</span>
        <div className="pg-actions">
          {TARGETS.map((t) => <PgButton key={t} onClick={() => dispatch({ type: "ask", target: t })}>{NAME[t]} ({NEEDS[t]})</PgButton>)}
        </div>
        <div aria-live="polite">
          {!last ? <p className="pg-empty">No request yet.</p> : (
            <div className={"pg-entry" + (last.result === "damaged" ? " fail" : "")}>
              <div className="pg-path">
                <span>ana</span>
                {last.way === "name" ? <><span>render</span><span>open {NAME[last.target]}</span></> : <><span>open {NAME[last.target]}</span>{last.result === "saved" && <span>render</span>}</>}
                <span>checked: {NAME[last.checked]}</span>
              </div>
              <p><b>{last.result === "saved" ? "Saved." : last.result === "refused" ? "Refused." : "Overwritten."}</b> {last.why}</p>
            </div>
          )}
        </div>
      </div>

      <span className="label">Part 2: where the rights are kept</span>
      <p className="pg-note"><b>Press a file to ask who can open it. Press a program or person to ask what it can do.</b> Then switch the storage and compare how much you had to read.</p>
      <PgChoice<Store> label="Where rights are kept" value={s.store} onChange={(store) => dispatch({ type: "store", store })}
        options={[{ value: "lists", label: "A list on each file" }, { value: "keys", label: "A key ring for each holder" }]} />
      <div className="ospm-scroll">
        <table className="ospm-t">
          <thead><tr><td />{THINGS.map((t) => <th key={t} scope="col"><button aria-pressed={a?.q.kind === "who" && a.q.thing === t} onClick={() => dispatch({ type: "question", q: { kind: "who", thing: t } })}>{NAME[t]}</button></th>)}</tr></thead>
          <tbody>
            {WHO.map((w) => (
              <tr key={w}>
                <th scope="row"><button aria-pressed={a?.q.kind === "what" && a.q.who === w} onClick={() => dispatch({ type: "question", q: { kind: "what", who: w } })}>{NAME[w]}</button></th>
                {THINGS.map((t) => {
                  const hit = a && MATRIX[w][t] !== "" && (a.q.kind === "who" ? a.q.thing === t : a.q.who === w);
                  return <td key={t} className={(a && wasRead(a, w, t) ? "read" : "") + (hit ? " hit" : "")}>{MATRIX[w][t]}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pg-note" aria-live="polite">
        {!a ? "r is read, w is write. Nothing has been asked yet."
          : <>{a.q.kind === "who" ? `${NAME[a.q.thing]} can be opened by` : `${NAME[a.q.who]} can open`} {a.found.map((f) => NAME[f]).join(", ")}. You had to read <b>{a.looked} {a.store === "lists" ? (a.looked === 1 ? "list" : "lists") : a.looked === 1 ? "key ring" : "key rings"}</b>.</>}
      </p>
      <Result s={s} />
      <PgSources links={[
        { title: "Norm Hardy, The Confused Deputy", href: "https://css.csail.mit.edu/6.566/2011/readings/confused-deputy.html" },
        { title: "Confused deputy problem", href: "https://en.wikipedia.org/wiki/Confused_deputy_problem" },
      ]} />
    </PgFrame>
  );
}
