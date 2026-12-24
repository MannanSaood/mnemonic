"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { HOSTS, PAGES, POLITE, STRIKES, WORKER_CHOICES, example, init, step, type Compare, type Config, type Frontier } from "./model";

const FRONTIER: Record<Frontier, string> = { line: "One line for all", hosts: "A line per shop" };
const COMPARE: Record<Compare, string> = { written: "As written", cleaned: "Cleaned first" };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const label = (c: Config) => `${c.frontier === "line" ? "one line" : "line per shop"}, ${plural(c.workers, "worker")}, ${c.compare === "written" ? "as written" : "cleaned"}`;

export default function WebCrawlerPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { config } = s, r = s.runs[0];
  const good = s.runs.find((x) => !x.blocked.length && x.found === PAGES && x.config.compare === "cleaned" && x.config.workers > 1);

  return (
    <PgFrame title="Crawl three shops" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Your crawler asks each of three shops for one page a second, never more. With 4 workers the crawl takes 75 seconds. You add workers until there are 16. How long does it take now?"
        options={[{ value: "s19", label: "About 19 s" }, { value: "s40", label: "About 40 s" }, { value: "s75", label: "Still 75 s" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.revealed}
        answer="s75"
        explain="Three shops at one page a second keep three workers busy. The rest wait. The big shop has the most addresses, and it sets the time."
      />

      <div className="pg-card">
        <span className="label">Your crawler</span>
        <div className="wc-set">
          <div><span className="pg-place">Waiting addresses</span>
            <PgChoice label="How addresses wait" value={config.frontier} options={(["line", "hosts"] as const).map((v) => ({ value: v, label: FRONTIER[v] }))} onChange={(frontier) => dispatch({ type: "set", config: { frontier } })} /></div>
          <div><span className="pg-place">Workers</span>
            <PgChoice label="Workers" value={String(config.workers)} options={WORKER_CHOICES.map((w) => ({ value: String(w), label: String(w) }))} onChange={(w) => dispatch({ type: "set", config: { workers: Number(w) } })} /></div>
          <div><span className="pg-place">Compare addresses</span>
            <PgChoice label="How addresses are compared" value={config.compare} options={(["written", "cleaned"] as const).map((v) => ({ value: v, label: COMPARE[v] }))} onChange={(compare) => dispatch({ type: "set", config: { compare } })} /></div>
        </div>
        <p className="pg-note">
          {config.frontier === "line" ? "Free workers take the next address, whichever shop it belongs to." : "A worker takes from a shop only when that shop's last request was a second ago."}
          {config.compare === "cleaned" && " Tracking parameters, #parts, the default port and capital letters in the host are removed before comparing."}
        </p>
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Crawl</PgButton>
      </div>

      {r && (
        <div className="pg-card">
          <span className="label">{label(r.config)} · {r.seconds} s</span>
          {HOSTS.map((h) => {
            const counts = r.perSecond[h.id], shut = r.blocked.includes(h.id);
            return (
              <div key={h.id} className="wc-host">
                <span className="pg-place">{h.name} · {h.pages} pages{shut && <b> · blocked you</b>}</span>
                <div className="wc-time" role="img" aria-label={`${h.name}: at most ${Math.max(...counts)} requests in one second${shut ? ", then it blocked the crawler" : ""}`}>
                  {Array.from({ length: 76 }, (_, i) => counts[Math.floor(i * Math.max(1, r.seconds / 76))] ?? 0).map((c, i) => (
                    <i key={i} className={c > POLITE ? "rude" : c ? "on" : ""} style={{ height: c ? `${Math.min(100, 12 + c * 5.5)}%` : "2px" }} />
                  ))}
                </div>
              </div>
            );
          })}
          <p className="wc-key">Each bar is one second, and its height is the number of requests. Red is more than {POLITE}. After {STRIKES} red seconds a shop blocks the crawler.</p>
        </div>
      )}

      {s.runs.length > 0 && (
        <div className="wc-scroll">
          <table className="wc-runs">
            <thead><tr><th>Your runs</th><th>Time</th><th>Pages found</th><th>Fetched again</th></tr></thead>
            <tbody>
              {s.runs.map((x) => (
                <tr key={label(x.config)}>
                  <td>{label(x.config)}</td><td>{x.seconds} s</td>
                  <td className={x.found < PAGES ? "bad" : ""}>{x.found} of {PAGES}</td>
                  <td className={x.repeats > 10 ? "bad" : ""}>{x.repeats}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {r && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your last run</span>
          <p>
            {r.blocked.length ? `One shop got ${r.peak} requests in one second. ${r.blocked.length === 3 ? "All three shops" : plural(r.blocked.length, "shop")} blocked you, and ${PAGES - r.found} of ${PAGES} pages are missing.`
              : `You found all ${PAGES} pages in ${r.seconds} s and no shop complained. The big shop had to answer ${r.largest} requests at one a second, so ${r.largest} s is the least this crawl can take.`}
            {" "}{r.repeats} of {r.fetched} fetches brought a page you already had{r.config.compare === "written" ? ", under another address." : ". Those were listed under a second path, and only the content shows that they are the same."}
          </p>
          {good && <p className="pg-takeaway">Politeness sets the speed, so more workers do not help. Fewer addresses do. Clean an address before you ask whether you know it.</p>}
        </div>
      )}

      <div className="pg-card">
        <span className="label">Four addresses, one page</span>
        <ul className="wc-urls">
          <li><code>{example.plain}</code></li>
          <li><code>{example.tracking}</code> cleaning removes the difference</li>
          <li><code>{example.spelling}</code> cleaning removes the difference</li>
          <li><code>{example.category}</code> looks like another page until you compare the content</li>
        </ul>
      </div>
      <p className="wc-key">Assumed: every fetch takes one second, and links to one page come in several forms.</p>

      <PgSources links={[
        { title: "a frontier simulator with per-host delays", href: "https://crawlpilot.tech/blog/system-design-web-crawler" },
        { title: "the report High-Performance Web Crawling", href: "https://marc.najork.org/papers/src173.pdf" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wc-set { display: flex; flex-wrap: wrap; gap: 10px 16px; }
.wc-set > div { display: grid; gap: 4px; justify-items: start; }
.wc-host { display: grid; gap: 3px; min-width: 0; }
.wc-host b { color: var(--pain); }
.wc-time { display: grid; grid-template-columns: repeat(76, minmax(0, 1fr)); gap: 1px; align-items: end; height: 34px; border-bottom: 1px solid var(--line); }
.wc-time i { display: block; background: var(--line); }
.wc-time .on { background: var(--accent); }
.wc-time .rude { background: var(--pain); }
.wc-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
.wc-scroll { overflow-x: auto; }
.wc-runs { width: 100%; border-collapse: collapse; font-size: .88rem; font-variant-numeric: tabular-nums; }
.wc-runs th { text-align: left; font-family: var(--f-code); font-size: .62rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.wc-runs th, .wc-runs td { padding: 4px 8px 4px 0; border-bottom: 1px solid var(--line); vertical-align: top; }
.wc-runs .bad { color: var(--pain); font-weight: 600; }
.wc-urls { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: .9rem; }
.wc-urls code { overflow-wrap: anywhere; }
`;
