"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { IDS, TYPES, assertions, compiled, dictionaries, fit, init, perType, step, written, wrongResult, type Job, type State, type Way } from "./model";

type Guess = "1" | "2" | "4";
const SIG: Record<Job, Record<Way, string>> = {
  return: {
    copy: "func (c *SessionCache) Get(key string) (*Session, bool)",
    iface: "func (c *Cache) Get(key string) (any, bool)",
    param: "func (c *Cache[V]) Get(key string) (V, bool)",
  },
  call: {
    copy: "func AuditSession(s *Session) { log.Println(s.String()) }",
    iface: "func Audit(v fmt.Stringer) { log.Println(v.String()) }",
    param: "func Audit[T fmt.Stringer](v T) { log.Println(v.String()) }",
  },
};
const CALL: Record<Job, Record<Way, string>> = {
  return: {
    copy: "s, ok := sessions.Get(token)\nuser := s.UserID",
    iface: "v, ok := sessions.Get(token)\nuser := v.(*Session).UserID",
    param: "s, ok := sessions.Get(token)\nuser := s.UserID",
  },
  call: { copy: "AuditSession(s)", iface: "Audit(s)", param: "Audit(s)" },
};
const n = (x: number, one: string, many = one + "s") => `${x} ${x === 1 ? one : many}`;

function verdict(s: State): string {
  if (s.way === "copy") return s.types.length > 1 ? `Every fix has to be made ${s.types.length} times.` : "One type needs one version. Leave it like this until a second type comes.";
  if (s.way === "iface") return s.job === "return" ? "The caller gets an any and has to say what is in it. The compiler cannot check that." : "Nothing goes back to the caller, so nothing is lost. An interface is enough.";
  return s.job === "return" ? "One version to maintain, and every caller gets its own type back." : "It works and buys nothing. The value is not handed back, and the method call goes through a dictionary.";
}

export default function GenericsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const fns = compiled(st), wrong = wrongResult(st), good = fit(st) === "good";
  const goals: [string, boolean][] = [
    ["Let three types share one compiled function", st.found.share],
    ["Find two types without a pointer that share one", st.found.pair],
    ["Get a mistake past the compiler", st.found.panic],
    ["Find the job for which an interface is enough", st.found.enough],
  ];
  return (
    <PgFrame title="One code, many types" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="A program uses Cache[*Session], Cache[*Template], Cache[*Plan] and Cache[Cents]. How many versions of the Get method does the Go compiler build?"
        options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "4", label: "4" }]}
        value={guess} onChange={setGuess} revealed={st.way === "param" && st.types.length >= 3} answer="2"
        explain={<>One for all pointers and one for int64, which is what Cents is made of. The garbage collector sees every pointer the same way, so one version serves them.</>}
      />

      <div className="pg-card">
        <span className="label">What does the code do with the value?</span>
        <PgChoice<Job> label="Job" value={st.job} onChange={(job) => dispatch({ type: "job", job })} options={[{ value: "return", label: "keeps it and hands it back" }, { value: "call", label: "only calls String()" }]} />
        <span className="label">How is it written?</span>
        <PgChoice<Way> label="Way" value={st.way} onChange={(way) => dispatch({ type: "way", way })} options={[{ value: "copy", label: "one copy per type" }, { value: "iface", label: "interface" }, { value: "param", label: "type parameter" }]} />
        <pre className="gige-code">{SIG[st.job][st.way]}</pre>
        <span className="label">The caller writes</span>
        <pre className="gige-code">{CALL[st.job][st.way]}</pre>
        {st.job === "return" && (
          <>
            <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "wrong" })}>Store a *Template under a session's key</PgButton></div>
            {wrong && (
              <p className={"gige-note" + (wrong === "panic" ? " bad" : " ok")} aria-live="polite">
                {wrong === "panic" ? <>It compiles. The next request panics: <code>interface conversion: interface {"{}"} is *main.Template, not *main.Session</code></> : <>It does not compile: <code>cannot use t (variable of type *Template) as *Session value</code></>}
              </p>
            )}
          </>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Which types use it?</span>
        <div className="pg-actions">
          {IDS.map((i) => <button key={i} className="gige-type" aria-pressed={st.types.includes(i)} onClick={() => dispatch({ type: "use", id: i })}><b>{TYPES[i].name}</b><span>{TYPES[i].def}</span></button>)}
        </div>
        <span className="label">The compiler builds {n(fns.length, "function")}</span>
        <ul className="gige-fns">
          {fns.map((f) => <li key={f.name}><code>{f.name}</code><span>{f.for.map((i) => <i key={i}>{TYPES[i].name}{st.way === "param" ? " + dictionary" : ""}</i>)}</span></li>)}
        </ul>
        <dl className="pg-stats gige-stats">
          <div className={written(st) > 1 ? "bad" : ""}><dt>you maintain</dt><dd>{n(written(st), "version")}</dd></div>
          <div className={assertions(st) ? "bad" : ""}><dt>callers assert</dt><dd>{n(assertions(st), "type")}</dd></div>
          <div><dt>functions built</dt><dd>{fns.length}</dd></div>
          <div><dt>dictionaries</dt><dd>{dictionaries(st)}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your run, in your numbers</span>
        <p>
          {n(st.types.length, "type")}, {n(written(st), "version")} to maintain, {n(fns.length, "function")} in the program.
          {st.way === "param" && <> A compiler that builds one per type, as Rust's does, would make {perType(st)}.</>}{" "}
          <b className={good ? "gige-ok" : "gige-bad"}>{verdict(st)}</b>
        </p>
        <p className="pg-takeaway">Use a type parameter when the caller should get its own type back. Use an interface when you only call methods.</p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="gige-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "the Go blog on when to use generics", href: "https://go.dev/blog/when-generics" },
        { title: "the GC shape stenciling design", href: "https://go.googlesource.com/proposal/+/refs/heads/master/design/generics-implementation-gcshape.md" },
      ]} />
      <style>{`
        .gige-code { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); font-size: .7rem; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
        .gige-note { margin: 0; font-size: .92rem; border-left: 3px solid var(--good); padding-left: 8px; overflow-wrap: anywhere; }
        .gige-note.bad { border-left-color: var(--pain); color: var(--pain); }
        .gige-type { border: 1px dashed var(--line); background: var(--surface); padding: 4px 8px; display: grid; text-align: left; font-family: var(--f-code); font-size: .72rem; color: var(--ink); }
        .gige-type span { font-size: .6rem; color: var(--ink-2); }
        .gige-type[aria-pressed="true"] { border: 1px solid var(--accent); background: var(--hl); }
        .gige-fns { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .gige-fns li { border-left: 3px solid var(--accent); padding-left: 8px; display: grid; gap: 3px; min-width: 0; }
        .gige-fns code { font-size: .7rem; overflow-wrap: anywhere; }
        .gige-fns span { display: flex; flex-wrap: wrap; gap: 4px; }
        .gige-fns i { font-style: normal; font-family: var(--f-code); font-size: .64rem; border: 1px solid var(--line); background: var(--surface); padding: 1px 5px; }
        .gige-stats { grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); }
        .gige-ok { color: var(--good); }
        .gige-bad { color: var(--pain); }
        .gige-goals { list-style: none; padding-left: 0 !important; }
        .gige-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
