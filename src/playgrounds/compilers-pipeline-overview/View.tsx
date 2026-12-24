"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, HOSTS, PRESETS, STAGES, handedOn, init, onePass, runPipeline, step, type HostId, type StageId } from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
type Guess = "lex" | "parse" | "check" | "run";
const WHY: Record<StageId, string> = {
  lex: "The lexer only knows which characters can form a token. One here cannot.",
  parse: "Every token is legal. The parser knows the order they must come in, and this order has no tree.",
  check: "The tree is fine. The checker knows the metric names and their types, and something here does not fit them.",
  lower: "",
  run: "Every check at Save passed. This depends on a value that only a real host has.",
};

export default function PipelinePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const host = HOSTS[st.host].values;
  const p = st.saved === null ? null : runPipeline(st.saved, host);
  const old = st.saved === null ? null : onePass(st.saved, host);
  const stop = p?.stoppedAt ? STAGES.findIndex((s) => s.id === p.stoppedAt) : STAGES.length;
  const revealed = PRESETS[0].src in st.tried;
  const tried = Object.values(st.tried);
  const stoppedAtSave = tried.filter((s) => s !== null).length;

  return (
    <PgFrame title="Which stage stops this rule?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="cpu > 0.9 and memm > 0.8 has a typo in a metric name. Which stage stops it?"
        options={[{ value: "lex", label: "Lexer" }, { value: "parse", label: "Parser" }, { value: "check", label: "Checker" }, { value: "run", label: "Nothing until it runs" }]}
        value={guess} onChange={setGuess} revealed={revealed} answer="check"
        explain={<>memm is made of legal letters, so the lexer makes a name token. A name is allowed there, so the parser builds a tree. Only the checker has the list of metrics, so it is the first stage that can tell memm is wrong.</>}
      />

      <div className="pg-card">
        <span className="label">Write a rule, then save it</span>
        <div className="pg-actions">
          {PRESETS.map((x, i) => (
            <button key={x.label} className={"pg-btn" + (st.src === x.src ? " primary" : "")} aria-pressed={st.src === x.src} onClick={() => dispatch({ type: "preset", index: i })}>{x.label}</button>
          ))}
        </div>
        <form className="cpipe-form" onSubmit={(e) => { e.preventDefault(); dispatch({ type: "save" }); }}>
          <input className="cpipe-input" spellCheck={false} autoComplete="off" aria-label="Alert rule" value={st.src} onChange={(e) => dispatch({ type: "edit", src: e.target.value })} />
          <PgButton primary onClick={() => dispatch({ type: "save" })} disabled={!st.src.trim()}>Save rule</PgButton>
        </form>
        <p className="cpipe-small">Metrics: cpu, mem (0 to 1), errors, requests, p99 are numbers. env, region are text.</p>
      </div>

      <ol className="cpipe-stages" aria-label="Stages">
        {STAGES.map((s, i) => {
          const status = !p ? "idle" : i < stop ? "ok" : i === stop ? "stop" : "off";
          return (
            <li key={s.id + (st.saved ?? "")} className={`cpipe-stage ${status}` + (p && !reduced ? " move" : "")} style={{ animationDelay: `${i * 110}ms` }}>
              <div className="cpipe-head"><b>{s.title}</b><i>{s.when === "save" ? "at save" : "on the host"}</i></div>
              {status === "idle" && <p className="cpipe-small">Takes {s.takes}, hands on {s.hands}.</p>}
              {status === "ok" && <code className="cpipe-out">{handedOn(p!, s.id)}</code>}
              {status === "stop" && <p className="cpipe-err" role="status"><b>Stopped: {p!.error}</b><br />{WHY[s.id]}</p>}
              {status === "off" && <p className="cpipe-small">Never starts.</p>}
            </li>
          );
        })}
      </ol>

      <div className="pg-card">
        <span className="label">The host the rule runs on</span>
        <PgChoice<HostId> label="Host" value={st.host} options={(Object.keys(HOSTS) as HostId[]).map((h) => ({ value: h, label: HOSTS[h].label }))} onChange={(h) => dispatch({ type: "host", host: h })} />
        <code className="cpipe-out">{Object.entries(host).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join("  ")}</code>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Built in stages</span>
          <p className="cpipe-verdict" aria-live="polite">
            {!p ? "Save the rule to see." : p.stoppedAt === "run" ? `Saved, then fails on this host: ${p.error}.` : p.stoppedAt ? "Rejected at Save. The author sees the message above." : `Saved. On this host: ${handedOn(p, "run")}.`}
          </p>
        </div>
        <div className="pg-card">
          <span className="label">The old one-pass evaluator</span>
          <p className="cpipe-verdict" aria-live="polite">
            {!old ? "Same rule, same host, read and computed in one go." : (
              <>Saved without a word. On this host: {old.error ? <span className="cpipe-bad">fails with {old.error}.</span> : <>{String(old.value)}.</>} It read {old.read} of {n(old.total, "token")}.
                {p?.stoppedAt && p.stoppedAt !== "run" && !old.error && <span className="cpipe-bad"> The mistake is still in there, and nobody has been told.</span>}</>
            )}
          </p>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cpipe-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {tried.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your rules showed</span>
          <p>
            You saved {n(tried.length, "rule")}. The stages rejected {stoppedAtSave} at Save: lexer {tried.filter((s) => s === "lex").length}, parser {tried.filter((s) => s === "parse").length}, checker {tried.filter((s) => s === "check").length}. The one-pass evaluator would have saved all {tried.length}, and on the hosts you picked it stayed silent about {n(st.hidden.length, "broken rule")}.
          </p>
          <p className="pg-takeaway">Each stage turns the rule into a simpler form, and can only catch mistakes in what it knows: characters, order, names and types, then real values.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Crafting Interpreters, A Map of the Territory", href: "https://craftinginterpreters.com/a-map-of-the-territory.html" },
        { title: "Compiler Explorer", href: "https://godbolt.org/" },
      ]} />

      <style>{`
        .cpipe-small { font-size: .86rem; margin: 0; color: var(--ink-2); }
        .cpipe-bad { color: var(--pain); }
        .cpipe-form { display: flex; flex-wrap: wrap; gap: 6px; }
        .cpipe-input { flex: 1 1 200px; min-width: 0; font-family: var(--f-code); font-size: .85rem; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 0; }
        .cpipe-stages { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 6px; }
        .cpipe-stage { border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); padding: 6px 10px; margin: 0; min-width: 0; }
        .cpipe-stage.ok { border-left-color: var(--good); }
        .cpipe-stage.stop { border-color: var(--pain); border-left-color: var(--pain); background: var(--pain-bg); }
        .cpipe-stage.off { border-style: dashed; opacity: .6; }
        .cpipe-stage.move { animation: cpipe-in .25s both; }
        @keyframes cpipe-in { from { opacity: 0; transform: translateY(-4px); } }
        .cpipe-head { display: flex; justify-content: space-between; gap: 8px; font-family: var(--f-code); font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; }
        .cpipe-head i { font-style: normal; color: var(--ink-2); font-size: .64rem; }
        .cpipe-out { display: block; white-space: pre-wrap; overflow-wrap: anywhere; font-size: .74rem; padding: 4px 0; background: none; }
        .cpipe-err { margin: 0; font-size: .88rem; }
        .cpipe-err b { color: var(--pain); }
        .cpipe-verdict { margin: 0; font-size: .92rem; }
        .cpipe-goals { list-style: none !important; padding-left: 0 !important; }
        .cpipe-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .cpipe-stage.move { animation: none; } }
      `}</style>
    </PgFrame>
  );
}
