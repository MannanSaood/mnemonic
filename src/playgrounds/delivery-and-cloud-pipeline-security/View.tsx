"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ATTACKS, DEFENCES, commands, init, step, type Attack, type Defence, type State } from "./model";

type Guess = "print" | "error" | "run";
const ATTACK: Record<Attack, [string, string]> = {
  title: ["Title", "Open a pull request with the title above"],
  tag: ["Moved tag", "Take over a helper step and move its tag v3 to new code"],
  fork: ["Fork", "Open a pull request that changes a test file to read the environment"],
};
const DEFENCE: Record<Defence, string> = {
  data: "Pass the title as a value", pin: "Pin the helper step to an exact commit",
  split: "Run pull requests in a job without keys", short: "Key for 15 minutes, made for each deploy",
};
const time = (h: number) => (h < 1 ? `${Math.round(h * 60)} minutes` : h < 48 ? `${h} hours` : `${Math.round(h / 24)} days`);

function takeaway(s: State): string {
  const done = ATTACKS.filter((a) => s.results[a]), out = done.filter((a) => s.results[a]!.stolen);
  if (!done.length) return "A pipeline runs code and holds keys. Ask for each job whose code it is, and which keys are there.";
  if (out.length && s.on.short) return "The short key did not prevent the theft. It made the stolen key useless after 15 minutes.";
  if (out.length) return "A stored key works until somebody notices and replaces it. That can take a long time.";
  if (done.length < 3) return "This one is closed. Try the others, since each of them takes another way in.";
  return s.on.short ? "Nothing gets out. If one of the walls breaks later, the key lasts 15 minutes." : "Nothing gets out. The key is still a stored one, so the next mistake would be an expensive one.";
}

export default function PipelineSecurityPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const found = commands(s.title), hits = ATTACKS.filter((a) => s.results[a]?.stolen);
  return (
    <PgFrame title="Get the key out" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question={'A step of the pipeline prints the title of each pull request. The title is pasted into the script. A stranger chooses this title: Fix typo"; ./send-out "$DEPLOY_KEY   What happens?'}
        options={[{ value: "print", label: "The odd title is printed" }, { value: "error", label: "The step fails" }, { value: "run", label: "The stranger's command runs" }]}
        value={guess} onChange={setGuess} revealed={!!s.results.title || s.seenTheft} answer="run"
        explain="The quote in the title ends the text, and the rest is a command like any other. The stranger needed no rights in your repository."
      />
      <div className="pg-card">
        <span className="label">The title, write your own</span>
        <input className="dps-title" aria-label="Title of the pull request" value={s.title} onChange={(e) => dispatch({ type: "title", value: e.target.value })} />
        <pre className="dps-script">{s.on.data ? <>echo &quot;$TITLE&quot;</> : <>echo &quot;<mark>{s.title}</mark>&quot;</>}</pre>
        <p className="pg-note" aria-live="polite">{s.on.data ? "The script never changes. The title is in a variable." : found.length ? <>The shell finds {found.length === 1 ? "one more command" : `${found.length} more commands`}: {found.map((f, i) => <span key={i}>{i > 0 && ", "}<code>{f}</code></span>)}</> : "The shell finds only the text."}</p>
      </div>
      <div className="pg-card">
        <span className="label">Defences</span>
        <div className="dps-def">{DEFENCES.map((d) => <label key={d}><input type="checkbox" checked={s.on[d]} onChange={() => dispatch({ type: "toggle", value: d })} /> {DEFENCE[d]}</label>)}</div>
        <span className="label">Until somebody notices a theft</span>
        <PgChoice label="Time until a theft is noticed" value={String(s.notice)} options={[["4", "4 hours"], ["72", "3 days"], ["720", "30 days"]].map(([value, label]) => ({ value, label }))} onChange={(v) => dispatch({ type: "notice", value: Number(v) })} />
      </div>
      <div className="dps-attacks" aria-live="polite">
        {ATTACKS.map((a) => {
          const r = s.results[a];
          return (
            <div key={a} className={"dps-attack" + (r ? (r.stolen ? " bad" : " good") : "")}>
              <b>{ATTACK[a][0]}</b><span>{ATTACK[a][1]}</span>
              <PgButton onClick={() => dispatch({ type: "attack", value: a })}>Try it</PgButton>
              {r && <p><strong>{r.stolen ? `Key stolen, usable for ${time(r.hours)}.` : r.ran ? "Code ran, nothing to take." : "Nothing happened."}</strong> {r.why}</p>}
            </div>
          );
        })}
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "all" })}>Try all three</PgButton></div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your pipeline</span>
        <p>{Object.keys(s.results).length ? <><b>{hits.length}</b> of {Object.keys(s.results).length} attacks got the key.</> : "Not attacked yet with these settings."}</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>
      <PgSources links={[
        { title: "GitHub's secure use reference", href: "https://docs.github.com/en/actions/reference/security/secure-use" },
        { title: "OpenID Connect in pipelines", href: "https://docs.github.com/en/actions/concepts/security/openid-connect" },
      ]} />
      <style>{`
        .dps-title { width: 100%; box-sizing: border-box; font-family: var(--f-code); font-size: .84rem; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
        .dps-script { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .82rem; white-space: pre-wrap; overflow-wrap: anywhere; }
        .dps-script mark { background: var(--hl); color: inherit; }
        .dps-def { display: grid; gap: 5px; font-size: .9rem; }
        .dps-def label { display: flex; gap: 7px; align-items: baseline; }
        .dps-attacks { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); }
        .dps-attack { display: grid; gap: 6px; align-content: start; justify-items: start; border: 1px solid var(--line); border-top: 4px solid var(--line); background: var(--surface); padding: 8px 10px; font-size: .88rem; }
        .dps-attack.bad { border-top-color: var(--pain); }
        .dps-attack.bad strong { color: var(--pain); }
        .dps-attack.good { border-top-color: var(--good); }
        .dps-attack p { margin: 0; }
      `}</style>
    </PgFrame>
  );
}
