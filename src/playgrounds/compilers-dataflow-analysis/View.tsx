"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ASK, GOALS, flow, init, settled, step, type Merge, type Question } from "./model";

type Guess = "once" | "again" | "run";
const TITLE: Record<Question, string> = { checked: "Is the amount checked whenever we charge?", card: "Can the note hold the card number when we log it?" };
const FACT: Record<Question, [string, string]> = { checked: ["checked", "not checked"], card: ["may hold the card", "no card number"] };
const TALL = 82, GAP = 26, mid = (i: number) => i * (TALL + GAP) + TALL / 2;

export default function DataflowPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const blocks = flow(st.fixes), at = ASK[st.q].at, a = st.answer, still = settled(st);
  const word = (k: boolean) => FACT[st.q][k ? 0 : 1];
  const feared = st.q === "checked" ? "the amount is charged without a check" : "the card number is written to the log";
  const wrong = st.answers.filter((x) => x.says === "safe" && x.bad).length;
  const l = st.last;

  return (
    <PgFrame title="A checker for a payment flow" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A checker reads this flow without running it. It works out, block by block, whether the amount has been checked. Is one pass from top to bottom enough?"
        options={[{ value: "once", label: "Yes, each block once" }, { value: "again", label: "No, it has to go round again" }, { value: "run", label: "Only a real run can tell" }]}
        value={guess} onChange={setGuess} revealed={st.goals.settled} answer="again"
        explain="The retry adds a fee, and then goes back up to the charge. On the first pass the checker had not seen the retry yet, so it has to look at the charge again."
      />

      <div className="cda-set">
        <span className="label">Question</span>
        <PgChoice<Question> label="Question" value={st.q} options={[{ value: "checked", label: "Amount checked?" }, { value: "card", label: "Card number in the note?" }]} onChange={(q) => dispatch({ type: "question", q })} />
        <span className="label">Where paths meet</span>
        <PgChoice<Merge> label="Where paths meet" value={st.merge} options={[{ value: "all", label: "Keep what all ways in agree on" }, { value: "any", label: "Gather from any way in" }]} onChange={(merge) => dispatch({ type: "merge", merge })} />
      </div>

      <div className="pg-card">
        <span className="label">{TITLE[st.q]} Press a block to work it out</span>
        <div className="cda-flow" style={{ height: 5 * TALL + 4 * GAP }}>
          <svg className="cda-left" width="34" height={5 * TALL + 4 * GAP} aria-hidden="true">
            <path d={`M34 ${mid(3)} H12 V${mid(1)} H29`} /><path className="tip" d={`M26 ${mid(1) - 5} L33 ${mid(1)} L26 ${mid(1) + 5} Z`} />
          </svg>
          <svg className="cda-right" width="44" height={5 * TALL + 4 * GAP} aria-hidden="true">
            <path d={`M0 ${mid(1)} H34 V${mid(4) + 12} H5`} /><path className="tip" d={`M8 ${mid(4) + 7} L1 ${mid(4) + 12} L8 ${mid(4) + 17} Z`} />
            <path d={`M0 ${mid(2)} H18 V${mid(4) - 12} H5`} /><path className="tip" d={`M8 ${mid(4) - 17} L1 ${mid(4) - 12} L8 ${mid(4) - 7} Z`} />
          </svg>
          {blocks.map((b, i) => {
            const k = st.known[i], hot = a?.bad && a.says === "safe" && a.bad.includes(i);
            return (
              <div key={b.name}>
                <button className={"cda-block" + (l?.i === i ? " now" : "") + (hot ? " hot" : "")} style={{ top: i * (TALL + GAP), height: TALL }} onClick={() => dispatch({ type: "visit", i })}
                  aria-label={`Block ${i + 1}, ${b.name}: ${b.code.join("; ")}. Goes to ${b.next.length ? b.next.map((n) => `block ${n + 1}`).join(" or ") : "the end"}. Before it: ${k === null ? "not worked out" : word(k)}. Work it out`}>
                  <span className="cda-top"><b>{i + 1} {b.name}</b><i className={k === null ? "" : k === (st.q === "checked") ? "good" : "bad"}>{k === null ? "before it: ?" : word(k)}</i></span>
                  <code>{b.code.join("\n")}</code>
                </button>
                {i < 3 && <svg className="cda-down" style={{ top: i * (TALL + GAP) + TALL }} width="12" height={GAP} aria-hidden="true"><path d={`M6 0 V${GAP - 6}`} /><path className="tip" d={`M1 ${GAP - 8} L6 ${GAP - 1} L11 ${GAP - 8} Z`} /></svg>}
              </div>
            );
          })}
        </div>
        <p className="cda-why" aria-live="polite">
          {l ? l.now === null ? `Nothing is known about the blocks before ${blocks[l.i].name} yet. Start at block 1.`
            : l.was !== null && l.was !== l.now ? `Before ${blocks[l.i].name} it was "${word(l.was)}". Now it is "${word(l.now)}", because a way in has changed.`
              : `Before ${blocks[l.i].name}: ${word(l.now)}.${l.was === l.now ? " Same as before." : ""}`
            : st.passes ? `${st.passes} pass${st.passes === 1 ? "" : "es"}, ${st.visits} blocks worked out. ${still ? "Another pass would change nothing." : "Another pass would still change something."}`
              : "The label on a block says what is known just before it runs."}
        </p>
      </div>

      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "pass" })}>One pass, top to bottom</PgButton>
        <PgButton onClick={() => dispatch({ type: "settle" })}>Repeat until nothing changes</PgButton>
        <PgButton primary disabled={st.known[at] === null} onClick={() => dispatch({ type: "ask" })}>Ask the checker</PgButton>
      </div>

      {a && (
        <p className={"cda-why" + (a.says === "safe" && a.bad ? " bad" : "")} aria-live="polite">
          <b>{a.says === "safe" ? "The checker says: safe. " : "The checker says: warning. "}</b>
          {a.says === "safe" && a.bad ? `It is wrong. On the run ${a.bad.map((i) => i + 1).join(" → ")}, ${feared}. ${a.settled ? "The checker went round until nothing changed, so the merge does not fit the question." : "It stopped while blocks could still change."}`
            : a.bad ? `It is right. On the run ${a.bad.map((i) => i + 1).join(" → ")}, ${feared}.`
              : a.says === "safe" ? `It is right. We followed every run up to 10 blocks, and none does it.` : "No run does it. This is a false alarm."}
        </p>
      )}

      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "fix", fix: "recheck" })}>{st.fixes.recheck ? "✓ " : ""}Check again after the fee</PgButton>
        <PgButton onClick={() => dispatch({ type: "fix", fix: "mask" })}>{st.fixes.mask ? "✓ " : ""}Note only the last 4 digits</PgButton>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cda-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.answers.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your checker so far</span>
          <p className="pg-takeaway">
            You asked {st.answers.length} time{st.answers.length === 1 ? "" : "s"}, and {wrong === 0 ? "it never" : wrong === 1 ? "once it" : `${wrong} times it`} called something safe that was not.{" "}
            {st.goals.settled && "Your settled answer needed a second look at the charge. "}
            {st.goals.merge ? "For the check, keep what all ways in agree on. For the leak, gather from any of them." : "Go round until nothing changes, and choose the merge that errs on the safe side of your question."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "DFAV, a data-flow analysis visualizer by Shun Kashiwa", href: "https://sorensenucsc.github.io/CSE211-fa2021/projects/data-flow-analysis-visualizer" },
        { title: "the Soot Eclipse plugin's interactive flow graphs", href: "https://www.sable.mcgill.ca/soot/eclipse/ca.mcgill.sable.soot/doc/concepts/cfg_data_flow.html" },
      ]} />

      <style>{`
        .cda-set { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
        .cda-flow { position: relative; width: 100%; max-width: 460px; margin: 8px auto; }
        .cda-flow svg { position: absolute; overflow: visible; }
        .cda-flow path { fill: none; stroke: var(--ink-2); stroke-width: 1.5; }
        .cda-flow path.tip { fill: var(--ink-2); stroke: none; }
        .cda-left { left: 0; top: 0; }
        .cda-right { right: 0; top: 0; }
        .cda-down { left: calc(50% - 11px); }
        .cda-block { position: absolute; left: 34px; width: calc(100% - 78px); display: flex; flex-direction: column; gap: 2px; justify-content: center; text-align: left; padding: 4px 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; overflow: hidden; }
        .cda-block.now { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
        .cda-block.hot { border-color: var(--pain); }
        .cda-top { display: flex; justify-content: space-between; gap: 6px; align-items: baseline; font-size: .84rem; }
        .cda-top i { font-style: normal; font-family: var(--f-code); font-size: .64rem; padding: 1px 5px; border: 1px solid var(--line); color: var(--ink-2); white-space: nowrap; }
        .cda-top i.good { background: var(--good-bg); color: var(--good); border-color: var(--good); }
        .cda-top i.bad { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); }
        .cda-block code { font-size: .7rem; line-height: 1.3; white-space: pre; background: none; padding: 0; border: 0; }
        @media (max-width: 480px) { .cda-block { padding: 4px 6px; } .cda-block code { font-size: .62rem; } .cda-top { font-size: .78rem; } .cda-top i { font-size: .58rem; padding: 1px 3px; } }
        .cda-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .cda-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .cda-goals { list-style: none !important; padding-left: 0 !important; }
        .cda-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
