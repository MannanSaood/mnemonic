"use client";
import { useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AFFECTED, IMAGES, SERVICES, TOTAL, admit, affected, init, look, search, step, type Rule, type Search } from "./model";

type Guess = "all" | "half" | "few";
const SEARCH: { value: Search; label: string }[] = [
  { value: "manifest", label: "Dependency files, written by people" }, { value: "lock", label: "Lock files on the main branch" }, { value: "parts", label: "Parts lists of the running images" },
];
const RULE: { value: Rule; label: string }[] = [{ value: "none", label: "Nothing" }, { value: "signature", label: "A valid signature" }, { value: "provenance", label: "Provenance: our builder, main" }];
const SAY: Record<Search, string> = {
  manifest: "People write down what they chose. Most copies came along with another package.",
  lock: "Lock files know the indirect packages. They describe the next build, and two services still run an older one.",
  parts: "The lists describe what runs. For three images built by hand there is no list, and the search says so.",
};
const time = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

export default function ProvenancePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const r = s.search ? search(s.search, s.each) : null;
  const wrong = IMAGES.filter((i) => !i.wanted && admit(i, s.rule).ok).length;
  return (
    <PgFrame title="Are we affected?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A small library is bad. You search the dependency files that people wrote in 40 repositories. How many of the affected services do you find?"
        options={[{ value: "all", label: "All of them" }, { value: "half", label: "About half" }, { value: "few", label: "Less than a third" }]}
        value={guess} onChange={setGuess} revealed={s.tried.includes("manifest")} answer="few"
        explain={`3 of ${AFFECTED}. The others got the library through another package, and nobody wrote that down.`}
      />
      <div className="pg-card">
        <span className="label">1. Where do you search?</span>
        <PgChoice<Search | ""> label="Where to search" value={s.search ?? ""} options={SEARCH} onChange={(v) => v && dispatch({ type: "search", value: v })} />
        <label className="dpd-each">Minutes to check one repository <input type="number" min={1} max={60} value={s.each} onChange={(e) => dispatch({ type: "each", value: Number(e.target.value) })} /></label>
        <div className="dpd-grid" role="img" aria-label={r ? `${r.hits} found, ${r.missed} missed, ${r.unknown} unknown, of ${TOTAL} services` : "40 services, not searched yet"}>
          {SERVICES.map((x) => {
            const seen = s.search ? look(x, s.search) : null;
            const cls = !seen ? "" : seen === "hit" ? "hit" : seen === "unknown" ? "unknown" : affected(x) ? "missed" : "clean";
            return <span key={x.id} className={cls}>{x.id}<i>{cls === "hit" ? "✓" : cls === "missed" ? "✗" : cls === "unknown" ? "?" : ""}</i></span>;
          })}
        </div>
        <p className="pg-note">✓ found, ✗ affected and missed, ? no answer. In real life nobody marks the missed ones for you.</p>
      </div>
      <div className="pg-card">
        <span className="label">2. What does the gate ask for?</span>
        <PgChoice<Rule> label="What the gate asks for" value={s.rule} options={RULE} onChange={(value) => dispatch({ type: "rule", value })} />
        <ul className="dpd-gate" aria-live="polite">
          {IMAGES.map((i) => {
            const a = admit(i, s.rule);
            return <li key={i.id} className={a.ok === i.wanted ? "right" : "wrong"}><b>{i.name}</b><span>{a.ok ? "runs" : "refused"}</span><em>{a.why}</em></li>;
          })}
        </ul>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your answer to the announcement</span>
        {r ? <p>You found <b>{r.hits} of {AFFECTED}</b> affected services in <b>{time(r.minutes)}</b>{r.unknown ? <>, and you know that <b>{r.unknown}</b> need a look by hand</> : r.missed ? <>, and nothing told you about the other <b>{r.missed}</b></> : null}. The gate lets in <b>{wrong}</b> of 3 files that should not run.</p>
          : <p>Choose where to search.</p>}
        <p className="pg-takeaway">{s.search ? SAY[s.search] : "A list says what is inside a file, and a statement says how it was made."}{s.rule === "signature" ? " A signature names the person who signed, and says nothing about the code." : ""}{s.rule === "provenance" ? " The statement names the code and the builder, and only then can the gate decide." : ""}</p>
      </div>
      <PgSources links={[{ title: "the SLSA steps for verifying artifacts", href: "https://slsa.dev/spec/v1.2/verifying-artifacts" }, { title: "the Sigstore overview", href: "https://docs.sigstore.dev/about/overview/" }]} />
      <style>{`
        .dpd-each { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: .9rem; }
        .dpd-each input { width: 64px; padding: 3px 6px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
        .dpd-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); gap: 4px; }
        .dpd-grid span { border: 1px solid var(--line); background: var(--surface); padding: 3px 4px; font-family: var(--f-code); font-size: .72rem; display: flex; justify-content: space-between; min-height: 24px; }
        .dpd-grid i { font-style: normal; font-weight: 700; }
        .dpd-grid .clean { opacity: .55; }
        .dpd-grid .hit { background: var(--good-bg); border-color: var(--good); color: var(--good); }
        .dpd-grid .missed { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
        .dpd-grid .unknown { border: 1px dashed var(--ink); }
        .dpd-gate { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .dpd-gate li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; border-left: 4px solid var(--good); background: var(--surface); padding: 6px 10px; font-size: .88rem; }
        .dpd-gate li.wrong { border-left-color: var(--pain); }
        .dpd-gate li.wrong span { color: var(--pain); }
        .dpd-gate em { grid-column: 1 / -1; font-style: normal; color: var(--ink-2); }
      `}</style>
    </PgFrame>
  );
}
