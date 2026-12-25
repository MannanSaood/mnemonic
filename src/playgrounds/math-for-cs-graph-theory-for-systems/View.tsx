"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CITY, H, MAX_CABLES, POS, SITES, START, W, after, cutPairs, degree, init, key, laid, spots, step, weakSpots, type Site, type State } from "./model";

const pct = (n: number, of: number) => `${(n / of) * 100}%`;
const name = (id: string) => (id.includes("-") ? `the link ${id.split("-").map((s) => CITY[s as Site]).join(" to ")}` : CITY[id as Site]);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function GraphTheoryPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const gs = after(st.links, st.down), at = spots(st.links), extra = laid(st), weak = st.checked;
  const cut = st.down ? cutPairs(gs) : 0, least = Math.min(...SITES.map((s) => degree(st.links, s)));

  return (
    <PgFrame title="Cut the network" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<NonNullable<State["guess"]>>
        question="Eight sites, eleven links, and every site has at least two of them. One site or one link fails. How many of these 19 single failures split the network?"
        options={[{ value: "none", label: "None" }, { value: "three", label: "Three" }, { value: "all", label: "More than half" }]}
        value={st.guess}
        onChange={(value) => dispatch({ type: "guess", value })}
        revealed={weak !== null}
        answer="three"
        explain="London, New York and the link between them. All traffic between the two regions goes through those three. The number of links per site does not show it."
      />
      <p className="pg-rule"><b>Tap a site or a link to take it down.</b> Then lay a cable, and see whether it helps.</p>

      <PgChoice<State["mode"]> label="What a tap does" value={st.mode} onChange={(value) => dispatch({ type: "mode", value })}
        options={[{ value: "break", label: "Take something down" }, { value: "lay", label: "Lay a cable" }]} />

      <div className="mgt-map" role="group" aria-label="Network map">
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {st.links.map((l, i) => {
            const k = key(l), [a, b] = l, off = st.down === k || st.down === a || st.down === b;
            return <line key={k} x1={POS[a].x} y1={POS[a].y} x2={POS[b].x} y2={POS[b].y} className={(off ? "off" : "") + (i >= START.length ? " new" : "") + (weak?.includes(k) ? " weak" : "")} />;
          })}
        </svg>
        {st.links.map((l, i) => {
          const k = key(l);
          return (
            <button key={k} className={"mgt-cut" + (st.down === k ? " down" : "") + (weak?.includes(k) ? " weak" : "")} style={{ left: pct(at[i].x, W), top: pct(at[i].y, H) }}
              aria-pressed={st.down === k} aria-label={`${cap(name(k))}${st.down === k ? ", down" : ""}${weak?.includes(k) ? ", single point of failure" : ""}`} onClick={() => dispatch({ type: "tap", id: k })}>×</button>
          );
        })}
        {SITES.map((s) => {
          const group = gs.findIndex((g) => g.includes(s));
          return (
            <button key={s} style={{ left: pct(POS[s].x, W), top: pct(POS[s].y, H) }}
              className={"mgt-site" + (st.down === s ? " down" : group > 0 ? " other" : "") + (st.from === s ? " from" : "") + (weak?.includes(s) ? " weak" : "")}
              aria-pressed={st.down === s || st.from === s}
              aria-label={`${CITY[s]}, ${degree(st.links, s)} links${st.down === s ? ", down" : ""}${weak?.includes(s) ? ", single point of failure" : ""}`}
              onClick={() => dispatch({ type: "tap", id: s })}>{s}</button>
          );
        })}
      </div>

      <p className={"mgt-msg" + (cut ? " bad" : "")} aria-live="polite">
        {st.note ? st.note
          : st.from ? `From ${CITY[st.from]} to where? Tap the other end.`
          : st.down ? (gs.length > 1
            ? <><b>{cap(name(st.down))} is down, and the network is in {gs.length} parts.</b> {gs.map((g) => g.join(" ")).join(" | ")}. {cut} pairs of working sites cannot reach each other.</>
            : <><b>{cap(name(st.down))} is down.</b> Every other site can still reach all the rest, some by a longer way.</>)
          : weak ? (weak.length ? <><b>{weak.length} single {weak.length === 1 ? "point" : "points"} of failure:</b> {list(weak.map(name))}.</> : <><b>No single failure splits this network.</b></>)
          : st.mode === "lay" ? "Tap the two sites that the new cable should join." : "Everything is up. All 28 pairs of sites can reach each other."}
      </p>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "check" })}>Try every single failure</PgButton>
        <PgButton disabled={!extra.length} onClick={() => dispatch({ type: "undo" })}>Take back the last cable</PgButton>
      </div>

      <dl className="pg-stats mgt-stats">
        <div><dt>Links</dt><dd>{st.links.length}</dd></div>
        <div><dt>Fewest per site</dt><dd>{least}</dd></div>
        <div className={weak?.length ? "bad" : ""}><dt>Weak spots</dt><dd>{weak ? weak.length : "?"}</dd></div>
        <div><dt>New cables</dt><dd>{extra.length} of {MAX_CABLES}</dd></div>
      </dl>

      {weak && (
        <div className="pg-result" aria-live="polite">
          <p className="pg-takeaway">
            {!extra.length
              ? <>You took down {st.tried.length} of 19 yourself, and the check tried the rest. Now lay one cable so that no single failure splits the network.</>
              : <>You laid {list(extra.map((l) => l.join("–")))}. The network has {st.links.length} links, and each site has at least {least}. {weak.length
                ? <>It still has {weak.length} weak {weak.length === 1 ? "spot" : "spots"}: {list(weak.map(name))}. {weakSpots(START).length === weak.length ? "More links inside a region change nothing between the regions." : "The second cable shares a site with the first, so that site still carries everything."}</>
                : <>Now there are two ways between the regions that share no site and no link, so any one thing can fail.{extra.length > 1 ? " One cable is enough for that. Can you find it?" : " One cable did it, because of where it goes."}</>}</>}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Bridges and Articulation Points", href: "https://napolitain.github.io/dsa/bridges-articulation-points" },
        { title: "NetworkX, articulation_points", href: "https://networkx.org/documentation/stable/reference/algorithms/generated/networkx.algorithms.components.articulation_points.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mgt-map { position: relative; width: 100%; max-width: 460px; margin: 0 auto; aspect-ratio: ${W} / ${H}; }
.mgt-map svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.mgt-map line { stroke: var(--ink-2); stroke-width: 1.6; }
.mgt-map line.new { stroke: var(--accent); stroke-width: 2.4; }
.mgt-map line.weak { stroke: var(--pain); stroke-width: 3; }
.mgt-map line.off { stroke: var(--line); stroke-dasharray: 4 4; }
.mgt-map button { position: absolute; transform: translate(-50%, -50%); padding: 0; font-family: var(--f-code); line-height: 1; }
.mgt-site { width: 40px; height: 28px; font-size: .72rem; font-weight: 700; border: 1px solid var(--accent); background: var(--surface); color: var(--ink); }
.mgt-site.other { background: var(--accent); color: var(--accent-ink); }
.mgt-site.from { outline: 3px solid var(--accent); }
.mgt-site.weak { border: 2px solid var(--pain); }
.mgt-site.down { border: 1px dashed var(--pain); background: var(--pain-bg); color: var(--pain); text-decoration: line-through; }
.mgt-cut { width: 22px; height: 22px; font-size: .8rem; border: 1px solid var(--line); background: var(--bg); color: var(--ink-2); }
.mgt-cut.weak { border-color: var(--pain); color: var(--pain); }
.mgt-cut.down { background: var(--pain-bg); border: 1px dashed var(--pain); color: var(--pain); font-weight: 700; }
.mgt-msg { margin: 0; min-height: 3em; font-size: .95rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
.mgt-msg.bad { border-left-color: var(--pain); background: var(--pain-bg); }
@media (max-width: 760px) { .mgt-stats { grid-template-columns: 1fr 1fr; } }
`;
