"use client";
import { useEffect, useRef, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BITS, BUDGET, HONEST, diffBits, fooled, goals, init, sha256, step, tampered,
  type Bits, type Move, type Run, type Source,
} from "./model";

const num = (n: number) => n.toLocaleString("en-US");
const MOVES: { move: Move; title: string; note: string }[] = [
  { move: "honest", title: "Deliver it untouched", note: "The mirror behaves." },
  { move: "corrupt", title: "Damage one bit", note: "A bad disk, no attacker." },
  { move: "swap", title: "Swap the file", note: "Tampered file, old checksum." },
  { move: "swap-both", title: "Swap file and checksum", note: "Tampered file, checksum recomputed." },
  { move: "twin", title: "Search for a match", note: "Tampered file whose compared characters match your release." },
  { move: "pair", title: "Prepare two files", note: "Attacker also wrote the release you approved." },
];
const MOVE_NAME = Object.fromEntries(MOVES.map((m) => [m.move, m.title])) as Record<Move, string>;

function BitGrid({ run }: { run: Run }) {
  const bits = diffBits(sha256(run.published), sha256(run.file));
  return (
    <div>
      <div className="shf-bits" role="img" aria-label={`${run.changed} of 256 digest bits differ. ${run.bits} bits are compared.`}>
        {bits.map((d, i) => <i key={i} className={(d ? "d" : "") + (i < run.bits ? "" : " x")} />)}
      </div>
      <p className="muted shf-small">256 digest bits. Filled ones differ between the two files: <b>{run.changed}</b>. {run.bits < 256 && `Your check looks at the first ${run.bits} and ignores the faded rest.`}</p>
    </div>
  );
}

function RunView({ r, reduced }: { r: Run; reduced: boolean }) {
  const bad = fooled(r);
  return (
    <div className={"shf-run" + (bad ? " bad" : "") + (reduced ? "" : " anim")} aria-live="polite">
      <p className="shf-verdict"><b>{r.installed ? (bad ? "Installed the tampered file." : "Installed.") : "Refused."}</b> {MOVE_NAME[r.move]}: {r.why}.</p>
      <div className="shf-files">
        <div><span className="label">Release you approved</span><pre>{r.published}</pre></div>
        <div><span className="label">File the agent received</span><pre className={r.altered ? "alt" : ""}>{r.file}</pre></div>
      </div>
      <dl className="shf-cmp">
        <dt>Expected, from {r.source === "mirror" ? "the mirror" : "your repository"}</dt><dd>{r.expected}</dd>
        <dt>Computed from the file</dt><dd className={r.installed ? "ok" : "no"}>{r.got}</dd>
      </dl>
      {r.search && r.search.tries > 0 && <p className="shf-small">The attacker computed {num(r.search.tries)} real hashes {r.search.found ? "to find this" : "and gave up"}.</p>}
      <BitGrid run={r} />
    </div>
  );
}

function Result({ runs }: { runs: Run[] }) {
  const tried = runs.filter((r) => r.altered || r.search);
  const got = tried.filter(fooled);
  const lines = [`You sent ${tried.length} altered ${tried.length === 1 ? "delivery" : "deliveries"}; the agent installed ${got.length}.`];
  const rewrite = got.find((r) => r.move === "swap-both");
  if (rewrite) lines.push(`Your rewritten checksum got through although ${rewrite.changed} of 256 bits had changed, because the agent compared the file with a hash you wrote yourself.`);
  const hit = got.filter((r) => r.search).sort((a, b) => b.bits - a.bits)[0];
  if (hit) lines.push(`Comparing ${hit.bits / 4} characters cost the attacker ${num(hit.search!.tries)} hashes.`);
  const stopped = runs.find((r) => r.source === "pinned" && r.bits === 256 && !r.installed);
  if (stopped) lines.push("With all 64 characters compared against a hash kept in your repository, the tampered file was refused.");
  lines.push("A hash shows that something changed. Only a trusted copy of the hash, compared in full, shows that nothing did.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "stops" | "fooled" | "broken";

export default function HashPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const [busy, setBusy] = useState<Move | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const g = goals(s);
  const last = s.runs[s.runs.length - 1];
  const revealed = s.runs.some((r) => r.move === "swap-both" && r.source === "mirror");

  // Searches block for a moment, so let the button repaint first.
  const run = (move: Move) => {
    if (move !== "twin" && move !== "pair") return dispatch({ type: "run", move });
    setBusy(move);
    timer.current = setTimeout(() => { dispatch({ type: "run", move }); setBusy(null); }, 40);
  };
  const reset = () => {
    if (timer.current) clearTimeout(timer.current);
    setBusy(null); setGuess(null); dispatch({ type: "reset" });
  };

  return (
    <PgFrame title="Fool the checksum" onReset={reset}>
      <PgPredict<G>
        question="Your deploy agent downloads a release and its SHA-256 checksum from the same mirror, and installs only if they match. Someone takes over the mirror and swaps the file. What does the check do?"
        options={[
          { value: "stops", label: "Stops it: any change shows" },
          { value: "fooled", label: "Passes it, if they also rewrite the checksum" },
          { value: "broken", label: "Passes it only if SHA-256 is broken" },
        ]}
        value={guess} onChange={setGuess} revealed={revealed} answer="fooled"
        explain="Anyone can compute SHA-256, so the attacker computed it for their own file. The hash did its job; the expected value came from the attacker. Now take it from your repository instead and try again."
      />

      <div className="shf-controls">
        <div><span className="label">Expected hash comes from</span>
          <PgChoice<Source> label="Expected hash comes from" value={s.source} onChange={(value) => dispatch({ type: "source", value })}
            options={[{ value: "mirror", label: "The mirror" }, { value: "pinned", label: "Your repository" }]} />
        </div>
        <div><span className="label">Characters compared</span>
          <PgChoice<string> label="Hash characters compared" value={String(s.bits)} onChange={(v) => dispatch({ type: "bits", value: Number(v) as Bits })}
            options={BITS.map((b) => ({ value: String(b), label: b === 256 ? "All 64" : `First ${b / 4}` }))} />
        </div>
        <label className="shf-field"><span className="label">You tamper: pay customers&apos; money to</span>
          <input value={s.account} onChange={(e) => dispatch({ type: "account", value: e.target.value })} spellCheck={false} autoComplete="off" />
        </label>
      </div>

      <div className="shf-moves" role="group" aria-label="What the mirror does">
        {MOVES.map((m) => (
          <div key={m.move} className="shf-move">
            <PgButton onClick={() => run(m.move)} primary={m.move === "swap-both"} disabled={busy !== null}>{busy === m.move ? "Searching…" : m.title}</PgButton>
            <span className="muted shf-small">{m.note}</span>
          </div>
        ))}
      </div>

      {last ? <RunView key={last.n} r={last} reduced={reduced} />
        : <div className="shf-files"><div><span className="label">Release you approved</span><pre>{HONEST}</pre></div><div><span className="label">Your tampered version</span><pre className="alt">{tampered(s.account)}</pre></div></div>}

      {s.runs.some((r) => r.altered || r.search) && (
        <div className="pg-result"><span className="label">What your deliveries show</span><Result runs={s.runs} /></div>
      )}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="shf-goals">
          <li className={g.rewrite ? "done" : ""}>{g.rewrite ? "✓" : "○"} Get your file installed by rewriting the mirror&apos;s checksum.</li>
          <li className={g.pinned ? "done" : ""}>{g.pinned ? "✓" : "○"} Make the same move fail.</li>
          <li className={g.pair ? "done" : ""}>{g.pair ? "✓" : "○"} Beat a hash from your repository when 6 or 8 characters are compared.</li>
          <li className={g.full ? "done" : ""}>{g.full ? "✓" : "○"} Try the same search against all 64.</li>
        </ul>
      </div>

      <p className="muted shf-small">The SHA-256 is real and the searches run in your browser, up to {num(BUDGET)} hashes each. For all 64 characters no search could succeed, so it is not run. The mirror and the files are simulated.</p>

      <PgSources links={[
        { title: "Hash Function Demo", href: "https://web-apps.thecoatlessprofessor.com/cryptography/hash-function-demo.html" },
        { title: "SHAttered", href: "https://shattered.io/" },
      ]} />

      <style>{`
        .shf-controls { display: flex; flex-wrap: wrap; gap: 10px 18px; }
        .shf-controls > * { display: grid; gap: 4px; align-content: start; }
        .shf-field input { font-family: var(--f-code); font-size: .85rem; padding: 4px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); width: 12em; max-width: 100%; }
        .shf-moves { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
        .shf-move { border: 1px solid var(--line); padding: 8px; display: grid; gap: 4px; align-content: start; justify-items: start; }
        .shf-small { font-size: .78rem; margin: 0; }
        .shf-run { border: 1px solid var(--line); border-left: 3px solid var(--good); padding: 10px; display: grid; gap: 10px; background: var(--surface); min-width: 0; }
        .shf-run.bad { border-left-color: var(--pain); }
        .shf-run.anim { animation: pg-hop .3s var(--ease) both; }
        .shf-verdict { margin: 0; }
        .shf-run.bad .shf-verdict b { color: var(--pain); }
        .shf-files { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; }
        .shf-files > div { min-width: 0; }
        .shf-files pre { margin: 4px 0 0; padding: 6px 8px; font-size: .76rem; border: 1px solid var(--line); background: var(--bg); white-space: pre-wrap; word-break: break-all; }
        .shf-files pre.alt { border-color: var(--pain); }
        .shf-cmp { margin: 0; display: grid; gap: 2px; }
        .shf-cmp dt { font-size: .76rem; color: var(--ink-2); }
        .shf-cmp dd { margin: 0 0 4px; font-family: var(--f-code); font-size: .76rem; word-break: break-all; }
        .shf-cmp dd.ok { color: var(--good); } .shf-cmp dd.no { color: var(--pain); }
        .shf-bits { display: grid; grid-template-columns: repeat(32, 1fr); gap: 1px; max-width: 420px; margin-bottom: 4px; }
        .shf-bits i { aspect-ratio: 1; background: var(--surface-2); }
        .shf-bits i.d { background: var(--accent); }
        .shf-bits i.x { opacity: .3; }
        .shf-goals { list-style: none; padding-left: 0 !important; }
        .shf-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .shf-run.anim { animation: none; } }
      `}</style>
    </PgFrame>
  );
}
