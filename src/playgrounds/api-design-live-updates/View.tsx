"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BREAKS, PAUSES, RATES, USERS, init, result, step, type Way } from "./model";

const num = (n: number) => n >= 100 ? Math.round(n).toLocaleString("en-US") : n >= 10 ? n.toFixed(0) : n === 0 ? "0" : n < 0.1 ? n.toFixed(2) : n.toFixed(1);
const NAMES = { poll: "Polling", stream: "Stream", socket: "Socket" };

export default function LivePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  const most = Math.max(r.poll.requests, r.stream.requests + r.stream.messages);
  const row = (key: "poll" | "stream" | "socket", w: Way, yours: string) => (
    <div className={"alu-way" + (r.best === key ? " best" : "")}>
      <header><h4>{NAMES[key]}</h4>{r.best === key && <span className="pg-status done">fits here</span>}</header>
      <div className="alu-bar" aria-hidden="true"><i style={{ width: `${(w.requests / most) * 100}%` }} className="ask" /><i style={{ width: `${(w.messages / most) * 100}%` }} className="news" /></div>
      <dl>
        <div><dt>requests a second</dt><dd>{num(w.requests)}</dd></div>
        <div><dt>open connections</dt><dd>{num(w.open)}</dd></div>
        <div><dt>news is late by</dt><dd>{w.delay} s</dd></div>
        <div className={w.missed ? "bad" : ""}><dt>changes missed, each hour</dt><dd>{w.missed ? `${num(w.missed * s.users)} in all` : "0"}</dd></div>
      </dl>
      <p>{yours}</p>
    </div>
  );
  return (
    <PgFrame title="Which way for how many?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="20,000 people watch their parcel. Each page asks every second, and a parcel changes every ten minutes. How many answers say that nothing is new?"
        options={[{ value: "50", label: "About 50%" }, { value: "90", label: "About 90%" }, { value: "99", label: "Nearly all, 99.8%" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.touched}
        answer="99"
        explain="Ten minutes are 600 questions, and one of them finds the change. The other 599 cost the same."
      />
      <div className="pg-card alu-set">
        <span className="label">People who look</span>
        <PgChoice<string> label="People who look" value={String(s.users)} options={USERS.map((n) => ({ value: String(n), label: n.toLocaleString("en-US") }))} onChange={(v) => dispatch({ type: "users", value: Number(v) })} />
        <span className="label">Something changes for each of them</span>
        <PgChoice<string> label="How often something changes" value={String(s.rate)} options={RATES.map((n) => ({ value: String(n), label: n === 6 ? "every 10 min, a parcel" : n === 60 ? "every minute, an auction" : "every 2 s, a price" }))} onChange={(v) => dispatch({ type: "rate", value: Number(v) })} />
        <span className="label">A polling page asks every</span>
        <PgChoice<string> label="Pause between questions" value={String(s.pause)} options={PAUSES.map((n) => ({ value: String(n), label: `${n} s` }))} onChange={(v) => dispatch({ type: "pause", value: Number(v) })} />
        <span className="label">A connection breaks</span>
        <PgChoice<string> label="How often a connection breaks" value={String(s.breaks)} options={BREAKS.map((n) => ({ value: String(n), label: n ? n === 60 ? "every hour" : `every ${n} min, a train` : "never" }))} onChange={(v) => dispatch({ type: "breaks", value: Number(v) })} />
        <label className="alu-check"><input type="checkbox" checked={s.ids} onChange={() => dispatch({ type: "ids" })} /> each event has an id, and the server keeps a list</label>
        <label className="alu-check"><input type="checkbox" checked={s.both} onChange={() => dispatch({ type: "both" })} /> the client also sends, many times a minute</label>
      </div>
      <div className="alu-ways" aria-live="polite">
        {row("poll", r.poll, `${(r.poll.empty * 100).toFixed(1)}% of the answers bring nothing new. A break is repaired by the next question.`)}
        {row("stream", r.stream, s.ids ? "The browser returns with its last id. You wrote the list." : "The browser returns by itself, and cannot say where it stopped.")}
        {row("socket", r.socket, s.ids ? "Returning, reporting the last id and catching up are all your code." : "Returning is your code, and so is everything about ids.")}
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your screen</span>
        <p>There are {num(r.news)} changes a second for all viewers. Polling needs {num(r.poll.requests)} requests a second to find them. Fits here: {NAMES[r.best].toLowerCase()}. {r.reason}</p>
        <p className="pg-takeaway">{s.breaks && !s.ids && r.best !== "poll"
          ? `Every break loses what happens in the 5 seconds until the client is back. Over an hour that is ${num(r.stream.missed * s.users)} changes that nobody sees. Turn on ids.`
          : r.best === "poll" ? "Few people or a long pause, and the simplest way is good enough."
            : r.best === "stream" ? "One open reply, a number on each event, and a list to catch up from. The delay no longer depends on the load."
              : "A socket is worth it when both sides talk. For a click now and then, a POST beside a stream does the same."}</p>
      </div>
      <PgSources links={[{ title: "the HTML standard on server-sent events", href: "https://html.spec.whatwg.org/multipage/server-sent-events.html" }, { title: "RFC 6455, WebSocket", href: "https://www.rfc-editor.org/rfc/rfc6455" }]} />
      <p className="pg-note">A small calculation. A client is back 5 seconds after a break, and an open connection delivers in 0.1 seconds. Changes and breaks are spread evenly.</p>
    </PgFrame>
  );
}

const CSS = `
.alu-check { display: inline-flex; align-items: center; gap: 6px; font-size: .92rem; }
.alu-check input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; flex: none; }
.alu-set { justify-items: start; }
.alu-ways { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
.alu-way { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.alu-way.best { border-color: var(--good); }
.alu-way header { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.alu-way h4 { margin: 0; font-family: var(--f-display); font-variation-settings: "wdth" 75; font-size: 1.15rem; text-transform: uppercase; }
.alu-way > p { margin: 0; font-size: .84rem; color: var(--ink-2); }
.alu-bar { display: flex; height: 10px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.alu-bar .ask { background: var(--pain); min-width: 1px; }
.alu-bar .news { background: var(--good); }
.alu-way dl { margin: 0; display: grid; gap: 3px; font-size: .84rem; }
.alu-way dl div { display: flex; justify-content: space-between; gap: 8px; }
.alu-way dt { color: var(--ink-2); }
.alu-way dd { margin: 0; font-family: var(--f-code); font-size: .78rem; font-weight: 600; text-align: right; }
.alu-way div.bad dd { color: var(--pain); }
`;
