"use client";
import { usePrefs } from "@/components/Prefs";
import type { Lang } from "@/lib/types";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, DAY_PRESETS, MAX_DAYS, MIN_DAYS, SLOT_LABEL, TWO31,
  bits32, exactMs, fmt, hex32, human, init, laps, position, predictionRevealed, runText, step, store,
  type Guard, type Prediction, type Slot, type State,
} from "./model";

const FIX: Record<Lang, string> = {
  go: "time.Duration(days) * 24 * time.Hour",
  python: "keep_days.astype(np.int64) * DAY_MS",
  typescript: "a plain number and a range check",
  rust: "i64::from(days).checked_mul(DAY_MS)",
};

const RANGE: Record<Slot, [string, string]> = {
  i32: ["−2,147,483,648", "2,147,483,647"],
  u32: ["0", "4,294,967,295"],
  i64: ["−2^63", "2^63 − 1"],
};

function Bits({ st }: { st: State }) {
  const exact = exactMs(st.days);
  const bits = bits32(exact);
  const stored = store(exact, st.slot);
  const n = laps(exact, st.slot);
  const top = st.slot === "i32" ? `−${fmt(TWO31)}` : `+${fmt(TWO31)}`;
  return (
    <div className="pg-card">
      <span className="label">The low 32 bits · {hex32(exact)}</span>
      <div className="tci-bits" role="img" aria-label={`Low 32 bits of the product: ${bits.join("")}`}>
        {bits.map((b, i) => (
          <span key={i} className={`tci-bit${b ? " on" : ""}${i === 0 ? " top" : ""}${i === 0 && b && st.slot === "i32" ? " neg" : ""}`}>{b}</span>
        ))}
      </div>
      <p className="tci-small">
        {st.slot === "i64"
          ? "int64 has 32 more bits above these, so the whole product fits and nothing is thrown away."
          : <>The left bit is worth <b>{top}</b> in {SLOT_LABEL[st.slot]}. The other 31 are worth the same in both types.</>}
      </p>
      <div className="tci-range">
        <div className="tci-bar"><i className={stored === exact ? "" : "bad"} style={{ left: `${position(stored, st.slot) * 100}%` }} /></div>
        <p><span>{RANGE[st.slot][0]}</span><span>{RANGE[st.slot][1]}</span></p>
      </div>
      <dl className="pg-stats" aria-live="polite">
        <div><dt>On paper</dt><dd>{fmt(exact)}</dd></div>
        <div className={stored === exact ? "" : "bad"}><dt>Stored {SLOT_LABEL[st.slot]}</dt><dd>{fmt(stored)}</dd></div>
        <div className={stored === exact ? "" : "bad"}><dt>Files kept for</dt><dd>{human(stored)}</dd></div>
        <div><dt>Times wrapped</dt><dd>{n}</dd></div>
      </dl>
    </div>
  );
}

function Files({ st }: { st: State }) {
  const r = st.runs[0];
  return (
    <ul className="tci-files" aria-live="polite">
      {r.files.map((f) => {
        const early = f.deleted && !f.shouldDelete;
        return (
          <li key={f.name} className={early ? "bad" : f.deleted ? "gone" : "kept"}>
            <code>{f.name}</code><span>{f.age} old</span>
            <b>{early ? "deleted too early" : f.deleted ? "deleted, past its date" : f.shouldDelete ? "still here, past its date" : "kept"}</b>
          </li>
        );
      })}
    </ul>
  );
}

export default function IntegersPlayground() {
  const { lang } = usePrefs();
  const { state: st, dispatch, reduced } = useModel(step, init);
  const last = st.runs[0];
  const worst = st.runs.reduce((m, r) => (r.wrong > (m?.wrong ?? 0) ? r : m), null as (typeof st.runs)[number] | null);

  return (
    <PgFrame title="Set a retention period, run the sweep" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="Files are kept for 7 days, stored as milliseconds in an int32. You raise it to 30 days and the nightly sweep runs. What does it delete?"
        options={[{ value: "month", label: "Files over 30 days old" }, { value: "nothing", label: "Nothing: it stops with an error" }, { value: "all", label: "Every file" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={predictionRevealed(st)}
        answer="all"
        explain={<>30 days is 2,592,000,000 ms, past the int32 maximum of 2,147,483,647. The slot keeps the low 32 bits, whose top bit is now 1, and int32 reads them as −1,702,967,296. Every file is older than −19.7 days, so every file goes.</>}
      />

      <div className="pg-req">
        <span className="label">The setting</span>
        <label className="tci-days">
          <span>Keep files for <b>{st.days} days</b></span>
          <input type="range" min={MIN_DAYS} max={MAX_DAYS} value={st.days} onChange={(e) => dispatch({ type: "days", value: Number(e.target.value) })} />
        </label>
        <PgChoice<string> label="Days" value={String(st.days)} onChange={(v) => dispatch({ type: "days", value: Number(v) })}
          options={DAY_PRESETS.map((d) => ({ value: String(d), label: `${d}` }))} />
        <div className="tci-rows">
          <span className="pg-place">Stored as</span>
          <PgChoice<Slot> label="Stored as" value={st.slot} onChange={(v) => dispatch({ type: "slot", value: v })}
            options={[{ value: "i32", label: "int32" }, { value: "u32", label: "uint32" }, { value: "i64", label: "int64" }]} />
          <span className="pg-place">Check</span>
          <PgChoice<Guard> label="Check" value={st.guard} onChange={(v) => dispatch({ type: "guard", value: v })}
            options={[{ value: "none", label: "None" }, { value: "positive", label: "keep > 0" }, { value: "checked", label: "Checked multiply" }]} />
        </div>
      </div>

      <Bits st={st} />

      <div className="pg-req">
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "sweep" })}>Run the sweep</PgButton></div>
        {last && !last.refused && <Files st={st} />}
        <PgLog reduced={reduced} empty="No sweep yet. Press Run the sweep."
          entries={st.runs.map((r) => ({ id: r.id, ok: r.wrong === 0, text: runText(r), path: ["days × 86,400,000", SLOT_LABEL[r.slot], r.refused ? "refused" : r.wrong ? `${r.wrong} lost` : "correct"] }))} />
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="tci-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your setting did</span>
          <p>
            {worst
              ? <>You asked for {worst.days} days. The {SLOT_LABEL[worst.slot]} slot held {fmt(worst.stored)} ms, which is {human(worst.stored)}, and the sweep deleted {worst.wrong} {worst.wrong === 1 ? "file" : "files"} too early. No error was raised.</>
              : <>You ran {st.runs.length} {st.runs.length === 1 ? "sweep" : "sweeps"} and lost no files. Your last one asked for {last.days} days{last.refused ? " and was refused before it touched anything." : ` and kept files for ${human(last.stored)}.`}</>}
          </p>
          <p className="pg-takeaway">
            Bits have no sign; the type gives them one, and a product that does not fit is cut to the slot's width without a word. Checking for a negative result misses the values that wrap back above zero. Widen before you multiply: <code>{FIX[lang]}</code>.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "How Big Is the Box? (Derek Molloy)", href: "https://book.derekmolloy.ie/textbook/digital-analogue-electronics/01-numbers-arithmetic/demo-overflow/" },
        { title: "Binary & Bits Simulator (EngineersUniverse)", href: "https://engineersuniverse.com/labs/ai-computing/computer-science/binary-and-bits" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.tci-days { display: grid; gap: 4px; }
.tci-days input { width: 100%; accent-color: var(--accent); }
.tci-rows { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; }
.tci-bits { display: grid; grid-template-columns: repeat(32, minmax(0, 1fr)); gap: 1px; }
.tci-bit { font-family: var(--f-code); font-size: .72rem; text-align: center; padding: 3px 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); }
.tci-bit.on { background: color-mix(in srgb, var(--accent) 28%, var(--surface)); color: var(--ink); }
.tci-bit.top { border-color: var(--accent); }
.tci-bit.neg { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); font-weight: 700; }
.tci-small { margin: 0; font-size: .88rem; }
.tci-range p { margin: 4px 0 0; display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.tci-bar { position: relative; height: 14px; border: 1px solid var(--line); background: var(--surface); }
.tci-bar i { position: absolute; top: -3px; bottom: -3px; width: 4px; margin-left: -2px; background: var(--good); transition: left .25s var(--ease); }
.tci-bar i.bad { background: var(--pain); }
.tci-files { list-style: none; padding: 0 !important; }
.tci-files li { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, .8fr) minmax(0, 1.3fr); gap: 8px; border-left: 3px solid var(--line); padding: 2px 8px; font-size: .88rem; }
.tci-files li.kept { border-left-color: var(--good); }
.tci-files li.gone { color: var(--ink-2); }
.tci-files li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.tci-files code { overflow-wrap: anywhere; }
.tci-list { list-style: none; padding-left: 0 !important; }
.tci-list li.got { color: var(--good); }
@media (max-width: 560px) {
  .tci-bits { grid-template-columns: repeat(16, minmax(0, 1fr)); }
  .tci-rows { grid-template-columns: 1fr; }
  .tci-files li { grid-template-columns: 1fr auto; }
  .tci-files li b { grid-column: 1 / -1; }
}
@media (prefers-reduced-motion: reduce) { .tci-bar i { transition: none; } }
`;
