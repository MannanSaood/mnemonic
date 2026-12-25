"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { clock, goals, init, results, step, type Attack, type Message, type Question, type State, type Try, type Who } from "./model";

const NAME: Record<Who, string> = { till: "till-7", you: "you", hub: "hub" };
const COL: Record<Who, number> = { till: 1, you: 2, hub: 3 };
const ATTACK: Record<Attack, { label: string; about: string }> = {
  replay: { label: "Send the copy", about: "Play back the proof you copied." },
  reflect: { label: "Ask the hub itself", about: "The hub also proves itself to terminals, with the same key. Give it its own question on a second line." },
  relay: { label: "Ask the terminal", about: "The terminal also logs in to a status page that you run. Give it the hub's question." },
};

function Lanes({ messages }: { messages: Message[] }) {
  return (
    <div className="sap-lanes" aria-live="polite">
      {(["till", "you", "hub"] as Who[]).map((w) => <span key={w} className="label" style={{ gridColumn: COL[w] }}>{NAME[w]}</span>)}
      {messages.map((m, i) => {
        const a = Math.min(COL[m.from], COL[m.to]), b = Math.max(COL[m.from], COL[m.to]);
        const right = COL[m.to] > COL[m.from];
        const tone = m.text === "Refused" ? " no" : m.text.startsWith("Welcome, till-7") && m.to === "you" ? " in" : "";
        return (
          <p key={i} className={(right ? "right" : "left") + tone} style={{ gridColumn: `${a} / ${b + 1}` }}>
            <span className="sap-who">{NAME[m.from]} to {NAME[m.to]}: </span>{m.text}
          </p>
        );
      })}
    </div>
  );
}

function why(t: Try): string {
  const { question, named } = t.design;
  if (t.attack === "replay") {
    if (!t.accepted) return question === "minute" ? "The minute has changed, and the copy was made for the old one." : "The hub asked a new question. The copy answers the old one.";
    return question === "minute" ? "The minute is still the same, so the right proof is still the same." : "The right proof is the same every time, so a copy is as good as the key.";
  }
  const asked = t.attack === "reflect" ? "the hub" : "the terminal";
  return t.accepted ? `You could not make the answer, so you had ${asked} make it. Nothing in it says who it was for.` : `${t.attack === "reflect" ? "The hub" : "The terminal"} answered, and its proof is meant for ${t.attack === "reflect" ? "till-7" : "your status page"}. The hub expects one that is meant for the hub.`;
}

function Result({ s }: { s: State }) {
  const won = s.log.filter((t) => t.accepted), kinds = new Set(won.map((t) => t.attack)).size;
  const now = Object.values(results(s)).filter(Boolean) as Try[];
  return (
    <p className="pg-takeaway">
      {won.length > 0 && <>You logged in as till-7 {won.length === 1 ? "once" : `${won.length} times`}, in {kinds === 1 ? "one way" : `${kinds} different ways`}, and never had the key. </>}
      {now.length === 3 && now.every((t) => !t.accepted) && <>The present design refused all three. </>}
      A proof is only worth something if it answers a question that was asked just now and says who it is for.
    </p>
  );
}

type G = "nothing" | "key" | "in";

export default function AuthProtocolPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const g = goals(s), r = results(s), last = s.log[s.log.length - 1];
  const showing = last && last.messages === s.shown;

  return (
    <PgFrame title="Log in without the key" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<G>
        question="A card terminal and a hub share a key. To log in, the terminal sends a proof computed from the key and its own name. The key is never sent. You copied one login off the network. What can you do with it?"
        options={[
          { value: "nothing", label: "Nothing, I have no key" },
          { value: "key", label: "Work out the key" },
          { value: "in", label: "Log in as the terminal" },
        ]}
        value={guess} onChange={setGuess} answer="in" revealed={s.log.some((t) => t.attack === "replay" && t.design.question === "none")}
        explain="The key stayed secret and it did not matter. The hub accepts the proof, the proof never changes, and you have it."
      />

      <div className="sap-controls">
        <div><span className="label">Each proof answers</span>
          <PgChoice<Question> label="What each proof answers" value={s.design.question} onChange={(value) => dispatch({ type: "question", value })}
            options={[{ value: "none", label: "No question" }, { value: "minute", label: "The time, to the minute" }, { value: "random", label: "A new random question" }]} />
        </div>
        <div><span className="label">Each proof says who it is for</span>
          <PgChoice<string> label="Whether each proof says who it is for" value={s.design.named ? "yes" : "no"} onChange={(v) => dispatch({ type: "named", value: v === "yes" })}
            options={[{ value: "no", label: "No" }, { value: "yes", label: "Yes" }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">You are on the wire. It is {clock(s.minute)}</span>
        <div className="pg-actions">
          <PgButton primary={!s.copy} onClick={() => dispatch({ type: "watch" })}>Watch a real login and copy it</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait" })}>Wait a minute</PgButton>
        </div>
        <p className="sap-small">{s.copy ? <>You hold proof <code>{s.copy.proof}</code>, copied at {clock(s.copy.minute)}.</> : "You hold no copy."}</p>
        <ul className="sap-attacks">
          {(Object.keys(ATTACK) as Attack[]).map((k) => (
            <li key={k}>
              <PgButton primary={k === "replay" && s.copy !== null} disabled={k === "replay" && !s.copy} title={k === "replay" && !s.copy ? "Copy a login first" : undefined} onClick={() => dispatch({ type: "attack", value: k })}>{ATTACK[k].label}</PgButton>
              <span>{ATTACK[k].about}</span>
              <b className={r[k] ? (r[k]!.accepted ? "bad" : "good") : ""}>{r[k] ? (r[k]!.accepted ? "got in" : "refused") : "not tried"}</b>
            </li>
          ))}
        </ul>
        {s.shown.length > 0 && <Lanes messages={s.shown} />}
        {showing && <p className={"sap-out" + (last.accepted ? " bad" : "")} aria-live="polite"><b>{last.accepted ? "The hub thinks you are till-7. " : "Refused. "}</b>{why(last)}</p>}
      </div>

      {s.log.length > 0 && <div className="pg-result"><span className="label">What you did without the key</span><Result s={s} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="sap-goals">
          <li className={g.replay ? "done" : ""}>{g.replay ? "✓" : "○"} Log in with a copied proof.</li>
          <li className={g.minute ? "done" : ""}>{g.minute ? "✓" : "○"} Use the time as the question. Get in once, then find out when the copy stops working.</li>
          <li className={g.fresh ? "done" : ""}>{g.fresh ? "✓" : "○"} Get in although the hub asks a new random question.</li>
          <li className={g.safe ? "done" : ""}>{g.safe ? "✓" : "○"} Find the design that refuses all three.</li>
        </ul>
      </div>

      <p className="muted sap-small">The terminal, the hub and the keyed function are made up and run on this page only. A real proof is an HMAC or a signature, and a real question is at least 16 random bytes.</p>

      <PgSources links={[
        { title: "A Tour of WebAuthn", href: "https://www.imperialviolet.org/tourofwebauthn/tourofwebauthn.html" },
        { title: "Reflection attack", href: "https://en.wikipedia.org/wiki/Reflection_attack" },
      ]} />

      <style>{`
        .sap-controls { display: flex; flex-wrap: wrap; gap: 10px 24px; }
        .sap-controls > * { display: grid; gap: 4px; align-content: start; justify-items: start; }
        .sap-small { font-size: .8rem; margin: 6px 0; }
        .sap-attacks { list-style: none; padding: 0 !important; margin: 0 0 10px; display: grid; gap: 6px; }
        .sap-attacks li { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; margin: 0; border-top: 1px solid var(--line); padding-top: 6px; }
        .sap-attacks span { font-size: .8rem; flex: 1 1 200px; }
        .sap-attacks b { font-size: .8rem; color: var(--ink-2); }
        .sap-attacks b.bad { color: var(--pain); }
        .sap-attacks b.good { color: var(--good); }
        .sap-lanes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px 8px; border: 1px solid var(--line); background: var(--surface); padding: 8px; }
        .sap-lanes > .label { text-align: center; grid-row: 1; }
        .sap-lanes p { margin: 0; font-size: .8rem; padding: 4px 8px; border-bottom: 2px solid var(--ink-2); overflow-wrap: anywhere; }
        .sap-lanes p.right { border-right: 6px solid var(--ink-2); }
        .sap-lanes p.left { border-left: 6px solid var(--ink-2); }
        .sap-lanes p.in { border-color: var(--pain); background: var(--pain-bg); font-weight: 600; }
        .sap-lanes p.no { border-color: var(--good); font-weight: 600; }
        .sap-who { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); display: block; }
        .sap-out { border-left: 3px solid var(--good); background: var(--surface); padding: 6px 10px; margin: 8px 0 0; font-size: .95rem; }
        .sap-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .sap-goals { list-style: none; padding-left: 0 !important; }
        .sap-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
