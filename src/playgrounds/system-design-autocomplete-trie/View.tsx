"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CATALOGUE, EXAMPLE, NEW_PHRASE, init, missing, perKey, prepared, rank, reads, step } from "./model";

const n = (x: number) => x.toLocaleString("en-US");
const count = (k: number, one: string) => `${n(k)} ${one}${k === 1 ? "" : "s"}`;
const shown = (start: string) => start.replace(/ $/, "␣");

export default function AutocompletePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { keys, live, lists, late } = useMemo(() => ({ keys: perKey(s), live: rank(s.typed, s.rain).best, lists: prepared(s), late: missing(s) }), [s]);
  const total = keys.reduce((t, k) => t + k.looked, 0), first = keys[0]?.looked ?? 0;
  const atEnd = s.typed === EXAMPLE;

  return (
    <PgFrame title="What a letter costs" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`A shop has ${n(CATALOGUE.length)} known searches and shows the five most common ones that start with what you typed. It ranks them again on every key. You type w, a, t. Which letter costs most?`}
        options={[{ value: "first", label: "The first" }, { value: "same", label: "All the same" }, { value: "last", label: "The last" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="first"
        explain="One letter matches the most phrases, and all of them must be looked at to find the best five. The letter that every customer types is the most expensive one."
      />

      <div className="pg-card">
        <label className="label" htmlFor="ac-box">Search the shop</label>
        <input id="ac-box" className="ac-box" value={s.typed} onChange={(e) => dispatch({ type: "type", text: e.target.value })} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Type here, or press the button" />
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "next" })} disabled={atEnd}>{EXAMPLE.startsWith(s.typed) && !atEnd ? `Type ${EXAMPLE[s.typed.length]}` : atEnd ? "Typed" : `Type ${EXAMPLE[0]}`}</PgButton>
          <PgButton onClick={() => dispatch({ type: "type", text: "" })} disabled={!s.typed}>Clear</PgButton>
        </div>
      </div>

      <div className="pg-sides" aria-live="polite">
        <Side title="Rank on every key" list={live} typed={s.typed} cost={`${count(total, "phrase")} looked at`} bad={total > 0} />
        <Side title="Lists made in advance" list={lists} typed={s.typed} cost={`${count(reads(s), "read")}`} note={late ? `The most searched phrase, ${NEW_PHRASE.text}, is not here yet.` : undefined} />
      </div>

      {keys.length > 0 && (
        <div className="pg-card">
          <span className="label">Ranking, letter by letter</span>
          <div className="ac-keys">
            {keys.map((k) => (
              <div key={k.start} className="ac-key"><code>{shown(k.start)}</code><i aria-hidden="true"><em style={{ width: `${first ? (100 * k.looked) / first : 0}%` }} /></i><b>{n(k.looked)}</b></div>
            ))}
          </div>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Something new</span>
        <p className="ac-note" aria-live="polite">{!s.rain ? "The lists were built this morning. Nothing has changed since then."
          : s.built ? `The lists were built again, and ${NEW_PHRASE.text} is in them.`
            : `It rains. People search ${NEW_PHRASE.text} ${n(NEW_PHRASE.times)} times, more than anything else. The lists are from this morning.`}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "rain" })} disabled={s.rain}>It starts to rain</PgButton>
          <PgButton onClick={() => dispatch({ type: "build" })} disabled={!s.rain || s.built}>Build the lists again</PgButton>
        </div>
        <PgChoice label="Rising searches" value={s.rising ? "on" : "off"} options={[{ value: "off", label: "Lists only" }, { value: "on", label: "Also read a short list of rising searches" }]} onChange={(v) => dispatch({ type: "rising", on: v === "on" })} />
      </div>

      {s.typed.length >= 3 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your search</span>
          <p>{`For ${s.typed.length} letters, ranking on every key looked at ${count(total, "phrase")}${first ? `, ${n(first)} of them for the first letter alone` : ""}. The lists made in advance took ${reads(s)} reads.`}{s.rain ? (late ? ` They still miss ${NEW_PHRASE.text}.` : s.built ? " The new phrase came in with the build." : s.rising && lists.includes(NEW_PHRASE.text) ? " The new phrase came from the list of rising searches, at one more read a key." : "") : ""}</p>
          <p className="pg-takeaway">Rank before anybody types, and a key costs one read. What you give up is freshness, until the next build.</p>
        </div>
      )}

      <PgSources links={[
        { title: "a step-through of top answers stored in a trie", href: "https://neelmishra.github.io/blog/hld/real-world/search-autocomplete.html" },
        { title: "Elasticsearch on its completion suggester", href: "https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-suggesters" },
      ]} />
    </PgFrame>
  );
}

function Side({ title, list, typed, cost, bad, note }: { title: string; list: string[]; typed: string; cost: string; bad?: boolean; note?: string }) {
  return (
    <div className="pg-side">
      <header><h4>{title}</h4></header>
      <p className={"ac-cost" + (bad ? " bad" : "")}>{cost}</p>
      {!typed ? <p className="ac-note">Nothing typed yet.</p> : list.length === 0 ? <p className="ac-note">No known search starts like this.</p> : (
        <ol className="ac-list">{list.map((p) => <li key={p} className={p === NEW_PHRASE.text ? "new" : ""}><b>{p.slice(0, typed.length)}</b>{p.slice(typed.length)}</li>)}</ol>
      )}
      {note && <p className="ac-note late">{note}</p>}
    </div>
  );
}

const CSS = `
.ac-box { width: 100%; min-width: 0; box-sizing: border-box; font: inherit; font-size: 1.05rem; padding: 7px 10px; border: 1px solid var(--ink-2); background: var(--surface); color: var(--ink); }
.ac-cost { margin: 0; font-family: var(--f-code); font-size: .82rem; font-weight: 600; color: var(--good); }
.ac-cost.bad { color: var(--pain); }
.ac-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; min-height: 9.4em; align-content: start; }
.ac-list li { padding: 3px 8px; background: var(--surface); white-space: pre-wrap; overflow-wrap: anywhere; font-size: .94rem; }
.ac-list li.new { background: var(--good-bg); }
.ac-keys { display: grid; gap: 4px; }
.ac-key { display: grid; grid-template-columns: 7.5em minmax(0, 1fr) 3.6em; gap: 8px; align-items: center; }
.ac-key code { font-size: .76rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ac-key i { display: block; height: 9px; background: var(--surface-2); }
.ac-key em { display: block; height: 100%; min-width: 1px; background: var(--pain); }
.ac-key b { font-size: .84rem; text-align: right; font-variant-numeric: tabular-nums; }
.ac-note { margin: 0; font-size: .94rem; }
.ac-note.late { color: var(--pain); }
`;
