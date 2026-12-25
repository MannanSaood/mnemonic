"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { HOMES, ITEMS, KB, MISHAPS, init, solved, step, tried, type Home, type Item, type Mishap } from "./model";

const ITEM: Record<Item, [string, string]> = {
  login: ["Login", "the id of the session"],
  size: ["Text size", "a choice of the technician"],
  text: ["Report text", "written just now"],
  photos: ["Three photos", "taken just now"],
  parts: ["Price list", "a copy from the server"],
  filter: ["Open filter", "of this tab"],
};
const HOME: Record<Home, string> = { local: "localStorage", session: "sessionStorage", idb: "IndexedDB", cookie: "HttpOnly cookie", memory: "a variable" };
const MISHAP: Record<Mishap, string> = { script: "An injected script runs", disk: "The disk is full", reload: "The page is reloaded", tab: "A second tab is opened" };
const FINE: Record<Mishap, string> = {
  script: "The script finds no login. It can still act while the page is open, but it carries nothing away.",
  disk: "The stores are empty, and no work is lost.",
  reload: "Everything that matters is still there.",
  tab: "The two tabs do not get in each other's way.",
};
const size = (kb: number) => (kb >= 1000 ? `${kb / 1000} MB` : kb >= 1 ? `${kb} kB` : "tiny");

function MyBrowser() {
  const [text, setText] = useState("");
  const ask = async () => {
    if (!navigator.storage?.estimate) return setText("This browser does not say.");
    const { quota = 0 } = await navigator.storage.estimate();
    const kept = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    setText(`Your browser reports room for ${(quota / 1e9).toFixed(1)} GB for this site. It is ${kept ? "persistent, so only you clear it" : "given on a best effort, so the browser may clear it"}.`);
  };
  return (
    <div className="wbs-mine"><PgButton onClick={() => void ask()}>Ask my own browser</PgButton><span aria-live="polite">{text}</span></div>
  );
}

export default function StoragePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const done = tried(s);
  const losses = done.flatMap((m) => s.results[m]!);

  return (
    <PgFrame title="Six things, five places" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The report and its photos lie in IndexedDB. The tablet runs out of disk space. What may the browser do?"
        options={[{ value: "ask", label: "Ask the technician" }, { value: "old", label: "Delete the oldest photo" }, { value: "all", label: "Delete all that the site stored" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={Boolean(s.results.disk)} answer="all"
        explain="It clears whole sites, those not used for the longest time first, and it asks nobody."
      />
      <div className="pg-card">
        <span className="label">Give each thing a home</span>
        <ul className="wbs-list">
          {ITEMS.map((i) => {
            const no = s.refused.find((r) => r.item === i);
            return (
              <li key={i} className={no ? "wbs-no" : ""}>
                <label htmlFor={`wbs-${i}`}><b>{ITEM[i][0]}</b> <small>{ITEM[i][1]}, {size(KB[i])}</small></label>
                <select id={`wbs-${i}`} value={s.home[i]} onChange={(e) => dispatch({ type: "home", item: i, home: e.target.value as Home })}>
                  {HOMES.map((h) => <option key={h} value={h}>{HOME[h]}</option>)}
                </select>
                {no && <p>{no.text}</p>}
              </li>
            );
          })}
        </ul>
        <label className="wbs-check"><input type="checkbox" checked={s.send} onChange={() => dispatch({ type: "send" })} /> send the report to the server as soon as there is a network</label>
        <div className="pg-actions"><PgButton primary={!s.saved} onClick={() => dispatch({ type: "save" })}>Save all six</PgButton></div>
        <p className="pg-explain" aria-live="polite">{!s.saved ? "Nothing is saved yet." : s.refused.length ? `${s.saved.length} of 6 are saved. ${s.refused.map((r) => ITEM[r.item][0]).join(" and ")} did not fit.` : "All six are saved. Now let something go wrong."}</p>
      </div>

      <div className="pg-card">
        <span className="label">Then something happens</span>
        <div className="wbs-events">
          {MISHAPS.map((m) => {
            const r = s.results[m];
            return <button key={m} className={"pg-btn" + (r ? (r.length ? " wbs-bad" : " wbs-good") : "")} disabled={!s.saved} onClick={() => dispatch({ type: "mishap", what: m })}>{MISHAP[m]}<small>{r ? (r.length ? `${r.length} ${r.length === 1 ? "problem" : "problems"}` : "no harm") : "not tried"}</small></button>;
          })}
        </div>
        <div aria-live="polite">
          {s.last && (s.results[s.last]!.length
            ? <ul className="wbs-loss">{s.results[s.last]!.map((l) => <li key={l.item}><b>{ITEM[l.item][0]}.</b> {l.text}</li>)}</ul>
            : <p className="pg-explain">{FINE[s.last]}</p>)}
        </div>
      </div>

      {done.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your choice of homes</span>
          <p>You tried {done.length} of 4 mishaps. They caused {losses.length} {losses.length === 1 ? "problem" : "problems"}{s.refused.length ? `, and ${s.refused.length} of your 6 things were never saved` : ""}.</p>
          <p className="pg-takeaway">{solved(s)
            ? "The login is out of reach for scripts, each tab has its own filter, and the report has a second home. Stores in the browser are for speed and for a while. The server is for keeps."
            : losses.some((l) => l.item === "text" || l.item === "photos") ? "The report was somebody's work and had one copy. Which setting gives it a second one?"
            : losses.some((l) => l.item === "login") ? "A login that scripts can read is a login that can be taken away. Which home hides it and still works in a second tab?"
            : "Change a home, save again, and look for a setting in which all four do no harm."}</p>
        </div>
      )}
      <MyBrowser />
      <PgSources links={[
        { title: "MDN, Storage quotas and eviction criteria", href: "https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria" },
        { title: "MDN, Web Storage API", href: "https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API" },
      ]} />
      <p className="pg-note">A small simulation. Nothing is stored on your device. A full disk may also spare your site, if other sites have not been used for longer.</p>
    </PgFrame>
  );
}

const CSS = `
.wbs-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line); }
.wbs-list li { display: grid; grid-template-columns: minmax(0, 1fr) 11.5em; gap: 4px 10px; align-items: center; background: var(--surface); padding: 6px 9px; margin: 0; }
.wbs-list small { display: block; color: var(--ink-2); font-size: .8rem; }
.wbs-list select { width: 100%; min-height: 34px; font: inherit; font-size: .86rem; background: var(--bg); color: var(--ink); border: 1px solid var(--line); }
.wbs-list p { grid-column: 1 / -1; margin: 0; font-size: .88rem; color: var(--pain); }
.wbs-list li.wbs-no { box-shadow: inset 3px 0 0 var(--pain); }
.wbs-check { display: flex; gap: 9px; align-items: center; font-size: .92rem; min-height: 32px; cursor: pointer; }
.wbs-check input { accent-color: var(--accent); }
.wbs-events { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.wbs-events .pg-btn { display: grid; gap: 2px; text-align: left; min-height: 48px; }
.wbs-events small { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.wbs-events .wbs-bad { border-color: var(--pain); } .wbs-events .wbs-bad small { color: var(--pain); }
.wbs-events .wbs-good { border-color: var(--good); } .wbs-events .wbs-good small { color: var(--good); }
.wbs-loss { margin: 0; padding: 0 0 0 1.1em; display: grid; gap: 4px; font-size: .95rem; }
.wbs-mine { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; font-size: .92rem; }
@media (max-width: 460px) { .wbs-list li { grid-template-columns: minmax(0, 1fr); } .wbs-events { grid-template-columns: minmax(0, 1fr); } }
`;
