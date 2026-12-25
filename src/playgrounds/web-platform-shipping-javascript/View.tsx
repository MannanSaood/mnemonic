"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KEYS, bundle, graph, init, path, same, step, type Choice } from "./model";

const NAME: Record<keyof Choice, [string, string]> = {
  admin: ["Load the admin page when it is opened", 'import("./admin")'],
  map: ["Load the map when somebody clicks", 'import("./map")'],
  direct: ["Import the button directly", '"./ui/button" and not "./ui/index"'],
  apart: ["Put the framework into its own file", "a setting of the bundler"],
};
const short: Record<keyof Choice, string> = { admin: "admin later", map: "map later", direct: "direct imports", apart: "framework apart" };
const title = (c: Choice) => KEYS.filter((k) => c[k]).map((k) => short[k]).join(", ") || "one file for all";
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export default function ShippingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const now = s.runs.find((r) => same(r.choice, s.choice));
  const g = graph(s.choice), files = bundle(s.choice), way = path(g, s.look);
  const base = s.runs.find((r) => KEYS.every((k) => !r.choice[k]));
  const best = [...s.runs].sort((a, b) => a.result.first - b.result.first || a.result.again - b.result.again)[0];
  const max = Math.max(1, ...s.runs.map((r) => r.result.first));
  const later = files.filter((f) => f.name !== "start" && f.name !== "framework");

  return (
    <PgFrame title="What is in the first file?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<"gone" | "stays">
        question="The admin page draws a chart. The start page does not. You load the admin page only when somebody opens it. Is the chart library gone from the first file?"
        options={[{ value: "gone", label: "Yes, only admin needs it" }, { value: "stays", label: "No, it is still in there" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.runs.some((r) => r.choice.admin && !r.choice.direct)} answer="stays"
        explain="The shop takes its button from ui/index. That file also names the chart, so there is still a path from the start to the chart library."
      />
      <div className="pg-card">
        <span className="label">Your build</span>
        {KEYS.map((k) => (
          <label key={k} className="wsj-check"><input type="checkbox" checked={s.choice[k]} onChange={() => dispatch({ type: "toggle", key: k })} /><span>{NAME[k][0]}<small>{NAME[k][1]}</small></span></label>
        ))}
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "build" })}>Build it</PgButton></div>
        <p className="pg-explain" aria-live="polite">{now ? `The first visit loads ${now.result.first} kB of script. A slow phone needs ${sec(now.result.ms)} to load and run it.` : s.runs.length ? "Not built with these settings yet." : "Build it as it is first."}</p>
      </div>

      {now && (
        <div className="pg-card">
          <span className="label">The files. Press a module to see why it is there.</span>
          {files.map((f) => (
            <div key={f.name} className="wsj-file"><p><b>{f.name}.js</b> {f.kB} kB{later.includes(f) ? ", loaded later" : ""}</p>
              <div className="wsj-mods">{[...f.modules].sort((a, b) => g[b].kB - g[a].kB).map((m) => <button key={m} aria-pressed={m === s.look} className={g[m].kB >= 100 ? "wsj-big" : ""} onClick={() => dispatch({ type: "look", name: m })}>{m} {g[m].kB}</button>)}</div>
            </div>
          ))}
          <p className="pg-explain" aria-live="polite">{way ? <>{s.look} is loaded at the start: <code>{way.join(" > ")}</code></> : files.some((f) => f.modules.includes(s.look)) ? `${s.look} is not loaded at the start. No static path leads there.` : `${s.look} is in no file. Nobody imports it any more.`}</p>
        </div>
      )}

      {s.runs.length > 0 && (
        <div className="pg-card">
          <span className="label">Your builds</span>
          <ul className="wsj-runs">
            {s.runs.map((r) => (
              <li key={title(r.choice)} className={r === now ? "wsj-now" : ""}><span>{title(r.choice)}</span>
                <div className="wsj-bar"><i style={{ width: `${(r.result.first / max) * 100}%` }} /></div>
                <small>first visit {r.result.first} kB, {sec(r.result.ms)}; next visit after a small release {r.result.again} kB</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      {base && s.runs.length > 1 && (best.result.first < base.result.first || s.runs.some((r) => r.result.again < base.result.again)) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your best build</span>
          <p>First visit: {base.result.first} kB before, {best.result.first} kB now. On the slow phone, {sec(base.result.ms)} became {sec(best.result.ms)}. After a release, people who come back load {best.result.again} kB.</p>
          <p className="pg-takeaway">{!best.choice.direct && best.choice.admin ? "Splitting the page off was not enough. Press chart-lib to see which path still holds it."
            : best.result.first > 200 ? "Something large still has a static path from the start. Follow it, and cut it at one place."
            : best.result.again < best.result.first ? "Only what the first page needs is loaded, and a small release does not send the framework again." : "Only what the first page needs is loaded. A small release still sends the framework again, because it is in the same file."}</p>
        </div>
      )}
      <PgSources links={[
        { title: "web.dev, Reduce JavaScript payloads with code splitting", href: "https://web.dev/articles/reduce-javascript-payloads-with-code-splitting" },
        { title: "MDN, import()", href: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import" },
        { title: "webpack, Tree Shaking", href: "https://webpack.js.org/guides/tree-shaking/" },
      ]} />
      <p className="pg-note">A small simulation. The shop, the sizes and the phone are made up. The bundler here keeps every module that an index file names, because it does not know that they can be left out safely.</p>
    </PgFrame>
  );
}

const CSS = `
.wsj-check { display: flex; gap: 9px; align-items: flex-start; font-size: .92rem; min-height: 32px; cursor: pointer; }
.wsj-check input { accent-color: var(--accent); width: 17px; height: 17px; margin-top: 3px; flex: none; }
.wsj-check small { display: block; font-size: .78rem; color: var(--ink-2); font-family: var(--f-code); overflow-wrap: anywhere; }
.wsj-file { border: 1px solid var(--line); background: var(--surface); padding: 7px 9px; display: grid; gap: 5px; }
.wsj-file p { margin: 0; font-size: .88rem; }
.wsj-mods { display: flex; flex-wrap: wrap; gap: 5px; }
.wsj-mods button { font-family: var(--f-code); font-size: .78rem; min-height: 30px; padding: 3px 8px; border: 1px solid var(--line); background: var(--surface-2); }
.wsj-mods button.wsj-big { border-color: var(--pain); }
.wsj-mods button[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
.wsj-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; font-size: .9rem; }
.wsj-runs li { display: grid; gap: 3px; margin: 0; }
.wsj-runs li.wsj-now span { font-weight: 600; }
.wsj-runs small { color: var(--ink-2); font-size: .8rem; }
.wsj-bar { height: 12px; background: var(--surface-2); }
.wsj-bar i { display: block; height: 100%; background: var(--accent); }
`;
