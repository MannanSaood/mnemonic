"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BLOCKS, FIRST, PATH, canDo, fill, found, init, kindOf, step, usedData, type Guess, type Op, type Size } from "./model";

const CSS = `
.osfs-grid { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; }
.osfs-b { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 0; min-height: 44px; display: grid; align-content: center; justify-items: center; font-family: var(--f-code); font-size: .78rem; cursor: pointer; min-width: 0; }
.osfs-b small { font-size: .5rem; text-transform: uppercase; color: var(--ink-2); }
.osfs-b.free { border-style: dashed; color: var(--ink-2); }
.osfs-b.read { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.osfs-b.read small, .osfs-b.write small { color: inherit; }
.osfs-b.write { background: var(--good-bg); color: var(--good); border: 2px solid var(--good); }
.osfs-b.wrong { border: 2px solid var(--pain); background: var(--pain-bg); }
.osfs-b:disabled { cursor: default; }
.osfs-says { margin: 0; padding-left: 1.4em; display: grid; gap: 3px; font-size: .92rem; }
.osfs-t { border-collapse: collapse; width: 100%; font-size: .9rem; }
.osfs-t th, .osfs-t td { border-top: 1px solid var(--line); padding: 4px 6px; text-align: left; font-variant-numeric: tabular-nums; }
.osfs-t th { font-weight: 500; color: var(--ink-2); }
.osfs-bar { display: grid; grid-template-columns: 5em minmax(0, 1fr) 3.4em; gap: 8px; align-items: center; font-size: .88rem; }
.osfs-bar span { height: 12px; border: 1px solid var(--line); background: var(--surface); display: block; }
.osfs-bar i { display: block; height: 100%; background: var(--accent); }
.osfs-bar.full i { background: var(--pain); }
@media (max-width: 420px) { .osfs-grid { gap: 2px; } }
`;

const TAG = { super: "super", map: "bitmap", table: "inodes", data: "data" } as const;
const GUESSES: { value: Guess; label: string }[] = [{ value: "one", label: "1" }, { value: "three", label: "3" }, { value: "eight", label: "8" }];
const OPS: { op: Op; label: string }[] = [
  { op: "again", label: "Read it again" },
  { op: "sibling", label: "Read its neighbour" },
  { op: "otherDay", label: "Read another day" },
  { op: "create", label: "Create a file" },
  { op: "append", label: "Append to one big file" },
];
const pct = (x: number) => `${Math.round(x * 100)}%`;

export default function FileSystemPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const done = found(s), used = usedData(s), f = s.size ? fill(s.size) : null;
  const tone = (b: number) => {
    const k = kindOf(b), base = k === "data" && !used.includes(b) ? " free" : "";
    if (s.wrong === b) return base + " wrong";
    if (s.last) return base + (s.last.writes.includes(b) ? " write" : s.last.reads.includes(b) ? " read" : "");
    return base + (s.cache.includes(b) ? " read" : "");
  };
  const { create, append } = s.seen;
  return (
    <PgFrame title="Find one small file" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        You are the file system. A program wants to read <b>{PATH}</b>, which is 2 KB long. Nothing is in memory. <b>Press the block to read next.</b> Each block tells you where to go.
      </p>

      <PgPredict<Guess>
        question="The file fits in one block. How many blocks do you have to read to get it?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={done} answer="eight"
        explain="The root folder, two more folders and the file each need two: the inode that says where it is, and the block itself."
      />

      <div className="pg-card">
        <span className="label">The disk, {BLOCKS} blocks of 4 KB. Dashed blocks are free</span>
        <div className="osfs-grid">
          {Array.from({ length: BLOCKS }, (_, b) => (
            <button key={b} className={"osfs-b" + tone(b)} disabled={done} onClick={() => dispatch({ type: "press", block: b })}
              aria-label={`Block ${b}, ${kindOf(b) === "data" && !used.includes(b) ? "free" : TAG[kindOf(b)]}`}>
              {b}<small>{kindOf(b) === "data" && !used.includes(b) ? "free" : TAG[kindOf(b)]}</small>
            </button>
          ))}
        </div>
        <div aria-live="polite">
          <p className="pg-note">Start: the root folder is always inode 2, and inode 2 is in block 3.</p>
          <ol className="osfs-says">{FIRST.slice(0, s.at).map((t) => <li key={t.block}><b>Block {t.block}.</b> {t.says}</li>)}</ol>
          {s.wrong !== null && <p className="pg-note"><b>Not block {s.wrong}.</b> Nothing you have read so far points to it.</p>}
        </div>
      </div>

      {done && <>
        <div className="pg-card">
          <span className="label">Now do something else with this disk</span>
          <div className="pg-actions">{OPS.map(({ op, label }) => <PgButton key={op} disabled={!canDo(s, op)} onClick={() => dispatch({ type: "op", op })}>{label}</PgButton>)}</div>
          {s.last && (
            <div aria-live="polite">
              <p><b>{s.last.title}: {s.last.reads.length} read, {s.last.writes.length} written.</b> {s.last.why}</p>
              <p className="pg-note">{s.last.reads.length > 0 && `Read: ${s.last.reads.join(", ")}. `}{s.last.writes.length > 0 && `Written: ${s.last.writes.join(", ")}.`}</p>
            </div>
          )}
        </div>

        <div className="pg-card">
          <span className="label">Fill a real disk</span>
          <p className="pg-note">500 GiB with the default settings of ext4 has 131 million blocks and 32.8 million inodes. Store files of one size until something runs out.</p>
          <PgChoice label="Size of each file" value={s.size ? String(s.size) : ""} onChange={(v) => dispatch({ type: "size", size: Number(v) as Size })}
            options={[{ value: "2", label: "2 KB each" }, { value: "8", label: "8 KB each" }, { value: "64", label: "64 KB each" }]} />
          {f && (
            <div aria-live="polite">
              <div className={"osfs-bar" + (f.out === "inodes" ? " full" : "")}>Inodes<span><i style={{ width: pct(f.inodes) }} /></span>{pct(f.inodes)}</div>
              <div className={"osfs-bar" + (f.out === "space" ? " full" : "")}>Space<span><i style={{ width: pct(f.space) }} /></span>{pct(f.space)}</div>
              <p><b>Full after {(f.files / 1e6).toFixed(1)} million files.</b> {f.out === "inodes" ? "There is room for the bytes, and no inode for the next file. The error still says that no space is left." : "The space ran out first, as you would expect."}</p>
            </div>
          )}
        </div>

        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <table className="osfs-t">
            <thead><tr><th>For 2 KB</th><th>Read</th><th>Written</th></tr></thead>
            <tbody>
              <tr><td>First read</td><td>{FIRST.length}</td><td>0</td></tr>
              {OPS.map(({ op, label }) => s.seen[op] && <tr key={op}><td>{label}</td><td>{s.seen[op].reads}</td><td>{s.seen[op].writes}</td></tr>)}
            </tbody>
          </table>
          <p className="pg-takeaway">
            {create && append ? <>The same body cost <b>{create.writes} written blocks</b> as a new file and <b>{append.writes}</b> at the end of a big one. A file is more than its bytes: it is an inode, a name in a folder and a mark in two bitmaps.</>
              : <>You read <b>{FIRST.length} blocks</b> to get one{s.misses > 0 && <>, with {s.misses} wrong {s.misses === 1 ? "turn" : "turns"}</>}. Now create a file and append to the big one, and compare what is written.</>}
          </p>
        </div>
      </>}
      <p className="pg-note">The playground leaves out the journal, access times and the counters of free space. A real file system writes those too.</p>

      <PgSources links={[
        { title: "OSTEP, File System Implementation", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/file-implementation.pdf" },
        { title: "OSTEP homework, vsfs.py", href: "https://github.com/remzi-arpacidusseau/ostep-homework/tree/master/file-implementation" },
      ]} />
    </PgFrame>
  );
}
