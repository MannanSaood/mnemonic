"use client";
import { useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  PLACES, cell, goals, init, rows, score, step,
  type Encoder, type Filter, type Mode, type Place, type State, type Verdict,
} from "./model";

const FILTER_NAME: Record<Filter, string> = { none: "Keep as typed", strip: "Remove script tags", html: "Escape for HTML", remove: "Remove < > \" '" };
const ENCODER_NAME: Record<Encoder, string> = { none: "None", html: "HTML", url: "URL part", js: "JS string", web: "http(s) only" };
const WORD: Record<Verdict, string> = { right: "ok", garbled: "garbled", broken: "broken", runs: "runs" };
const MARK: Record<Verdict, string> = { right: "✓", garbled: "~", broken: "×", runs: "!" };

function Inspect({ s }: { s: State }) {
  const probe = rows(s).find((p) => p.id === s.probe) ?? rows(s)[0];
  const place = PLACES.find((p) => p.id === s.place)!;
  const r = cell(s, s.place, probe.text);
  return (
    <div className={`pg-card sxo-look v-${r.verdict}`} aria-live="polite">
      <span className="label">{place.title} · {probe.label}</span>
      <p className="sxo-line">
        {r.segs.length || r.verdict !== "right" || place.id !== "link"
          ? <><span className="tpl">{place.before}</span>{r.segs.map((g, i) => <mark key={i} className={g.code ? "code" : "data"}>{g.s}</mark>)}<span className="tpl">{place.after}</span></>
          : <span className="tpl">no link printed</span>}
      </p>
      <p className="sxo-key"><mark className="data">text</mark> stays text <mark className="code">code</mark> is read as code</p>
      <p className="sxo-why"><b>{r.verdict === "runs" ? "Runs. " : r.verdict === "broken" ? "Broken. " : r.verdict === "garbled" ? "Garbled. " : "Right. "}</b>{r.why}</p>
    </div>
  );
}

function Result({ s }: { s: State }) {
  const save = s.best.save, print = s.best.print;
  const lines: string[] = [];
  if (save) lines.push(`Your best single filter got ${save.right} of ${save.of} right and let ${save.runs} run.`);
  if (print) lines.push(print.right === print.of ? `One encoder for each place got all ${print.of} right.` : `Encoding at each place is at ${print.right} of ${print.of} so far, with ${print.runs} running.`);
  if (s.own) {
    const bad = PLACES.filter((p) => ["runs", "broken"].includes(cell(s, p.id, s.own).verdict)).length;
    lines.push(`Your own text is read as code in ${bad} of 4 places with these settings.`);
  }
  lines.push("A text is not safe or dangerous by itself. The place it is printed decides, so the encoding belongs there.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = Exclude<Filter, "none"> | "no";

export default function EncodingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s);
  const now = score(s);

  return (
    <PgFrame title="One name, four places" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<G>
        question="Suppliers type their own name, and your staff page prints it in a heading, a form field, a script and a link. You may clean the text once, when it is saved. Which cleaning is right for all four?"
        options={[
          { value: "strip", label: "Remove script tags" },
          { value: "html", label: "Escape for HTML" },
          { value: "remove", label: "Remove < > \" '" },
          { value: "no", label: "None of them" },
        ]}
        value={guess} onChange={setGuess} revealed={g.filters} answer="no"
        explain="Each place has its own special characters. Escaping for HTML spoils the script's text, removing characters spoils honest names, and a script address contains none of them and still runs in the link."
      />

      <div className="sxo-controls">
        <div><span className="label">Clean the text</span>
          <PgChoice<Mode> label="When the text is cleaned" value={s.mode} onChange={(value) => dispatch({ type: "mode", value })}
            options={[{ value: "save", label: "Once, when it is saved" }, { value: "print", label: "At each place it is printed" }]} />
        </div>
        {s.mode === "save" && <div><span className="label">Filter</span>
          <PgChoice<Filter> label="Filter used when saving" value={s.filter} onChange={(value) => dispatch({ type: "filter", value })}
            options={(Object.keys(FILTER_NAME) as Filter[]).map((value) => ({ value, label: FILTER_NAME[value] }))} />
        </div>}
        <label><span className="label">Add your own text</span>
          <input value={s.own} maxLength={80} placeholder="O'Brien & Co" spellCheck={false} autoComplete="off" onChange={(e) => dispatch({ type: "own", value: e.target.value })} />
        </label>
      </div>

      {s.mode === "print" && (
        <div className="sxo-enc">
          {PLACES.map((p) => (
            <div key={p.id}><span className="label">{p.title}</span>
              <PgChoice<Encoder> label={`Encoder for the ${p.title.toLowerCase()}`} value={s.encoders[p.id]} onChange={(value) => dispatch({ type: "encoder", place: p.id, value })}
                options={(Object.keys(ENCODER_NAME) as Encoder[]).map((value) => ({ value, label: ENCODER_NAME[value] }))} />
            </div>
          ))}
        </div>
      )}

      <div className="sxo-grid" role="group" aria-label="Each text in each place">
        <span className="sxo-head sxo-corner">Supplier typed</span>
        {PLACES.map((p) => <span key={p.id} className="sxo-head">{p.title}</span>)}
        {rows(s).map((row) => (
          <div key={row.id} className="sxo-row">
            <span className="sxo-text"><small>{row.label}</small><code>{row.text}</code></span>
            {PLACES.map((p) => {
              const v = cell(s, p.id, row.text).verdict;
              const on = s.probe === row.id && s.place === p.id;
              return (
                <button key={p.id} className={`v-${v}`} aria-pressed={on} aria-label={`${row.label} in the ${p.title.toLowerCase()}: ${WORD[v]}`}
                  onClick={() => dispatch({ type: "look", probe: row.id, place: p.id as Place })}>
                  <span aria-hidden="true">{MARK[v]}</span>{WORD[v]}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="sxo-score"><b>{now.right} of {now.of} right</b>, {now.runs} run the supplier&apos;s script. Press any cell to see how the browser reads it.</p>

      <Inspect s={s} />

      {(s.best.save || s.best.print) && <div className="pg-result"><span className="label">What your cleaning did</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="sxo-goals">
          <li className={g.filters ? "done" : ""}>{g.filters ? "✓" : "○"} Try all three filters.</li>
          <li className={g.scheme ? "done" : ""}>{g.scheme ? "✓" : "○"} With a filter on, open the text that no filter changes, in the place where it runs.</li>
          <li className={g.all ? "done" : ""}>{g.all ? "✓" : "○"} Clean at each place instead, and get all 24 right.</li>
          <li className={g.mismatch ? "done" : ""}>{g.mismatch ? "✓" : "○"} Put a good encoder in the wrong place and make something run.</li>
        </ul>
      </div>

      <p className="muted sxo-small">The page is simulated. Small parsers follow the browser&apos;s rules and mark what would be read as code; <code>mark()</code> stands for an attacker&apos;s script, and nothing is ever run.</p>

      <PgSources links={[
        { title: "Google's XSS game", href: "https://xss-game.appspot.com/" },
        { title: "Cross-site scripting contexts", href: "https://portswigger.net/web-security/cross-site-scripting/contexts" },
      ]} />

      <style>{`
        .sxo-controls { display: flex; flex-wrap: wrap; gap: 10px 18px; }
        .sxo-controls > * { display: grid; gap: 4px; align-content: start; justify-items: start; }
        .sxo-controls input { font-family: var(--f-code); font-size: .85rem; padding: 4px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); width: 15em; max-width: 100%; }
        .sxo-enc { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 8px; }
        .sxo-enc > * { display: grid; gap: 4px; align-content: start; justify-items: start; border: 1px solid var(--line); padding: 8px; }
        .sxo-grid, .sxo-row { display: grid; grid-template-columns: minmax(0, 2.2fr) repeat(4, minmax(0, 1fr)); gap: 3px; }
        .sxo-row { grid-column: 1 / -1; }
        .sxo-head { font-family: var(--f-code); font-size: .62rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); text-align: center; align-self: end; }
        .sxo-corner { text-align: left; }
        .sxo-text { display: grid; gap: 1px; min-width: 0; align-content: center; }
        .sxo-text small { font-size: .74rem; color: var(--ink-2); }
        .sxo-text code { font-size: .7rem; background: none; padding: 0; overflow-wrap: anywhere; }
        .sxo-row button { border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: .74rem; padding: 6px 2px; display: grid; justify-items: center; align-content: center; min-width: 0; }
        .sxo-row button span { font-family: var(--f-code); font-weight: 700; }
        .sxo-row button.v-right { color: var(--good); }
        .sxo-row button.v-garbled { color: var(--ink-2); border-style: dashed; }
        .sxo-row button.v-broken { color: var(--pain); }
        .sxo-row button.v-runs { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); font-weight: 700; }
        .sxo-row button[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -2px; }
        .sxo-score, .sxo-why, .sxo-line, .sxo-key { margin: 0; }
        .sxo-score, .sxo-why { font-size: .95rem; }
        .sxo-look.v-runs, .sxo-look.v-broken { border-left: 3px solid var(--pain); }
        .sxo-look.v-right { border-left: 3px solid var(--good); }
        .sxo-line { font-family: var(--f-code); font-size: .84rem; overflow-wrap: anywhere; line-height: 1.7; }
        .sxo-line .tpl { color: var(--ink-2); }
        .sxo-look mark { padding: 1px 2px; white-space: pre-wrap; }
        .sxo-look mark.data { background: var(--good-bg); color: var(--good); }
        .sxo-look mark.code { background: var(--pain-bg); color: var(--pain); font-weight: 700; }
        .sxo-key { font-size: .76rem; color: var(--ink-2); }
        .sxo-small { font-size: .78rem; margin: 0; }
        .sxo-goals { list-style: none; padding-left: 0 !important; }
        .sxo-goals li.done { color: var(--good); }
        @media (max-width: 560px) {
          .sxo-grid, .sxo-row { grid-template-columns: repeat(4, minmax(0, 1fr)); }
          .sxo-corner, .sxo-text { grid-column: 1 / -1; }
          .sxo-text { margin-top: 6px; }
        }
      `}</style>
    </PgFrame>
  );
}
