"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COMFORT, card, css, init, place, step, why, type Scale, type Way } from "./model";

const CARD = `<article class="card"><div class="pic"></div><div class="txt"><h2>Travel mug</h2><p>Keeps tea hot for six hours. Fits under most coffee machines.</p></div></article>`;
const PAGE = `<!doctype html><html lang="en"><head><title>Shop page</title><style id="s"></style></head><body><div class="page"><div class="main">${CARD}</div><div class="side">${CARD}</div></div></body></html>`;
const TOKENS: [string, string][] = [["bg", "--surface"], ["deep", "--surface-2"], ["ink", "--ink"], ["hl", "--hl"], ["accent", "--accent"]];

export default function ContainerPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const frame = useRef<HTMLIFrameElement>(null), hold = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(600);
  const [real, setReal] = useState({ height: 260, cut: 0, text: 0 });
  const [loaded, setLoaded] = useState(0);

  useEffect(() => {
    const ro = new ResizeObserver((e) => setAvail(e[0].contentRect.width));
    if (hold.current) ro.observe(hold.current);
    return () => ro.disconnect();
  }, []);

  const draw = useCallback(() => {
    const doc = frame.current?.contentDocument, tag = doc?.getElementById("s");
    if (!doc || !tag) return;
    const look = getComputedStyle(hold.current!);
    tag.textContent = css(s, TOKENS.map(([a, b]) => `--${a}: ${look.getPropertyValue(b)};`).join(" "));
    const cards = [...doc.querySelectorAll<HTMLElement>(".card")];
    setReal({
      height: Math.ceil(doc.querySelector(".page")!.getBoundingClientRect().height),
      cut: cards.filter((c) => c.scrollHeight > c.clientHeight + 1).length,
      text: Math.round(doc.querySelector(".side .txt")!.getBoundingClientRect().width),
    });
  }, [s]);
  useEffect(draw, [draw, loaded, avail]);

  const zoom = Math.min(1, avail / s.win);
  const side = card(s, "sidebar"), main = card(s, "main");
  const fits = side.ok && real.cut === 0;

  return (
    <PgFrame title="One card, two places" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The card puts picture and text side by side when the window has at least 600 px. The window has 1000 px and the sidebar 290 px. What does the card in the sidebar do?"
        options={[{ value: "side", label: "Side by side" }, { value: "stack", label: "One below the other" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.revealed} answer="side"
        explain="The media query sees the window only. The narrow place never enters the question."
      />
      {!s.revealed && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "look" })}>Show the page</PgButton></div>}

      <div className="pg-card">
        <span className="label">A window of {s.win} px{zoom < 1 ? `, shown at ${Math.round(zoom * 100)}%` : ""}</span>
        <div ref={hold} className="wrc-hold" style={{ height: Math.max(real.height, 120) * zoom }}>
          <iframe ref={frame} title="The shop page with the same card in the main part and in the sidebar" srcDoc={PAGE} tabIndex={-1} onLoad={() => setLoaded((n) => n + 1)}
            style={{ width: s.win, height: Math.max(real.height, 120), transform: `scale(${zoom})`, visibility: s.revealed ? "visible" : "hidden" }} />
        </div>
        <PgChoice<Way> label="What the card asks" value={s.way} options={[{ value: "media", label: "ask the window: @media" }, { value: "container", label: "ask the place: @container" }]} onChange={(way) => dispatch({ type: "way", way })} />
        <label className="wrc-range"><span>Edge of the sidebar: <b>{s.side} px</b></span><input type="range" min={180} max={500} step={5} value={s.side} onChange={(e) => dispatch({ type: "side", side: Number(e.target.value) })} aria-valuetext={`${s.side} pixels`} /></label>
        <label className="wrc-range"><span>Window: <b>{s.win} px</b></span><input type="range" min={320} max={1200} step={10} value={s.win} onChange={(e) => dispatch({ type: "win", win: Number(e.target.value) })} aria-valuetext={`${s.win} pixels`} /></label>
        <div className="wrc-row">
          <PgChoice<string> label="Text size" value={String(s.scale)} options={[{ value: "1", label: "text 100%" }, { value: "1.5", label: "150%" }, { value: "2", label: "200%" }]} onChange={(v) => dispatch({ type: "scale", scale: Number(v) as Scale })} />
          <button className="pg-btn wrc-t" aria-pressed={s.fixed} onClick={() => dispatch({ type: "fixed" })}>{s.fixed ? "Remove the fixed height" : "Give the cards a fixed height"}</button>
        </div>
      </div>

      {s.revealed && (
        <div className="pg-card" aria-live="polite">
          <span className="label">The card in the sidebar</span>
          <dl className="pg-stats">
            <div><dt>Its place</dt><dd>{place(s, "sidebar")} px</dd></div>
            <div><dt>Columns</dt><dd>{side.columns}</dd></div>
            <div className={side.ok ? "" : "bad"}><dt>Text column</dt><dd>{real.text} px, {side.em.toFixed(1)} em</dd></div>
            <div className={real.cut ? "bad" : ""}><dt>Cards with cut text</dt><dd>{real.cut} of 2</dd></div>
          </dl>
          <p className="pg-explain">{why(s)} {!side.ok && `Below about ${COMFORT} em a line holds one or two words.`}{real.cut > 0 && " A box with a fixed height cannot grow with the text."}</p>
          <p className="pg-note">The same card in the main part has {place(s, "main")} px and uses {main.columns} {main.columns === 1 ? "column" : "columns"}.</p>
        </div>
      )}
      {s.seen.media !== null && s.seen.container !== null && (
        <div className="pg-result">
          <span className="label">Your two versions</span>
          <p>In your sidebar, the last text column was {s.seen.media} em wide when the card asked the window, and {s.seen.container} em when it asked its place.</p>
          <p className="pg-takeaway">{fits ? "The component now carries its own rule and can move anywhere. The window is a question for the page, and not for the card." : "This setting still does not fit. See which question the card asks, and whether something stops it from growing."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "MDN, CSS container queries", href: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries" },
        { title: "W3C, Understanding Resize Text", href: "https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html" },
      ]} />
      <p className="pg-note">The page runs in a real frame, so both kinds of query are answered by your browser.</p>
    </PgFrame>
  );
}

const CSS = `
.wrc-hold { width: 100%; overflow: hidden; border: 1px solid var(--ink-2); background: var(--surface); }
.wrc-hold iframe { display: block; border: 0; transform-origin: 0 0; }
.wrc-range { display: grid; gap: 3px; font-size: .92rem; }
.wrc-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.wrc-t[aria-pressed="true"] { background: var(--pain-bg); border-color: var(--pain); }
`;
