"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AT, H, LATE, init, layout, load, none, step, type Late } from "./model";

const NAME: Record<Late, string> = { font: "font", photo: "photo", ad: "advert", banner: "cookie banner" };
const FIX: Record<Late, [string, string]> = {
  photo: ["Write the size into the img tag", "width and height"],
  ad: ["Keep a place for the advert", "min-height: 100px"],
  banner: ["Lay the banner over the lower edge", "position: fixed"],
  font: ["Fit the size of the stand-in font", "size-adjust"],
};
const pct = (n: number) => `${(n / H) * 100}%`;
const num = (n: number) => n.toFixed(2);

export default function StabilityPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const here = LATE.slice(0, s.here), boxes = layout(here, s.held);
  const now = load(s.held), last = s.here ? now.moves[s.here - 1] : null;
  const done = s.here === LATE.length;
  const base = s.runs.find((r) => LATE.every((l) => !r.held[l]));
  const best = [...s.runs].sort((a, b) => a.score - b.score)[0];
  const next = LATE[s.here];

  return (
    <PgFrame title="A page that stands still" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<Late>
        question="A photo, an advert, a cookie banner and a font arrive late. Which one adds most to the shift score of this page?"
        options={(["photo", "ad", "banner", "font"] as Late[]).map((l) => ({ value: l, label: `The ${NAME[l]}` }))}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.runs.length > 0} answer="photo"
        explain={`Without a size it had no space at all. It pushes everything below it 200 pixels down and adds ${num(load(none).moves[1].score)} on its own. Two numbers in the tag prevent that.`}
      />
      <div className="wls-both">
        <div className={`wls-window${reduced ? "" : " wls-move"}`} role="img" aria-label={`The page after ${s.here} of 4 late things. The button is ${boxes.find((b) => b.id === "button")!.y} pixels from the top.`}>
          {boxes.map((b) => {
            const waits = (b.id === "photo" || b.id === "ad") && !here.includes(b.id);
            return b.h > 0 && <div key={b.id} className={`wls-${b.id}${waits ? " wls-held" : ""}`} style={{ top: pct(b.y), height: pct(b.h) }}><span>{waits ? "held free" : b.id === "button" ? "Read on" : b.id === "title" ? "The Daily" : b.id === "headline" ? "River path opens again" : b.id === "ad" ? "advert" : b.id === "text" ? "" : b.id}</span></div>;
          })}
          {here.includes("banner") && s.held.banner && <div className="wls-banner" style={{ top: pct(H - 80), height: pct(80) }}><span>banner</span></div>}
        </div>
        <div className="pg-card wls-side">
          <span className="label">Hold the space</span>
          {(["photo", "ad", "banner", "font"] as Late[]).map((l) => (
            <label key={l} className="wls-check"><input type="checkbox" checked={s.held[l]} onChange={() => dispatch({ type: "hold", late: l })} /><span>{FIX[l][0]}<small>{FIX[l][1]}</small></span></label>
          ))}
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "next" })}>{done ? "Load the page again" : `Let the ${NAME[next]} arrive`}</PgButton></div>
          <p className="pg-explain" aria-live="polite">{last ? <>{(AT[last.late] / 1000).toFixed(1)} s: the {NAME[last.late]} is here. {last.px ? `The button moved ${Math.abs(last.px)} px ${last.px > 0 ? "down" : "up"}. This jump adds ${num(last.score)}.` : "The button stayed where it was."}</> : "The text is there, and the button can be pressed. Four things are still on their way."}</p>
        </div>
      </div>
      {done && (
        <div className="pg-card" aria-live="polite">
          <div className="pg-stats">
            <div className={now.score > 0.1 ? "bad" : ""}><b>{num(now.score)}</b><span>shift score, good up to 0.10</span></div>
            <div className={now.wrong ? "bad" : ""}><b>{now.wrong} of 100</b><span>readers press something else</span></div>
          </div>
        </div>
      )}
      {base && s.runs.length > 1 && best.score < base.score && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your page</span>
          <p>You brought the score from {num(base.score)} to {num(best.score)}, and the wrong presses from {base.wrong} to {best.wrong} of 100. You held {LATE.filter((l) => best.held[l]).length} of 4 spaces.</p>
          <p className="pg-takeaway">{best.score > 0.1 ? "Something still pushes the button. Load the page again and look at which jump is left." : "Everything arrives as late as before. The page is calm because the space was there first."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "web.dev, Cumulative Layout Shift", href: "https://web.dev/articles/cls" },
        { title: "web.dev, Optimize Cumulative Layout Shift", href: "https://web.dev/articles/optimize-cls" },
        { title: "MDN, aspect-ratio", href: "https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio" },
      ]} />
      <p className="pg-note">A small simulation. The page and the times are made up, and the 100 readers are spread evenly over the first seconds. The score is calculated in the way browsers do it, with whole rows.</p>
    </PgFrame>
  );
}

const CSS = `
.wls-both { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 14px; align-items: start; }
.wls-window { position: relative; width: 100%; max-width: 210px; aspect-ratio: 360 / 640; overflow: hidden; border: 1px solid var(--ink-2); background: var(--surface); font-size: .78rem; }
.wls-window > div { position: absolute; left: 0; width: 100%; display: grid; place-items: center; padding: 2px; }
.wls-window > div > span { width: 100%; height: 100%; display: grid; place-items: center; line-height: 1.2; text-align: center; }
.wls-move > div { transition: top .25s; }
.wls-title { border-bottom: 1px solid var(--line); font-weight: 600; }
.wls-photo > span { background: var(--surface-2); border: 1px solid var(--line); }
.wls-ad > span { border: 1px solid var(--pain); color: var(--pain); background: var(--surface); }
.wls-window .wls-held > span { border: 1px dashed var(--ink-2); background: none; color: var(--ink-2); }
.wls-button > span { background: var(--accent); color: var(--surface); font-weight: 600; }
.wls-banner { background: var(--ink); color: var(--surface); }
.wls-text > span { background: repeating-linear-gradient(var(--line) 0 2px, transparent 2px 11px); margin-top: 8px; }
.wls-side { min-width: 0; }
.wls-check { display: flex; gap: 9px; align-items: flex-start; font-size: .92rem; min-height: 32px; cursor: pointer; }
.wls-check input { accent-color: var(--accent); width: 17px; height: 17px; margin-top: 3px; flex: none; }
.wls-check small { display: block; font-size: .78rem; color: var(--ink-2); font-family: var(--f-code); }
@media (max-width: 560px) { .wls-both { grid-template-columns: minmax(0, 1fr); } .wls-window { margin: auto; } }
`;
