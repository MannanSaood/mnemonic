"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { build, dayMinutes, init, step, type Build, type Machine, type Order, type Status, type Store } from "./model";

type Guess = "two" | "one" | "zero";
const WORD: Record<Status, string> = { hit: "CACHED", fetched: "fetched", ran: "ran", part: "ran, short" };
const WHAT = { code: "one line of code", package: "one package", nothing: "nothing" };
const short = (b: Build) => `${b.setup.machine === "fresh" ? "fresh machine" : "server that stays"}, ${b.setup.store === "none" ? "no stored cache" : b.setup.store === "min" ? "result stored" : "all stages stored"}${b.setup.folder ? ", cache folder" : ""}${b.setup.order === "all" ? ", copy all first" : ""}`;

function takeaway(b: Build): string {
  if (b.trap) return "The install step was a hit, but its packages had gone into the folder and never into the layer. A folder is for downloads. The result of a step belongs in the layer.";
  if (b.change === "nothing") return "With nothing changed, everything is a hit wherever the old results can be reached. This build says little about a normal day.";
  if (b.setup.order === "all" && b.change === "code") return "Copying everything first makes each edit look like a new list of packages. Put the list in front.";
  if (b.setup.machine === "fresh" && b.setup.store === "none") return "The order was right, and it did not help. An empty machine has nothing to reuse.";
  if (b.setup.machine === "fresh" && b.setup.store === "min") return "The packages are in a stage that is not part of the image, so they were not stored. Store all stages.";
  if (b.change === "package" && !(b.setup.folder && b.setup.machine === "stays")) return "The list has changed, so the whole install step ran. Only a cache folder on a machine that stays makes this short.";
  if (b.setup.folder && b.setup.machine === "stays") return "Folder and layers together leave only what really changed. The price is a server that somebody has to look after.";
  return b.setup.machine === "fresh" ? "One layer was fetched instead of installing everything. What is left is compiling your own code." : "Only your code was built. Now move this build to a fresh machine.";
}

export default function BuildingImagesFastPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const b = s.builds[0], max = 230;
  const set = (value: Partial<typeof s.setup>) => dispatch({ type: "set", value });
  return (
    <PgFrame title="The same change on two machines" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="The Dockerfile lists the packages first and copies the code later. A build on a fresh machine changes one line of code. How many of the two long steps, install and compile, can be skipped?"
        options={[{ value: "two", label: "Both" }, { value: "one", label: "The install step" }, { value: "zero", label: "None" }]}
        value={guess} onChange={setGuess} revealed={s.seen.freshCode} answer="zero"
        explain="The order allows the install step to be reused. But the result is on the machine that did it, and this is another one."
      />
      <div className="dbf-set">
        <div><span className="label">Where it runs</span><PgChoice<Machine> label="Where the build runs" value={s.setup.machine} options={[{ value: "stays", label: "Server that stays" }, { value: "fresh", label: "Fresh machine" }]} onChange={(machine) => set({ machine })} /></div>
        <div><span className="label">Stored in the registry</span><PgChoice<Store> label="Stored cache" value={s.setup.store} options={[{ value: "none", label: "No cache" }, { value: "min", label: "Result only" }, { value: "max", label: "All stages" }]} onChange={(store) => set({ store })} /></div>
        <div><span className="label">Cache folder for packages</span><PgChoice label="Cache folder" value={s.setup.folder ? "on" : "off"} options={[{ value: "off", label: "Off" }, { value: "on", label: "On" }]} onChange={(v) => set({ folder: v === "on" })} /></div>
        <div><span className="label">Dockerfile</span><PgChoice<Order> label="Order of the steps" value={s.setup.order} options={[{ value: "list", label: "Package list first" }, { value: "all", label: "Copy all first" }]} onChange={(order) => set({ order })} /></div>
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "build", change: "code" })}>Change a line and build</PgButton>
        <PgButton onClick={() => dispatch({ type: "build", change: "package" })}>Change a package and build</PgButton>
        <PgButton onClick={() => dispatch({ type: "build", change: "nothing" })}>Build again unchanged</PgButton>
      </div>
      <div className="pg-card" aria-live="polite">
        <span className="label">Build log</span>
        {b ? (
          <>
            <ol className="dbf-log">{b.lines.map((l) => (
              <li key={l.name} className={l.status}><b>{l.name}</b><code>{WORD[l.status]}</code><span className="dbf-bar"><i style={{ width: `${(l.seconds / max) * 100}%` }} /></span><em>{l.seconds} s</em><small>{l.note}</small></li>
            ))}</ol>
            <p className="pg-note">Changed: {WHAT[b.change]}. Total: <b>{b.seconds} seconds</b>.</p>
          </>
        ) : <p className="pg-empty">No build yet. Change a line on the server that stays.</p>}
      </div>
      {s.builds.length > 1 && <div className="pg-card"><span className="label">Your last builds</span>
        <ul className="dbf-past">{s.builds.map((x, i) => <li key={i}><b>{x.seconds} s</b> {WHAT[x.change]}, {short(x)}</li>)}</ul></div>}
      <div className="pg-result" aria-live="polite">
        <span className="label">Your day</span>
        <p>Ten pushes with this setup, eight of code, one package and one repeat, take <b>{Math.round(dayMinutes(s.setup))} minutes</b> of building. A fresh machine without any cache needs {Math.round(10 * build({ order: "list", machine: "fresh", store: "none", folder: false }, "code").seconds / 60)}.</p>
        <p className="pg-takeaway">{b ? takeaway(b) : "A build is as fast as the work it can prove is done already."}</p>
      </div>
      <PgSources links={[
        { title: "Optimize cache usage in the Docker manual", href: "https://docs.docker.com/build/cache/optimize/" },
        { title: "its page on cache storage", href: "https://docs.docker.com/build/cache/backends/" },
      ]} />
      <style>{`
        .dbf-set { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); }
        .dbf-set > div { display: grid; gap: 4px; justify-items: start; }
        .dbf-log { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 6px; }
        .dbf-log li { margin: 0; display: grid; grid-template-columns: minmax(0, 11em) 6.5em minmax(0, 1fr) 3.4em; gap: 2px 8px; align-items: center; font-size: .86rem; border-left: 3px solid var(--pain); padding-left: 8px; }
        .dbf-log li.hit, .dbf-log li.part { border-left-color: var(--good); }
        .dbf-log li.fetched { border-left-color: var(--accent); }
        .dbf-log b { font-weight: 600; }
        .dbf-log em { font-style: normal; font-family: var(--f-code); font-size: .78rem; text-align: right; }
        .dbf-log small { grid-column: 1 / -1; color: var(--ink-2); }
        .dbf-bar { height: 8px; background: var(--surface-2); }
        .dbf-bar i { display: block; height: 100%; background: var(--pain); }
        .dbf-log li.part .dbf-bar i, .dbf-log li.fetched .dbf-bar i { background: var(--accent); }
        .dbf-past { margin: 0; padding: 0 !important; list-style: none; display: grid; gap: 4px; font-size: .86rem; }
        .dbf-past li { margin: 0; }
        @media (max-width: 560px) { .dbf-log li { grid-template-columns: minmax(0, 1fr) auto auto; } .dbf-bar { display: none; } }
      `}</style>
    </PgFrame>
  );
}
