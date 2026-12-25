"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL, ATTEMPTS, CHALLENGES, SETTINGS, challengeDone, init, level, open, results, step } from "./model";

export default function PodSecurityPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const c = s.config, works = open(c), count = ALL.filter((k) => c.on[k]).length, lvl = level(c);
  return (
    <PgFrame title="Take over the converter" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A pod runs with the default settings and an image that uses root. A bad file takes over its program. The process then tries seven things. How many work?"
        options={[{ value: "2", label: "2, it is in a container" }, { value: "6", label: "6 of 7" }, { value: "7", label: "All 7" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.ran} answer="6"
        explain="Six work. The container only hides the node's disk. Being root, changing files, forging packets, rare system calls, the API token and the network are all open until you close them." />
      <div className="pg-card">
        <span className="label">Settings of the pod</span>
        <div className="psi-set">
          {ALL.map((k) => <button key={k} aria-pressed={c.on[k]} onClick={() => dispatch({ type: "toggle", setting: k })}><b>{c.on[k] ? "✓ " : ""}{SETTINGS[k].name}</b><code>{SETTINGS[k].field}</code></button>)}
        </div>
        <div className="pg-actions">
          {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Take over the converter</PgButton>}
          <PgButton onClick={() => dispatch({ type: "all" })} disabled={count === ALL.length}>Turn on all six</PgButton>
          <button className="psi-priv" aria-pressed={c.privileged} onClick={() => dispatch({ type: "privileged" })}>{c.privileged ? "✓ " : ""}Privileged</button>
        </div>
      </div>
      {s.ran && <>
        <div className="pg-card">
          <span className="label">What the process tries</span>
          <ul className="psi-try">
            {results(c).map((r) => <li key={r.id} className={r.by === null ? "open" : ""}><span>{ATTEMPTS[r.id]}</span><b>{r.by === null ? "works" : `stopped by ${r.by}`}</b></li>)}
          </ul>
          <dl className="pg-stats">
            <div className={works > 2 ? "bad" : ""}><dt>Attempts that work</dt><dd>{works} of 7</dd></div>
            <div><dt>Settings on</dt><dd>{count}</dd></div>
            <div className={c.privileged ? "bad" : ""}><dt>Level</dt><dd>{lvl}</dd></div>
            <div className={c.privileged ? "bad" : ""}><dt>Damage ends at</dt><dd>{c.privileged ? "the node" : "the pod"}</dd></div>
          </dl>
        </div>
        <div className="pg-card"><span className="label">Challenges</span>
          <ol className="psi-ch">{CHALLENGES.map((x) => { const ok = challengeDone(s, x.id); return <li key={x.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{x.text}</li>; })}</ol></div>
        <div className="pg-result" aria-live="polite">
          <span className="label">Your pod after the takeover</span>
          <p>{c.privileged ? `${count} of six settings are on, and all seven attempts work. From the node's disk, the process reaches every other pod on that node.` : `With ${count} of six settings, ${works} of 7 attempts still work. ${works === 1 ? "The last one is the network, and that takes a network policy." : ""}`}</p>
          <p className="pg-takeaway">{c.privileged ? "Privileged is a wish for the whole node. Treat such a pod as part of the node, and allow it in one namespace only."
            : count === 6 ? "None of these settings kept the bad file out. They made sure that it was not worth much."
            : c.on.user !== c.on.noesc ? "Starting as a normal user and staying one are two settings. Either of them alone leaves a way to root."
            : "Each setting stops one kind of step. Find the ones your program never needs, and take them away."}</p>
        </div>
      </>}
      <PgSources links={[{ title: "the Kubernetes Pod Security Standards", href: "https://kubernetes.io/docs/concepts/security/pod-security-standards/" }]} />
    </PgFrame>
  );
}

const CSS = `
.psi-set { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 6px; }
.psi-set button { text-align: left; display: grid; gap: 2px; padding: 7px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .9rem; }
.psi-set code { font-size: .74rem; color: var(--ink-2); overflow-wrap: anywhere; } .psi-set button[aria-pressed="true"] { border-color: var(--good); box-shadow: inset 3px 0 0 var(--good); }
.psi-priv { border: 1px dashed var(--pain); color: var(--pain); background: transparent; padding: 7px 14px; } .psi-priv[aria-pressed="true"] { background: var(--pain-bg); border-style: solid; }
.psi-try { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.psi-try li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; padding: 5px 10px; border-left: 3px solid var(--good); background: var(--surface); font-size: .93rem; }
.psi-try b { font-size: .82rem; color: var(--good); } .psi-try .open { border-color: var(--pain); background: var(--pain-bg); } .psi-try .open b { color: var(--pain); }
.psi-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .psi-ch li.done { color: var(--good); }
`;
