"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KEYS, LIMIT, init, step, summary, type Entry, type Guess, type Mode, type Outcome } from "./model";

const SAY: Record<Outcome, string> = {
  found: "read: found", deleted: "read: delete marker", absent: "read: not in here",
  filtered: "skipped: filter says no", outside: "skipped: outside its range", later: "not needed",
};
const VERB: Record<Mode, string> = { read: "Read", write: "Write", delete: "Delete" };

function Entries({ list, mark }: { list: Entry[]; mark?: number }) {
  return (
    <div className="pg-chips">
      {list.map((e) => <code key={e.key} className={"dls-e" + (e.key === mark ? " hit" : "")}>T{e.key} {e.dead ? "deleted" : `v${e.version}`}</code>)}
    </div>
  );
}

export default function LsmTrees() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s);

  return (
    <PgFrame title="Write once, read around" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Four files hold the reports of the payment terminals. Terminal T6 has never sent one. You ask for T6. How many files must the store read to be sure?"
        options={[
          { value: "none", label: "None" },
          { value: "one", label: "The newest one" },
          { value: "all", label: "All four" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="all"
        explain="Any file could hold T6, and only reading it tells. Now turn the filters on and compare." />

      <div className="pg-req">
        <PgChoice<Mode> label="What a press does" value={s.mode} onChange={(mode) => dispatch({ type: "mode", mode })}
          options={(["read", "write", "delete"] as Mode[]).map((m) => ({ value: m, label: VERB[m] }))} />
        <div className="dls-keys" role="group" aria-label={`${VERB[s.mode]} a terminal`}>
          {KEYS.map((k) => <button key={k} className="pg-btn" aria-label={`${VERB[s.mode]} T${k}`} onClick={() => dispatch({ type: "press", key: k })}>T{k}</button>)}
        </div>
        <span className="label">Bloom filters</span>
        <PgChoice label="Bloom filters" value={String(s.bits) as "0" | "2" | "10"} onChange={(b) => dispatch({ type: "bits", bits: Number(b) as 0 | 2 | 10 })}
          options={[{ value: "0", label: "Off" }, { value: "2", label: "2 bits per key" }, { value: "10", label: "10 bits per key" }]} />
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "more" })}>Write 8 more reports</PgButton>
          <PgButton onClick={() => dispatch({ type: "merge" })} disabled={s.files.length < 2}>Merge all files</PgButton>
        </div>
      </div>

      <p className="dls-say" aria-live="polite">{s.said}</p>

      <div className="dls-store">
        <section className={"dls-t mem" + (s.last?.memory ? " found" : "")} aria-label="In memory">
          <header><b>Memory</b><span>{s.mem.length} of {LIMIT}</span></header>
          {s.mem.length ? <Entries list={s.mem} mark={s.last?.memory ? s.last.key : undefined} /> : <p className="pg-empty">Empty. The next write goes here.</p>}
        </section>
        {s.files.map((f, i) => {
          const p = s.last?.probes[i];
          return (
            <section key={f.id} className={`dls-t ${p?.outcome ?? ""}`} aria-label={`File ${f.id}`}>
              <header><b>File {f.id}{i === 0 ? ", newest" : ""}</b>{p && <span>{SAY[p.outcome]}</span>}</header>
              <Entries list={f.entries} mark={p?.outcome === "found" || p?.outcome === "deleted" ? s.last!.key : undefined} />
            </section>
          );
        })}
      </div>

      <dl className="pg-stats">
        <div><dt>Reports written</dt><dd>{s.writes}</dd></div>
        <div><dt>Files written</dt><dd>{s.filesWritten}</dd></div>
        <div><dt>Files changed</dt><dd>0</dd></div>
        <div className={s.last && s.last.filesRead > 1 ? "bad" : ""}><dt>Last read opened</dt><dd>{s.last ? s.last.filesRead : "-"}</dd></div>
      </dl>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your store did</span>
          <p>{line}</p>
          <p className="pg-takeaway">Never changing a file makes writes cheap. Reads pay for it by looking in several places, and Bloom filters and merging lower that price.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the LSM-tree and B-tree simulator", href: "https://toolkit-1m9.pages.dev/tools/simulators/storage-engine" },
        { title: "Unseel's LSM tree", href: "https://unseel.pages.dev/cs/lsm-tree" },
      ]} />

      <style>{`
        .dls-keys { display: grid; grid-template-columns: repeat(auto-fill, minmax(48px, 1fr)); gap: 6px; }
        .dls-keys .pg-btn { padding: 6px 0; font-family: var(--f-code); }
        .dls-say { margin: 0; min-height: 3em; font-weight: 600; }
        .dls-store { display: grid; gap: 8px; }
        .dls-t { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; }
        .dls-t.mem { border-style: dashed; border-left: 3px solid var(--accent); }
        .dls-t header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; font-size: .9rem; }
        .dls-t header span { font-family: var(--f-code); font-size: .76rem; color: var(--ink-2); }
        .dls-t.found, .dls-t.deleted { border-left-color: var(--good); }
        .dls-t.absent { border-left-color: var(--pain); }
        .dls-t.absent header span { color: var(--pain); }
        .dls-t.filtered, .dls-t.outside, .dls-t.later { opacity: .6; }
        .dls-t p { margin: 0; }
        .dls-e.hit { background: var(--good-bg); color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
