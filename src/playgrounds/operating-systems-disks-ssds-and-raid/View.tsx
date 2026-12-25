"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  DISKS, ROWS, SLOTS, compared, init, layout, parityDisk, readable, recover, saved, step,
  type Device, type Guess, type Pattern, type State,
} from "./model";

const CSS = `
.osdr-arm { width: 100%; height: auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.osdr-flash { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.osdr-block { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; border: 1px solid var(--line); padding: 3px; background: var(--surface); }
.osdr-block.open { border-color: var(--accent); }
.osdr-block i { height: 11px; border: 1px dashed var(--line); transition: background-color .25s; }
.osdr-block i.live { background: var(--accent); border: 1px solid var(--accent); }
.osdr-block i.stale { background: var(--pain-bg); border: 1px solid var(--pain); }
.osdr-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .82rem; color: var(--ink-2); margin: 0; }
.osdr-key i { display: inline-block; width: 11px; height: 11px; margin-right: 5px; border: 1px dashed var(--line); }
.osdr-key i.live { background: var(--accent); border: 1px solid var(--accent); }
.osdr-key i.stale { background: var(--pain-bg); border: 1px solid var(--pain); }
.osdr-disks { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.osdr-disk { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 4px; display: grid; gap: 4px; font: inherit; cursor: pointer; }
.osdr-disk b { font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; }
.osdr-disk span { font-family: var(--f-code); font-size: .78rem; border: 1px solid var(--line); padding: 5px 0; text-align: center; background: var(--bg); }
.osdr-disk span.parity { border-color: var(--accent); color: var(--accent); }
.osdr-disk.dead { border: 1px dashed var(--pain); cursor: default; }
.osdr-disk.dead span { border-style: dashed; }
.osdr-disk.dead b { color: var(--pain); }
.osdr-disk small { font-size: .74rem; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .osdr-block i { transition: none; } }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "hdd", label: "Only the hard disk" },
  { value: "ssd", label: "Only the SSD" },
  { value: "both", label: "Both of them" },
];
const PATTERNS: { value: Pattern; label: string }[] = [
  { value: "scattered", label: "Each in its own slot" },
  { value: "run", label: "One long run" },
];
const X = (slot: number) => 10 + (slot * 280) / (SLOTS - 1);

/** The slots from left to right, and the arm's way through the last batch from top to bottom. */
function Arm({ d }: { d: Device }) {
  const path = d.hdd.path;
  return (
    <svg className="osdr-arm" viewBox="0 0 300 92" role="img" aria-label={path.length ? `The arm visited slots ${path.join(", ")}` : "The arm has not moved yet"}>
      <line x1={10} x2={290} y1={12} y2={12} stroke="var(--line)" />
      {Array.from({ length: SLOTS }, (_, i) => <line key={i} x1={X(i)} x2={X(i)} y1={8} y2={16} stroke="var(--line)" />)}
      {path.length > 0 && <polyline fill="none" stroke="var(--accent)" strokeWidth={1.5} points={path.map((s, i) => `${X(s)},${22 + i * 9}`).join(" ")} />}
      {path.map((s, i) => <circle key={i} cx={X(s)} cy={22 + i * 9} r={2.6} fill="var(--accent)" />)}
    </svg>
  );
}

function Compare({ s }: { s: State }) {
  const a = s.best.scattered, b = s.best.run;
  if (!a && !b) return null;
  const row = (label: string, d: Device | undefined) => d && (
    <p><b>{label}</b>, {saved(d)} receipts: the hard disk needed <b>{Math.round(d.hdd.ms)} ms</b>. The SSD copied <b>{d.ssd.copied}</b> pages that nobody had written to, and erased {d.ssd.erased} blocks.</p>
  );
  return <div className="pg-result" aria-live="polite"><span className="label">Your numbers</span>{row("Scattered", a)}{row("One run", b)}</div>;
}

export default function DisksPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { device: d, raid: r } = s;
  const cells = layout(r.file);
  const ok = readable(r);
  const sample = r.dead.length === 1 && cells ? recover(r, 0, r.dead[0]) : null;
  const others = r.dead.length === 1 && cells ? cells[0].filter((_, i) => i !== r.dead[0]) : [];
  return (
    <PgFrame title="Where the time goes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Every receipt you save goes to a hard disk and to an SSD. <b>Save 80 in scattered slots, then 80 as one run, and compare what each device had to do.</b>
      </p>
      <PgPredict<Guess>
        question="You save 80 receipts in scattered slots, and then 80 as one long run. Which device has less work with the run?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={compared(s)} answer="both"
        explain="The hard disk moved less. The SSD has nothing to move, but in a run whole blocks go out of date together, so it can erase them without copying anything first."
      />
      <PgChoice<Pattern> label="Where the receipts go" value={s.pattern} onChange={(pattern) => dispatch({ type: "pattern", pattern })} options={PATTERNS} />
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "save", times: 1 })}>Save 8 receipts</PgButton>
        <PgButton onClick={() => dispatch({ type: "save", times: 10 })}>Save 80</PgButton>
      </div>
      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>Hard disk</h4><span className="label">{Math.round(d.hdd.ms)} ms</span></header>
          <Arm d={d} />
          <p className="pg-note">{d.hdd.path.length ? `The arm's way through the last 8. It has moved ${d.hdd.moves} times in all.` : "The line at the top is the disk, from the outer edge to the inner one."}</p>
        </div>
        <div className="pg-side">
          <header><h4>SSD</h4><span className="label">{d.ssd.copied} copied</span></header>
          <div className="osdr-flash" role="img" aria-label={`8 blocks of 8 pages. ${d.ssd.written} pages written, ${d.ssd.copied} copied, ${d.ssd.erased} blocks erased.`}>
            {d.ssd.blocks.map((b, i) => (
              <div key={i} className={"osdr-block" + (i === d.ssd.open ? " open" : "")}>{b.map((p, j) => <i key={j} className={p ? (p.live ? "live" : "stale") : ""} />)}</div>
            ))}
          </div>
          <p className="osdr-key"><span><i className="live" />in use</span><span><i className="stale" />out of date</span><span><i />empty</span></p>
          <p className="pg-note">New data needs an empty page. Only a whole block can be erased, after its pages in use were copied out.</p>
        </div>
      </div>
      <Compare s={s} />

      <span className="label">Part 2: lose a disk, lose a file</span>
      <p className="pg-note">
        receipts.log lies on four disks in RAID 5. Each row has three blocks of the file and one parity block (outlined). <b>Press a disk to kill it. Then try the script that deletes the wrong file.</b>
      </p>
      <div className="osdr-disks">
        {Array.from({ length: DISKS }, (_, disk) => {
          const dead = r.dead.includes(disk);
          return (
            <button key={disk} className={"osdr-disk" + (dead ? " dead" : "")} disabled={dead} onClick={() => dispatch({ type: "kill", disk })}>
              <b>Disk {disk + 1}</b>
              {Array.from({ length: ROWS }, (_, row) => {
                const v = dead ? recover(r, row, disk) : cells?.[row][disk];
                return <span key={row} className={parityDisk(row) === disk && cells ? "parity" : ""}>{cells ? (v === null || v === undefined ? "lost" : dead ? `(${v})` : v) : "free"}</span>;
              })}
              <small>{dead ? "dead" : "press to kill"}</small>
            </button>
          );
        })}
      </div>
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "delete" })} disabled={r.file === "deleted"}>Run the wrong script</PgButton>
        <PgButton onClick={() => dispatch({ type: "rebuild" })}>Rebuild from the disks</PgButton>
        <PgButton onClick={() => dispatch({ type: "restore" })}>Restore last night&apos;s backup</PgButton>
      </div>
      <div className={"pg-entry" + (ok ? "" : " fail")} aria-live="polite">
        <p><b>{ok ? "The file can be read." : "The file is gone."}</b> {r.note}{sample !== null && ` In row 1: ${others.join(" xor ")} = ${sample}.`}</p>
      </div>

      {(r.survived > 0 || r.deletes > 0 || compared(s)) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            {compared(s) && <>One long run took the hard disk {Math.round(s.best.run!.hdd.ms)} ms instead of {Math.round(s.best.scattered!.hdd.ms)} ms, and saved the SSD {Math.max(0, s.best.scattered!.ssd.copied - s.best.run!.ssd.copied)} page copies. </>}
            {r.survived > 0 && <>The array carried on after a dead disk <b>{r.survived}</b> time{r.survived > 1 ? "s" : ""}. </>}
            {r.lost > 0 && <>It lost the file when a second disk died before the rebuild. </>}
            {r.deletes > 0 && <>It undid <b>0 of {r.deletes}</b> deletes{r.restored > 0 ? ". The backup did" : ""}.</>}
          </p>
          <p className="pg-takeaway">Write in long runs, for the arm of one device and the erase blocks of the other. Use RAID to keep running through a dead disk, and a backup to go back in time.</p>
        </div>
      )}
      <p className="pg-note">The numbers come from a small model. This SSD has very little spare space, so it copies more than a real one usually does. Real disks also sort requests that wait together.</p>
      <PgSources links={[
        { title: "Ben Dicken, IO devices and latency", href: "https://planetscale.com/blog/io-devices-and-latency" },
        { title: "SSDPlayer", href: "https://gala.cswp.cs.technion.ac.il/ssdplayerexperiencemsst17" },
        { title: "OSTEP, RAID", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/file-raid.pdf" },
      ]} />
    </PgFrame>
  );
}
