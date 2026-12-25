"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHANGED_DAY, DAYS, LAST_EMPTY, SLOTS, distinct, edits, files, init, seen, slotName, step, visibleEdits, type Mode, type Prediction, type State } from "./model";

const hex = (v: number) => v.toString(16).padStart(4, "0");
/** The same rule in every mode: the larger the stored number, the darker the cell. */
const shade = (v: number) => ({ background: `color-mix(in srgb, var(--accent) ${Math.round((v / 65535) * 60)}%, var(--surface))` });
const FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function DayQuestion({ label, value, onPick }: { label: string; value: number | null; onPick: (d: number) => void }) {
  return (
    <div className="bc-ask">
      <b>{label}</b>
      <PgChoice label={label} value={value === null ? "" : String(value)} onChange={(v) => onPick(Number(v))} options={DAYS.map((d, i) => ({ value: String(i), label: d }))} />
    </div>
  );
}

function comment(s: State): string {
  const compare = s.view === "compare";
  if (s.mode === "ecb") {
    if (s.empty === null) return "Two numbers fill the whole file. You do not know which one means motion. Look at the nights, then answer.";
    return s.empty === LAST_EMPTY
      ? "Right, Saturday. Nights are quiet, and all of Saturday has the number of the nights. You read that without the key."
      : `The empty day is another one. ${FULL[s.empty]} has both numbers. Look for the day that has only the number of the nights.`;
  }
  if (s.mode === "same") {
    if (!compare) return "Every record looks different now, so this file alone tells you nothing. But last week and this week were encrypted with the same nonce. Compare the two files.";
    if (s.odd === null) return "The secret bits were the same in both files, so they cancel. 0000 means that the two weeks agree there. Which day was not like last week?";
    return s.odd === CHANGED_DAY
      ? `Right, Wednesday. Anybody with both files sees which records changed, ${visibleEdits(s)} at the moment, without the key.`
      : "Look for the cells that are not 0000. They mark the records in which the two weeks differ.";
  }
  return compare
    ? `All ${s.week.length} records look different, and only ${edits(s)} really are. The two files share no secret bits, so nothing cancels.`
    : `${distinct(seen(s))} records, ${distinct(seen(s))} different numbers. Every answer about Saturday fits this file equally well.`;
}

export default function BackupPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const cells = seen(s), one = files({ ...s, mode: "ecb" }).last;
  const found = s.empty === LAST_EMPTY, foundOdd = s.odd === CHANGED_DAY;

  return (
    <PgFrame title="Read a backup without the key" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<Prediction>
        question="A motion sensor in a home writes one record every three hours. The backup is encrypted with a strong cipher, one record after another, and the key stays secret. Somebody copies the file. What can they find out?"
        options={[{ value: "nothing", label: "Nothing without the key" }, { value: "day", label: "On which day nobody was home" }, { value: "key", label: "The key, with some patience" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.empty !== null}
        answer="day"
        explain="The cipher did its job, and the key is safe. But the same record always became the same number, so the pattern of the week is still there."
      />

      <div className="pg-card">
        <span className="label">How the file is encrypted</span>
        <PgChoice<Mode> label="Mode" value={s.mode} onChange={(mode) => dispatch({ type: "mode", mode })}
          options={[{ value: "ecb", label: "Block by block" }, { value: "same", label: "Counter, same nonce every week" }, { value: "fresh", label: "Counter, fresh nonce every week" }]} />
        {s.mode !== "ecb" && (
          <PgChoice<State["view"]> label="What to look at" value={s.view} onChange={(view) => dispatch({ type: "view", view })}
            options={[{ value: "one", label: "Last week's file" }, { value: "compare", label: "Both weeks, compared" }]} />
        )}
        <span className="label">{s.view === "one" ? "Last week's file, as stored" : "Last week XOR this week"}</span>
        <div className="bc-grid" role="table" aria-label={s.view === "one" ? "Stored numbers, one row a day" : "Difference of the two stored files, one row a day"}>
          <div role="row"><i role="columnheader" aria-label="Day" />{Array.from({ length: SLOTS }, (_, i) => <i key={i} role="columnheader">{slotName(i)}</i>)}</div>
          {DAYS.map((d, r) => (
            <div key={d} role="row">
              <i role="rowheader">{d}</i>
              {cells.slice(r * SLOTS, (r + 1) * SLOTS).map((v, i) => <span key={i} role="cell" style={shade(v)} className={s.view === "compare" && v === 0 ? "zero" : ""}>{hex(v)}</span>)}
            </div>
          ))}
        </div>
        {s.mode === "ecb" && <DayQuestion label="On which day was nobody home?" value={s.empty} onPick={(day) => dispatch({ type: "empty", day })} />}
        {s.mode === "same" && s.view === "compare" && <DayQuestion label="Which day was different this week?" value={s.odd} onPick={(day) => dispatch({ type: "odd", day })} />}
        <p className="bc-say" aria-live="polite">{comment(s)}</p>
      </div>

      <div className="pg-card">
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "open" })}>{s.open ? "Close this week's log" : "Open this week's log, with the key"}</PgButton>
        </div>
        {s.open && (
          <>
            <p className="bc-note">This is what the sensor wrote this week. Press a cell to change it, and watch the comparison above.</p>
            <div className="bc-grid" role="group" aria-label="This week's log">
              {DAYS.map((d, r) => (
                <div key={d}>
                  <i>{d}</i>
                  {s.week.slice(r * SLOTS, (r + 1) * SLOTS).map((m, i) => (
                    <button key={i} aria-pressed={m} aria-label={`${FULL[r]} ${slotName(i)}, ${m ? "motion" : "quiet"}`} onClick={() => dispatch({ type: "toggle", index: r * SLOTS + i })}>{m ? "mo" : "no"}</button>
                  ))}
                </div>
              ))}
            </div>
            <p className="bc-note">mo: motion. no: no motion.</p>
          </>
        )}
      </div>

      {(found || foundOdd) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you read without the key</span>
          <p>
            {found && `Block by block, 56 records became ${distinct(one)} different numbers, and you found the empty day. `}
            {foundOdd && `With a repeated nonce, the comparison marked ${visibleEdits({ ...s, mode: "same" })} records, exactly the ones that differ. `}
            {s.mode === "fresh" ? `With a fresh nonce, the comparison marks all ${visibleEdits(s)}, which tells you nothing.` : "Now try the fresh nonce, and look for either."}
          </p>
          <p className="pg-takeaway">The cipher and the key were the same every time. The mode, and a nonce that is never used twice, decide what the file gives away. In real code, let a library do both, with AES-GCM.</p>
        </div>
      )}
      <p className="bc-note">The cipher here is a toy with blocks of 16 bits, so that a block fits into a cell. It is not AES, whose blocks have 128 bits. The home and its log are made up.</p>

      <PgSources links={[
        { title: "the encrypted pictures in the article on cipher modes", href: "https://en.wikipedia.org/wiki/Block_cipher_mode_of_operation" },
        { title: "the AES modes lab", href: "https://systemslibrarian.github.io/crypto-lab-aes-modes" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.bc-grid { display: grid; gap: 2px; max-width: 620px; }
.bc-grid > div { display: grid; grid-template-columns: 2.6em repeat(8, minmax(0, 1fr)); gap: 2px; }
.bc-grid i { font-style: normal; font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); display: grid; place-items: center; min-width: 0; overflow: hidden; }
.bc-grid span, .bc-grid button { display: grid; place-items: center; min-width: 0; height: 26px; padding: 0; border: 1px solid var(--line); font-family: var(--f-code); font-size: .68rem; color: var(--ink); overflow: hidden; }
.bc-grid button { background: var(--surface); }
.bc-grid button[aria-pressed="true"] { background: var(--hl); font-weight: 700; }
.bc-grid .zero { color: var(--ink-2); }
.bc-ask { display: grid; gap: 6px; justify-items: start; }
.bc-say { margin: 0; font-weight: 600; min-height: 3em; }
.bc-note { margin: 0; font-size: .86rem; color: var(--ink-2); }
@media (max-width: 480px) { .bc-grid i, .bc-grid span { font-size: .52rem; } .bc-grid span { letter-spacing: -.04em; } }
`;
