"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LIGHT, imageMb, init, leak, step, visibleMb, type CacheMode, type KeyMode, type State } from "./model";

type Guess = "one" | "after" | "all";
const NAMES = { tools: "the tools step", manifest: "the package files", install: "npm ci", source: "the source copy", build: "the build" };

function Result({ st }: { st: State }) {
  const a = st.firstCommit, b = st.lastCommit;
  if (!a || !b) return null;
  const improved = b.sent < a.sent;
  const key = leak(st.last);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your commits, in your numbers</span>
      <p>
        Your first code commit rebuilt {a.rebuilt} steps and sent <b>{a.sent} MB</b>.
        {improved ? <> With your order, the latest one rebuilt {b.rebuilt} and sent <b>{b.sent} MB</b>, for the same kind of change.</> : <> Move the steps that rarely change up, and commit again.</>}
        {st.last.ok && <> The image holds {imageMb(st.last)} MB, and the container sees {visibleMb(st.last)} MB of it. {key ? "The key is still inside." : "No layer has the key."}</>}
      </p>
      <p className="pg-takeaway">A step is reused only if it and every step before it are unchanged. So put what rarely changes first. A later step can only hide a file. To keep it out of the image, never let a layer end with it.</p>
    </div>
  );
}

export default function ImagesAndLayersPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const b = st.last, key = leak(b);
  const built = new Set(b.layers.map((l) => l.id));
  const top = Math.max(1, ...b.layers.map((l) => l.mb));
  const goals: [string, boolean][] = [
    ["Send more than 300 MB for one line of code", st.found.dragged],
    [`Get a code commit under ${LIGHT} MB`, st.found.light],
    ["Delete the npm cache without making the image smaller", st.found.hidden],
    ["Pass the key scan", st.found.clean],
  ];
  const headline = !b.ok ? b.error
    : b.why === "edit" ? (b.rebuilt === 0 ? "This is the image that runs now. Every layer is in the registry." : `Your edit made ${b.rebuilt} steps new, so they were built once. Now commit a line of code.`)
    : `${b.why === "code" ? "One line of code" : "One new package"}: ${b.rebuilt} steps built again, ${b.sent} MB sent, ${b.seconds} s.`;

  return (
    <PgFrame title="Order the steps" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="You change one line of code and build again. Which steps of this Dockerfile run again?"
        options={[
          { value: "one", label: "Only COPY . ." },
          { value: "after", label: "COPY . . and every step after it" },
          { value: "all", label: "All of them, with a new base image" },
        ]}
        value={guess} onChange={setGuess} revealed={st.firstCommit !== null} answer="after"
        explain={<>Each step starts from the result of the one before. When that changes, the builder cannot know that the old result still fits, so it runs the step again.</>}
      />

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "commit", what: "code" })}>Commit one line of code</PgButton>
        <PgButton onClick={() => dispatch({ type: "commit", what: "deps" })}>Add a package</PgButton>
        {!st.order.includes("manifest") && <PgButton onClick={() => dispatch({ type: "split" })}>Copy the package files before npm ci</PgButton>}
      </div>
      <p className={"kimg-msg" + (b.ok ? "" : " bad")} role="status">{headline}</p>

      <ol className="kimg-layers" aria-label="Dockerfile steps and the layers they made, first step at the top">
        {b.layers.map((l) => (
          <li key={l.id} className={(l.reused ? "hit" : "miss") + (st.scanned && l.holdsKey ? " leak" : "")}>
            <code>{l.text}</code>
            <span className="kimg-side">
              <small>{l.reused ? "reused" : "built"} · {l.mb < 1 ? "<1" : l.mb} MB{l.hides ? `, hides ${l.hides}` : ""}</small>
              {l.move && (
                <span className="kimg-btns">
                  <button className="pg-btn" onClick={() => dispatch({ type: "move", step: l.move!, by: -1 })} disabled={st.order[0] === l.move} aria-label={`Move ${NAMES[l.move]} up`}>↑</button>
                  <button className="pg-btn" onClick={() => dispatch({ type: "move", step: l.move!, by: 1 })} disabled={st.order[st.order.length - 1] === l.move} aria-label={`Move ${NAMES[l.move]} down`}>↓</button>
                </span>
              )}
            </span>
            <span className="kimg-bar" aria-hidden="true"><i style={{ width: `${Math.max(1, (l.mb / top) * 100)}%` }} /></span>
            {st.scanned && l.holdsKey && <em>.npmrc with the key is in this layer</em>}
          </li>
        ))}
        {!b.ok && st.order.filter((id) => !built.has(id)).map((id, i) => (
          <li key={id} className="fail">
            <code>{i === 0 ? `✕ ${NAMES[id]}` : NAMES[id]}</code>
            <span className="kimg-side">
              <small>{i === 0 ? "failed" : "not reached"}</small>
              <span className="kimg-btns">
                <button className="pg-btn" onClick={() => dispatch({ type: "move", step: id, by: -1 })} disabled={st.order[0] === id} aria-label={`Move ${NAMES[id]} up`}>↑</button>
                <button className="pg-btn" onClick={() => dispatch({ type: "move", step: id, by: 1 })} disabled={st.order[st.order.length - 1] === id} aria-label={`Move ${NAMES[id]} down`}>↓</button>
              </span>
            </span>
          </li>
        ))}
      </ol>

      <dl className="pg-stats">
        <div className={b.rebuilt > 3 ? "bad" : ""}><dt>Steps built</dt><dd>{b.rebuilt}</dd></div>
        <div className={b.sent > 300 ? "bad" : ""}><dt>Sent</dt><dd>{b.sent} MB</dd></div>
        <div><dt>Image size</dt><dd>{b.ok ? `${imageMb(b)} MB` : "no image"}</dd></div>
        <div><dt>Container sees</dt><dd>{b.ok ? `${visibleMb(b)} MB` : "no image"}</dd></div>
      </dl>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">The registry key for npm ci</span>
          <PgChoice<KeyMode> label="The registry key" value={st.key} onChange={(mode) => dispatch({ type: "key", mode })}
            options={[{ value: "copied", label: "Copy it, delete it later" }, { value: "mounted", label: "Mount it for one step" }]} />
          <PgButton onClick={() => dispatch({ type: "scan" })} disabled={!b.ok}>Unpack every layer and look for the key</PgButton>
          {st.scanned && b.ok && <p className={"kimg-msg" + (key ? " bad" : " good")} role="status">{key ? "Found. A container cannot see the file, and anyone who can pull the image can unpack the layer." : "Not found in any layer. The key existed only while npm ci ran."}</p>}
        </div>
        <div className="pg-card">
          <span className="label">The npm cache, 90 MB</span>
          <PgChoice<CacheMode> label="The npm cache" value={st.cache} onChange={(mode) => dispatch({ type: "cache", mode })}
            options={[{ value: "keep", label: "Leave it" }, { value: "later", label: "Delete in a later step" }, { value: "same", label: "Delete in the same step" }]} />
          <p className="pg-note">{st.cache === "keep" ? "npm ci leaves its downloads in /root/.npm." : st.cache === "later" ? "The later layer hides the files. The bytes stay in the npm ci layer." : "The layer is saved when the step ends, and by then the files are gone."}</p>
        </div>
      </div>

      <Result st={st} />

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="kimg-goals">{goals.map(([x, ok]) => <li key={x} className={ok ? "done" : ""}>{ok ? "✓" : "○"} {x}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "dive, which shows an image layer by layer", href: "https://github.com/wagoodman/dive" },
        { title: "Docker's pages on the build cache", href: "https://docs.docker.com/build/cache/" },
      ]} />
      <style>{`
        .kimg-msg { margin: 0; border-left: 3px solid var(--line); padding-left: 10px; }
        .kimg-msg.bad { border-left-color: var(--pain); }
        .kimg-msg.good { border-left-color: var(--good); }
        .kimg-layers { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
        .kimg-layers li { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--bg); padding: 6px 10px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 10px; min-width: 0; }
        .kimg-layers li.miss { border-left-color: var(--pain); background: var(--pain-bg); }
        .kimg-layers li.fail { border-left-color: var(--line); border-style: dashed; }
        .kimg-layers li.leak { outline: 2px solid var(--pain); outline-offset: -2px; }
        .kimg-layers code { font-size: .76rem; overflow-wrap: anywhere; min-width: 0; flex: 1 1 190px; }
        .kimg-bar { flex-basis: 100%; }
        .kimg-layers i { display: block; height: 4px; background: var(--good); transition: width .3s var(--ease); }
        .kimg-layers li.miss i { background: var(--pain); }
        .kimg-layers em { flex-basis: 100%; font-style: normal; font-weight: 600; font-size: .85rem; color: var(--pain); }
        .kimg-side { display: flex; align-items: center; gap: 8px; }
        .kimg-side small { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
        .kimg-btns { display: flex; gap: 4px; }
        .kimg-btns .pg-btn { padding: 2px 9px; }
        .kimg-goals { list-style: none; padding-left: 0 !important; }
        .kimg-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .kimg-layers i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
