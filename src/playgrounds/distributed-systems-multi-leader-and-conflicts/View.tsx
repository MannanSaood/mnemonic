"use client";
import { useMemo, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FIELDS, REGIONS, SKEW, SPEND, canWrite, count, init, replay, step, type Cell, type Field, type Region, type Rule, type Status } from "./model";

const LABEL: Record<Field, string> = { credit: "Credit", flags: "Flags", address: "Address" };
const DO: Record<Field, string> = { credit: `Spend €${SPEND}`, flags: "Add a flag", address: "Change address" };
const RULES: Record<Field, { value: Rule; label: string }[]> = {
  credit: [{ value: "newest", label: "Newest wins" }, { value: "combine", label: "Add up both" }, { value: "both", label: "Keep both, ask" }],
  flags: [{ value: "newest", label: "Newest wins" }, { value: "combine", label: "Join the sets" }, { value: "both", label: "Keep both, ask" }],
  address: [{ value: "newest", label: "Newest wins" }, { value: "both", label: "Keep both, ask" }],
};
const STATUS: Record<Status, string> = { kept: "kept", lost: "LOST", local: "not shared yet", asks: "a person decides" };
const show = (f: Field, v: unknown) => (f === "credit" ? `€${v}` : f === "flags" ? ((v as string[]).length ? (v as string[]).join(", ") : "none") : String(v));
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
const at = (s: number) => `10:00:${String(Math.max(0, s)).padStart(2, "0")}`;

type Guess = "2" | "1" | "0";

export default function MultiLeaderPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const r = useMemo(() => replay(st), [st]);
  const met = r.meetings > 0;
  const lostNaive = count(r, "naive", "lost"), lostMine = count(r, "mine", "lost");
  const negative = (r.mine.EU.credit.value as number) < 0;
  const pending = FIELDS.filter((f) => r.mine.EU[f].rival);
  const bothSpent = r.linked && REGIONS.every((g) => r.writes.some((w) => w.region === g && w.field === "credit"));
  const goals = [
    { got: met && r.linked && lostNaive > 0 && lostMine === 0, text: "Lose a save on the left and none on the right." },
    { got: bothSpent && met && lostMine === 0 && st.rules.credit === "combine", text: "Spend credit in both regions while the link is down, and lose neither spend." },
    { got: r.questions > 0 && pending.length === 0 && lostMine === 0 && st.rules.credit !== "both" && st.rules.flags !== "both", text: "Settle two addresses by asking one question, and ask about nothing else." },
    { got: negative, text: "Make the credit fall below zero without losing a save." },
  ];

  const cell = (f: Field, region: Region) => {
    const c: Cell = r.mine[region][f];
    if (!c.rival) return show(f, c.value);
    return `${show(f, c.value)} or ${show(f, c.rival.value)}`;
  };

  return (
    <PgFrame title="Two regions, one account" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="The link between two regions is down. Europe fixes a customer's address. The US lets the same customer spend credit. Both screens say Saved. The link returns, and the newest record wins. How many saves survive?"
        options={[{ value: "2", label: "Both" }, { value: "1", label: "One" }, { value: "0", label: "Neither" }]}
        value={guess} onChange={setGuess} revealed={met} answer="1"
        explain={<>The newer record replaces the whole older one, including the field that only the other side had changed. No error appears anywhere, and the losing customer still has a screen that says Saved.</>}
      />

      <div className="pg-req">
        <span className="label">Work in both offices</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "story" })}>Play that story</PgButton>
          <PgButton onClick={() => dispatch({ type: "link" })}>{r.linked ? "Cut the link" : "Restore the link"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "skew" })}>{r.skewed ? "Fix the US clock" : `Make the US clock ${SKEW} s slow`}</PgButton>
          {st.events.length > 0 && <PgButton onClick={() => dispatch({ type: "clear" })}>New account, same rules</PgButton>}
        </div>
        <p className="dsml-small" aria-live="polite">The link is <b className={r.linked ? "dsml-good" : "dsml-pain"}>{r.linked ? "up" : "down"}</b>. {r.linked ? "Every save reaches the other region at once." : "Each region goes on saving to its own copy."}{r.skewed && ` The US clock is ${SKEW} s behind.`}</p>
        <div className="pg-sides">
          {REGIONS.map((g) => (
            <section key={g} className="pg-side" aria-label={g === "EU" ? "Europe" : "United States"}>
              <header><h4>{g === "EU" ? "Europe" : "United States"}</h4></header>
              <div className="pg-actions">
                {FIELDS.map((f) => <PgButton key={f} disabled={!canWrite(st, r, g, f)} onClick={() => dispatch({ type: "write", region: g, field: f })}>{DO[f]}</PgButton>)}
              </div>
            </section>
          ))}
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Your rule for each field when both sides changed it</span>
        {FIELDS.map((f) => (
          <div key={f} className="dsml-rule">
            <b>{LABEL[f]}</b>
            <PgChoice<Rule> label={`Rule for ${LABEL[f]}`} value={st.rules[f]} options={RULES[f]} onChange={(rule) => dispatch({ type: "rule", field: f, rule })} />
          </div>
        ))}
        <p className="dsml-small muted">Change a rule at any time. The same saves are run again under it.</p>
      </div>

      <div className="pg-sides">
        <section className="pg-side" aria-label="Newest record wins">
          <header><h4>Newest record wins</h4></header>
          <Table rows={FIELDS.map((f) => [LABEL[f], show(f, r.naive.EU.values[f]), show(f, r.naive.US.values[f])])} linked={r.linked} />
          <p className={"dsml-small" + (lostNaive ? " dsml-pain" : "")}>{n(lostNaive, "confirmed save")} lost</p>
        </section>
        <section className="pg-side" aria-label="Your rules">
          <header><h4>Your rules</h4></header>
          <Table rows={FIELDS.map((f) => [LABEL[f], cell(f, "EU"), cell(f, "US")])} linked={r.linked} />
          <p className={"dsml-small" + (lostMine ? " dsml-pain" : "")}>{n(lostMine, "confirmed save")} lost · {n(r.questions, "question")} for a person</p>
          {negative && <p className="dsml-small dsml-pain">Credit is below zero. Each region checked its own copy and was right. No merge can check the sum in time. Send all spending of one customer to one region.</p>}
          {pending.map((f) => (
            <div key={f} className="pg-actions">
              <span className="dsml-small">Which {LABEL[f].toLowerCase()}?</span>
              {[r.mine.EU[f], r.mine.EU[f].rival!].map((c) => <PgButton key={c.by} onClick={() => dispatch({ type: "pick", field: f, region: c.by })}>{show(f, c.value)}</PgButton>)}
            </div>
          ))}
        </section>
      </div>

      {r.writes.length > 0 && (
        <div className="pg-req">
          <span className="label">Saves that a customer saw confirmed</span>
          <div className="dsml-scroll">
            <table className="dsml-table">
              <thead><tr><th>Clock</th><th>Save</th><th>Newest record</th><th>Your rules</th></tr></thead>
              <tbody>{r.writes.map((w) => (
                <tr key={w.id}><td>{at(w.stamp)}</td><td>{w.region} · {w.text}</td>
                  <td className={"s-" + w.naive}>{STATUS[w.naive]}</td><td className={"s-" + w.mine}>{STATUS[w.mine]}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Try to: {goals.filter((g) => g.got).length} of {goals.length}</span>
        <ul className="dsml-list">{goals.map((g) => <li key={g.text} className={g.got ? "got" : ""}><span aria-hidden="true">{g.got ? "■" : "□"}</span> {g.text}</li>)}</ul>
      </div>

      {(met || lostNaive > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your saves came to</span>
          <p>You confirmed {n(r.writes.length, "save")}. Keeping the newest record lost {lostNaive}. Your rules lost {lostMine} and asked {n(r.questions, "question")}.{r.naive.EU.values.credit !== r.mine.EU.credit.value && r.linked && !r.mine.EU.credit.rival ? ` The two designs also disagree about the money: €${r.naive.EU.values.credit} against €${r.mine.EU.credit.value}.` : ""}</p>
          <p className="pg-takeaway">Two regions can both be right. Add up what can be added, join what can be joined, and ask a person about the rest. A clock only decides which customer you break your word to.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Kyle Kingsbury, The trouble with timestamps", href: "https://aphyr.com/posts/299-the-trouble-with-timestamps" },
        { title: "the conflict guide of the PouchDB docs", href: "https://pouchdb.com/guides/conflicts.html" },
      ]} />
      <style>{`
        .dsml-small { font-size: .88rem; margin: 0; }
        .dsml-pain { color: var(--pain); }
        .dsml-good { color: var(--good); }
        .dsml-rule { display: grid; gap: 4px; }
        .dsml-scroll { overflow-x: auto; }
        .dsml-table { width: 100%; border-collapse: collapse; font-size: .84rem; margin: 0; }
        .dsml-table th, .dsml-table td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: top; overflow-wrap: anywhere; }
        .dsml-table th { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-2); }
        .dsml-table .s-lost { color: var(--pain); font-weight: 600; }
        .dsml-table .s-kept { color: var(--good); }
        .dsml-list { list-style: none; padding-left: 0 !important; }
        .dsml-list li.got { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}

function Table({ rows, linked }: { rows: string[][]; linked: boolean }) {
  return (
    <table className="dsml-table">
      <thead><tr><th>Field</th>{linked ? <th>Both regions</th> : <><th>Europe</th><th>US</th></>}</tr></thead>
      <tbody>{rows.map(([f, eu, us]) => <tr key={f}><td>{f}</td><td>{eu}</td>{!linked && <td>{us}</td>}</tr>)}</tbody>
    </table>
  );
}
