"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHANGES, CLIENTS, METHODS, init, result, step, type Change } from "./model";

const list = (names: string[]) => names.join(" and the ");

export default function ContractPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  const field = CHANGES.find((c) => c.id === s.change)!.field;
  const contracts = r.findings[2];
  return (
    <PgFrame title="Who notices, and when?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You remove customer_name. Each of the five client teams tests against its own mock of your server. How many of these teams see a red test?"
        options={[{ value: "0", label: "None" }, { value: "1", label: "One, the label printer" }, { value: "5", label: "All five" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.ran}
        answer="0"
        explain="The mock is a copy that the client team wrote. It still has the field, so the printer's test passes while the real printer fails."
      />
      <div className="pg-card act-set">
        <span className="label">Your change to the server</span>
        <PgChoice<Change> label="Change to the server" value={s.change} options={CHANGES.map((c) => ({ value: c.id, label: c.label }))} onChange={(value) => dispatch({ type: "change", value })} />
        <ul className="act-clients">
          {CLIENTS.map((c) => {
            const file = c.id !== "courier" || s.courierFile;
            return (
              <li key={c.id}>
                <b>{c.name}</b>
                <span>{c.uses.map((u) => <code key={u} className={u === field ? "hit" : ""}>{u}</code>)}</span>
                <small>{file ? "contract" : "no contract"}, {c.shared ? "in the shared environment" : "not in the shared environment"}</small>
              </li>
            );
          })}
        </ul>
        <label><input type="checkbox" checked={s.courierFile} onChange={() => dispatch({ type: "file" })} /> the courier app records a contract too</label>
        {!s.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Make the change</PgButton></div>}
      </div>
      {s.ran && (
        <>
          <div className="act-ways" aria-live="polite">
            {r.findings.map((f, i) => (
              <div key={f.method} className={"act-way" + (f.missed.length ? " bad" : f.found.length ? " good" : "")}>
                <h4>{METHODS[i].name}</h4>
                {f.found.length > 0 && <p><b>Finds the {list(f.found)}</b>, {METHODS[i].when}.</p>}
                {f.missed.length > 0 && <p><b>Misses the {list(f.missed)}.</b> A customer finds it after the deploy.</p>}
                {!r.broken.length && <p>{f.method === "contracts" ? <><b>Green, with a list.</b> No recorded client uses {field}.</> : <><b>Green.</b> It would be green too if somebody used it and was not tested here.</>}</p>}
              </div>
            ))}
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your change</span>
            <p>{r.broken.length ? `Broken: the ${list(r.broken)}. Contracts find ${contracts.found.length} of ${r.broken.length}, the shared environment ${r.findings[1].found.length}, and the mocks 0.` : `Nobody is broken. ${r.silent.length ? `The ${r.silent[0]} has no contract, so you still have to ask there.` : "All five clients have a contract, and none of them names this field."}`}</p>
            <p className="pg-takeaway">{s.change === "euros" ? "A number is still a number, so every contract is green. Contracts see the shape of an answer. A new meaning needs a new field name, or a test with values."
              : contracts.missed.length ? `The change is stopped, but the report does not name the ${list(contracts.missed)}. A client without a contract is silent, and silence looks like agreement.`
                : r.broken.length ? "The build stops the change and names each client that is hurt. Nobody had to remember who uses what."
                  : "This is the other half of the value. You can remove things, because you know who uses them."}</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "the Pact documentation", href: "https://docs.pact.io/" }, { title: "the OpenAPI specification", href: "https://spec.openapis.org/oas/latest.html" }]} />
      <p className="pg-note">A small simulation. The 4 minutes, the 14 hours and the 6 other changes are invented, to show the order of events.</p>
    </PgFrame>
  );
}

const CSS = `
.act-set { justify-items: start; }
.act-set label { display: inline-flex; align-items: center; gap: 6px; font-size: .92rem; }
.act-set input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; flex: none; }
.act-clients { list-style: none; margin: 0; padding: 0; width: 100%; display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
.act-clients li { border: 1px solid var(--line); background: var(--surface); padding: 7px 9px; display: grid; gap: 4px; align-content: start; font-size: .9rem; }
.act-clients span { display: flex; flex-wrap: wrap; gap: 4px; }
.act-clients code { font-size: .74rem; padding: 1px 4px; background: var(--surface-2); }
.act-clients code.hit { background: var(--pain-bg); outline: 1px solid var(--pain); }
.act-clients small { color: var(--ink-2); font-size: .78rem; }
.act-ways { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
.act-way { border: 1px solid var(--line); border-top: 3px solid var(--ink-2); background: var(--bg); padding: 10px 12px; }
.act-way.bad { border-top-color: var(--pain); }
.act-way.good { border-top-color: var(--good); }
.act-way h4 { margin: 0 0 6px; font-family: var(--f-display); font-variation-settings: "wdth" 75; font-size: 1.05rem; text-transform: uppercase; }
.act-way p { margin: 0 0 4px; font-size: .9rem; }
`;
