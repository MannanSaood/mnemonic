"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { init, judge, step, type Measure, type Text } from "./model";

const EMPTY: Measure = { frame: 0, card: 0, item: 0, scroll: 0, textRight: 0, itemRight: 0, buttonRight: 0, cut: false };

export default function BoxesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const frame = useRef<HTMLDivElement>(null);
  const [m, setM] = useState<Measure>(EMPTY);
  const [width, setWidth] = useState(0); // of the page around the frame

  useEffect(() => {
    const seen = new ResizeObserver(() => setWidth(frame.current?.clientWidth ?? 0));
    if (frame.current) seen.observe(frame.current);
    return () => seen.disconnect();
  }, []);

  useLayoutEffect(() => {
    const f = frame.current;
    if (!f) return;
    f.scrollLeft = 0;
    const q = (c: string) => f.querySelector<HTMLElement>(c)!;
    const left = f.getBoundingClientRect().left + f.clientLeft;
    const card = q(".wbo-card"), item = q(".wbo-item"), text = q(".wbo-text"), button = q(".wbo-open");
    const range = document.createRange();
    range.selectNodeContents(text);
    setM({
      frame: f.clientWidth, card: card.getBoundingClientRect().width, item: item.getBoundingClientRect().width, scroll: f.scrollWidth,
      textRight: s.text === "dots" ? item.getBoundingClientRect().right - left : range.getBoundingClientRect().right - left,
      itemRight: item.getBoundingClientRect().right - left, buttonRight: button.getBoundingClientRect().right - left,
      cut: s.text === "dots" && text.scrollWidth > text.clientWidth + 1,
    });
  }, [s, width]);

  const v = judge(s, m);
  useEffect(() => { if (m.frame) dispatch({ type: "seen", ok: v.ok, frame: m.frame }); }, [v.ok, m.frame, s.measured, dispatch]);
  const px = (n: number) => `${Math.round(n)} px`;

  return (
    <PgFrame title="The card that is too wide" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`The card below has width: 100%, 16 px of padding and a border of 1 px, all with the browser's defaults. Its frame is ${m.frame} px wide inside. How wide is the card?`}
        options={[{ value: "less", label: px(m.frame - 34) }, { value: "same", label: px(m.frame) }, { value: "more", label: px(m.frame + 34) }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.measured} answer="more"
        explain="By default the width is the width of the content. Padding and border come on top, on both sides: 2 × 16 + 2 × 1 = 34."
      />

      <div className="pg-card">
        <span className="label">A phone, {m.frame} px wide inside</span>
        <div ref={frame} className="wbo-frame" style={{ width: s.frame, overflowX: s.hide ? "hidden" : "auto" }} tabIndex={0} role="group" aria-label="The phone screen with the customer card">
          <div className={"wbo-card" + (s.measured && !v.ok ? " bad" : "")} style={{ boxSizing: s.borderBox ? "border-box" : "content-box" }}>
            <span className="wbo-pic" aria-hidden="true">MO</span>
            <div className="wbo-item" style={{ minWidth: s.minZero ? 0 : "auto" }}>
              <div className="wbo-text" style={s.text === "break" ? { overflowWrap: "break-word" } : s.text === "dots" ? { overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" } : undefined}>{s.email || " "}</div>
            </div>
            <span className="wbo-open">Open</span>
          </div>
        </div>
        <label className="wbo-ctl"><span>Name or address</span><input value={s.email} maxLength={120} onChange={(e) => dispatch({ type: "email", email: e.target.value })} /></label>
        <label className="wbo-ctl"><span>Width of the phone</span><input type="range" min={220} max={460} value={s.frame} onChange={(e) => dispatch({ type: "frame", frame: Number(e.target.value) })} aria-valuetext={`${m.frame} pixels`} /></label>
        {!s.measured && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "measure" })}>Measure</PgButton></div>}
      </div>

      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>The CSS</h4></header>
          <div className="wbo-set"><code>.card box-sizing</code>
            <PgChoice<"c" | "b"> label="box-sizing of the card" value={s.borderBox ? "b" : "c"} options={[{ value: "c", label: "content-box" }, { value: "b", label: "border-box" }]} onChange={(x) => dispatch({ type: "borderBox", on: x === "b" })} /></div>
          <div className="wbo-set"><code>.email min-width</code>
            <PgChoice<"a" | "0"> label="min-width of the email" value={s.minZero ? "0" : "a"} options={[{ value: "a", label: "auto" }, { value: "0", label: "0" }]} onChange={(x) => dispatch({ type: "minZero", on: x === "0" })} /></div>
          <div className="wbo-set"><span>long words in .email</span>
            <PgChoice<Text> label="What happens to long words" value={s.text} options={[{ value: "normal", label: "leave" }, { value: "break", label: "break-word" }, { value: "dots", label: "cut with …" }]} onChange={(text) => dispatch({ type: "text", text })} /></div>
          <button className="pg-btn" aria-pressed={s.hide} onClick={() => dispatch({ type: "hide" })}>{s.hide ? "Show the overflow again" : "Hide the overflow on the frame"}</button>
        </div>
        <div className="pg-side" aria-live="polite">
          <header><h4>Measured</h4><span className={"pg-status" + (v.ok ? " done" : "")}>{!s.measured ? "not yet" : v.ok ? "fits" : "does not fit"}</span></header>
          {s.measured ? <>
            <dl className="pg-stats wbo-stats">
              <div className={m.card > m.frame + 0.5 ? "bad" : ""}><dt>Card</dt><dd>{px(m.card)}</dd></div>
              <div><dt>Email</dt><dd>{px(m.item)}</dd></div>
              <div className={v.sideways ? "bad" : ""}><dt>Sideways scroll</dt><dd>{px(v.sideways)}</dd></div>
              <div className={v.readable ? "" : "bad"}><dt>Address</dt><dd>{v.readable ? "readable" : "not whole"}</dd></div>
            </dl>
            <p className="pg-explain">{v.why}{!v.button && " The button cannot be reached."}</p>
          </> : <p className="pg-empty">Press Measure, or change a setting.</p>}
        </div>
      </div>

      {s.solved && (
        <div className="pg-result">
          <span className="label">Your card</span>
          <p>Your text of {s.solved.letters} letters fitted into {s.solved.frame} px after {s.solved.changes} {s.solved.changes === 1 ? "change" : "changes"}, with nothing cut off.</p>
          <p className="pg-takeaway">Say what width means, and allow the item to shrink. Then no pixel number for the text is needed, and any address fits.</p>
        </div>
      )}
      <PgSources links={[
        { title: "MDN, The box model", href: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics/Box_model" },
        { title: "CSS Flexbox, automatic minimum size", href: "https://www.w3.org/TR/css-flexbox-1/#min-size-auto" },
      ]} />
      <p className="pg-note">All numbers are measured on the card in your browser.</p>
    </PgFrame>
  );
}

const CSS = `
.wbo-frame { max-width: 100%; border: 2px solid var(--ink-2); background: var(--surface); padding: 14px 0; overflow-y: hidden; }
.wbo-card { width: 100%; display: flex; gap: 8px; align-items: center; padding: 16px; border: 1px solid var(--good); background: var(--bg); }
.wbo-card.bad { border-color: var(--pain); }
.wbo-pic { flex: none; width: 40px; height: 40px; display: grid; place-items: center; background: var(--hl); font-family: var(--f-code); font-size: .74rem; }
.wbo-item { flex: 1 1 auto; font-size: .92rem; line-height: 1.35; background: var(--surface-2); }
.wbo-open { flex: none; width: 72px; text-align: center; border: 1px solid var(--ink-2); padding: 6px 0; font-size: .86rem; background: var(--surface); }
.wbo-ctl { display: grid; gap: 3px; font-size: .92rem; }
.wbo-ctl input:not([type="range"]) { width: 100%; border: 1px solid var(--line); background: var(--surface); padding: 6px 9px; }
.wbo-set { display: grid; gap: 4px; justify-items: start; font-size: .9rem; }
.wbo-stats { grid-template-columns: 1fr 1fr; }
`;
