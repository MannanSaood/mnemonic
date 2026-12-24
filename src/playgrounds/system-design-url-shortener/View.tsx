"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BROWSERS, GUESSES, LENGTHS, MAKERS, MAX_LINKS, STATUSES, init, makeKeys, revealed, space, step,
  type Maker, type Status, type Target,
} from "./model";

const PAGE: Record<Target, string> = { spring: "/spring-sale", summer: "/summer-sale" };
const MAKER_NAME: Record<Maker, string> = { counter: "Counter in base 62", hash: "Hash of the URL, cut", random: "Random" };
const STATUS_NAME: Record<Status, string> = { 301: "301 Moved Permanently", 302: "302 Found" };
const n = (x: number) => x.toLocaleString("en-US");
const times = (k: number, one: string) => `${n(k)} ${one}${k === 1 ? "" : "s"}`;
const big = (x: number) => (x >= 1e12 ? `${(x / 1e12).toFixed(1)} trillion` : x >= 1e6 ? `${(x / 1e6).toFixed(1)} million` : n(x));

export default function UrlShortenerPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const keys = useMemo(() => MAKERS.map((m) => ({ maker: m, ...makeKeys(m, s.links, s.len) })), [s.links, s.len]);
  const perm = s.servers[301], temp = s.servers[302];
  const retries = keys[2].retries;

  return (
    <PgFrame title="One short link" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Four browsers each click a short link 3 times. Your server answers with 301. How many of the 12 clicks can it count?"
        options={[{ value: "12", label: "12" }, { value: "4", label: "4" }, { value: "0", label: "0" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)}
        answer="4"
        explain="A 301 says the move is permanent, so each browser keeps the answer. Its later clicks go straight to the target and your server never hears of them."
      />

      <div className="pg-card">
        <span className="label">Choice 1 · which redirect · {times(s.clicks, "click")} so far</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "round" })}>All four click</PgButton>
          {BROWSERS.map((b, i) => <PgButton key={b} title={`Click the link on the ${b}`} onClick={() => dispatch({ type: "click", browser: i })}>{b}</PgButton>)}
          <PgButton onClick={() => dispatch({ type: "retarget" })}>Point it to {PAGE[s.target === "spring" ? "summer" : "spring"]}</PgButton>
        </div>
        <p className="us-now">The link points to <code>{PAGE[s.target]}</code>. Both servers get the same clicks.</p>
        <div className="pg-sides">
          {STATUSES.map((st) => {
            const v = s.servers[st];
            return (
              <div key={st} className="pg-side">
                <header><h4>{STATUS_NAME[st]}</h4></header>
                <dl className="us-nums">
                  <div className={v.counted < s.clicks ? "bad" : ""}><dt>Clicks counted</dt><dd>{v.counted} of {s.clicks}</dd></div>
                  <div className={v.wrong ? "bad" : ""}><dt>Sent to the old page</dt><dd>{v.wrong}</dd></div>
                </dl>
                <ul className="us-kept">
                  {BROWSERS.map((b, i) => (
                    <li key={b} className={v.kept[i] && v.kept[i] !== s.target ? "old" : ""}>
                      <span className="pg-place">{b}</span>
                      <span>{v.kept[i] ? <>kept <code>{PAGE[v.kept[i]]}</code></> : "asks the server"}</span>
                    </li>
                  ))}
                </ul>
                <p className="pg-note" aria-live="polite">
                  {!v.last ? "No click yet." : v.last.asked ? `Last click asked the server and went to ${PAGE[v.last.to]}.` : `Last click used the browser's copy and went to ${PAGE[v.last.to]}.`}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Choice 2 · how the key is made · {n(s.links)} links</span>
        <div className="pg-actions us-row">
          <PgButton primary onClick={() => dispatch({ type: "shorten", links: 5_000 })} disabled={s.links >= MAX_LINKS}>Shorten 5,000 more</PgButton>
          <PgChoice label="Key length" value={String(s.len)} options={LENGTHS.map((l) => ({ value: String(l), label: `${l} characters` }))}
            onChange={(v) => dispatch({ type: "length", len: Number(v) })} />
          <span className="pg-note">{big(space(s.len))} possible keys</span>
        </div>
        <ul className="us-makers" aria-live="polite">
          {keys.map((k) => (
            <li key={k.maker}>
              <b>{MAKER_NAME[k.maker]}</b>
              <span className="us-key">last key <code>{k.last}</code></span>
              <span className={k.retries ? "bad" : ""}>{k.retries ? `${times(k.retries, "key")} already taken` : "no key taken twice"}</span>
              <span className={k.found ? "bad" : ""}>{k.found ? `${k.found} of ${GUESSES} guesses open someone's link` : `${GUESSES} guesses find nothing`}</span>
            </li>
          ))}
        </ul>
        <p className="pg-note">A guesser takes the last key and tries the {GUESSES} just below it.</p>
      </div>

      {s.clicks > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your run</span>
          <p>
            Of {times(s.clicks, "click")}, the 301 server counted {perm.counted} and the 302 server {temp.counted}.
            {" "}{perm.wrong ? `The 301 sent ${times(perm.wrong, "click")} to a page the link no longer points to.` : "Point the link at the other page and click again to see what else a 301 costs."}
            {" "}With {n(s.links)} links of {s.len} characters, a counter let a guesser open {keys[0].found} of them, and random keys let in {keys[2].found} after {retries ? times(retries, "retry").replace("retrys", "retries") : "no retries"}.
          </p>
          <p className="pg-takeaway">The system is one lookup. The status decides whether you see the clicks, and the key decides who can guess the next link.</p>
        </div>
      )}
      <p className="us-note">Assumed: browsers keep a 301 with no cache headers, and do not keep a 302. A browser may drop its copy at any time, so real counts under 301 vary.</p>

      <PgSources links={[
        { title: "an interactive base 62 encoder and redirect walkthrough", href: "https://shijisohail.github.io/system-design-course/days/day7.html" },
        { title: "RFC 9110 on redirects", href: "https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.us-now, .us-note { margin: 0; }
.us-note { font-size: .82rem; color: var(--ink-2); }
.us-row { align-items: center; }
.us-nums { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; margin: 0; background: var(--line); border: 1px solid var(--line); }
.us-nums div { background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; align-content: space-between; }
.us-nums dt { font-family: var(--f-code); font-size: .6rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.us-nums dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
.us-nums .bad dd, .us-makers .bad { color: var(--pain); }
.us-kept { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .86rem; }
.us-kept li { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); gap: 8px; align-items: baseline; }
.us-kept .old { color: var(--pain); }
.us-makers { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: .88rem; }
.us-makers li { display: grid; grid-template-columns: 11.5em 10.5em 11em minmax(0, 1fr); gap: 4px 10px; align-items: baseline; border: 1px solid var(--line); background: var(--surface); padding: 7px 10px; }
@media (max-width: 760px) { .us-makers li { grid-template-columns: minmax(0, 1fr); } }
`;
