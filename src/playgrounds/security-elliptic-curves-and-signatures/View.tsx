"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BACKDROP, N, P, PUBLIC, init, lastSearch, manifest, repeatable, solved, step, toNumber, versions, type Signed, type Source, type State } from "./model";

const n0 = (x: number) => x.toLocaleString("en-US");
const SOURCE: Record<Source, string> = { fresh: "a fresh random number each time", fixed: "one fixed number", derived: "a number derived from the key and the manifest" };

function Curve({ sigs }: { sigs: Signed[] }) {
  const at = (v: number) => 6 + (v / P) * 288;
  const spots = new Map<number, Signed[]>();
  for (const s of sigs) spots.set(s.r, [...(spots.get(s.r) ?? []), s]);
  return (
    <svg className="ecs-curve" viewBox="0 0 300 300" role="img" aria-label={`${sigs.length} signatures on ${spots.size} different points of the curve`}>
      <rect x="0.5" y="0.5" width="299" height="299" fill="var(--bg)" stroke="var(--line)" />
      {BACKDROP.map((q, i) => <circle key={i} cx={at(q.x)} cy={300 - at(q.y)} r="1.2" fill="var(--ink-2)" opacity=".45" />)}
      {[...spots.values()].map((group) => {
        const q = group[0].at, clash = new Set(group.map((s) => s.minor)).size > 1, x = at(q.x), left = x > 210;
        return (
          <g key={group[0].id} fill={clash ? "var(--pain)" : "var(--accent)"}>
            <circle cx={x} cy={300 - at(q.y)} r={clash ? 7 : 5} />
            <text x={x + (left ? -10 : 10)} y={Math.min(294, Math.max(14, 304 - at(q.y)))} textAnchor={left ? "end" : "start"} fontSize="12" fontFamily="var(--f-code)">{group.map((s) => `4.${s.minor}`).slice(0, 3).join(" ")}{group.length > 3 ? " …" : ""}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Result({ s }: { s: State }) {
  const same = repeatable(s), l = lastSearch(s), n = versions(s);
  const lines = [`You signed ${n} ${n === 1 ? "version" : "versions"} in ${s.sigs.length} ${s.sigs.length === 1 ? "build" : "builds"}, with ${SOURCE[s.source]}.`];
  if (same !== null) lines.push(same ? "A second build of a version gave the same signature." : "A second build of the same version gave a different signature.");
  if (l) lines.push(l.found ? `An outsider worked out the signing key, ${n0(l.found.d)}, from versions 4.${l.found.a.minor} and 4.${l.found.b.minor}.` : `A search over ${l.seen} ${l.seen === 1 ? "signature" : "signatures"} did not give the key.`);
  lines.push(l?.found ? "The number behind a signature is as secret as the key, and it must never serve two messages."
    : solved(s) ? "The same manifest gives the same number, and another manifest gives another one. That is how Ed25519 works."
      : "Each signature needs a secret number that no other message gets.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "fine" | "slow" | "key";

export default function CurveSignaturePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const [cracked, setCracked] = useState(false);
  const l = lastSearch(s), same = repeatable(s), full = s.sigs.length >= 12;
  const stale = l && l.seen !== s.sigs.length;
  const search = () => { if (s.source === "fixed" && versions(s) > 1) setCracked(true); dispatch({ type: "search" }); };
  const reset = () => { setGuess(null); setCracked(false); dispatch({ type: "reset" }); };

  return (
    <PgFrame title="One number per signature" onReset={reset}>
      <PgPredict<G>
        question="ECDSA uses a secret random number for each signature, so two builds of one release never match. You keep the number secret, and use the same one every time. What happens after the second release?"
        options={[
          { value: "fine", label: "Nothing, the number is still secret" },
          { value: "slow", label: "The key gets a little easier to guess" },
          { value: "key", label: "Anyone can compute the signing key" },
        ]}
        value={guess} onChange={setGuess} revealed={cracked} answer="key"
        explain="One signature is an equation with two unknowns, the key and the number. The second release gave a second equation with the same two unknowns. That is school algebra, and it takes no guessing."
      />

      <div className="ecs-block">
        <span className="label">The number behind each signature</span>
        <PgChoice label="Where the number comes from" value={s.source} onChange={(source) => dispatch({ type: "source", source })}
          options={[{ value: "fresh", label: "Random each time" }, { value: "fixed", label: "Always the same" }, { value: "derived", label: "From key and manifest" }]} />
        <div className="pg-actions">
          <PgButton primary disabled={full} onClick={() => dispatch({ type: "release" })}>Release {manifest(s.next)}</PgButton>
          <PgButton disabled={!s.sigs.length || full} onClick={() => dispatch({ type: "rebuild" })}>{s.sigs.length ? `Build ${manifest(s.next - 1)} again` : "Build it again"}</PgButton>
        </div>
      </div>

      <div className="ecs-two">
        <div className="ecs-block">
          <span className="label">Where each number lands on the curve</span>
          <Curve sigs={s.sigs} />
          <p className="muted ecs-small">A number k means k steps along the curve. The signature shows where it ended. Nobody can tell how many steps it took.</p>
        </div>
        <div className="ecs-block">
          <span className="label">What everybody can see</span>
          <p className="ecs-small">Public key: ({n0(PUBLIC!.x)}, {n0(PUBLIC!.y)})</p>
          {s.sigs.length === 0 && <p className="pg-empty">No release yet.</p>}
          <ul className="ecs-sigs">
            {s.sigs.map((x) => {
              const twin = s.sigs.some((y) => y.r === x.r && y.minor !== x.minor);
              return <li key={x.id} className={twin ? "bad" : ""}><b>{manifest(x.minor)}</b><span>r={n0(x.r)}</span><span>s={n0(x.s)}</span></li>;
            })}
          </ul>
          {same !== null && <p className={"ecs-small " + (same ? "ecs-good" : "ecs-bad")} aria-live="polite">{same ? "Two builds of one version match." : "Two builds of one version differ."}</p>}
        </div>
      </div>

      <div className="ecs-block">
        <span className="label">Now be an outsider</span>
        <PgButton disabled={!s.sigs.length} onClick={search}>Look for the signing key</PgButton>
        <div aria-live="polite" className="ecs-block ecs-wide">
          {l && !stale && !l.found && <p className="ecs-none">Nothing found. {s.sigs.length === 1 ? "One equation has two unknowns" : "Every new version brings a new unknown along with its equation"}, so all {n0(N - 1)} possible keys still fit.</p>}
          {l?.found && (
            <>
              <code className="ecs-math">
                {n0(l.found.a.s)} · k = {n0(toNumber(manifest(l.found.a.minor)))} + {n0(l.found.a.r)} · key<br />
                {n0(l.found.b.s)} · k = {n0(toNumber(manifest(l.found.b.minor)))} + {n0(l.found.b.r)} · key<br />
                <b>k = {n0(l.found.k)}, key = {n0(l.found.d)}</b> (all modulo {n0(N)})
              </code>
              <p className="ecs-small">Versions 4.{l.found.a.minor} and 4.{l.found.b.minor} have the same r, so the same k. Subtract one line from the other, and the key drops out.</p>
              <PgButton onClick={() => dispatch({ type: "forge" })}>Sign a release of your own</PgButton>
              {s.forged && <p className="ecs-forged">Devices accept &ldquo;{s.forged.text}&rdquo;, r={n0(s.forged.r)}, s={n0(s.forged.s)}. {s.forged.ok ? "The signature is valid." : ""}</p>}
            </>
          )}
        </div>
      </div>

      {s.sigs.length > 0 && <div className="pg-result"><span className="label">What your releases gave away</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenge</span>
        <p>Make two builds of a version match, release a second version, and still keep the key from the outsider.</p>
        {solved(s) && <p className="ecs-good">✓ Done, with {versions(s)} versions in {s.sigs.length} builds.</p>}
      </div>

      <p className="muted ecs-small">This is real ECDSA on a tiny curve with {n0(N)} points. At this size you could also try every key. Real curves have about 2^256 points.</p>

      <PgSources links={[
        { title: "The Animated Elliptic Curve", href: "https://curves.xargs.org/" },
        { title: "ECDSA Forge", href: "https://github.com/systemslibrarian/crypto-lab-ecdsa-forge" },
      ]} />

      <style>{`
        .ecs-block { display: grid; gap: 8px; justify-items: start; align-content: start; min-width: 0; }
        .ecs-wide { width: 100%; }
        .ecs-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; }
        .ecs-curve { width: 100%; max-width: 340px; height: auto; display: block; }
        .ecs-small { margin: 0; font-size: .82rem; overflow-wrap: anywhere; }
        .ecs-sigs { list-style: none; margin: 0; padding: 0 !important; width: 100%; display: grid; gap: 3px; }
        .ecs-sigs li { margin: 0; border: 1px solid var(--line); background: var(--bg); padding: 4px 8px; display: flex; flex-wrap: wrap; gap: 2px 10px; font-family: var(--f-code); font-size: .74rem; }
        .ecs-sigs li.bad { border-color: var(--pain); background: var(--pain-bg); }
        .ecs-good { color: var(--good); }
        .ecs-bad { color: var(--pain); }
        .ecs-none { margin: 0; border-left: 3px solid var(--good); padding-left: 10px; }
        .ecs-forged { margin: 0; border-left: 3px solid var(--pain); padding-left: 10px; overflow-wrap: anywhere; }
        .ecs-math { display: block; width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--pain); background: var(--bg); font-size: .8rem; line-height: 1.7; white-space: normal; overflow-wrap: anywhere; }
        @media (max-width: 640px) { .ecs-two { grid-template-columns: 1fr; } }
      `}</style>
    </PgFrame>
  );
}
