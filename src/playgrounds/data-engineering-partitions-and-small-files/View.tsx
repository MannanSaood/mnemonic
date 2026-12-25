"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CUSTOMERS, QUERIES, averageMb, count, files, init, size, step, time, timing, type Every, type Key } from "./model";

export default function Partitions() {
  const { state: s, dispatch } = useModel(step, init);
  const n = files(s), year = timing(s, "year");
  return (
    <PgFrame title="One year of orders, in files" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Orders lie in one folder per day, and a new file is written every minute. A query adds up the whole year. What takes most of the time?"
        options={[{ value: "read", label: "Reading the data" }, { value: "open", label: "Finding and opening files" }, { value: "add", label: "Adding up the numbers" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="open"
        explain="A year of minutes is 525,600 files of about 1 MB. Each has to be found and opened before a single number is read." />

      <div className="pg-req">
        <div className="depf-row"><span>One folder for each</span>
          <PgChoice<Key> label="Partition by" value={s.key} options={[{ value: "none", label: "nothing, one folder" }, { value: "day", label: "day" }, { value: "hour", label: "hour" }, { value: "customer", label: "customer" }]} onChange={(value) => dispatch({ type: "key", value })} />
        </div>
        <div className="depf-row"><span>Write new files every</span>
          <PgChoice<Every> label="Write every" value={s.every} options={[{ value: "minute", label: "minute" }, { value: "hour", label: "hour" }, { value: "day", label: "day" }]} onChange={(value) => dispatch({ type: "every", value })} />
        </div>
        <div className="depf-row"><span>At night</span>
          <PgChoice label="Merge small files" value={s.compact ? "yes" : "no"} options={[{ value: "no", label: "do nothing" }, { value: "yes", label: "merge small files" }]} onChange={(v) => dispatch({ type: "compact", on: v === "yes" })} />
        </div>
        <label className="depf-row"><span>{count(CUSTOMERS[s.customers])} customers</span>
          <input type="range" min={0} max={CUSTOMERS.length - 1} value={s.customers} aria-valuetext={`${count(CUSTOMERS[s.customers])} customers`} onChange={(e) => dispatch({ type: "customers", value: Number(e.target.value) })} />
        </label>
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Run three queries</PgButton>}
      </div>

      <dl className="pg-stats depf-stats" aria-live="polite">
        <div className={n > 100_000 ? "bad" : ""}><dt>Files after a year</dt><dd>{count(n)}</dd></div>
        <div className={averageMb(s) < 32 ? "bad" : ""}><dt>Average file</dt><dd>{size(averageMb(s))}</dd></div>
      </dl>

      {s.ran && (
        <div className="depf-queries" aria-live="polite">
          <p className="depf-legend"><i className="open" /> finding and opening <i className="read" /> reading</p>
          {QUERIES.map((q) => {
            const t = timing(s, q.id), share = (t.open / t.total) * 100;
            return (
              <div key={q.id} className="depf-q">
                <b>{q.label}</b><span>{time(t.total)}</span>
                <div className="depf-bar" role="img" aria-label={`${Math.round(share)}% of the time goes into opening files`}><i className="open" style={{ width: `${share}%` }} /><i className="read" style={{ width: `${100 - share}%` }} /></div>
                <small>opens {count(t.opened)} {t.opened === 1 ? "file" : "files"}, reads {size(t.mb)}</small>
              </div>
            );
          })}
        </div>
      )}

      {s.ran && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your layout</span>
          <p>The same year of data lies in {count(n)} files. Its total takes {time(year.total)}, and {Math.round((year.open / year.total) * 100)}% of that is opening files.{s.worst > s.best * 1.5 && ` You have seen it take between ${time(s.best)} and ${time(s.worst)}.`}</p>
          <p className="pg-takeaway">Choose folders by what people filter on, with enough data in each to fill large files. If you must write often, merge the files later.</p>
        </div>
      )}
      <PgSources links={[{ title: "Spark's tuning guide", href: "https://spark.apache.org/docs/latest/sql-performance-tuning.html" }]} />
      <p className="pg-note">A small simulation: 2 GB of orders a day, 20 workers, 20 ms to find and open a file, 100 MB a second for each worker. The numbers are ours, the relation is what counts.</p>
    </PgFrame>
  );
}

const CSS = `
.depf-row { display: grid; grid-template-columns: 11em minmax(0, 1fr); gap: 6px 10px; align-items: center; font-size: .9rem; }
.depf-row .pg-choice { justify-self: start; }
.depf-row input { width: 100%; accent-color: var(--accent); }
.pg-req > .pg-btn.primary { justify-self: start; }
.pg-stats.depf-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.depf-queries { display: grid; gap: 10px; }
.depf-q { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; }
.depf-q > span { font-family: var(--f-code); font-weight: 600; }
.depf-q small { grid-column: 1 / -1; color: var(--ink-2); }
.depf-bar { grid-column: 1 / -1; display: flex; height: 14px; border: 1px solid var(--line); }
.depf-bar i { transition: width .3s; }
.depf-bar .open, .depf-legend .open { background: var(--pain); }
.depf-bar .read, .depf-legend .read { background: var(--accent); }
.depf-legend { margin: 0; font-size: .82rem; color: var(--ink-2); }
.depf-legend i { display: inline-block; width: 10px; height: 10px; margin: 0 4px 0 8px; }
@media (max-width: 640px) { .depf-row { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .depf-bar i { transition: none; } }
`;
