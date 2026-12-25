"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PAGES, PLACES, init, open, score, step, type Page, type Place } from "./model";

const PLACE: Record<Place, string> = { build: "at build time", kept: "server, kept 5 minutes", server: "server, each time", browser: "in the browser" };
const PAGE: Record<Page, [string, string]> = {
  help: ["Help", "the same for all, changes once a month"],
  product: ["Product", "the same for all, the price may be 10 minutes old"],
  search: ["Search results", "any words, a new address for each"],
  orders: ["My orders", "each customer sees something else"],
  mug: ["Design a mug", "a drawing tool, useless until it reacts"],
};
const MARK = { good: "fits", costly: "wasteful", bad: "does not fit" };
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export default function WhereHtmlPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const now = score(s.plan), best = [...s.tries].sort((a, b) => b.score.good - a.score.good || a.score.work - b.score.work)[0], first = s.tries[0];
  const uniform = s.tries.filter((t) => PAGES.every((p) => t.plan[p] === t.plan.help));

  return (
    <PgFrame title="Five pages of one shop" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<"0" | "2" | "5">
        question="At the moment, all five pages of the shop are made in the browser. For how many of them is that a good choice?"
        options={[{ value: "0", label: "None" }, { value: "2", label: "Two" }, { value: "5", label: "All five" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.tries.length > 0} answer="2"
        explain="My orders and the mug. Their readers are signed in or want to work with the tool. The other three are public pages, and their content comes too late this way."
      />
      <div className="pg-card">
        <span className="label">Where is the HTML made?</span>
        <div className="wwh-all"><span>Set all to</span>{PLACES.map((p) => <PgButton key={p} onClick={() => dispatch({ type: "all", place: p })}>{PLACE[p]}</PgButton>)}</div>
        <ul className="wwh-list">
          {PAGES.map((p) => {
            const r = open(p, s.plan[p]);
            return (
              <li key={p} className={s.seen ? `wwh-${r.verdict}` : ""}>
                <label htmlFor={`wwh-${p}`}><b>{PAGE[p][0]}</b><small>{PAGE[p][1]}</small></label>
                <select id={`wwh-${p}`} value={s.plan[p]} onChange={(e) => dispatch({ type: "place", page: p, place: e.target.value as Place })}>{PLACES.map((x) => <option key={x} value={x}>{PLACE[x]}</option>)}</select>
                {s.seen && <p><b>{MARK[r.verdict]}</b> {r.why}<small>content {sec(r.content)}, reacts {sec(r.usable)}, server work {r.work} per 1000 views, up to {r.old >= 1440 ? "1 day" : `${r.old} min`} old</small></p>}
              </li>
            );
          })}
        </ul>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "open" })}>Open the shop on a slow phone</PgButton></div>
        <p className="pg-explain" aria-live="polite">{s.seen ? `${now.good} of 5 pages fit. For 1000 views of each page, the server works ${now.work} times.` : "Choose a place for each page, then open the shop."}</p>
      </div>
      {s.tries.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your best plan</span>
          <p>{best.score.good} of 5 pages fit, after {first.score.good} in your first try. The server works {best.score.work.toLocaleString("en")} times, and {first.score.work.toLocaleString("en")} in the first try.</p>
          <p className="pg-takeaway">{best.score.good === 5 ? "You needed more than one place. How old a page may be, and whether it is the same for all, decided it for each page."
            : uniform.length === s.tries.length ? "One place for the whole site never fits all five. Choose for each page." : "Ask two things about each page that does not fit: may it be old, and is it the same for everybody?"}</p>
        </div>
      )}
      <PgSources links={[
        { title: "web.dev, Rendering on the Web", href: "https://web.dev/articles/rendering-on-the-web" },
        { title: "MDN, Cache-Control", href: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control" },
      ]} />
      <p className="pg-note">A small simulation. The times, sizes and limits are made up for this shop. Measure your own pages before you move them.</p>
    </PgFrame>
  );
}

const CSS = `
.wwh-all { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: .88rem; }
.wwh-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.wwh-list li { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr) 190px; gap: 5px 12px; align-items: center; border: 1px solid var(--line); border-left-width: 3px; background: var(--surface); padding: 8px 10px; font-size: .92rem; }
.wwh-list li.wwh-good { border-left-color: var(--good); } .wwh-list li.wwh-bad { border-left-color: var(--pain); }
.wwh-list small { display: block; color: var(--ink-2); font-size: .8rem; }
.wwh-list select { width: 100%; min-height: 36px; font: inherit; font-size: .88rem; color: var(--ink); background: var(--surface-2); border: 1px solid var(--ink-2); padding: 4px 6px; }
.wwh-list p { grid-column: 1 / -1; margin: 0; font-size: .88rem; }
.wwh-good p b { color: var(--good); } .wwh-bad p b { color: var(--pain); }
@media (max-width: 520px) { .wwh-list li { grid-template-columns: minmax(0, 1fr); } }
`;
