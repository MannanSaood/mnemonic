"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHANGES, JOBS, code, done, files, gettersDesign, hiddenDesign, hiddenJobs, init, step, total, touched,
  type Job, type Parts,
} from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
type Guess = "none" | "links" | "all";
const JOB_LABEL: Record<Job, { name: string; method: string }> = {
  link: { name: "Make a link", method: "link()" },
  read: { name: "Read the bytes", method: "read()" },
  remove: { name: "Delete the file", method: "remove()" },
};

export default function InformationHidingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const all = files(st.more);
  const callers = all.length - 1;
  const mine = total(st.applied, st), getters = total(st.applied, gettersDesign(st.more)), hidden = total(st.applied, hiddenDesign(st.more));
  const change = CHANGES.find((c) => c.id === st.picked);
  const hit = change ? touched(change.id, st) : [];
  const jobs = hiddenJobs(st);
  const partName = st.parts === "fields" ? "bucket, key" : "getBucket(), getKey()";

  return (
    <PgFrame title="Five changes, one class" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="Every field of this class is private, with a getter for each. The files move to another storage provider. How many of the 7 files that use the class must change?"
        options={[{ value: "none", label: "None" }, { value: "links", label: "The 3 that make links" }, { value: "all", label: "All 7" }]}
        value={guess}
        onChange={setGuess}
        revealed={st.applied.includes("provider")}
        answer="all"
        explain={<>A getter hands out the bucket and the key, and each file then talks to the provider itself. The fields are private and the decision is not.</>}
      />

      <p className="pg-rule"><b>Apply each change and see which files light up.</b> Then let the class do a job itself, and watch the same changes again.</p>

      <div className="ih-face">
        {JOBS.map((j) => (
          <div key={j}>
            <span className="label">{JOB_LABEL[j].name}</span>
            <PgChoice<"parts" | "job"> label={JOB_LABEL[j].name} value={st.face[j]} onChange={(value) => dispatch({ type: "face", job: j, value })}
              options={[{ value: "parts", label: "Give out parts", note: partName }, { value: "job", label: JOB_LABEL[j].method, note: "The class does it" }]} />
          </div>
        ))}
        <div>
          <span className="label">Parts are</span>
          <PgChoice<Parts> label="Parts are" value={st.parts} onChange={(value) => dispatch({ type: "parts", value })}
            options={[{ value: "fields", label: "Public fields" }, { value: "getters", label: "Getters" }]} />
        </div>
      </div>

      <ol className="ih-changes">
        {CHANGES.map((c) => {
          const on = st.applied.includes(c.id);
          const t = on ? touched(c.id, st) : [];
          return (
            <li key={c.id} className={st.picked === c.id ? "picked" : ""}>
              <button className="ih-ask" aria-pressed={st.picked === c.id} onClick={() => dispatch({ type: "apply", change: c.id })}>
                <span>{c.ask}</span>
                <b>{on ? n(t.length, "file") : "Apply"}</b>
              </button>
              <span className="ih-dots" role="img" aria-label={on ? `Changed: ${all.filter((f) => t.includes(f.id)).map((f) => f.name).join(", ")}` : "Not applied yet"}>
                {all.map((f) => <i key={f.id} className={(t.includes(f.id) ? "hit" : "") + (f.job === null ? " home" : "")} />)}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="pg-actions">
        {!done(st) && <PgButton onClick={() => dispatch({ type: "applyAll" })}>Apply all five</PgButton>}
        <PgButton onClick={() => dispatch({ type: "more" })}>{st.more ? "Remove the 3 new files" : "Add 3 more files that use it"}</PgButton>
      </div>

      <div className="ih-map">
        <div className="ih-files" role="group" aria-label="Files. Choose one to see its code.">
          {all.map((f) => (
            <button key={f.id} aria-pressed={st.open === f.id} className={(hit.includes(f.id) ? "hit" : "") + (f.job === null ? " home" : "")}
              onClick={() => dispatch({ type: "open", file: f.id })}>
              {f.name}{hit.includes(f.id) && <small>edit</small>}
            </button>
          ))}
        </div>
        <pre className="ih-code" aria-label={`Code in ${all.find((f) => f.id === st.open)!.name}`}>{code(st, st.open).join("\n")}</pre>
      </div>
      <p className="ih-why" aria-live="polite">
        {change
          ? <><b>{n(hit.length, "file")} for this change.</b> The decision is {change.decision}.{change.id === "derived" && st.parts === "fields" && jobs < 3 ? " In Python or TypeScript a property could take over the field's name, and the readers would stay as they are." : ""}</>
          : "Nothing has changed yet."}
      </p>

      <dl className="pg-stats ih-stats">
        <div><dt>Changes applied</dt><dd>{st.applied.length} of 5</dd></div>
        <div className={mine > hidden ? "bad" : ""}><dt>Edits, your class</dt><dd>{mine}</dd></div>
        <div><dt>Edits, only getters</dt><dd>{getters}</dd></div>
        <div><dt>Edits, all jobs inside</dt><dd>{hidden}</dd></div>
      </dl>

      {done(st) && (
        <div className="pg-result">
          <p><b>Five changes cost your class {n(mine, "file edit")}. With a getter for every field they cost {getters}.</b></p>
          <p className="pg-takeaway">
            {jobs === 0
              ? `All ${callers} files know the bucket and the key, so they share every decision about them. Move one job into the class and look again.`
              : jobs < 3
                ? `The class does ${n(jobs, "job")} itself, and the files that still take its parts still follow every decision about storage.`
                : "Each decision now lives in one file. Only the preview costs more than one, because it asks for something new."}
            {" "}To choose what to hide, list the changes that are likely and look for the ones that reach many files.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "David Parnas, On the Criteria To Be Used in Decomposing Systems into Modules", href: "https://doi.org/10.1145/361598.361623" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ih-face { display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 8px; }
.ih-face > div { display: grid; gap: 3px; justify-items: start; }
.ih-changes { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.ih-changes li { border: 1px solid var(--line); background: var(--bg); display: grid; }
.ih-changes li.picked { border-color: var(--accent); }
.ih-ask { border: 0; background: transparent; color: inherit; text-align: left; display: flex; justify-content: space-between; gap: 10px; padding: 6px 10px 4px; font-size: .92rem; }
.ih-ask b { font-family: var(--f-code); font-size: .78rem; white-space: nowrap; }
.ih-dots { display: flex; gap: 3px; padding: 0 10px 7px; }
.ih-dots i { flex: 1; height: 7px; border: 1px solid var(--line); background: var(--surface); transition: background .2s; }
.ih-dots i.home { border-color: var(--accent); }
.ih-dots i.hit { background: var(--pain); border-color: var(--pain); }
.ih-dots i.home.hit { background: var(--accent); border-color: var(--accent); }
.ih-map { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 8px; }
.ih-files { display: flex; flex-wrap: wrap; gap: 5px; align-content: start; }
.ih-files button { border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .82rem; }
.ih-files button.home { border-color: var(--accent); }
.ih-files button.hit { background: var(--pain-bg); border-color: var(--pain); }
.ih-files button[aria-pressed="true"] { box-shadow: inset 0 -3px 0 var(--ink); }
.ih-files small { margin-left: 5px; font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; }
.ih-code { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 8px; font-size: .74rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; min-height: 8.5em; }
.ih-why { margin: 0; font-size: .95rem; }
@media (max-width: 760px) { .ih-map { grid-template-columns: 1fr; } .ih-stats { grid-template-columns: 1fr 1fr; } }
@media (prefers-reduced-motion: reduce) { .ih-dots i { transition: none; } }
`;
