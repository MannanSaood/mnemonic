"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FIXES, MAX, TARGET, init, same, step, type Crowd, type Fix, type Parts } from "./model";

const FIX: Record<Fix, [string, string]> = {
  small: ["Make the photo half as large", "300 kB to 150 kB"],
  html: ["Name the photo in the HTML", "an img tag, and not the script"],
  priority: ["Load it before other images", 'fetchpriority="high"'],
  defer: ["Let the drawing not wait for the script", "script defer"],
  cdn: ["Keep the page in a CDN", "50 ms and not 800 ms"],
  lazy: ["Load the photo when it is in view", 'loading="lazy"'],
};
const PART: Record<keyof Parts, string> = { server: "server", found: "discovery", load: "download", draw: "drawing" };
const KEYS = Object.keys(PART) as (keyof Parts)[];
const CROWD: Record<Crowd, string> = { office: "offices", mixed: "a mix", phones: "phones on the way" };
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export default function LoadingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const base = s.runs.find((r) => r.on.length === 0);
  const now = s.runs.find((r) => same(r.on, s.on));
  const max = Math.max(TARGET, ...s.runs.map((r) => r.lcp)) * 1.02;
  const best = [...s.runs].sort((a, b) => a.lcp - b.lcp)[0];
  const longest = now && KEYS.reduce((a, b) => (now.parts[b] > now.parts[a] ? b : a));
  const single = (f: Fix) => s.runs.find((r) => same(r.on, [f]));

  return (
    <PgFrame title="Three fixes for a slow page" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<Fix>
        question="The photo has 300 kB. A script adds it to the page after it has been loaded and run. Which of these changes brings the photo to the screen soonest, for a mix of visitors?"
        options={[{ value: "small", label: "Half the file size" }, { value: "html", label: "The photo in the HTML" }, { value: "lazy", label: "Lazy loading" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={Boolean(single("small") && single("html"))} answer="html"
        explain="Until the script has run, nobody asks for the photo. That wait is longer than what half of the bytes would save."
      />
      <div className="pg-card">
        <div className="wlp-row"><span>Your visitors</span><PgChoice<Crowd> label="Your visitors" value={s.crowd} options={(["office", "mixed", "phones"] as Crowd[]).map((c) => ({ value: c, label: CROWD[c] }))} onChange={(crowd) => dispatch({ type: "crowd", crowd })} /></div>
        <span className="label">Your changes, {s.on.length} of {MAX}</span>
        <div className="wlp-fixes">
          {FIXES.map((f) => {
            const on = s.on.includes(f);
            return <button key={f} aria-pressed={on} disabled={!on && s.on.length >= MAX} onClick={() => dispatch({ type: "fix", fix: f })}><b>{FIX[f][0]}</b><small>{FIX[f][1]}</small></button>;
          })}
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "measure" })}>Measure 100 visits</PgButton></div>
        <p className="pg-explain" aria-live="polite">{now ? `Three of four visits see the photo within ${sec(now.lcp)}. ${now.good} of 100 are within 2.5 s. The browser asked for the photo after ${sec(now.parts.server + now.parts.found)}.` : s.runs.length ? "Not measured with these changes yet." : "Measure the page as it is first."}</p>
      </div>

      {s.runs.length > 0 && (
        <div className="pg-card">
          <span className="label">The visit at the 75th percentile</span>
          <p className="wlp-key">{KEYS.map((k) => <span key={k}><i className={`wlp-${k}`} />{PART[k]}</span>)}</p>
          <ul className="wlp-runs">
            {s.runs.map((r) => (
              <li key={r.on.join() || "none"} className={r === now ? "wlp-now" : ""}>
                <span>{r.on.length ? r.on.map((f) => FIX[f][0]).join(" + ") : "The page as it is"}</span><b className={r.lcp <= TARGET ? "wlp-good" : ""}>{sec(r.lcp)}</b>
                <div className="wlp-bar" role="img" aria-label={KEYS.map((k) => `${PART[k]} ${sec(r.parts[k])}`).join(", ")}>
                  {KEYS.map((k) => <i key={k} className={`wlp-${k}`} style={{ width: `${(r.parts[k] / max) * 100}%` }} />)}
                  <em style={{ left: `${(TARGET / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="pg-note">The line marks 2.5 seconds.</p>
        </div>
      )}
      {base && s.runs.length > 1 && best.on.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your best page for {CROWD[s.crowd]}</span>
          <p>{sec(base.lcp)} became {sec(best.lcp)} with {best.on.length} {best.on.length === 1 ? "change" : "changes"}. Visits within 2.5 s: {base.good} of 100 before, {best.good} now.</p>
          <p className="pg-takeaway">{s.on.includes("lazy") && now ? "Lazy loading tells the browser to wait until it knows what is in view. For the main photo that wait is a loss, or at best no gain."
            : best.lcp <= TARGET ? "You are within the target. The size of the file was only one of four waits, and much of the time lay before the download."
            : now && now.parts.found > 0 ? "There is still a wait before anybody asks for the photo. A smaller file cannot make it shorter." : `The longest part is ${PART[longest ?? "server"]} now. Choose a change that works on it.`}</p>
        </div>
      )}
      <PgSources links={[
        { title: "web.dev, Optimize Largest Contentful Paint", href: "https://web.dev/articles/optimize-lcp" },
        { title: "web.dev, Web Vitals", href: "https://web.dev/articles/vitals" },
      ]} />
      <p className="pg-note">A small simulation with a page, networks and phones made up for the example. The waits of your own page will be different, so measure them.</p>
    </PgFrame>
  );
}

const CSS = `
.wlp-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; font-size: .92rem; }
.wlp-fixes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.wlp-fixes button { display: grid; gap: 1px; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 7px 10px; min-height: 48px; align-content: start; }
.wlp-fixes button b { font-size: .9rem; }
.wlp-fixes button small { font-size: .76rem; color: var(--ink-2); overflow-wrap: anywhere; }
.wlp-fixes button[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); box-shadow: inset 3px 0 0 var(--accent); }
.wlp-fixes button:disabled { opacity: .5; }
.wlp-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .84rem; }
.wlp-key i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; }
.wlp-server { background: var(--ink-2); } .wlp-found { background: var(--pain); } .wlp-load { background: var(--accent); } .wlp-draw { background: var(--good); }
.wlp-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; font-size: .9rem; }
.wlp-runs li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 10px; margin: 0; }
.wlp-runs li.wlp-now span { font-weight: 600; }
.wlp-runs b { font-family: var(--f-code); font-size: .8rem; color: var(--pain); } .wlp-runs b.wlp-good { color: var(--good); }
.wlp-bar { grid-column: 1 / -1; position: relative; display: flex; height: 16px; background: var(--surface-2); }
.wlp-bar i { height: 100%; }
.wlp-bar em { position: absolute; top: -3px; bottom: -3px; width: 2px; background: var(--ink); }
@media (max-width: 460px) { .wlp-fixes { grid-template-columns: minmax(0, 1fr); } }
`;
