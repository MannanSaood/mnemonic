"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX_PIECES, TRIANGLE, chance, choose, init, lost, row, step, storage, type Config } from "./model";

const int = (n: number) => n.toLocaleString("en-US");
const inOne = (x: number) => {
  if (x > 0.095) return `${(x * 100).toFixed(0)}%`;
  if (x <= 0) return "0";
  const n = 1 / x;
  if (n >= 1e15) return "1 in over 10¹⁵";
  for (const [size, word] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"]] as const) if (n >= size) return `1 in ${(n / size).toFixed(n / size < 10 ? 1 : 0)} ${word}`;
  return `1 in ${int(Number(n.toPrecision(2)))}`;
};
const PRESETS: { label: string; set: Partial<Config> }[] = [
  { label: "6 pieces, 2 spare", set: { pieces: 6, spare: 2 } }, { label: "12 pieces, 4 spare", set: { pieces: 12, spare: 4 } },
  { label: "40 pieces, 4 spare", set: { pieces: 40, spare: 4 } }, { label: "3 copies", set: { pieces: 3, spare: 2 } },
];

export default function SparePiecesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config, [n, k] = st.cell;
  const shown = Array.from({ length: Math.min(c.pieces, Math.max(5, c.spare + 3)) + 1 }, (_, i) => i);
  const all = 2 ** c.pieces;
  return (
    <PgFrame title="How many may be missing?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A file is cut into 6 pieces on 6 disks, and any 2 may be missing. Now you use 12 disks, and any 4 may be missing. The file takes the same space, and twice as many disks can fail. What happens to the chance that the file is unreadable?"
        options={[{ value: "higher", label: "It goes up" }, { value: "same", label: "It stays about the same" }, { value: "lower", label: "It drops a lot" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="lower"
        explain="There are 792 ways for five disks to be out, against 20 ways for three. But two more disks have to be out at the same time, and with 1% each that makes a single case ten thousand times less likely."
      />

      <div className="pg-card">
        <div className="pg-actions">{PRESETS.map((x) => <PgButton key={x.label} onClick={() => dispatch({ type: "set", value: x.set })}>{x.label}</PgButton>)}</div>
        <label className="mbc-range"><span>Pieces, each on its own disk: {c.pieces}</span><input type="range" min={2} max={MAX_PIECES} value={c.pieces} onChange={(e) => dispatch({ type: "set", value: { pieces: Number(e.target.value) } })} /></label>
        <label className="mbc-range"><span>How many may be missing: {c.spare}</span><input type="range" min={0} max={Math.min(8, c.pieces - 1)} value={c.spare} onChange={(e) => dispatch({ type: "set", value: { spare: Number(e.target.value) } })} /></label>
        <PgChoice label="Chance that a disk is out right now" value={String(c.p)} options={[{ value: "0.01", label: "1%" }, { value: "0.02", label: "2%" }, { value: "0.05", label: "5%" }]} onChange={(v) => dispatch({ type: "set", value: { p: Number(v) } })} />
      </div>

      <div className="pg-card">
        <span className="label">All cases, grouped by the number of missing pieces</span>
        <table className="mbc-groups">
          <thead><tr><th>missing</th><th>ways</th><th>chance</th><th>file</th></tr></thead>
          <tbody>{shown.map((i) => (
            <tr key={i} className={i > c.spare ? "lost" : ""}><td>{i}</td><td>{int(choose(c.pieces, i))}</td><td>{inOne(chance(c, i))}</td><td>{i > c.spare ? "unreadable" : "fine"}</td></tr>
          ))}{c.pieces > shown.length - 1 && <tr className="lost"><td>more</td><td>…</td><td>far less</td><td>unreadable</td></tr>}</tbody>
        </table>
        <p className="pg-note">The ways of all groups add up to 2<sup>{c.pieces}</sup> = {int(all)}. Each disk is either there or out.</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your layout</span>
        <p>The file is unreadable with a chance of <b>{inOne(lost(c))}</b>. It takes {storage(c).toFixed(2)} times its size.</p>
        <p className="pg-takeaway">{choose(c.pieces, c.spare + 1) === 1 ? "Only one case loses the file: all disks are out." : `The group with ${c.spare + 1} missing makes up ${Math.round((100 * chance(c, c.spare + 1)) / lost(c))}% of the risk. One more spare would remove it.`}</p>
      </div>

      <div className="pg-card">
        <span className="label">Where the ways come from · tap a number</span>
        <table className="mbc-tri"><tbody>
          {Array.from({ length: TRIANGLE + 1 }, (_, r) => (
            <tr key={r}><th scope="row">{r}</th>{row(r).map((v, i) => {
              const kind = r === n && i === k ? "me" : r === n - 1 && (i === k || i === k - 1) ? "up" : "";
              return <td key={i} className={kind}><button type="button" aria-label={`${r} choose ${i}: ${v}`} aria-pressed={kind === "me"} onClick={() => dispatch({ type: "cell", n: r, k: i })}>{v}</button></td>;
            })}</tr>
          ))}
        </tbody></table>
        <p aria-live="polite">{k === 0 || k === n
          ? `${n} disks, ${k} missing: there is one way, ${k === 0 ? "none is out" : "all are out"}.`
          : `${n} disks, ${k} missing: ${int(choose(n, k))} ways. Look at one disk. If it is there, the other ${n - 1} have ${k} missing: ${int(choose(n - 1, k))} ways. If it is out, they have ${k - 1} missing: ${int(choose(n - 1, k - 1))} ways.`}</p>
      </div>

      <PgSources links={[
        { title: "MIT 6.042J, Mathematics for Computer Science: Counting", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/" },
        { title: "Seeing Theory: Probability distributions", href: "https://seeing-theory.brown.edu/probability-distributions/index.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mbc-range { display: grid; gap: 2px; margin: 8px 0; font-size: .86rem; }
.mbc-range input { width: 100%; accent-color: var(--accent); }
.mbc-groups { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .76rem; margin: 6px 0; }
.mbc-groups th, .mbc-groups td { border: 1px solid var(--line); padding: 4px 6px; text-align: right; }
.mbc-groups .lost td { background: var(--pain-bg); }
.mbc-groups .lost td:last-child { color: var(--pain); font-weight: 600; }
.mbc-tri { width: 100%; table-layout: fixed; border-collapse: collapse; margin: 6px 0; font-family: var(--f-code); font-size: .66rem; }
.mbc-tri th { color: var(--ink-2); font-weight: 400; text-align: left; }
.mbc-tri td { padding: 0; }
.mbc-tri button { width: 100%; min-width: 0; padding: 5px 0; border: 1px solid transparent; background: none; color: var(--ink); font: inherit; cursor: pointer; text-align: center; }
.mbc-tri button:hover { border-color: var(--line); }
.mbc-tri .me button { background: var(--accent); color: var(--accent-ink); }
.mbc-tri .up button { border-color: var(--accent); }
`;
