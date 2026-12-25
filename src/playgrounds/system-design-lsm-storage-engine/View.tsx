"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CRASHES, CRASH_LABEL, LATER_S, POLICIES, POLICY_LABEL, PREDICT_ANSWER, RATES, SYNC_MS,
  challengeDone, crash, init, speed, step, type Policy,
} from "./model";

const n = (x: number) => x.toLocaleString("en-US");

export default function CrashPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const sp = speed(st.policy, st.rate), hit = st.crash ? crash(st.policy, st.crash, st.rate, st.since) : null;
  const waiting = st.policy === "later" ? Math.round(st.rate * st.since) : 0;
  const places = [
    { name: "Memory of the program", what: "the sorted table, for quick reads", gone: !!st.crash },
    { name: "Memory of the system", what: waiting ? `the last ${n(waiting)} log lines` : "nothing that was confirmed", gone: st.crash === "machine" || st.crash === "room" },
    { name: "Disk", what: "the log up to the last sync, and the sorted files", gone: false },
  ];
  return (
    <PgFrame title="Pull the plug" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Three nodes each keep a copy of every write. &quot;Saved&quot; is confirmed when two of them have it in their log. A sync, which forces the log to the disk, takes {SYNC_MS} ms here. That is an assumption, and real disks differ widely.</p>
      </div>

      <PgPredict
        question="The log is synced every 10 seconds. The program on one node crashes 7 seconds after the last sync, at 1,000 writes a second. The machine keeps running. How many confirmed writes are gone from this node?"
        options={[{ value: "all", label: "About 7,000" }, { value: "some", label: "Some, by chance" }, { value: "none", label: "None" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>None. The program had handed the log lines to the operating system, and that is still running. It writes them out as if nothing had happened. Only a power cut or a crash of the whole machine loses them.</>}
      />

      <div className="sdls-ctl">
        <div><span className="label">When the log is forced to disk</span><PgChoice<Policy> label="Sync" value={st.policy} options={POLICIES.map((p) => ({ value: p, label: POLICY_LABEL[p] }))} onChange={(policy) => dispatch({ type: "policy", policy })} /></div>
        <div><span className="label">Writes a second</span><PgChoice label="Writes a second" value={String(st.rate)} options={RATES.map((r) => ({ value: String(r), label: n(r) }))} onChange={(v) => dispatch({ type: "rate", rate: Number(v) })} /></div>
        {st.policy === "later" && (
          <label className="sdls-range"><span className="label">Seconds since the last sync: {st.since}</span>
            <input type="range" min={0} max={LATER_S} value={st.since} onChange={(e) => dispatch({ type: "since", since: Number(e.target.value) })} /></label>
        )}
        <div><span className="label">What goes down</span><div className="pg-actions">{CRASHES.map((c) => <PgButton key={c} primary={st.crash === c} onClick={() => dispatch({ type: "crash", crash: c })}>{CRASH_LABEL[c]}</PgButton>)}</div></div>
      </div>

      <ol className="sdls-places">
        {places.map((p) => <li key={p.name} className={p.gone ? "gone" : ""}><b>{p.name}</b><p>{p.what}</p><em>{p.gone ? "wiped" : "kept"}</em></li>)}
      </ol>
      {hit && <p className={hit.forGood ? "sdls-bad" : "sdls-ok"} aria-live="polite">{hit.forGood ? `${n(hit.forGood)} confirmed writes are gone for good.` : hit.fromNode ? `${n(hit.fromNode)} writes are missing on this node, and none is lost.` : "No confirmed write is lost."} {hit.where}</p>}

      <dl className="pg-stats sdls-stats">
        <div className={sp.keepsUp ? "" : "bad"}><dt>Keeps up</dt><dd>{sp.keepsUp ? "yes" : `no, ${n(sp.most)}/s at most`}</dd></div>
        <div><dt>Customer waits</dt><dd>{sp.keepsUp ? `${sp.answer} ms` : "longer and longer"}</dd></div>
        <div className={hit?.forGood ? "bad" : ""}><dt>Lost for good</dt><dd>{hit ? n(hit.forGood) : "no crash yet"}</dd></div>
      </dl>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="sdls-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.crash && st.seen.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your store</span>
          <p>{POLICY_LABEL[st.policy]}, at {n(st.rate)} writes a second. A customer waits {sp.keepsUp ? `${sp.answer} ms` : "in a growing queue"}. If all three nodes lose power, you lose {n(crash(st.policy, "room", st.rate, st.since).forGood)} writes that you had confirmed.</p>
          <p className="pg-takeaway">Copies on other machines protect you as long as they do not fail together. If they share a room, sync before you answer, and let many writes share one sync. If they stand in different places, a later sync can be a fair price for speed.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Cassandra: storage engine", href: "https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html" },
        { title: "RocksDB: write-ahead log", href: "https://github.com/facebook/rocksdb/wiki/Write-Ahead-Log-%28WAL%29" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sdls-ctl { display: grid; gap: 10px; justify-items: start; }
.sdls-ctl > div { display: grid; gap: 4px; justify-items: start; }
.sdls-range { display: grid; gap: 4px; width: min(100%, 340px); }
.sdls-range input { width: 100%; }
.sdls-places { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); }
.sdls-places li { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--bg); padding: 8px 10px; display: grid; gap: 3px; align-content: start; }
.sdls-places li.gone { border-left-color: var(--pain); background: var(--pain-bg); }
.sdls-places p { margin: 0; font-size: .86rem; }
.sdls-places em { font-style: normal; font-family: var(--f-code); font-size: .76rem; color: var(--good); }
.sdls-places .gone em { color: var(--pain); }
.sdls-bad { margin: 0; color: var(--pain); font-weight: 600; }
.sdls-ok { margin: 0; color: var(--good); font-weight: 600; }
.sdls-stats { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
.sdls-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.sdls-ch li.done { color: var(--good); }
`;
