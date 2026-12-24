"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BROKEN_DAYS, COPY_HOURS, FIXED_DAYS, GB_PER_HOUR, GOAL, LOG_REPLAY, TRASH_DAYS,
  actual, init, step,
  type Backups, type Drill, type Mistake, type Run, type Setup,
} from "./model";

const FROM = -31 * 24, SPAN = 52 * 24; // the timeline runs from 31 days before to 21 days after
const x = (h: number) => `${((h - FROM) / SPAN) * 100}%`;
const MISTAKES: { value: Mistake; label: string; text: string }[] = [
  { value: "overwrite", label: "Bad update", text: "a migration set 40,000 order totals to zero" },
  { value: "delete", label: "Wrong delete", text: "a clean-up job deleted 40,000 paid orders" },
  { value: "disk", label: "Dead disk", text: "the primary's disk died" },
];
const NOTICED = [{ v: 6, label: "6 hours" }, { v: 72, label: "3 days" }, { v: 480, label: "20 days" }];
const say = (h: number) => (h < 1 ? `${Math.round(h * 60)} minutes` : h >= 48 ? `${Math.round((h / 24) * 10) / 10} days` : `${Math.round(h * 10) / 10} ${h === 1 ? "hour" : "hours"}`);
const describe = (s: Setup) => [s.replica && "replica", s.trash && "trash", s.backups !== "none" && `${s.backups === "log" ? "nightly + change log" : "nightly"}, ${s.keepDays} days${s.drill === "weekly" ? ", drilled" : ""}`].filter(Boolean).join(", ") || "nothing at all";

function why(r: Run): string {
  const { result: q, setup: s, event: e } = r;
  const empty = s.drill === "never" && q.kept.some((b) => b.state === "empty");
  switch (q.source) {
    case "replica": return "This is what a replica is for. The disk died and a healthy copy took over. Now try a bad update.";
    case "trash": return "The rows were only marked as deleted, so undoing it was one statement. The trash is the quickest layer, and it helps with deletes only.";
    case "nothing":
      if (s.backups === "none") return s.replica ? "The replica did its job and copied the change within seconds. Now you have the mistake twice. A replica protects you from broken machines. It cannot tell a wrong change from a right one." : "Nothing holds an older version of the data.";
      if (empty) return `Every backup you kept is empty. The job broke in an upgrade ${BROKEN_DAYS} days ago and nobody had tried to restore one. You learned it on the worst possible day.`;
      return `You kept ${s.keepDays} days of backups and noticed after ${say(e.noticed)}. Every copy from before the mistake had already been thrown away. Keep backups for longer than it takes you to notice.`;
    case "backup":
      if (empty) return `The recent backups are empty, so you had to go back ${say(q.lost!)}. A weekly restore would have shown the broken job within days.`;
      return `You are back to 02:00 that morning, and changes made to those orders after that are gone. A nightly backup can lose up to a day. ${q.restore! > GOAL.back ? "Loading that much data also took longer than you promised. " : ""}Archive the changes in between and you can stop just before the mistake.`;
    case "log":
      if (empty) return "The change log saved you, starting from the last backup that was not empty. Replaying ten days of changes is slow, and you were lucky to have kept one that old.";
      if (q.restore! > GOAL.back) return `Nothing was lost, but loading the data took ${say(q.restore!)}. No setting here makes a big database load faster. You only find out how long it takes by measuring it, before you promise a time.`;
      return "You restored last night's copy next to the live database, replayed the changes up to a moment before the mistake, and copied the good rows back. This works because the copies were older than the mistake, still kept, and known to load.";
  }
}

function Timeline({ run }: { run: Run }) {
  const q = run.result, e = actual(run.event);
  const count = (s: string) => q.kept.filter((b) => b.state === s).length;
  return (
    <div className="dig-time">
      <span className="dig-line" role="img" aria-label={`Backups still kept when you noticed: ${count("good")} good, ${count("empty")} empty, ${count("damaged")} that already contain the mistake.`}>
        <i className="kept" style={{ left: x(Math.max(FROM, e.noticed - run.setup.keepDays * 24)), right: `calc(100% - ${x(e.noticed)})`, display: run.setup.backups === "none" ? "none" : undefined }} />
        {q.kept.filter((b) => b.at >= FROM).map((b) => <b key={b.at} className={b.state + (b.at === q.from ? " used" : "")} style={{ left: x(b.at) }} />)}
        <em className="oops" style={{ left: x(0) }} /><em className="seen" style={{ left: x(e.noticed) }} />
      </span>
      <span className="dig-axis" aria-hidden="true">{[-28, -14, 0, 14].map((d) => <span key={d} style={{ left: x(d * 24) }}>{d === 0 ? "mistake" : `${d > 0 ? "+" : ""}${d} d`}</span>)}</span>
      <span className="dig-legend">
        <span><b className="good" />Good backup</span><span><b className="empty" />Empty</span><span><b className="damaged" />Contains the mistake</span><span><b className="good used" />Restored from</span><span><i className="kept" />Still kept</span><span><i className="seen" />Noticed</span>
      </span>
    </div>
  );
}

export default function DataIntegrityPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { setup: s, event: e } = st;
  const run = st.runs[0];
  const stale = run && (JSON.stringify(run.setup) !== JSON.stringify(s) || JSON.stringify(run.event) !== JSON.stringify(e));
  const mistake = MISTAKES.find((m) => m.value === (run ?? st).event.mistake)!;
  return (
    <PgFrame title="Get the orders back" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="At 14:00 a migration sets 40,000 order totals to zero. You have a live replica in another region and notice at 20:00. What can you get back from it?"
        options={[{ value: "all", label: "Everything" }, { value: "some", label: "All but 6 hours" }, { value: "none", label: "Nothing" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.runs.length > 0} answer="none"
        explain="Nothing. The replica received the update seconds after the primary, exactly as it should. To go back you need a copy that is older than the mistake."
      />

      <div className="pg-card">
        <span className="label">What goes wrong</span>
        <div className="dig-ctl">
          <span className="pg-place">Mistake at 14:00</span>
          <PgChoice<Mistake> label="What goes wrong" value={e.mistake} onChange={(m) => dispatch({ type: "event", set: { mistake: m } })} options={MISTAKES} />
          <span className="pg-place">Noticed after</span>
          {e.mistake === "disk" ? <span className="pg-note">Seconds. Everything stops.</span> :
            <PgChoice<string> label="Noticed after" value={String(e.noticed)} onChange={(v) => dispatch({ type: "event", set: { noticed: Number(v) } })} options={NOTICED.map((n) => ({ value: String(n.v), label: n.label }))} />}
          <span className="pg-place">Database size</span>
          <PgChoice<string> label="Database size" value={String(e.sizeGb)} onChange={(v) => dispatch({ type: "event", set: { sizeGb: Number(v) } })} options={[{ value: "600", label: "600 GB" }, { value: "2400", label: "2.4 TB" }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">What you had in place</span>
        <div className="dig-ctl">
          <span className="pg-place">Replica</span>
          <PgChoice<string> label="Replica" value={s.replica ? "yes" : "no"} onChange={(v) => dispatch({ type: "setup", set: { replica: v === "yes" } })} options={[{ value: "yes", label: "Live copy" }, { value: "no", label: "None" }]} />
          <span className="pg-place">Trash</span>
          <PgChoice<string> label="Trash" value={s.trash ? "yes" : "no"} onChange={(v) => dispatch({ type: "setup", set: { trash: v === "yes" } })} options={[{ value: "no", label: "None" }, { value: "yes", label: `Deleted rows kept ${TRASH_DAYS} days` }]} />
          <span className="pg-place">Backups</span>
          <PgChoice<Backups> label="Backups" value={s.backups} onChange={(b) => dispatch({ type: "setup", set: { backups: b } })} options={[{ value: "none", label: "None" }, { value: "nightly", label: "Nightly" }, { value: "log", label: "Nightly + change log" }]} />
          {s.backups !== "none" && <>
            <span className="pg-place">Kept for</span>
            <PgChoice<string> label="Backups kept for" value={String(s.keepDays)} onChange={(v) => dispatch({ type: "setup", set: { keepDays: Number(v) } })} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }]} />
            <span className="pg-place">Restore tried</span>
            <PgChoice<Drill> label="Restore tried" value={s.drill} onChange={(d) => dispatch({ type: "setup", set: { drill: d } })} options={[{ value: "never", label: "Never" }, { value: "weekly", label: "Every week" }]} />
          </>}
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Make the mistake</PgButton></div>
        <p className="pg-note">Your promise to customers: lose at most {say(GOAL.lose)} of changes, and be back within {say(GOAL.back)} of noticing.</p>
      </div>

      {run && (
        <>
          <div className="pg-card">
            <span className="label">Attempt {run.id} · {describe(run.setup)}{stale ? " · changed, run it again" : ""}</span>
            <Timeline run={run} />
            <dl className="pg-stats dig-stats">
              <div className={run.result.lost === null || run.result.lost > GOAL.lose ? "bad" : ""}><dt>Changes lost</dt><dd>{run.result.lost === null ? (run.event.mistake === "disk" ? "everything" : "all 40,000 rows") : run.result.lost === 0 ? "none" : say(run.result.lost)}</dd></div>
              <div className={run.result.restore === null || run.result.restore > GOAL.back ? "bad" : ""}><dt>Time to restore</dt><dd>{run.result.restore === null ? "never" : say(run.result.restore)}</dd></div>
              <div><dt>Data wrong for</dt><dd>{run.result.back === null ? "ever" : say(run.result.back)}</dd></div>
              <div className={run.result.meets ? "" : "bad"}><dt>Promise</dt><dd>{run.result.meets ? "kept" : "broken"}</dd></div>
            </dl>
          </div>

          {st.runs.length > 1 && (
            <div className="pg-card">
              <span className="label">Your attempts</span>
              <ul className="dig-runs">
                {st.runs.map((r) => (
                  <li key={r.id}><span>{r.id}. {MISTAKES.find((m) => m.value === r.event.mistake)!.label}{r.event.mistake === "disk" ? "" : ` seen after ${say(r.event.noticed)}`}: {describe(r.setup)}</span>
                    <b className={r.result.meets ? "ok" : ""}>{r.result.lost === null ? "nothing back" : `lost ${r.result.lost === 0 ? "none" : say(r.result.lost)}, ${say(r.result.restore!)}`}</b></li>
                ))}
              </ul>
            </div>
          )}

          <div className="pg-result" aria-live="polite">
            <span className="label">What you got back</span>
            <p>At 14:00 {mistake.text}. {run.result.lost === null
              ? `With ${describe(run.setup)}, you could restore nothing.`
              : `With ${describe(run.setup)}, you lost ${run.result.lost === 0 ? "no changes" : `${say(run.result.lost)} of changes`} and needed ${say(run.result.restore!)} to restore.`}</p>
            <p className="pg-takeaway">{why(run)}</p>
          </div>
        </>
      )}
      <p className="pg-note">Our assumptions: backups run at 02:00 and load at {GB_PER_HOUR} GB an hour, plus {say(COPY_HOURS)} to copy the good rows back and check them. One hour replays {LOG_REPLAY} hours of changes. An upgrade broke the backup job {BROKEN_DAYS} days ago, and a weekly restore finds that after {BROKEN_DAYS - FIXED_DAYS} days.</p>
      <PgSources links={[
        { title: "the SRE book's chapter on data integrity", href: "https://sre.google/sre-book/data-integrity/" },
        { title: "GitLab's 2017 database postmortem", href: "https://about.gitlab.com/blog/2017/02/10/postmortem-of-database-outage-of-january-31/" },
        { title: "the PostgreSQL manual on point-in-time recovery", href: "https://www.postgresql.org/docs/current/continuous-archiving.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dig-ctl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.dig-ctl .pg-choice { justify-self: start; }
.dig-time { display: grid; gap: 4px; }
.dig-line { position: relative; display: block; height: 46px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.dig-line .kept { position: absolute; top: 0; bottom: 0; background: var(--surface-2); }
.dig-line b { position: absolute; top: 14px; width: 6px; height: 18px; margin-left: -3px; }
.dig-time b.good { background: var(--good); }
.dig-time b.empty { background: var(--surface); border: 1px dashed var(--ink-2); }
.dig-time b.damaged { background: var(--pain); }
.dig-time b.used { outline: 2px solid var(--ink); outline-offset: 1px; z-index: 1; }
.dig-line em { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; }
.dig-line .oops { background: var(--pain); } .dig-line .seen { background: var(--ink); }
.dig-axis { position: relative; height: 14px; }
.dig-axis span { position: absolute; transform: translateX(-50%); white-space: nowrap; font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); }
.dig-legend { display: flex; flex-wrap: wrap; gap: 3px 12px; font-size: .8rem; color: var(--ink-2); }
.dig-legend b, .dig-legend i { display: inline-block; width: 7px; height: 12px; margin-right: 6px; vertical-align: -2px; }
.dig-legend .kept { width: 12px; background: var(--surface-2); border: 1px solid var(--line); } .dig-legend .seen { width: 2px; background: var(--ink); }
.dig-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: .86rem; }
.dig-runs li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; }
.dig-runs b { color: var(--pain); } .dig-runs b.ok { color: var(--good); }
@media (max-width: 560px) { .dig-ctl { grid-template-columns: 1fr; } .dig-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;
