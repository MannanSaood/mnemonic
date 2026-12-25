"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NAMES, PATH, STEPS, diskMb, fileOf, init, isGood, namesOf, step, type Guess, type Half, type State, type Way } from "./model";

const CSS = `
.osfd-names { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.osfd-names li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; }
.osfd-names code { font-size: .74rem; overflow-wrap: anywhere; background: none; padding: 0; }
.osfd-to { font-family: var(--f-code); font-size: .72rem; color: var(--accent); white-space: nowrap; }
.osfd-files { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.osfd-file { border: 1px solid var(--accent); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; }
.osfd-file.gone { border: 1px dashed var(--line); color: var(--ink-2); }
.osfd-file b { font-family: var(--f-code); font-size: .8rem; }
.osfd-half { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
.osfd-half span { font-family: var(--f-code); font-size: .64rem; text-align: center; padding: 6px 2px; border: 1px solid var(--line); background: var(--bg); transition: background-color .25s; }
.osfd-half .tuesday { background: var(--accent); color: var(--accent-ink); }
.osfd-half .nothing { border-style: dashed; color: var(--ink-2); }
.osfd-file small { font-size: .82rem; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .osfd-half span { transition: none; } }
`;
const DAY: Record<Half, string> = { monday: "Mon", tuesday: "Tue", nothing: "empty" };
const SAW: Record<Half, string> = { monday: "Monday's prices", tuesday: "Tuesday's prices", nothing: "nothing" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "monday", label: "Monday's prices" },
  { value: "tuesday", label: "Tuesday's prices" },
  { value: "gone", label: "Nothing, the link breaks" },
];

function FileCard({ s, id }: { s: State; id: number }) {
  const f = s.files.find((x) => x.id === id);
  if (!f) return <div className="osfd-file gone"><b>File {id}</b><small>{id === 41 ? "Freed." : "Does not exist yet."}</small></div>;
  const names = namesOf(s, id).length, open = s.reader?.file === id;
  return (
    <div className="osfd-file">
      <b>File {id}, {f.mb} MB</b>
      <div className="osfd-half"><span className={f.first}>{DAY[f.first]}</span><span className={f.second}>{DAY[f.second]}</span></div>
      <small>{names} name{names === 1 ? "" : "s"}{open ? ", open in checkout" : ""}</small>
    </div>
  );
}

function Result({ s }: { s: State }) {
  const { inplace, rename } = s.sweeps;
  const bad = s.reads.filter((r) => !isGood(r.got)).length;
  if (!s.reads.length && !inplace && !rename && !s.snapshots.inplace && !s.snapshots.rename) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your result</span>
      <p>
        {s.reads.length > 0 && <>Checkout read <b>{s.reads.length}</b> time{s.reads.length > 1 ? "s" : ""} and got a damaged list <b>{bad}</b> time{bad === 1 ? "" : "s"}. </>}
        {s.snapshots.inplace && <>After writing in place, Monday&apos;s snapshot held <b>{SAW[s.snapshots.inplace]}</b>. </>}
        {s.snapshots.rename && <>After the rename, it held <b>{SAW[s.snapshots.rename]}</b>. </>}
        {inplace && <>Around a publish in place, <b>{inplace.good} of {inplace.total}</b> reads are good. </>}
        {rename && <>Around a rename, <b>{rename.good} of {rename.total}</b> are. </>}
        {s.freedBy && <>The {s.freed} MB came back when {s.freedBy === "name" ? "the last name went away" : "the last reader closed the file"}.</>}
      </p>
      <p className="pg-takeaway">
        {s.snapshots.rename || rename ? "A write changes the file, and everyone who leads to it sees that. A rename changes one name, and everyone else keeps the old file."
          : "A write changes the file, for every name and every reader. Now switch to the rename and do the same."}
      </p>
    </div>
  );
}

export default function FilesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const live = fileOf(s, "live");
  const stuck = s.done === 2 || (s.way === "inplace" && !live) || (s.way === "rename" && s.done === 1 && s.names.temp === null);
  return (
    <PgFrame title="Two names, one file" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        prices.json and Monday&apos;s snapshot are two names for file 41. <b>Publish Tuesday&apos;s prices, and look at what the snapshot and a checkout in the middle of a read get.</b>
      </p>
      <PgPredict<Guess>
        question="You write Tuesday's prices into prices.json. What does Monday's snapshot, a hard link, show after that?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.snapshots.inplace !== undefined} answer="tuesday"
        explain="No copy was ever made. Both names lead to file 41, and you changed file 41."
      />
      <PgChoice<Way> label="How to publish" value={s.way} onChange={(way) => dispatch({ type: "way", way })}
        options={[{ value: "inplace", label: "Write in place" }, { value: "rename", label: "New file, then rename" }]} />

      <div className="pg-card">
        <div className="pg-actions">
          <PgButton primary disabled={stuck} onClick={() => dispatch({ type: "publish" })}>
            {s.done === 2 ? "Published" : `Publish ${s.done + 1}/2: ${STEPS[s.way][s.done]}`}
          </PgButton>
          <PgButton disabled={!s.reader && !live} onClick={() => dispatch({ type: "read" })}>{s.reader ? "Checkout reads the rest" : "Checkout reads half"}</PgButton>
        </div>
        <p className="pg-note" aria-live="polite">{s.note || "Nothing has happened yet. You can press the two buttons in any order."}</p>
      </div>

      <div className="pg-sides">
        <div className="pg-side">
          <span className="label">Names</span>
          <ul className="osfd-names">
            {NAMES.filter((n) => s.names[n] !== null).map((n) => (
              <li key={n}><code>{PATH[n]}</code><span className="osfd-to">→ file {s.names[n]}</span>
                <PgButton onClick={() => dispatch({ type: "remove", name: n })} title={`Remove the name ${PATH[n]}`}>rm</PgButton></li>
            ))}
          </ul>
          {NAMES.every((n) => s.names[n] === null) && <p className="pg-empty">No names left.</p>}
        </div>
        <div className="pg-side">
          <span className="label">Files on disk: {diskMb(s)} MB</span>
          <div className="osfd-files"><FileCard s={s} id={41} /><FileCard s={s} id={42} /></div>
        </div>
      </div>
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "sweep" })}>Try every moment</PgButton>
        <PgButton onClick={() => dispatch({ type: "again" })}>Start this over</PgButton>
      </div>
      <p className="pg-note">{s.way === "rename" && s.done === 2 && s.files.some((f) => f.id === 41) ? "Challenge: get the 40 MB of file 41 back." : "Try every moment starts and ends a read before, between and after the two steps."}</p>
      <Result s={s} />
      <PgSources links={[
        { title: "What is a file system? Links, paths and directories", href: "https://aneeshdurg.github.io/what_is_a_filesystem/pages/07-links-paths-directories.html" },
        { title: "OSTEP, Files and Directories", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/file-intro.pdf" },
      ]} />
    </PgFrame>
  );
}
