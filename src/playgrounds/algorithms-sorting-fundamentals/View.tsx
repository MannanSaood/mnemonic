"use client";
import { useEffect, useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  FILES, FILE_IDS, LARGE, SHOWN, SMALL, SORTS, SORT_IDS, frames, init, lastFrame, makeFile, step, summary, times, verdict, why,
  type File, type Result, type Sort,
} from "./model";

const n0 = (x: number) => x.toLocaleString("en");
const WORD = { fits: "fits the file", quadratic: "quadratic", ties: "loses tie order" } as const;

export default function PickTheSortPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const all = useMemo(() => frames(st.sort, st.file), [st.sort, st.file]);
  const last = lastFrame(st), playing = !!st.ran && st.frame < last;

  useEffect(() => {
    if (!playing || reduced) return;
    const t = setTimeout(() => dispatch({ type: "frame", frame: st.frame + 1 }), 60);
    return () => clearTimeout(t);
  }, [playing, reduced, st.frame, dispatch]);

  const bars = all[st.ran ? st.frame : 0], v = st.ran && verdict(st.ran);
  return (
    <PgFrame title="Pick the sort for the file" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="Your quicksort splits each range around its first row. It meets a file that is already in order, and next month the file has 4 times as many rows. What happens to the number of comparisons?"
        options={[{ value: "same", label: "Hardly any: it is sorted" }, { value: "four", label: "About 4 to 5 times" }, { value: "sixteen", label: "16 times" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="sixteen"
        explain={<>The first row of a sorted range is its smallest, so each split removes one row and leaves the rest. {n0(SMALL)} rows take 499,500 comparisons and {n0(LARGE)} take 7,998,000. The same code needs 56,907 for {n0(LARGE)} shuffled rows.</>}
      />

      <div className="pg-req">
        <span className="label">The file</span>
        <PgChoice<File> label="The file" value={st.file} options={FILE_IDS.map((f) => ({ value: f, label: FILES[f].label }))} onChange={(file) => dispatch({ type: "file", file })} />
        <p>{FILES[st.file].about}</p>
        <span className="label">The sort</span>
        <PgChoice<Sort> label="The sort" value={st.sort} options={SORT_IDS.map((s) => ({ value: s, label: SORTS[s].label }))} onChange={(sort) => dispatch({ type: "sort", sort })} />
        <p>{SORTS[st.sort].how}</p>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run", instant: reduced })}>Sort the file</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">{SHOWN} of the rows · {st.ran ? (playing ? "sorting" : "sorted") : "as they arrived"}</span>
        <div className="asf-bars" role="img" aria-label={st.ran ? `Rows after step ${st.frame} of ${last}` : `Rows as they arrived: ${makeFile(st.file, SHOWN).map((r) => r.key).join(", ")}`}>
          {bars.map((k, i) => <i key={i} style={{ height: `${(100 * k) / SHOWN}%` }} />)}
        </div>
        <label className="asf-scrub">
          <span className="label">Step</span>
          <input type="range" min={0} max={last} value={st.ran ? st.frame : 0} disabled={!st.ran} onChange={(e) => dispatch({ type: "frame", frame: Number(e.target.value) })} />
        </label>
        <dl className="pg-stats">
          <div><dt>{n0(SMALL)} rows</dt><dd>{st.ran ? n0(st.ran.small) : "–"}</dd></div>
          <div className={v === "quadratic" ? "bad" : ""}><dt>{n0(LARGE)} rows</dt><dd>{st.ran ? `${n0(st.ran.large)} (${times(st.ran.growth)})` : "–"}</dd></div>
          <div className={st.ran?.broken ? "bad" : ""}><dt>Ties out of order</dt><dd>{st.ran ? n0(st.ran.broken) : "–"}</dd></div>
          <div><dt>Extra buffer</dt><dd>{st.ran ? (st.ran.extra ? `${n0(st.ran.extra)} rows` : "none") : "–"}</dd></div>
        </dl>
        <p className="asf-note" aria-live="polite">{st.ran ? <><b className={v === "fits" ? "asf-good" : "asf-bad"}>{WORD[v!]}.</b> {why(st.ran)}</> : "The first two numbers will be comparisons counted while sorting, at two sizes."}</p>
      </div>

      <div className="pg-card">
        <span className="label">Comparisons for {n0(LARGE)} rows</span>
        <div className="asf-scroll">
          <table className="asf-table">
            <thead><tr><th scope="col">Sort</th>{FILE_IDS.map((f) => <th scope="col" key={f}>{FILES[f].short}</th>)}</tr></thead>
            <tbody>
              {SORT_IDS.map((s) => (
                <tr key={s}>
                  <th scope="row">{SORTS[s].label}</th>
                  {FILE_IDS.map((f) => <Cell key={f} r={st.results[`${s}/${f}`]} now={s === st.sort && f === st.file} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="pg-note">▲ quadratic: 4 times the rows cost about 16 times the work. ≠ fast, but rows with equal keys lost their order.</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "all" })} disabled={st.own < 2}>{st.own < 2 ? "Fill in the rest (after 2 runs)" : "Fill in the rest"}</PgButton>
        </div>
      </div>

      {Object.keys(st.results).length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your runs</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Toptal's sorting animations", href: "https://www.toptal.com/developers/sorting-algorithms" },
        { title: "VisuAlgo", href: "https://visualgo.net/en/sorting" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

function Cell({ r, now }: { r?: Result; now: boolean }) {
  if (!r) return <td className={now ? "now" : ""}>·</td>;
  const v = verdict(r), k = r.large >= 1e6 ? `${(r.large / 1e6).toFixed(1)}M` : `${Math.round(r.large / 1000)}k`;
  return <td className={`${v === "fits" ? "ok" : "no"}${now ? " now" : ""}`} aria-label={`${n0(r.large)}, ${WORD[v]}`}>{k}{v === "quadratic" ? " ▲" : v === "ties" ? " ≠" : ""}</td>;
}

const CSS = `
.asf-bars { display: flex; align-items: flex-end; gap: 1px; height: 110px; border-bottom: 1px solid var(--line); }
.asf-bars i { flex: 1 1 0; min-width: 0; background: var(--accent); }
.asf-scrub { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 10px; align-items: center; }
.asf-scrub input { width: 100%; accent-color: var(--accent); }
.asf-note { margin: 0; min-height: 4.2em; }
.asf-good { color: var(--good); } .asf-bad { color: var(--pain); }
.asf-scroll { overflow-x: auto; }
.asf-table { width: 100%; border-collapse: collapse; margin: 0; font-family: var(--f-code); font-variation-settings: "wdth" 75; font-size: .72rem; }
.asf-table th, .asf-table td { border: 1px solid var(--line); padding: 5px 4px; text-align: right; font-weight: 500; white-space: nowrap; }
.asf-table th:first-child { text-align: left; white-space: normal; }
.asf-table td { background: var(--surface); font-variant-numeric: tabular-nums; }
.asf-table td.ok { background: var(--good-bg); color: var(--good); } .asf-table td.no { background: var(--pain-bg); color: var(--pain); }
.asf-table td.now { outline: 2px solid var(--accent); outline-offset: -2px; }
`;
