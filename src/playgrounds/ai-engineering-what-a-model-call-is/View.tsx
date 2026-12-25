"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, FACTS, POLICY_NAME, QUESTION, TURN_CHOICES, included, init, knows, reply, requestTokens, step, totalTokens, type Policy, type State } from "./model";

const n = (k: number) => Math.round(k).toLocaleString("en");

function Turns({ s, onPin }: { s: State; onPin: (t: number) => void }) {
  const inside = included(s.policy, s.turns, s.pinned);
  return (
    <ol className="aimc-turns">
      {Array.from({ length: s.turns }, (_, i) => i + 1).map((t) => {
        const fact = FACTS.find((f) => f.turn === t);
        const now = t === s.turns, pinned = s.pinned.includes(t);
        return (
          <li key={t}>
            <button className={"aimc-turn" + (inside.includes(t) ? " in" : "") + (fact ? " fact" : "")} aria-pressed={pinned} disabled={now} onClick={() => onPin(t)}
              title={fact?.said ?? (now ? QUESTION : `Turn ${t}`)}>
              <b>{t}</b>{fact ? <span>{fact.label}</span> : now ? <span>the question</span> : null}{pinned && <em>pinned</em>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Bars({ s }: { s: State }) {
  const W = 600, H = 150, L = 6, B = 128;
  const max = requestTokens("all", s.turns, s.size, []);
  const bw = (W - 2 * L) / s.turns;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="aimc-chart" role="img" aria-label={`Size of each request over ${s.turns} turns. The last one has ${n(requestTokens(s.policy, s.turns, s.size, s.pinned))} input tokens.`}>
      {Array.from({ length: s.turns }, (_, i) => i + 1).map((t) => {
        const h = (v: number) => (v / max) * (B - 10);
        const mine = h(requestTokens(s.policy, t, s.size, s.pinned.filter((p) => p <= t))), all = h(requestTokens("all", t, s.size, []));
        return <g key={t}><rect x={L + (t - 1) * bw + 1} y={B - all} width={bw - 2} height={all} className="aimc-ghost" /><rect x={L + (t - 1) * bw + 1} y={B - mine} width={bw - 2} height={mine} className="aimc-bar" /></g>;
      })}
      <text x={L} y={H - 6}>turn 1</text><text x={W - L} y={H - 6} textAnchor="end">turn {s.turns}</text>
    </svg>
  );
}

function takeaway(s: State, total: number, minimum: number): string {
  const all = knows(s).length === FACTS.length;
  if (s.policy === "all") return `Every turn sent the whole chat again, so ${s.turns} turns cost ${(total / minimum).toFixed(1)} times what the new messages alone would. Doubling the chat makes the total almost four times as large.`;
  if (all) return "The assistant seems to remember, and you decided what it remembers. A few pinned facts did the work of the whole history.";
  return "The customer said it, but it was not in this request, so for the model it was never said.";
}

export default function ModelCallPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const req = requestTokens(s.policy, s.turns, s.size, s.pinned), total = totalTokens(s.policy, s.turns, s.size, s.pinned);
  const minimum = totalTokens("new", s.turns, s.size, []);
  const k = knows(s);
  return (
    <PgFrame title="What is in the request?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A program sends the whole chat on every turn. A chat grows from 10 turns to 20. How does the total number of tokens sent change?"
        options={[{ value: "2", label: "About double" }, { value: "4", label: "Almost four times" }, { value: "1", label: "Hardly at all" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.sent} answer="4"
        explain="Almost four times. There are twice as many requests, and the average request is about twice as long. Choose Everything below and change the number of turns." />
      <div className="pg-card">
        <span className="label">The chat so far</span>
        <p className="pg-note">Three facts were said early on. Filled turns are in the next request. Click a turn to pin the customer’s message, so it is always sent.</p>
        <Turns s={s} onPin={(turn) => dispatch({ type: "pin", turn })} />
        <div className="aimc-ctl">
          <span className="aimc-k">Send</span>
          <PgChoice<Policy> label="What each request contains" value={s.policy} onChange={(policy) => dispatch({ type: "policy", policy })}
            options={(Object.keys(POLICY_NAME) as Policy[]).map((value) => ({ value, label: POLICY_NAME[value] }))} />
          <span className="aimc-k">Turns</span>
          <PgChoice<string> label="Length of the chat" value={String(s.turns)} onChange={(v) => dispatch({ type: "turns", turns: Number(v) })}
            options={TURN_CHOICES.map((t) => ({ value: String(t), label: String(t) }))} />
          <label className="aimc-k" htmlFor="aimc-size">Message size</label>
          <span className="aimc-size"><input id="aimc-size" type="range" min={20} max={400} step={20} value={s.size} onChange={(e) => dispatch({ type: "size", size: Number(e.target.value) })} /> <b>{s.size}</b> tokens</span>
        </div>
        {!s.sent && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "send" })}>Send the last question</PgButton></div>}
      </div>
      {s.sent && (
        <>
          <div className="pg-card">
            <span className="label">Turn {s.turns}</span>
            <p className="aimc-say"><b>Customer</b> {QUESTION}</p>
            <p className={"aimc-say bot" + (k.length === FACTS.length ? " ok" : "")} aria-live="polite"><b>Assistant</b> {reply(s)}</p>
            <ul className="aimc-facts">{FACTS.map((f) => { const has = k.includes(f); return <li key={f.id} className={has ? "ok" : ""}>{has ? "✓" : "✗"} {f.label}: {has ? "in the request" : "not in the request"}</li>; })}</ul>
          </div>
          <div className="pg-card">
            <span className="label">Input tokens, request by request</span>
            <Bars s={s} />
            <span className="pg-note">Outline: what sending everything would cost.</span>
            <dl className="pg-stats">
              <div><dt>This request</dt><dd>{n(req)}</dd></div>
              <div className={total > 5 * minimum ? "bad" : ""}><dt>Whole chat</dt><dd>{n(total)}</dd></div>
              <div><dt>If only new text</dt><dd>{n(minimum)}</dd></div>
              <div className={k.length < FACTS.length ? "bad" : ""}><dt>Facts known</dt><dd>{k.length} of {FACTS.length}</dd></div>
            </dl>
          </div>
          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="aimc-ch">{CHALLENGES.map((c) => { const d = s.seen.includes(c.id); return <li key={c.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{c.text}</li>; })}</ol>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your request</span>
            <p>With “{POLICY_NAME[s.policy].toLowerCase()}”{s.pinned.length > 0 ? ` and ${s.pinned.length} pinned` : ""}, turn {s.turns} sent {n(req)} tokens and the chat {n(total)} in total. The assistant knew {k.length} of {FACTS.length} facts.</p>
            <p className="pg-takeaway">{takeaway(s, total, minimum)}</p>
          </div>
        </>
      )}
      <p className="pg-note">A small simulation. No model is called, and the replies are written in advance for each set of known facts.</p>
      <PgSources links={[
        { title: "an article on context engineering for agents", href: "https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents" },
        { title: "a provider’s guide to conversation state", href: "https://developers.openai.com/api/docs/guides/conversation-state" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aimc-turns { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px; }
.aimc-turn { display: inline-flex; gap: 5px; align-items: center; min-width: 30px; justify-content: center; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); padding: 3px 7px; font-size: .8rem; }
.aimc-turn b { font-family: var(--f-code); font-size: .7rem; }
.aimc-turn.fact { border-color: var(--ink-2); color: var(--ink); }
.aimc-turn.in { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.aimc-turn em { font-style: normal; font-family: var(--f-code); font-size: .58rem; text-transform: uppercase; }
.aimc-ctl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.aimc-ctl .pg-choice { justify-self: start; }
.aimc-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.aimc-size { display: flex; gap: 8px; align-items: center; font-size: .9rem; } .aimc-size input { flex: 1; min-width: 0; max-width: 260px; accent-color: var(--accent); }
.aimc-say { margin: 0; } .aimc-say b { display: block; font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
.aimc-say.bot { border-left: 3px solid var(--pain); padding-left: 10px; } .aimc-say.bot.ok { border-left-color: var(--good); }
.aimc-facts { list-style: none; margin: 0; padding: 0; font-size: .9rem; color: var(--pain); } .aimc-facts .ok { color: var(--good); }
.aimc-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.aimc-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.aimc-bar { fill: var(--accent); } .aimc-ghost { fill: none; stroke: var(--line); }
.aimc-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .aimc-ch .done { color: var(--good); }
@media (max-width: 560px) { .aimc-ctl { grid-template-columns: 1fr; } .aimc-chart text { font-size: 16px; } }
`;
