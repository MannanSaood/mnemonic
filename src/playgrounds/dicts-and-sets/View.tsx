"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  DUMMY, EMPTY, JOBS, distinctJobs, hashOf, heldFor, jobName, liveEntries, reprKey, sawStaleLookup, stale, step, init, takeaway,
  type Design, type Probe, type State, type World,
} from "./model";

const CSS = `
.dsk-idx { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); }
.dsk-cell { background: var(--surface); padding: 3px 2px 4px; display: grid; justify-items: center; gap: 1px; position: relative; min-width: 0; }
.dsk-cell .s { font-family: var(--f-code); font-size: .56rem; color: var(--ink-2); }
.dsk-cell .v { font-family: var(--f-code); font-size: .9rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.dsk-cell.empty .v { color: var(--ink-2); font-weight: 400; }
.dsk-cell.dummy .v { color: var(--ink-2); }
.dsk-cell.probed { background: var(--hl); box-shadow: inset 0 0 0 2px var(--accent); }
.dsk-cell.miss { box-shadow: inset 0 0 0 2px var(--pain); background: var(--pain-bg); }
.dsk-cell.hit { box-shadow: inset 0 0 0 2px var(--good); background: var(--good-bg); }
.dsk-cell .o { position: absolute; top: 1px; right: 2px; font-family: var(--f-code); font-size: .55rem; color: var(--accent); font-weight: 700; }
.dsk-anim .dsk-cell.probed, .dsk-anim .dsk-cell.miss, .dsk-anim .dsk-cell.hit { animation: dsk-in .3s var(--ease) both; }
@keyframes dsk-in { from { background: var(--surface); box-shadow: none; } }
.dsk-ents { display: grid; border: 1px solid var(--line); }
.dsk-row { display: grid; grid-template-columns: 2.2em 3.4em minmax(0, 1fr); gap: 6px; align-items: baseline; text-align: left; background: var(--surface); border: 0; border-bottom: 1px solid var(--line); padding: 4px 6px; font: inherit; color: var(--ink); cursor: pointer; }
.dsk-row:last-child { border-bottom: 0; }
.dsk-row:hover { background: var(--hl); }
.dsk-row[aria-pressed="true"] { box-shadow: inset 3px 0 0 var(--accent); background: var(--hl); }
.dsk-row.gone { color: var(--ink-2); cursor: default; }
.dsk-row.gone:hover { background: var(--surface); }
.dsk-row.stale { background: var(--pain-bg); }
.dsk-row.found { box-shadow: inset 0 0 0 2px var(--good); }
.dsk-row code, .dsk-row span { font-family: var(--f-code); font-size: .76rem; overflow-wrap: anywhere; }
.dsk-row .n { color: var(--ink-2); }
.dsk-row .bad { color: var(--pain); font-weight: 700; }
.dsk-head { font-family: var(--f-code); font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); display: grid; grid-template-columns: 2.2em 3.4em minmax(0, 1fr); gap: 6px; padding: 3px 6px; border-bottom: 1px solid var(--line); background: var(--surface-2); }
.dsk-order { font-family: var(--f-code); font-size: .76rem; margin: 0; overflow-wrap: anywhere; }
.dsk-code { font-family: var(--f-code); font-size: .82rem; margin: 0; white-space: pre-wrap; padding: 4px 8px; background: var(--surface); border: 1px solid var(--line); overflow-wrap: anywhere; }
.dsk-steps { margin: 0; padding-left: 1.4em; display: grid; gap: 2px; font-size: .9rem; }
.dsk-steps li.miss { color: var(--pain); }
.dsk-steps li.hit { color: var(--good); }
.dsk-out { margin: 0; font-weight: 600; }
.dsk-out.bad { color: var(--pain); }
.dsk-out.good { color: var(--good); }
.dsk-jobs { display: flex; flex-wrap: wrap; gap: 6px; }
.dsk-next { margin: 0; font-size: .92rem; border-left: 3px solid var(--accent); padding-left: 8px; }
@media (prefers-reduced-motion: reduce) { .dsk-anim .dsk-cell { animation: none !important; } }
`;

function verdictText(p: Probe, w: World, h: number): string {
  const e = p.ix >= 0 ? w.dict.entries[p.ix] : null;
  switch (p.verdict) {
    case "empty": return `slot ${p.slot} is EMPTY: stop, the key is not here.`;
    case "dummy": return `slot ${p.slot} is DUMMY (a deleted key): keep probing.`;
    case "same": return `slot ${p.slot} → entry ${p.ix} is this very object: found.`;
    case "hash": return `slot ${p.slot} → entry ${p.ix} stores hash ${e?.hash}, not ${h}: skip without calling ==.`;
    case "neq": return `slot ${p.slot} → entry ${p.ix} stores hash ${h} too, so Python calls ==. It returns False: keep probing.`;
    case "eq": return `slot ${p.slot} → entry ${p.ix} has hash ${h} and == is True: found.`;
    case "take": return `slot ${p.slot} is free: use it.`;
  }
}

function IndexTable({ w, reduced }: { w: World; reduced: boolean }) {
  const t = w.trace;
  const showProbes = t && !t.resized ? t.probes : [];
  const order = new Map<number, number>();
  showProbes.forEach((p, i) => { if (!order.has(p.slot)) order.set(p.slot, i + 1); });
  const last = showProbes[showProbes.length - 1];
  const label = `Index table, ${w.dict.size} slots: ` + w.dict.indices.map((ix, s) => `slot ${s} ${ix === EMPTY ? "empty" : ix === DUMMY ? "dummy" : `entry ${ix}`}`).join(", ") + ".";
  return (
    <div className={"dsk-idx" + (reduced ? "" : " dsk-anim")} role="img" aria-label={label} key={t ? JSON.stringify(t.probes) + w.dict.size : "none"}>
      {w.dict.indices.map((ix, s) => {
        const o = order.get(s);
        let cls = ix === EMPTY ? " empty" : ix === DUMMY ? " dummy" : "";
        const placed = t?.op === "arrive" && t.slot === s;
        if (placed) cls += " hit";
        else if (o && last && last.slot === s) cls += last.verdict === "same" || last.verdict === "eq" ? " hit" : last.verdict === "empty" ? " miss" : " probed";
        else if (o) cls += " probed";
        return (
          <div key={s} className={"dsk-cell" + cls} style={!reduced && o ? { animationDelay: `${(o - 1) * 140}ms` } : undefined}>
            <span className="s">{s}</span>
            <span className="v">{ix === EMPTY ? "–" : ix === DUMMY ? "×" : ix}</span>
            {o && <span className="o">{o}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Entries({ w, selected, onSelect }: { w: World; selected: number | null; onSelect: (job: number) => void }) {
  const st = new Set(stale(w));
  const found = w.trace && w.trace.op !== "retry" ? w.trace.found : null;
  const heldIx = selected !== null ? heldFor(w, selected)?.ix ?? null : null;
  return (
    <div className="dsk-ents">
      <div className="dsk-head" aria-hidden="true"><span>#</span><span>hash</span><span>key → value</span></div>
      {w.dict.entries.length === 0 && <p className="pg-empty" style={{ padding: "6px" }}>No entries yet. Send a message.</p>}
      {w.dict.entries.map((e, ix) => {
        if (e.obj === null) return <div key={ix} className="dsk-row gone"><span className="n">{ix}</span><span>–</span><span>deleted (space reused at the next resize)</span></div>;
        const o = w.objs[e.obj];
        const now = hashOf(w.design, o);
        const isStale = st.has(ix);
        return (
          <button key={ix} className={"dsk-row" + (isStale ? " stale" : "") + (found === ix ? " found" : "")} aria-pressed={heldIx === ix} onClick={() => onSelect(o.job)}
            aria-label={`Entry ${ix}: ${reprKey(w.design, o)}, stored hash ${e.hash}${isStale ? `, but the key now hashes to ${now}` : ""}. Select ${jobName(o.job)}.`}>
            <span className="n">{ix}</span>
            <span>{e.hash}{isStale && <><br /><span className="bad">now {now}</span></>}</span>
            <code>{reprKey(w.design, o)} → {w.design === "unsafe" ? `msg ${e.msg}` : `JobState(attempts=${o.attempts})`}</code>
          </button>
        );
      })}
    </div>
  );
}

function TraceView({ w }: { w: World }) {
  const t = w.trace;
  if (!t) return <p className="pg-empty">Every action shows its lookup here, slot by slot.</p>;
  const mask = w.dict.size - 1;
  return (
    <>
      <pre className="dsk-code">{t.code}</pre>
      {t.stale && <p className="pg-note">Entry {t.found} was filed under hash {t.stale.stored}. The object now hashes to {t.stale.now}, which starts at slot {t.stale.now & mask} instead of {t.stale.stored & mask}.</p>}
      {t.probes.length > 0 && !t.resized && (
        <>
          <p className="pg-note">hash = {t.hash}; first slot = {t.hash} &amp; {mask} = {t.hash & mask}; then perturb &gt;&gt;= 5 and slot = (5·slot + perturb + 1) &amp; {mask}.</p>
          <ol className="dsk-steps">
            {t.probes.map((p, i) => (
              <li key={i} className={p.verdict === "empty" ? "miss" : p.verdict === "same" || p.verdict === "eq" ? "hit" : ""}>{verdictText(p, w, t.hash)}</li>
            ))}
          </ol>
        </>
      )}
      <p className={"dsk-out " + (t.ok ? "good" : "bad")}>{t.text}</p>
    </>
  );
}

function nextHint(s: State): string {
  const u = s.worlds.unsafe;
  if (u.dict.entries.length < 5) return "Send messages (or press All six) and watch each key's hash pick a slot in the index table.";
  if (u.dict.size === 8) return "The 8-slot table holds at most 5 entries. Send the sixth message and watch it resize.";
  if (u.stats.retries === 0) return "acme·invoice failed and will be retried. Select it in the entries and press Retry.";
  if (u.stats.misses === 0) return "Make your prediction, then press in pending for the job you retried.";
  if (u.stats.duplicates === 0) return "A new message for the retried job arrives. Send it: does dedupe still work?";
  if (u.stats.keyErrors === 0) return "The job finishes. Press Done to delete it from pending.";
  return "Switch to the frozen key and compare, or press Reset and break it another way.";
}

const LABEL: Record<Design, string> = { unsafe: "As written: unsafe_hash=True", frozen: "Fixed: frozen JobKey" };

export default function DictsAndSets() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const w = s.worlds[s.view];
  const other = s.worlds[s.view === "unsafe" ? "frozen" : "unsafe"];
  const sel = s.selected;
  const held = sel !== null ? heldFor(w, sel) : null;
  const end = takeaway(s);
  const order = liveEntries(w.dict).map(({ e }) => reprKey(w.design, w.objs[e.obj!]).replace(/^(Job|JobKey)/, ""));

  const stats = (x: World) => (
    <dl className="pg-stats">
      <div><dt>len(pending)</dt><dd>{liveEntries(x.dict).length}</dd></div>
      <div><dt>Distinct jobs</dt><dd>{distinctJobs(x)}</dd></div>
      <div className={x.stats.duplicates ? "bad" : ""}><dt>Ran twice</dt><dd>{x.stats.duplicates}</dd></div>
      <div className={x.stats.misses ? "bad" : ""}><dt>in → False</dt><dd>{x.stats.misses}</dd></div>
      <div className={x.stats.keyErrors ? "bad" : ""}><dt>KeyError</dt><dd>{x.stats.keyErrors}</dd></div>
      <div className={stale(x).length ? "bad" : ""}><dt>Unfindable keys</dt><dd>{stale(x).length}</dd></div>
      <div><dt>Slots probed</dt><dd>{x.stats.probes}</dd></div>
      <div><dt>Table</dt><dd>{x.dict.size} slots · {x.dict.usable} free</dd></div>
    </dl>
  );

  return (
    <PgFrame title="The key that cannot be found" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">A job queue drops duplicate messages with <code>pending: dict[Job, …]</code>. The dict below is CPython&apos;s layout: an index table of slots pointing into an entries array kept in insertion order. Hash values are small made-up numbers; the probe, compare and resize rules are CPython&apos;s. <b>Retry a job, then try to find it.</b></p>

      <div className="pg-card">
        <span className="label">Design · both run every action you take</span>
        <PgChoice<Design> label="Design" value={s.view} onChange={(d) => dispatch({ type: "view", design: d })}
          options={[{ value: "unsafe", label: LABEL.unsafe }, { value: "frozen", label: LABEL.frozen }]} />
        <pre className="dsk-code">{s.view === "unsafe"
          ? "@dataclass(unsafe_hash=True)\nclass Job:\n    tenant: str\n    kind: str\n    attempts: int = 0   # part of __hash__ and =="
          : "@dataclass(frozen=True)\nclass JobKey:\n    tenant: str\n    kind: str\n# attempts lives in the value: pending[key] = JobState()"}</pre>
      </div>

      <div className="pg-card">
        <span className="label">Messages arrive · each one runs the dedupe check</span>
        <div className="dsk-jobs">
          {JOBS.map((j, job) => (
            <PgButton key={job} onClick={() => dispatch({ type: "arrive", job })} title={`Message for ${j.tenant} ${j.kind}`}>{jobName(job)}</PgButton>
          ))}
          <PgButton primary onClick={() => dispatch({ type: "arriveAll" })}>All six</PgButton>
        </div>
        <p className="dsk-next" aria-live="polite">{nextHint(s)}</p>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">pending · index table ({w.dict.size} slots)</span>
          <IndexTable w={w} reduced={reduced} />
          <span className="label">entries · insertion order · select one</span>
          <Entries w={w} selected={sel} onSelect={(job) => dispatch({ type: "select", job })} />
          <p className="dsk-order"><span className="pg-note" style={{ display: "inline" }}>list(pending): </span>[{order.join(", ")}]</p>
        </div>
        <div className="pg-card">
          <PgPredict<string>
            question="The worker retries acme·invoice with job.attempts += 1, then asks job in pending with that same object. What comes back?"
            options={[{ value: "true", label: "True" }, { value: "false", label: "False" }, { value: "type", label: "TypeError: unhashable" }]}
            value={s.guess}
            onChange={(v) => dispatch({ type: "guess", value: v })}
            revealed={sawStaleLookup(s)}
            answer="false"
            explain="The dict stored the hash when the key went in. The lookup hashes the object as it is now, starts at a different slot and stops at an EMPTY one before reaching the entry. The key is in the dict and no lookup can reach it."
          />
          <span className="label">Worker · {held ? jobName(sel!) : "select an entry"}</span>
          <div className="pg-actions">
            <PgButton onClick={() => sel !== null && dispatch({ type: "retry", job: sel })} disabled={!held}>Retry</PgButton>
            <PgButton primary onClick={() => sel !== null && dispatch({ type: "contains", job: sel })} disabled={!held}>in pending</PgButton>
            <PgButton onClick={() => sel !== null && dispatch({ type: "done", job: sel })} disabled={!held}>Done (del)</PgButton>
          </div>
          <span className="label">Last lookup · {s.view === "unsafe" ? "unsafe_hash" : "frozen key"}</span>
          <div aria-live="polite" style={{ display: "grid", gap: "6px" }}><TraceView w={w} /></div>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">{LABEL[s.view]}</span>
        {stats(w)}
        <span className="label">{LABEL[other.design]} · same actions</span>
        {stats(other)}
      </div>

      {end && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your retries cost</span>
          <p className="pg-takeaway">{end}</p>
        </div>
      )}

      <div className="pg-card">
        <span className="label">History · newest first</span>
        <PgLog entries={s.log} empty="Nothing yet." reduced={reduced} />
      </div>

      <PgSources links={[
        { title: "Raymond Hettinger's compact dict proposal", href: "https://mail.python.org/pipermail/python-dev/2012-December/123028.html" },
        { title: "Inside python dict, an explorable explanation", href: "https://just-taking-a-ride.web.app/inside_python_dict" },
        { title: "Python Tutor", href: "https://pythontutor.com/" },
      ]} />
    </PgFrame>
  );
}
