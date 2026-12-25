"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FLAG, ROLLBACK, SHARES, USERS, both, init, on, perMinute, programs, step, type Method } from "./model";

type Guess = "five" | "hundred" | "lots";
const n = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

export default function DeployIsNotReleasePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const who = on(s.method, FLAG, s.share, s.request), count = who.filter(Boolean).length, over = s.live === "flagged off" || s.live === "rolled back";
  return (
    <PgFrame title="A new checkout for some" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="The new checkout is on every server, and its flag is at 5%. One in five orders through it fails. There are 100 orders a minute. You notice after 5 minutes and turn the flag off. How many orders have failed?"
        options={[{ value: "five", label: "About 5" }, { value: "hundred", label: "About 100" }, { value: "lots", label: "About 340" }]}
        value={guess} onChange={setGuess} revealed={over} answer="five"
        explain={<>5 orders a minute go through the new code, and 1 of them fails. For everybody it would be 100, and with a rollback of {ROLLBACK} minutes on top, 340.</>}
      />
      <div className="pg-card">
        <span className="label">Who gets the new checkout</span>
        <PgChoice label="Share of customers" value={String(s.share)} options={SHARES.map((v) => ({ value: String(v), label: `${v}%` }))} onChange={(v) => dispatch({ type: "share", value: Number(v) })} />
        <PgChoice<Method> label="How the flag decides" value={s.method} options={[{ value: "random", label: "Dice for each request" }, { value: "user", label: "Hash of customer" }, { value: "flag", label: "Hash of flag and customer" }]} onChange={(value) => dispatch({ type: "method", value })} />
        <div className="ddr-grid" role="img" aria-label={`${count} of 100 customers have the new checkout`}>{who.map((x, i) => <i key={USERS[i]} className={x ? "new" : ""} />)}</div>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "request" })}>Everybody loads the page again</PgButton></div>
        <p className="pg-note" aria-live="polite">{count} of 100 customers have it now. {s.request > 0 && (s.flipped ? <b>{s.flipped} customers got another version than a moment ago.</b> : "Nobody changed sides.")} {s.method !== "random" && <>In the first 5% of the new checkout and of the new search at the same time: {both(s.method, s.request)} customers.</>}</p>
      </div>
      <div className="pg-card">
        <span className="label">Something is wrong with it</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "watch" })}>Watch for 5 minutes</PgButton>
          <PgButton disabled={s.live !== "watched"} onClick={() => dispatch({ type: "off" })}>Turn the flag off</PgButton>
          <PgButton disabled={s.live !== "watched"} onClick={() => dispatch({ type: "rollback" })}>Roll back the deploy</PgButton>
        </div>
        <p className="pg-note" aria-live="polite">{s.live === "none" ? `At ${s.share}%, ${n(perMinute(s.share))} orders fail each minute.`
          : s.live === "watched" ? `${s.minutes} minutes, ${n(s.failed)} failed orders so far. What now?`
          : s.live === "flagged off" ? `Over after ${s.minutes} minutes with ${n(s.failed)} failed orders. No build, no deploy. The new code is still on the servers, and nobody reaches it.`
          : `Over after ${s.minutes} minutes with ${n(s.failed)} failed orders. The rollback took ${ROLLBACK} minutes, and every other change of this deploy went back too.`}</p>
      </div>
      <div className="pg-card">
        <span className="label">Flags in the code: {s.flags.length}</span>
        <div className="ddr-flags">{s.flags.map((f) => <span key={f}><code>{f}</code><button aria-label={`Remove ${f}`} onClick={() => dispatch({ type: "removeFlag", name: f })}>remove</button></span>)}</div>
        <div className="pg-actions"><PgButton disabled={s.flags.length + s.removed >= 10} onClick={() => dispatch({ type: "addFlag" })}>Next feature, next flag</PgButton></div>
        <p className="pg-note" aria-live="polite">Each flag is on or off, so your servers could be running <b>{programs(s.flags.length)}</b> different {programs(s.flags.length) === 1 ? "program" : "programs"}. {s.flags.length > 4 ? "Nobody has tested most of them." : ""}</p>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your release</span>
        {s.best !== null && s.worst !== null && s.best !== s.worst ? <p>The same fault cost <b>{n(s.worst)}</b> orders in your worst try and <b>{n(s.best)}</b> in your best.</p> : over ? <p><b>{n(s.failed)}</b> orders failed at {s.share}%. Try 100% and a rollback for comparison.</p> : null}
        <p className="pg-takeaway">{s.flags.length > 4 ? "A flag that has done its work is a debt. Remove the old path and the flag together, and halve the number of programs."
          : over ? "The deploy brought the code. The flag decided how many people met it, and how long."
          : s.seen.flip ? "Dice show a customer the new page, then the old one, then the new one. A hash gives the same answer every time, without storing it."
          : "Deploy when the code is ready. Release when the business is."}</p>
      </div>
      <PgSources links={[
        { title: "Feature Toggles by Pete Hodgson", href: "https://martinfowler.com/articles/feature-toggles.html" },
        { title: "OpenFeature", href: "https://openfeature.dev/docs/reference/intro" },
      ]} />
      <style>{`
        .ddr-grid { display: grid; grid-template-columns: repeat(25, minmax(0, 1fr)); gap: 3px; width: 100%; }
        .ddr-grid i { height: 16px; border: 1px solid var(--line); background: var(--surface); }
        .ddr-grid i.new { background: var(--accent); border-color: var(--accent); }
        .ddr-flags { display: flex; flex-wrap: wrap; gap: 6px; }
        .ddr-flags span { display: inline-flex; gap: 6px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 2px 6px; }
        .ddr-flags code { background: none; font-size: .78rem; }
        .ddr-flags button { border: 0; background: none; color: var(--accent); text-decoration: underline; font-size: .78rem; padding: 0; }
      `}</style>
    </PgFrame>
  );
}
