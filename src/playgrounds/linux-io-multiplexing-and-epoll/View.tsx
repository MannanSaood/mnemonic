"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { COUNTS, DESIGNS, SHOWN, SIZES, init, pending, replay, runs, step, type Design, type Guess } from "./model";

const NAME: Record<Design, string> = {
  try: "Try every connection",
  level: "epoll, level-triggered, one read",
  "edge-once": "epoll, edge-triggered, one read",
  "edge-drain": "epoll, edge-triggered, read until empty",
};
const fmt = (n: number) => n.toLocaleString("en-US");

export default function EpollPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const now = replay(st.moves, st.design, st.count);
  const ran = runs(st) > 0;
  const trying = replay(st.moves, "try", st.count), best = replay(st.moves, "edge-drain", st.count);
  const fresh = pending(st);

  return (
    <PgFrame title="One thread, many connections" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="A device sends 10 KB in one go. epoll reports the connection, edge-triggered, and the handler reads 4 KB once. How much is still unread when the thread goes back to sleep?"
        options={[{ value: "0", label: "Nothing" }, { value: "6", label: "6 KB" }, { value: "10", label: "All 10 KB" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="6"
        explain="Edge-triggered mode reports that data arrived, and it said so once. The 6 KB wait until this connection receives more. Send to it again to see that, or pick another loop below."
      />

      <div className="pg-card">
        <span className="label">1 · Click a connection to send it a message</span>
        <div className="lep-row">
          <PgChoice label="Message size" value={String(st.kb)} options={SIZES.map((n) => ({ value: String(n), label: `${n} KB` }))} onChange={(v) => dispatch({ type: "size", value: Number(v) })} />
          <PgChoice label="Open connections" value={String(st.count)} options={COUNTS.map((n) => ({ value: String(n), label: `${fmt(n)} open` }))} onChange={(v) => dispatch({ type: "count", value: Number(v) })} />
        </div>
        <div className="lep-conns">
          {now.conns.map((c, i) => {
            const stuck = c.waiting > 0 && !c.event && ran;
            return (
              <button key={i} className={"lep-conn" + (stuck ? " stuck" : c.waiting ? " data" : "")} onClick={() => dispatch({ type: "send", conn: i })} aria-label={`Send ${st.kb} KB to connection ${i + 1}. ${c.waiting} KB unread.`}>
                <span>#{i + 1}</span>
                <i aria-hidden="true"><b style={{ width: `${Math.min(100, c.waiting * 5)}%` }} /></i>
                <span>{c.waiting ? `${c.waiting} KB unread` : c.delivered ? "all read" : "idle"}</span>
              </button>
            );
          })}
        </div>
        {st.count > SHOWN && <p className="pg-note">and {fmt(st.count - SHOWN)} more connections that stay idle</p>}
        <div className="pg-actions">
          <PgButton primary disabled={!fresh} onClick={() => dispatch({ type: "run" })}>2 · Run the loop until it sleeps</PgButton>
        </div>
      </div>

      <PgLog entries={now.events} reduced={reduced} empty="Send 10 KB to one connection, then run the loop." />

      <div className="pg-card">
        <span className="label">3 · Same messages, another loop</span>
        <div className="lep-designs" role="radiogroup" aria-label="Loop design">
          {DESIGNS.map((d) => {
            const r = replay(st.moves, d, st.count), known = ran && st.seen.includes(d);
            return (
              <button key={d} role="radio" aria-checked={st.design === d} onClick={() => dispatch({ type: "design", value: d })}>
                <span>{NAME[d]}</span>
                <span className={known && !fresh && r.waiting ? "bad" : ""}>{known ? `${fmt(r.calls)} calls${fresh ? "" : `, ${r.waiting} KB unread`}` : "not tried yet"}</span>
              </button>
            );
          })}
        </div>
      </div>

      {ran && !fresh && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your traffic</span>
          <p className="pg-takeaway">
            {now.waiting > 0
              ? `Your loop used ${fmt(now.calls)} system calls and left ${now.waiting} KB unread. Edge-triggered epoll reports a change once, so read until the socket is empty.`
              : `Your loop delivered ${now.delivered} KB with ${fmt(now.calls)} system calls${now.empty ? `, ${fmt(now.empty)} of them empty reads` : ""}. Trying all ${fmt(st.count)} connections takes ${fmt(trying.calls)}, and asking epoll and reading until empty takes ${fmt(best.calls)}.`}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "man7: epoll(7), the 2 kB pipe example", href: "https://man7.org/linux/man-pages/man7/epoll.7.html" },
        { title: "EPITA: animated epoll walkthrough", href: "https://trove.assistants.epita.fr/docs/HTTPd/bonus/epoll" },
      ]} />

      <style>{`
        .lep-row { display: flex; flex-wrap: wrap; gap: 8px; }
        .lep-conns { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 6px; }
        .lep-conn { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 4px; text-align: left; font-family: var(--f-code); font-size: .72rem; }
        .lep-conn:hover { border-color: var(--accent); }
        .lep-conn i { display: block; height: 8px; border: 1px solid var(--line); }
        .lep-conn i b { display: block; height: 100%; background: var(--accent); transition: width .25s; }
        .lep-conn.data { border-color: var(--accent); }
        .lep-conn.stuck { border-color: var(--pain); background: var(--pain-bg); }
        .lep-conn.stuck i b { background: var(--pain); }
        .lep-designs { display: grid; gap: 4px; }
        .lep-designs button { border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; text-align: left; font-size: .88rem; }
        .lep-designs button[aria-checked="true"] { border-color: var(--accent); background: var(--hl); }
        .lep-designs span + span { font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); }
        .lep-designs span.bad { color: var(--pain); }
        @media (prefers-reduced-motion: reduce) { .lep-conn i b { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
