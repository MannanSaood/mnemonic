"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { END, PODS, TOTAL, encode, init, readers, step, type Lane, type LaneRun, type Settings } from "./model";

type Guess = "all" | "files" | "dir" | "none";
const NAME: Record<Lane, string> = { env: "Environment variable", subPath: "File with subPath", dir: "Mounted directory" };
const W = 560, X0 = 6, ROW = 7;
const mins = (t: number) => (t % 60 === 0 ? `${t / 60} min` : `${Math.floor(t / 60)} min ${t % 60} s`);

function LaneChart({ run, s }: { run: LaneRun; s: Settings }) {
  const x = (t: number) => X0 + (t / END) * (W - 2 * X0);
  const H = PODS * ROW + 6;
  return (
    <div className="kcfg-lane">
      <div className="kcfg-lane-head"><b>{NAME[run.lane]}</b>
        <span className={run.failed ? "bad" : "good"}>{run.failed ? `${run.failed} payments failed` : "no payment failed"}</span></div>
      <svg viewBox={`0 0 ${W} ${H + 14}`} role="img" aria-label={`${NAME[run.lane]}: ${run.newAt.filter((t) => t !== null).length} of ${PODS} pods get the new key${run.doneAt !== null ? `, the last at ${mins(run.doneAt)}` : ""}. ${run.failed} payments failed.`}>
        {run.newAt.map((t, i) => {
          const y = 3 + i * ROW, turn = t ?? END, okEnd = Math.min(turn, s.overlap);
          return (
            <g key={i}>
              <rect x={x(0)} y={y} width={x(okEnd) - x(0)} height={ROW - 2} className="old" />
              {turn > s.overlap && <rect x={x(s.overlap)} y={y} width={x(turn) - x(s.overlap)} height={ROW - 2} className="fail" />}
              {turn < END && <rect x={x(turn)} y={y} width={x(END) - x(turn)} height={ROW - 2} className="new" />}
            </g>
          );
        })}
        <line x1={x(s.overlap)} x2={x(s.overlap)} y1={0} y2={H} />
        <text x={X0} y={H + 11}>0</text>
        {s.overlap > 60 && s.overlap < 780 && <text x={x(s.overlap)} y={H + 11} textAnchor="middle">old key revoked</text>}
        <text x={W - X0} y={H + 11} textAnchor="end">15 min</text>
      </svg>
    </div>
  );
}

function Slider({ label, shown, value, max, by, onChange }: { label: string; shown: string; value: number; max: number; by: number; onChange: (v: number) => void }) {
  return (
    <label className="kcfg-slider"><span>{label} <b>{shown}</b></span>
      <input type="range" min={0} max={max} step={by} value={value} aria-valuetext={shown} onChange={(e) => onChange(Number(e.target.value))} /></label>
  );
}

export default function ConfigPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const s = st.settings;
  const set = (patch: Partial<Settings>) => dispatch({ type: "set", patch });
  const by = (l: Lane) => st.lanes.find((r) => r.lane === l)!;
  const who = readers(st.access), extra = who.filter((r) => r.reads && !r.needed).length;
  const goals: [string, boolean][] = [
    ["Rotate the key with no failed payment and no rollout", st.found.quiet],
    ["Save the environment variable pods with a rollout that ends in time", st.found.rolled],
    ["Make the mounted directory fail as badly as the others", st.found.stale],
    ["Leave the payments pod as the only reader", st.found.locked],
  ];
  return (
    <PgFrame title="Rotate a leaked key" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary disabled={st.rotated} onClick={() => dispatch({ type: "rotate" })}>Update the Secret</PgButton>}>
      <PgPredict<Guess>
        question="The payment provider's key leaked. You update the Secret, and the provider revokes the old key 5 minutes later. Nobody restarts a pod. Which pods can still take payments?"
        options={[
          { value: "all", label: "All of them" },
          { value: "files", label: "Those that mount it as a file, either way" },
          { value: "dir", label: "Only those that mount the whole directory" },
          { value: "none", label: "None" },
        ]}
        value={guess} onChange={setGuess} revealed={st.rotated} answer="dir"
        explain={<>The kubelet refreshes a mounted directory, here within {s.delay} s. It never touches a running container&apos;s environment, and a subPath mount stays on the file it started with. The app must also read the file again.</>}
      />
      <div className="kcfg-sliders">
        <Slider label="Old key works for" shown={mins(s.overlap)} value={s.overlap} max={840} by={60} onChange={(overlap) => set({ overlap })} />
        <Slider label="Kubelet delay, at most" shown={`${s.delay} s`} value={s.delay} max={240} by={10} onChange={(delay) => set({ delay })} />
        <Slider label="kubectl rollout restart" shown={s.rollout === null ? "never" : s.rollout === 0 ? "at once" : `after ${mins(s.rollout)}`} value={s.rollout === null ? 660 : s.rollout} max={660} by={60} onChange={(v) => set({ rollout: v === 660 ? null : v })} />
      </div>
      <div className="pg-card"><span className="label">The app reads the mounted file</span>
        <PgChoice<"each" | "once"> label="When the app reads the file" value={s.reread ? "each" : "once"} onChange={(v) => set({ reread: v === "each" })}
          options={[{ value: "each", label: "For each payment" }, { value: "once", label: "Once, at start-up" }]} /></div>
      {st.rotated && (
        <>
          <div className="pg-card">
            <span className="label">One line per pod, from the change of the Secret</span>
            {st.lanes.map((r) => <LaneChart key={r.lane} run={r} s={s} />)}
            <p className="kcfg-legend"><i className="old" />old key, accepted <i className="fail" />old key, refused <i className="new" />new key</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your rotation, in your numbers</span>
            <p>Of {TOTAL} payments per group, <b>{by("env").failed}</b> failed with environment variables, <b>{by("subPath").failed}</b> with subPath and <b>{by("dir").failed}</b> with the mounted directory.</p>
            <p className="pg-takeaway">{
              s.rollout !== null && by("env").failed === 0 ? "New pods read the new value however it is delivered. The rollout finished before the old key died, so the delivery did not matter."
              : by("dir").failed === 0 ? "Only the mounted directory changes under a running pod. For the other two, a changed Secret means nothing until you replace the pods."
              : !s.reread ? "The new file arrived, but the app never opened it again. A refreshed file is useful only to a program that reads it again."
              : "The old key died before every file was refreshed or every pod replaced. Keep both keys valid for longer than your slowest delivery."}</p>
          </div>
        </>
      )}
      <div className="pg-card">
        <span className="label">Who can read this Secret?</span>
        <label className="kcfg-key">New key (made up, stays on this page) <input type="text" value={st.key} maxLength={40} onChange={(e) => dispatch({ type: "key", key: e.target.value })} /></label>
        <p className="kcfg-b64">In the Secret: <code>{encode(st.key) || "(empty)"}</code><br />After <code>base64 -d</code>: <code>{st.key || "(empty)"}</code>, with no key needed.</p>
        <div className="kcfg-checks">
          <label><input type="checkbox" checked={st.access.encrypted} onChange={(e) => dispatch({ type: "access", patch: { encrypted: e.target.checked } })} /> Encryption at rest is on</label>
          <label><input type="checkbox" checked={st.access.canGet} onChange={(e) => dispatch({ type: "access", patch: { canGet: e.target.checked } })} /> Developers may get Secrets</label>
          <label><input type="checkbox" checked={st.access.canCreatePods} onChange={(e) => dispatch({ type: "access", patch: { canCreatePods: e.target.checked } })} /> Developers may create pods in this namespace</label>
        </div>
        <ul className="kcfg-who">{who.map((r) => (
          <li key={r.who + r.how} className={r.reads && !r.needed ? "bad" : "good"}><b>{r.who}</b> <span>{r.how}</span> <em>{r.reads ? "reads the key" : r.stop}</em></li>))}</ul>
        <p className="pg-takeaway" aria-live="polite">{extra === 0 ? "Each path needed its own lock. A cluster administrator can still read the key." : `${extra} unintended ${extra === 1 ? "path still reads" : "paths still read"} the key. Each one needs a different lock.`}</p>
      </div>
      <div className="pg-req"><span className="label">Challenges</span>
        <ul className="kcfg-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "the ConfigMaps and Secrets lab of K8s Learn by Doing", href: "https://savitojs.github.io/k8s-learn-by-doing/labs/configuration/configmaps-secrets-deep-dive/" },
        { title: "the Kubernetes tutorial on updating a ConfigMap", href: "https://kubernetes.io/docs/tutorials/configuration/updating-configuration-via-a-configmap/" },
      ]} />
      <style>{`
        .kcfg-sliders { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 14px; }
        .kcfg-slider { display: grid; gap: 2px; min-width: 0; }
        .kcfg-slider span { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; font-family: var(--f-code); font-size: .7rem; }
        .kcfg-slider input { width: 100%; accent-color: var(--accent); }
        .kcfg-lane { margin-bottom: 8px; }
        .kcfg-lane-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 10px; font-family: var(--f-code); font-size: .74rem; }
        .kcfg-lane-head .bad { color: var(--pain); }
        .kcfg-lane-head .good { color: var(--good); }
        .kcfg-lane svg { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
        .kcfg-lane text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
        .kcfg-lane line { stroke: var(--ink); stroke-dasharray: 3 3; }
        .kcfg-lane .old { fill: var(--hl); }
        .kcfg-lane .fail { fill: var(--pain); }
        .kcfg-lane .new { fill: var(--good); }
        .kcfg-legend { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
        .kcfg-legend i { width: 12px; height: 12px; border: 1px solid var(--line); }
        .kcfg-legend i.old { background: var(--hl); }
        .kcfg-legend i.fail { background: var(--pain); }
        .kcfg-legend i.new { background: var(--good); }
        .kcfg-key { display: grid; gap: 4px; font-family: var(--f-code); font-size: .72rem; }
        .kcfg-key input { font: inherit; font-size: 16px; width: 100%; max-width: 320px; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 0; }
        .kcfg-b64 { margin: 0; overflow-wrap: anywhere; }
        .kcfg-checks { display: grid; gap: 6px; }
        .kcfg-checks input { accent-color: var(--accent); }
        .kcfg-who { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 4px; }
        .kcfg-who li { display: flex; flex-wrap: wrap; gap: 0 10px; margin: 0; padding: 5px 8px; border: 1px solid var(--line); border-left: 3px solid var(--good); }
        .kcfg-who li.bad { border-left-color: var(--pain); }
        .kcfg-who span { color: var(--ink-2); }
        .kcfg-who em { margin-left: auto; font-style: normal; font-family: var(--f-code); font-size: .72rem; }
        .kcfg-who li.bad em { color: var(--pain); }
        .kcfg-goals { list-style: none; padding-left: 0 !important; }
        .kcfg-goals li.done { color: var(--good); }
        @media (max-width: 700px) { .kcfg-sliders { grid-template-columns: 1fr; } }
      `}</style>
    </PgFrame>
  );
}
