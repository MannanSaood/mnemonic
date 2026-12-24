"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  PARTS, canCommit, canPlace, crashOf, init, judge, reboot, step,
  type Guess, type Mode, type Part, type Reads,
} from "./model";

const CSS = `
.oscj-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.oscj-row.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.oscj-w { border: 1px dashed var(--line); background: var(--surface); color: var(--ink); padding: 8px 4px; min-height: 54px; display: grid; gap: 2px; align-content: center; text-align: center; font: inherit; font-size: .84rem; cursor: pointer; }
.oscj-w small { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); }
.oscj-w[aria-pressed="true"] { border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); }
.oscj-w[aria-pressed="true"] small { color: var(--accent-ink); }
.oscj-w:disabled { opacity: .45; cursor: default; }
.oscj-disk { margin: 0; display: grid; gap: 6px; }
.oscj-disk div { display: grid; grid-template-columns: 7.5em minmax(0, 1fr); gap: 8px; }
.oscj-disk dt { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; color: var(--ink-2); padding-top: 2px; }
.oscj-disk dd { margin: 0; font-size: .92rem; overflow-wrap: anywhere; }
.oscj-v { border-left: 3px solid var(--good); padding-left: 10px; display: grid; gap: 4px; }
.oscj-v.bad { border-left-color: var(--pain); }
.oscj-v p { margin: 0; }
.oscj-check { display: flex; gap: 8px; align-items: center; font-size: .92rem; }
.oscj-check input { accent-color: var(--accent); width: 18px; height: 18px; }
@media (max-width: 480px) { .oscj-row.four { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;

const NAME: Record<Part, string> = { inode: "Inode", bitmap: "Bitmap", data: "Block 5" };
const ROLE: Record<Part, string> = { inode: "file has 4 and 5", bitmap: "5 is used", data: "new payments" };
const READS: Record<Reads, string> = {
  one: "Block 4: the payments from before.",
  both: "Block 4, then block 5 with the new payments.",
  stale: "Block 4, then an address list from a deleted file.",
  broken: "Cannot be read. The inode is damaged.",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "old", label: "The file as it was before" },
  { value: "new", label: "The new payments" },
  { value: "stale", label: "Old data from another file" },
];

export default function CrashPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const disk = reboot(crashOf(s)), v = judge(disk);
  const { plain, wait, nowait } = s.sweeps;
  const says = (x: "old" | "new" | "junk", old: string, neu: string) => (x === "junk" ? "leftovers from the journal" : x === "new" ? neu : old);
  const toggle = (part: Part, where: "log" | "place") => {
    const on = where === "log" ? s.log[part] : s.place[part];
    return (
      <button key={part} className="oscj-w" aria-pressed={on} disabled={where === "place" && !canPlace(s)} onClick={() => dispatch({ type: where, part })}>
        {NAME[part]}<small>{on ? "on disk" : ROLE[part]}</small>
      </button>
    );
  };
  return (
    <PgFrame title="One append, cut short" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        payments.log grows by one block. That takes three writes, and the disk may do them in any order. <b>Choose which ones land, cut the power, and see what is left. Then try the same with a journal.</b>
      </p>

      <PgPredict<Guess>
        question="Only the inode reaches the disk. It says that the file has blocks 4 and 5. What does a program see at the end of payments.log after the reboot?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.sawInode} answer="stale"
        explain="The inode points to block 5, and the new data never got there. The program reads whatever the last owner of the block left behind."
      />

      <PgChoice<Mode> label="File system" value={s.mode} onChange={(mode) => dispatch({ type: "mode", mode })} options={[{ value: "plain", label: "Write in place" }, { value: "journal", label: "Journal first" }]} />

      <div className="pg-card">
        {s.mode === "journal" && <>
          <span className="label">1. Copies in the journal, then the commit mark</span>
          <div className="oscj-row four">
            {PARTS.map((p) => toggle(p, "log"))}
            <button className="oscj-w" aria-pressed={s.commit} disabled={!canCommit(s)} onClick={() => dispatch({ type: "commit" })}>Commit<small>{s.commit ? "on disk" : canCommit(s) ? "all of it counts" : "waits for the log"}</small></button>
          </div>
          <label className="oscj-check"><input type="checkbox" checked={s.wait} onChange={(e) => dispatch({ type: "wait", on: e.target.checked })} /> Wait for the copies before writing the mark</label>
        </>}
        <span className="label">{s.mode === "journal" ? "2. The real places, after the mark" : "Press the writes that reach the disk"}</span>
        <div className="oscj-row">{PARTS.map((p) => toggle(p, "place"))}</div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "crash" })}>Cut the power now</PgButton>
          <PgButton onClick={() => dispatch({ type: "sweep" })}>Try every possible crash</PgButton>
        </div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">After the reboot</span>
        {!s.crashed ? <p className="pg-empty">The power is still on.</p> : <>
          {s.mode === "journal" && <p className="pg-note">{disk.replayed ? "Recovery found the commit mark and copied the journal into place." : "Recovery found no commit mark, so it ignored the journal."}</p>}
          <dl className="oscj-disk">
            <div><dt>Inode says</dt><dd>{says(disk.inode, "the file is block 4", "the file is blocks 4 and 5")}</dd></div>
            <div><dt>Bitmap says</dt><dd>{says(disk.bitmap, "block 5 is free", "block 5 is used")}</dd></div>
            <div><dt>Reading it gives</dt><dd>{READS[v.reads]}</dd></div>
          </dl>
          <div className={"oscj-v" + (v.good ? "" : " bad")}>
            <p><b>{v.title}.</b> {v.why}</p>
            {s.next && <p>{v.next}</p>}
          </div>
          <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "next" })} disabled={s.next}>Let another file grow</PgButton></div>
        </>}
      </div>

      {(plain || wait || nowait) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            {plain && <>In place, <b>{plain.good} of {plain.total}</b> possible crashes left a correct disk. </>}
            {wait && <>With the journal, it was <b>{wait.good} of {wait.total}</b>. </>}
            {nowait && <>Without waiting before the mark, <b>{nowait.total - nowait.good} of {nowait.total}</b> crashes made recovery copy leftovers into place.</>}
          </p>
          <p className="pg-takeaway">
            {wait ? "One small write now decides. Before the mark, the append never happened. After it, recovery can always finish the job."
              : "No choice of order gives you all or nothing from three separate writes. Switch to the journal and try every crash again."}
          </p>
        </div>
      )}
      <p className="pg-note">The playground journals the data as well. Many file systems journal only the inode and the bitmap by default, and write the data first.</p>

      <PgSources links={[
        { title: "OSTEP, Crash Consistency", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/file-journaling.pdf" },
        { title: "OSTEP homework, fsck.py", href: "https://github.com/remzi-arpacidusseau/ostep-homework/tree/master/file-journaling" },
      ]} />
    </PgFrame>
  );
}
