"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FILE_MB, GIVE_UP_S, MB_PER_S, NETS, OFFLINE_S, OVERHEAD_S, SIZES, best, init, shown, step, type NetId, type Run, type Size } from "./model";

const name = (z: Size) => (z === FILE_MB ? "Whole file" : `${z} MB pieces`);
const time = (r: Run) => (r.done ? `${Math.round(r.seconds)} s` : "gave up");
const lost = (r: Run) => (r.done ? r.sentMb - FILE_MB : r.sentMb - r.keptMb);

export default function UploadPiecesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const runs = shown(s), top = best(runs), net = NETS.find((n) => n.id === s.net)!;
  const scale = Math.max(...runs.map((r) => r.seconds), 1);
  const stuck = runs.filter((r) => !r.done), last = s.runs.filter((r) => r.net === s.net).at(-1);
  const longest = Math.max(...net.holds, 0);

  const why = !last ? "Choose a piece size and send the video."
    : !last.done ? `One piece needs ${(last.size / MB_PER_S + OVERHEAD_S).toFixed(1)} s without a break. The connection never holds for more than ${longest} s, so no piece ever gets through.`
    : last.breaks === 0 ? `No break, so nothing is sent twice. The only extra is ${OVERHEAD_S} s for each of the ${last.requests} requests.`
    : last.size === 1 ? `Hardly anything is lost, but ${last.requests} requests spend about ${Math.round(last.requests * OVERHEAD_S)} s on asking and confirming.`
    : `${last.breaks} breaks cost ${lost(last)} MB, never more than one piece each. Everything before the break was already safe.`;

  return (
    <PgFrame title="Send a video from a train" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`A creator sends a ${FILE_MB} MB video from a train as one file. That takes 60 s, and the connection breaks about every 18 s. After each break the app starts again. How much does the phone send until the video is up?`}
        options={[{ value: "once", label: "About 600 MB" }, { value: "twice", label: "About 1,200 MB" }, { value: "never", label: "It never gets there" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="never"
        explain="Every break puts it back to zero, and the connection never holds for the 60 seconds it needs. Trying more often does not help. Smaller pieces do."
      />

      <div className="pg-card">
        <span className="label">Where is the creator?</span>
        <PgChoice<NetId> label="Where is the creator" value={s.net} onChange={(id) => dispatch({ type: "net", net: id })}
          options={NETS.map((n) => ({ value: n.id, label: n.holds.length ? `${n.name}, breaks every ${Math.min(...n.holds)} to ${Math.max(...n.holds)} s` : `${n.name}, no breaks` }))} />
        <span className="label">Send it as</span>
        <div className="pg-actions">
          {SIZES.map((z) => (
            <button key={z} className="pg-btn" aria-pressed={runs.some((r) => r.size === z)} disabled={runs.some((r) => r.size === z)} onClick={() => dispatch({ type: "run", size: z })}>{name(z)}</button>
          ))}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Your uploads · {net.name}</span>
        {runs.length === 0 && <p className="pg-empty">Nothing sent yet.</p>}
        <ul className="sdblob-runs" aria-live="polite">
          {runs.map((r) => (
            <li key={r.size} className={r === top && runs.length > 1 ? "best" : ""}>
              <span className="sdblob-head"><b>{name(r.size)}</b><b className={r.done ? "" : "bad"}>{time(r)}{r === top && runs.length > 1 ? " · quickest" : ""}</b></span>
              <span className="sdblob-bar" role="img" aria-label={`${r.keptMb} MB arrived, ${lost(r)} MB thrown away, ${r.breaks} breaks`}>
                {r.spans.map((x, i) => <i key={i} className={x.kind} style={{ width: `${((x.to - x.from) / scale) * 100}%` }} />)}
              </span>
              <small>{r.keptMb} MB arrived · {lost(r)} MB thrown away · {r.requests} requests</small>
            </li>
          ))}
        </ul>
        <p className="sdblob-key"><span className="kept" /> arrived and kept <span className="lost" /> thrown away <span className="offline" /> no connection</p>
      </div>
      <p className="sdblob-why" aria-live="polite">{why}</p>

      {runs.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            {top ? `${net.name}: ${name(top.size).toLowerCase()} came up quickest, in ${Math.round(top.seconds)} s with ${lost(top)} MB thrown away. ` : `${net.name}: nothing has arrived yet. `}
            {stuck.length > 0 && `${stuck.map((r) => name(r.size)).join(" and ")} never arrived, after ${stuck.map((r) => `${lost(r).toLocaleString("en")} MB`).join(" and ")} on the creator's data plan.`}
          </p>
          <p className="pg-takeaway">A break costs the piece that was under way. Make a piece small enough to finish well before the next break, and large enough that the requests between the pieces do not take over.</p>
        </div>
      )}
      <p className="sdblob-note">Assumed: {MB_PER_S} MB a second, {OVERHEAD_S} s for each request, {OFFLINE_S} s to find the network again, one piece at a time. The app gives up after {GIVE_UP_S / 60} minutes. Breaks come at the same moments in every run.</p>

      <PgSources links={[
        { title: "a live demo of an open protocol for resumable uploads", href: "https://tus.io/demo" },
        { title: "the overview of multipart uploads in an object store", href: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sdblob-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.sdblob-runs li { display: grid; gap: 3px; border-left: 3px solid transparent; padding-left: 7px; }
.sdblob-runs li.best { border-left-color: var(--accent); }
.sdblob-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; font-size: .95rem; }
.sdblob-head .bad { color: var(--pain); }
.sdblob-bar { display: flex; width: 100%; height: 22px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.sdblob-bar i { display: block; flex: none; }
.sdblob-bar .kept, .sdblob-key .kept { background: var(--good); }
.sdblob-bar .lost, .sdblob-key .lost { background: var(--pain); }
.sdblob-bar .offline, .sdblob-key .offline { background: var(--surface-2); }
.sdblob-runs small { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.sdblob-key { display: flex; flex-wrap: wrap; gap: 4px 7px; align-items: center; margin: 4px 0 0; font-size: .82rem; color: var(--ink-2); }
.sdblob-key span { width: 13px; height: 13px; border: 1px solid var(--line); }
.sdblob-why { margin: 0; font-weight: 600; }
.sdblob-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
`;
