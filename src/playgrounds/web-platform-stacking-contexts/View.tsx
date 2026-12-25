"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MENU_LEVELS, TOTAL_Z, explain, front, init, isContext, step, tree, type Node, type State, type Way } from "./model";

const WAY: Record<Way, string> = { transform: "removing what started the context", raise: "raising the whole card", top: "the top layer" };
const NAME: Record<string, string> = { page: "page", card: "order card", menu: "menu", total: "total bar" };

function Branch({ n }: { n: Node }) {
  const inner = n.children.flatMap((c) => (isContext(c) ? [c] : [c, ...c.children]));
  return (
    <li>
      <span className="wsc-node"><b>{NAME[n.name]}</b> <code>{n.name === "page" ? "root" : `z ${n.z}`}</code>{n.name === "card" && <small>{isContext(n) ? `context: ${n.why.join(", ")}` : "no context, its children go one level up"}</small>}</span>
      {isContext(n) && inner.length > 0 && <ul>{inner.map((c) => <Branch key={c.name} n={c} />)}</ul>}
    </li>
  );
}

function Scene({ s, onHit }: { s: State; onHit: (hit: string | null) => void }) {
  const place = useRef<HTMLDivElement>(null), menu = useRef<HTMLDivElement>(null), total = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<CSSProperties>({ visibility: "hidden" });

  const refresh = useCallback(() => {
    const p = place.current, t = total.current;
    if (!p || !t) return;
    const r = p.getBoundingClientRect(), tr = t.getBoundingClientRect();
    if (s.top) setAt({ left: r.left, top: r.top, visibility: r.top < 70 || r.bottom > innerHeight ? "hidden" : "visible" });
    // ask the browser what is in front where the two overlap
    const el = document.elementFromPoint(r.left + r.width / 2, tr.top + 12);
    onHit(el && menu.current?.contains(el) ? "menu" : el && t.contains(el) ? "total" : null);
  }, [s.top, onHit]);

  useEffect(() => {
    const m = menu.current;
    if (s.top && m && "showPopover" in m && !m.matches(":popover-open")) m.showPopover();
    refresh();
    const id = requestAnimationFrame(refresh);
    addEventListener("scroll", refresh, { passive: true });
    addEventListener("resize", refresh);
    return () => { cancelAnimationFrame(id); removeEventListener("scroll", refresh); removeEventListener("resize", refresh); };
  }, [s, refresh]);

  const card: CSSProperties = { transform: s.transform ? "translateY(0)" : undefined, opacity: s.opacity ? 0.99 : undefined, zIndex: s.cardZ };
  const inside = (
    <div key={s.top ? "top" : "in"} ref={menu} popover={s.top ? "manual" : undefined} className={"wsc-menu" + (s.top ? " top" : "")} style={s.top ? at : { zIndex: s.menuZ }}>
      <span>Print</span><span>Change address</span><span>Cancel order</span>
    </div>
  );
  return (
    <div className="wsc-scene" role="img" aria-label={`Order card with an open menu above a total bar. In front: ${NAME[front(s)]}`}>
      <div className="wsc-card" style={card}>
        <span>Order 4182</span><span className="wsc-btn">Actions ▾</span>
        <div ref={place} className="wsc-place" />
        {inside}
      </div>
      <div ref={total} className="wsc-total"><span>Total</span><b>€ 84.20</b></div>
    </div>
  );
}

export default function StackingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [hit, setHit] = useState<string | null>(null);
  const f = front(s);

  return (
    <PgFrame title="The menu that will not come forward" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`The menu is inside a card that has transform: translateY(0). The total bar has z-index ${TOTAL_Z}. You raise the menu from 10 to 9999. What is in front?`}
        options={[{ value: "menu", label: "The menu" }, { value: "total", label: "The total bar" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.revealed} answer="total"
        explain="The transform makes the card a group of its own. The page compares the card with the bar and never sees the menu's number."
      />
      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>The scene</h4><span className={"pg-status" + (f === "menu" ? " done" : "")}>{f === "menu" ? "menu in front" : "menu behind"}</span></header>
          <Scene s={s} onHit={setHit} />
          <p className="pg-note" aria-live="polite">{hit ? `Your browser says: a click on “Cancel order” hits the ${NAME[hit]}.` : "Scroll the scene into view to ask your browser what a click would hit."}</p>
          <div className="wsc-set"><code>.menu z-index</code>
            <PgChoice<string> label="z-index of the menu" value={String(s.menuZ)} options={MENU_LEVELS.map((z) => ({ value: String(z), label: z.toLocaleString("en") }))} onChange={(z) => dispatch({ type: "menuZ", z: Number(z) })} /></div>
          <div className="wsc-set"><code>.card</code>
            <div className="pg-actions">
              <button className="pg-btn wsc-t" aria-pressed={s.transform} onClick={() => dispatch({ type: "transform" })}>transform: translateY(0)</button>
              <button className="pg-btn wsc-t" aria-pressed={s.opacity} onClick={() => dispatch({ type: "opacity" })}>opacity: 0.99</button>
            </div>
            <PgChoice<string> label="z-index of the card" value={String(s.cardZ)} options={[{ value: "auto", label: "z-index: auto" }, { value: "1", label: "1" }, { value: "3", label: "3" }]} onChange={(z) => dispatch({ type: "cardZ", z: z === "auto" ? "auto" : (Number(z) as 1 | 3) })} /></div>
          <PgButton primary={!s.top} onClick={() => dispatch({ type: "top" })}>{s.top ? "Back into the card" : "Open the menu in the top layer"}</PgButton>
        </div>
        <div className="pg-side">
          <header><h4>The stacking tree</h4></header>
          <ul className="wsc-tree"><Branch n={tree(s)} />{s.top && <li><span className="wsc-node top"><b>top layer</b> <code>menu</code></span></li>}</ul>
          <p className="pg-explain" aria-live="polite">{explain(s)}</p>
          <dl className="pg-stats wsc-stats">
            <div className={s.numbers ? "bad" : ""}><dt>Numbers tried in vain</dt><dd>{s.numbers}</dd></div>
            <div><dt>Ways that worked</dt><dd>{s.ways.length} of 3</dd></div>
          </dl>
        </div>
      </div>
      {s.ways.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What brought it forward</span>
          <p>You tried {s.numbers} {s.numbers === 1 ? "number" : "numbers"} without effect. What worked: {s.ways.map((w) => WAY[w]).join(", ")}.</p>
          <p className="pg-takeaway">{s.ways.includes("raise") && s.ways.length === 1 ? "Raising the card works, and now the whole card lies in front of the bar. Look for a way that moves only the menu." : "When a number has no effect, stop raising it. Go up from the element and find the ancestor that starts the context."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "MDN, Stacking context", href: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Positioned_layout/Stacking_context" },
        { title: "Josh W. Comeau, What the heck, z-index??", href: "https://www.joshwcomeau.com/css/stacking-contexts/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wsc-scene { position: relative; isolation: isolate; border: 1px solid var(--line); background: var(--surface-2); padding: 12px; height: 210px; }
.wsc-card { position: relative; display: flex; justify-content: space-between; align-items: center; gap: 8px; background: var(--surface); border: 1px solid var(--ink-2); padding: 14px 12px; height: 84px; font-size: .95rem; }
.wsc-btn { border: 1px solid var(--ink-2); padding: 4px 9px; font-size: .84rem; }
.wsc-place, .wsc-menu { position: absolute; right: 12px; top: 58px; width: 158px; height: 116px; }
.wsc-place { visibility: hidden; }
.wsc-menu { display: grid; margin: 0; padding: 0; background: var(--hl); color: var(--ink); border: 2px solid var(--accent); font-size: .88rem; }
.wsc-menu.top { position: fixed; right: auto; bottom: auto; }
.wsc-menu span { padding: 7px 10px; border-top: 1px solid var(--line); line-height: 1.35; }
.wsc-menu span:first-child { border-top: 0; }
.wsc-total { position: absolute; left: 12px; right: 12px; bottom: 20px; z-index: 2; display: flex; justify-content: space-between; align-items: center; height: 62px; padding: 0 12px; background: var(--ink); color: var(--bg); }
.wsc-set { display: grid; gap: 5px; justify-items: start; }
.wsc-t[aria-pressed="true"] { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
.wsc-t { font-family: var(--f-code); font-size: .72rem; }
.wsc-tree, .wsc-tree ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.wsc-tree ul { margin: 6px 0 0 8px; padding-left: 14px; border-left: 2px solid var(--line); }
.wsc-node { display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 5px 9px; font-size: .92rem; }
.wsc-node small { flex-basis: 100%; color: var(--ink-2); font-size: .78rem; }
.wsc-node.top { border: 1px dashed var(--accent); }
.wsc-stats { grid-template-columns: 1fr 1fr; }
`;
