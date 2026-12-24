"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ACCOUNTS, DESIGNS, LIMITS, READERS, SLOW_OPEN_MS, SLOW_WAIT_S, followCount, init, millis, pending, secs, step,
  type Account, type Design, type Reader,
} from "./model";

const NAME: Record<Design, string> = { write: "On write", read: "On read", mixed: "Mixed" };
const n = (x: number) => x.toLocaleString("en-US");
const limitLabel = (l: number) => (l >= 10_000_000 ? "10 million" : n(l));
const times = (k: number, one: string) => `${n(k)} ${one}${k === 1 ? "" : "s"}`;

export default function NewsFeedPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const posts = s.log.filter((e) => "by" in e).length, opens = s.log.length - posts;
  const { write, read, mixed } = s.lanes;
  const good = mixed.worstWait <= SLOW_WAIT_S && mixed.worstOpen <= SLOW_OPEN_MS;

  return (
    <PgFrame title="One feed, three designs" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Every post is copied into each follower's feed, 50,000 copies a second. An account with 2,000,000 followers posts. One second later Ravi, who has 200 followers, posts. When do Ravi's followers have it?"
        options={[{ value: "now", label: "At once" }, { value: "s2", label: "After 2 s" }, { value: "s39", label: "After about 40 s" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="s39"
        explain="The large post put 2,000,000 copies in the queue, 40 seconds of work. Ravi's 200 copies wait behind them, so one large account made everybody slow."
      />

      <div className="pg-card">
        <span className="label">Traffic · the same for all three designs</span>
        <div className="pg-actions">
          {(Object.keys(ACCOUNTS) as Account[]).map((a) => (
            <PgButton key={a} primary onClick={() => dispatch({ type: "post", by: a })}>{ACCOUNTS[a].name} posts<small className="nf-sub">{n(ACCOUNTS[a].followers)} followers</small></PgButton>
          ))}
          {(Object.keys(READERS) as Reader[]).map((r) => (
            <PgButton key={r} onClick={() => dispatch({ type: "open", who: r })}>{READERS[r].name} opens the feed<small className="nf-sub">follows {n(followCount(r))}</small></PgButton>
          ))}
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 10 })}>Wait 10 s</PgButton>
        </div>
      </div>

      <div className="nf-lanes">
        {DESIGNS.map((d) => {
          const l = s.lanes[d], q = pending(s, d);
          return (
            <div key={d} className="pg-side">
              <header><h4>{NAME[d]}</h4></header>
              <dl className="nf-nums">
                <div><dt>Feed writes</dt><dd>{n(l.writes)}</dd></div>
                <div><dt>Lookups</dt><dd>{n(l.lookups)}</dd></div>
                <div className={l.worstWait > SLOW_WAIT_S ? "bad" : ""}><dt>Slowest post</dt><dd>{l.worstWait ? secs(l.worstWait) : "no copies"}</dd></div>
                <div className={l.worstOpen > SLOW_OPEN_MS ? "bad" : ""}><dt>Slowest open</dt><dd>{l.worstOpen ? millis(l.worstOpen) : "none yet"}</dd></div>
              </dl>
              <div className="nf-queue">
                <span className="pg-place">Queue {q ? `· ${secs(q)} of work` : "· empty"}</span>
                <span className="nf-bar" aria-hidden="true"><i className={q > SLOW_WAIT_S ? "long" : ""} style={{ width: `${Math.min(100, (q / 40) * 100)}%` }} /></span>
              </div>
              <p className={"nf-last" + (l.last?.slow ? " bad" : "")} aria-live="polite">{l.last?.text ?? "Nothing yet."}</p>
            </div>
          );
        })}
      </div>

      <div className="pg-card">
        <span className="label">Mixed · copy posts from accounts with fewer followers than</span>
        <PgChoice label="Follower limit for copying" value={String(s.limit)} options={LIMITS.map((l) => ({ value: String(l), label: limitLabel(l) }))}
          onChange={(v) => dispatch({ type: "limit", limit: Number(v) })} />
        <p className="pg-note">
          {s.limit === 100 ? "Every account here is above 100, so nothing is copied. This is fan-out on read."
            : s.limit === 10_000_000 ? "Every account here is below 10 million, so everything is copied. This is fan-out on write."
              : "Posts from larger accounts are stored once and looked up when a feed is opened. The new limit is applied to the traffic you already sent."}
        </p>
      </div>

      {s.log.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your run · {times(posts, "post")}, {times(opens, "open")}</span>
          <p>
            On write made {n(write.writes)} copies, and its slowest post took {write.worstWait ? secs(write.worstWait) : "no time yet"}.
            {" "}On read made none, and its slowest open took {read.worstOpen ? millis(read.worstOpen) : "no time yet"}.
            {" "}Mixed made {n(mixed.writes)} copies{opens ? ` and needed ${times(mixed.lookups, "lookup")}` : ""}{posts && opens ? (good ? ", and nothing in it was slow." : ", and something in it was still slow. Try another limit.") : "."}
          </p>
          <p className="pg-takeaway">The work is paid on write or on read. Large accounts are too expensive to copy and few enough to look up, so split by follower count.</p>
        </div>
      )}
      <p className="nf-note">Assumed: one queue, 50,000 copies a second, 0.1 ms per lookup. Red means over {SLOW_WAIT_S} s to arrive or over {SLOW_OPEN_MS} ms to open.</p>

      <PgSources links={[
        { title: "a fan-out animation with a follower slider", href: "https://shijisohail.github.io/system-design-course/days/day23.html" },
        { title: "the paper Feeding Frenzy", href: "https://sns.cs.princeton.edu/assets/papers/2010-sigmod-silberstein.pdf" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nf-sub { display: block; font-size: .72rem; opacity: .8; }
.nf-lanes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.nf-nums { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; margin: 0; background: var(--line); border: 1px solid var(--line); }
.nf-nums div { background: var(--surface); padding: 5px 8px; display: grid; gap: 2px; min-width: 0; }
.nf-nums dt { font-family: var(--f-code); font-size: .58rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); }
.nf-nums dd { margin: 0; font-size: .88rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.nf-nums .bad dd, .nf-last.bad { color: var(--pain); }
.nf-queue { display: grid; gap: 4px; }
.nf-bar { height: 8px; background: var(--surface-2); }
.nf-bar i { display: block; height: 100%; background: var(--accent); transition: width .35s var(--ease); }
.nf-bar i.long { background: var(--pain); }
.nf-last { margin: 0; font-size: .9rem; line-height: 1.4; }
.nf-note { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (max-width: 760px) { .nf-lanes { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .nf-bar i { transition: none; } }
`;
