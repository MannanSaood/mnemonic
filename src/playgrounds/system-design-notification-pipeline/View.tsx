"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHANNELS, LANE_WORKERS, MAX_S, TICKS_PER_S, WORKERS, busyWith, harm, init, queueOf, step, waiting,
  type Channel, type Design, type Guard,
} from "./model";

const NAME: Record<Channel, string> = { push: "Push", email: "Email", sms: "SMS" };
const TITLE: Record<Design, string> = { shared: "One queue", split: "A queue per channel" };
const LATE_S = 3;
const secs = (x: number) => (x < 1 ? "under 1 s" : `${Math.round(x)} s`);
const texts = (n: number) => `${n} text${n === 1 ? "" : "s"}`;
const GUARD_NOTE: Record<Guard, string> = {
  after: "The worker writes \"sent\" when the provider has answered. If it stops before that, the next worker sends again, whether or not the text went out.",
  before: "The worker writes \"sent\" and then calls. If it stops in between, the next worker sees the mark and skips a text that nobody got.",
  key: "The worker passes the message's key with the call. The provider keeps the key, and a second call with it gets the first answer and sends nothing.",
};

export default function NotificationPipelinePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const now = s.t / TICKS_PER_S, over = now >= MAX_S;
  const shared = waiting(s, "shared", "push"), split = waiting(s, "split", "push");
  const h = harm(s, "split"), hs = harm(s, "shared");
  const cut = h.cut + hs.cut, twice = h.twice + hs.twice, never = h.never + hs.never, open = h.open + hs.open;

  return (
    <PgFrame title="Slow down one provider" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`${WORKERS} workers take push, email and SMS messages from one queue. The SMS provider becomes slow and needs 5 s a call. Push and email are as fast as ever. After 30 s, how long has the oldest push been waiting?`}
        options={[{ value: "none", label: "No time" }, { value: "s5", label: "About 5 s" }, { value: "s23", label: "More than 20 s" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="s23"
        explain="Each worker that picks up a text is gone for 5 s. Soon nearly all of them hold a text, and a push needs a free worker that is not there."
      />

      <div className="pg-card">
        <span className="label">Clock {Math.round(now)} s · 10 new messages a second on each channel</span>
        <PgChoice label="SMS provider" value={s.slow ? "slow" : "fast"} options={[{ value: "fast", label: "SMS provider fast" }, { value: "slow", label: "SMS provider slow" }]}
          onChange={(v) => dispatch({ type: "sms", slow: v === "slow" })} />
        <div className="pg-actions">
          <PgButton primary disabled={over} onClick={() => dispatch({ type: "run", seconds: 10 })}>Run 10 s</PgButton>
          <PgButton disabled={s.t === 0 || over} onClick={() => dispatch({ type: "kill" })}>Kill every worker mid-call</PgButton>
        </div>
      </div>

      <div className="pg-sides">
        {(["shared", "split"] as const).map((d) => {
          const lane = s.lanes[d], bad = harm(s, d);
          return (
            <div key={d} className="pg-side">
              <header><h4>{TITLE[d]}</h4><span className="pg-place">{d === "shared" ? `${WORKERS} workers` : `${LANE_WORKERS} workers each`}</span></header>
              <div className="np-pool" role="img" aria-label={`Workers: ${CHANNELS.map((c) => `${busyWith(s, d, c)} on ${NAME[c]}`).join(", ")}, ${lane.workers.filter((w) => !w).length} free`}>
                {lane.workers.map((w, i) => (
                  <span key={i} className={(w ? `on ${w.job.channel}` : "") + (d === "split" && i % LANE_WORKERS === 0 && i ? " gap" : "")} title={queueOf(d, i)}>
                    {w ? NAME[w.job.channel][0] : ""}
                  </span>
                ))}
              </div>
              <dl className="np-rows" aria-live="polite">
                {CHANNELS.map((c) => {
                  const w = waiting(s, d, c);
                  return (
                    <div key={c} className={w.oldest > LATE_S ? "bad" : ""}>
                      <dt>{NAME[c]}</dt>
                      <dd><span className="np-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (w.oldest / 60) * 100)}%` }} /></span><b>{w.count ? `${secs(w.oldest)} late` : "on time"}</b></dd>
                    </div>
                  );
                })}
              </dl>
              {bad.cut > 0 && (
                <p className={"np-harm" + (bad.twice + bad.never ? " bad" : "")}>
                  {bad.cut} calls cut off. Sent twice: {bad.twice}. Never sent: {bad.never}.{bad.open > 0 && ` Being tried again: ${bad.open}.`}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p className="np-key">Squares are workers. P, E and S show the message they hold, and an empty square is free. Late is how long the oldest message has waited.</p>

      <div className="pg-card">
        <span className="label">What stops a second copy</span>
        <PgChoice label="What stops a second copy" value={s.guard} options={[{ value: "after", label: "Mark as sent after the call" }, { value: "before", label: "Mark before the call" }, { value: "key", label: "Key checked by the provider" }]}
          onChange={(guard) => dispatch({ type: "guard", guard })} />
        <p className="pg-note">{GUARD_NOTE[s.guard]} {s.kills > 0 && "Your run was replayed with this choice."}</p>
      </div>

      {s.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your run · {Math.round(now)} s, {Math.round(s.slowFor)} s of them with a slow SMS provider</span>
          <p>
            {shared.count ? `In the shared queue the oldest push has waited ${secs(shared.oldest)}` : "The shared queue has caught up"}
            {split.count ? `, and in its own queue ${secs(split.oldest)}.` : ". In its own queue no push is waiting."}
            {cut === 0 && " Now kill the workers while they are calling, and run on."}
            {cut > 0 && ` You cut off ${cut} calls. ${open ? `${open} of them are still being tried again, so run on.` : twice || never ? `${twice ? `${texts(twice)} arrived twice` : ""}${never ? `${texts(never)} never arrived` : ""}. Try another way to stop copies.` : "Every message arrived once."}`}
          </p>
          <p className="pg-takeaway">Give each channel its own queue and workers, so a slow provider delays only its own messages. Give each message a key the provider checks, so that sending again is safe.</p>
        </div>
      )}
      <p className="np-key">Assumed: 0.2 s for a normal call, 4 to 6 s for a slow one, and the message goes out halfway through the call.</p>

      <PgSources links={[
        { title: "measurements of a campaign burst in front of login codes", href: "https://dev.to/devrim_ozcay_77596289f06b/a-campaign-burst-should-not-delay-a-login-code-notification-fan-out-priority-lanes-and-delivery-1k43" },
        { title: "a guide to idempotency keys for email", href: "https://resend.com/docs/dashboard/emails/idempotency-keys" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.np-pool { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 3px; }
.np-pool span { aspect-ratio: 1; display: grid; place-items: center; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .66rem; font-weight: 600; min-width: 0; }
.np-pool .on { background: var(--surface-2); }
.np-pool .on.sms { background: var(--ink); color: var(--bg); border-color: var(--ink); }
.np-pool .gap { margin-left: 4px; }
.np-rows { margin: 0; display: grid; gap: 5px; }
.np-rows > div { display: grid; grid-template-columns: 3.4em minmax(0, 1fr); gap: 8px; align-items: center; }
.np-rows dt { font-family: var(--f-code); font-size: .68rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); }
.np-rows dd { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr) 5.4em; gap: 8px; align-items: center; }
.np-rows b { font-size: .84rem; font-variant-numeric: tabular-nums; }
.np-rows .bad b, .np-harm.bad { color: var(--pain); }
.np-bar { height: 10px; background: var(--surface-2); }
.np-bar i { display: block; height: 100%; background: var(--accent); transition: width .35s var(--ease); }
.np-rows .bad i { background: var(--pain); }
.np-harm { margin: 0; font-size: .9rem; line-height: 1.4; }
.np-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .np-bar i { transition: none; } }
`;
