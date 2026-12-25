"use client";
import { useEffect, useRef, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { css, decide, init, ruleOf, step, type Id, type Layer, type StepName } from "./model";

const STEP_TEXT: Record<StepName, string> = {
  importance: "Important?", layer: "Which layer is later?", specificity: "Which selector is stronger?", order: "Which one comes last?",
};

/** A real page in a shadow root, so that only the five rules can style the button. */
function RealButton({ sheet, onRead }: { sheet: string; onRead: (id: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" });
    root.innerHTML = `<style></style><div id="shop"><div class="card"><button class="btn buy" type="button">Buy now</button></div></div>`;
    root.querySelector("style")!.textContent =
      `${sheet}\n.btn { color: #fff; border: 0; padding: 12px 26px; font: 600 1rem system-ui, sans-serif; } .btn:focus-visible { outline: 3px solid currentColor; outline-offset: -6px; }`;
    onRead(getComputedStyle(root.querySelector("button")!).getPropertyValue("--won").trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);
  return <div ref={host} />;
}

export default function CascadePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [real, setReal] = useState("");
  const o = decide(s), won = ruleOf(o.winner);

  return (
    <PgFrame title="Five rules, one button" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<Id>
        question="Five rules match the buy button, and the files are loaded from top to bottom. No rule is in a layer. Which one colours the button?"
        options={(["A", "B", "C", "D", "E"] as Id[]).map((id) => ({ value: id, label: `${id} ${ruleOf(id).selector}` }))}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.started} answer="B"
        explain="With no layers, the step that decides is specificity. B has an id, and no number of classes makes up for that. E comes last and is never asked about it."
      />
      {!s.started && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Show the button</PgButton></div>}

      <div className="pg-card">
        <span className="label">The rules, in the order of the files</span>
        <p className="wcs-names"><code>@layer {s.names.join(", ")};</code> <PgButton onClick={() => dispatch({ type: "swapNames" })}>Swap the names</PgButton></p>
        <ol className="wcs-rules">
          {s.order.map((id, i) => {
            const r = ruleOf(id), important = s.important.includes(id);
            return (
              <li key={id} className={s.started && o.winner === id ? "won" : ""}>
                <span className="wcs-chip" style={{ background: r.color }}>{id}</span>
                <span className="wcs-sel"><code>{r.selector}</code><small>{r.from === "library" ? "library" : "ours"} · {r.colorName} · {r.spec.join(",")}</small></span>
                <span className="wcs-ctl">
                  <PgChoice<Layer> label={`Layer of rule ${id}`} value={s.layers[id]} onChange={(layer) => dispatch({ type: "layer", id, layer })}
                    options={[{ value: "library", label: "library" }, { value: "app", label: "app" }, { value: "none", label: "no layer" }]} />
                  <button className="wcs-bang" aria-pressed={important} onClick={() => dispatch({ type: "important", id })} aria-label={`!important on rule ${id}`}>!important</button>
                  <span className="wcs-move">
                    <button aria-label={`Move rule ${id} up`} disabled={i === 0} onClick={() => dispatch({ type: "move", id, by: -1 })}>↑</button>
                    <button aria-label={`Move rule ${id} down`} disabled={i === s.order.length - 1} onClick={() => dispatch({ type: "move", id, by: 1 })}>↓</button>
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "libraryLayer" })}>Put the library into its layer</PgButton></div>
      </div>

      {s.started && (
        <div className="pg-sides">
          <div className="pg-side">
            <header><h4>Your browser</h4><span className="pg-status done">rule {real || "?"}</span></header>
            <RealButton sheet={css(s)} onRead={setReal} />
            <p className="pg-note">A real button with these five rules, and nothing else, on it.</p>
          </div>
          <div className="pg-side" aria-live="polite">
            <header><h4>Who is left</h4></header>
            <ol className="wcs-steps">
              {(["importance", "layer", "specificity", "order"] as StepName[]).map((name) => {
                const st = o.steps.find((x) => x.name === name);
                return (
                  <li key={name} className={!st ? "skipped" : o.decidedBy === name ? "decided" : ""}>
                    <span>{STEP_TEXT[name]}</span>
                    <b>{st ? st.left.map((id) => <i key={id} className="wcs-chip" style={{ background: ruleOf(id).color }}>{id}</i>) : "not asked"}</b>
                  </li>
                );
              })}
            </ol>
            <p className="pg-explain">Rule {o.winner} wins. The question “{STEP_TEXT[o.decidedBy]}” decided it.</p>
          </div>
        </div>
      )}

      {s.solved && (
        <div className="pg-result">
          <span className="label">Without !important</span>
          <p>Your rule {s.solved.id}, <code>{ruleOf(s.solved.id).selector}</code>, has a specificity of {ruleOf(s.solved.id).spec.join(",")}. It beat B with {ruleOf("B").spec.join(",")}, after {s.changes} {s.changes === 1 ? "change" : "changes"}.</p>
          <p className="pg-takeaway">{s.important.length ? "An important rule is compared with other important rules only, and there the earlier layer wins." : `Now ${won.from === "ours" ? "ours" : "the library's"} is on the button. When layers differ, the browser does not look at the selectors at all.`}</p>
        </div>
      )}
      <PgSources links={[
        { title: "MDN, Introduction to the CSS cascade", href: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascade/Introduction" },
        { title: "web.dev, Learn CSS", href: "https://web.dev/learn/css/the-cascade" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wcs-names { margin: 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.wcs-rules, .wcs-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.wcs-rules li { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; }
.wcs-rules li.won { border-color: var(--good); background: var(--good-bg); }
.wcs-chip { display: inline-grid; place-items: center; width: 24px; height: 24px; color: #fff; font-family: var(--f-code); font-size: .74rem; font-weight: 600; font-style: normal; }
.wcs-sel { display: grid; gap: 1px; flex: 1 1 10em; min-width: 0; }
.wcs-sel code { background: none; padding: 0; overflow-wrap: anywhere; }
.wcs-sel small { color: var(--ink-2); font-size: .76rem; }
.wcs-ctl { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.wcs-bang { border: 1px solid var(--line); background: var(--bg); font-family: var(--f-code); font-size: .7rem; padding: 6px 7px; }
.wcs-bang[aria-pressed="true"] { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
.wcs-move { display: inline-flex; gap: 2px; }
.wcs-move button { border: 1px solid var(--line); background: var(--bg); min-width: 28px; min-height: 28px; padding: 0; }
.wcs-move button:disabled { opacity: .35; }
.wcs-steps li { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 32px; border-left: 3px solid var(--line); padding: 2px 8px; font-size: .92rem; }
.wcs-steps li b { display: inline-flex; gap: 3px; font-weight: 500; font-size: .8rem; }
.wcs-steps li.decided { border-left-color: var(--good); background: var(--good-bg); }
.wcs-steps li.skipped { color: var(--ink-2); }
`;
