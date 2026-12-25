"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BUILT, KERNELS, KERNEL_IDS, TGID, init, layout, load, revealed, right, step, type Extra, type Guess, type KernelId, type Mode } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "error", label: "It gets an error" },
  { value: "crash", label: "The kernel crashes" },
  { value: "wrong", label: "It gets a wrong number" },
];

export default function CoRePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const o = load(st.kernel, st.mode, st.extra), fields = layout(st.kernel);
  const n = right(st.mode, st.extra);
  return (
    <PgFrame title="Where is tgid?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">A program reads the process number <code>tgid</code> from the kernel&apos;s memory. It was built on kernel A, where that field is at offset <b>{BUILT}</b>. The right answer is <b>{TGID}</b> on all kernels.</p>

      <PgPredict<Guess>
        question="The same compiled program runs on kernel B, where one more field comes before tgid. What does it get?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="wrong"
        explain="Memory is only bytes. The program reads four of them at its offset, and they belong to another field."
      />

      <div className="pg-card">
        <span className="label">1 · The program</span>
        <PgChoice<Mode> label="How the program finds the field" value={st.mode} onChange={(x) => dispatch({ type: "mode", value: x })}
          options={[{ value: "fixed", label: `Fixed offset ${BUILT}` }, { value: "core", label: "CO-RE: by name" }]} />
        {st.mode === "core" && (
          <PgChoice<Extra> label="Also read the state" value={st.extra} onChange={(x) => dispatch({ type: "extra", value: x })}
            options={[{ value: "none", label: "Only tgid" }, { value: "state", label: "tgid and state" }, { value: "checked", label: "state, if it exists" }]} />
        )}
      </div>

      <div className="pg-card">
        <span className="label">2 · The kernel that it runs on</span>
        <PgChoice<KernelId> label="Kernel" value={st.kernel} onChange={(x) => dispatch({ type: "kernel", value: x })}
          options={KERNEL_IDS.map((k) => ({ value: k, label: KERNELS[k].name }))} />
        <p className="pcr-note">{KERNELS[st.kernel].name}: {KERNELS[st.kernel].note}</p>
        <ol className="pcr-mem" aria-label="Fields in memory order">
          {fields.map((f) => {
            const hit = o.at !== null && o.at >= f.at && o.at < f.at + f.size;
            return (
              <li key={f.name} className={(hit ? (f.name === "tgid" ? "good" : "bad") : "") + (f.name === "tgid" ? " want" : "")}>
                <span className="pcr-at">{f.at}</span>
                <b>{f.name}</b>
                <span className="pcr-val">{typeof f.value === "string" ? `"${f.value}"` : f.value}</span>
                <span className="pcr-ptr">{hit ? "← the program reads here" : ""}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What the agent reports</span>
        <p>{o.tgid === null ? <b className="pcr-no">Load failed. </b> : <>Process <b className={o.ok ? "pcr-yes" : "pcr-no"}>{o.tgid}</b>. </>}{o.why}</p>
        <p>This program is right on {n} of 3 kernels.{st.mode === "core" && st.extra === "state" ? " On the third it refuses to start, and you know at once." : ""}</p>
        <p className="pg-takeaway">With numbers in it, a program fits one kernel and is silently wrong on others. With names in it, the loader finds the place or says that there is none.</p>
      </div>

      <PgSources links={[
        { title: "Andrii Nakryiko, BPF CO-RE reference guide", href: "https://nakryiko.com/posts/bpf-core-reference-guide/" },
        { title: "Linux kernel, BPF Type Format", href: "https://docs.kernel.org/bpf/btf.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pcr-note { margin: 0; font-size: .85rem; color: var(--ink-2); }
.pcr-mem { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.pcr-mem li { display: grid; grid-template-columns: 2.4em 5em 5em minmax(0, 1fr); gap: 8px; align-items: baseline; border: 1px solid var(--line); padding: 3px 8px; font-family: var(--f-code); font-size: .82rem; background: var(--surface); }
.pcr-mem li.want { border-left: 4px solid var(--accent); }
.pcr-mem li.good { background: var(--good-bg); border-color: var(--good); }
.pcr-mem li.bad { background: var(--pain-bg); border-color: var(--pain); }
.pcr-at { color: var(--ink-2); }
.pcr-ptr { font-family: var(--f-text, inherit); font-size: .8rem; }
.pcr-yes { color: var(--good); }
.pcr-no { color: var(--pain); }
@media (max-width: 480px) { .pcr-mem li { grid-template-columns: 2em 4.6em minmax(0, 1fr); } .pcr-ptr:not(:empty) { grid-column: 1 / -1; } .pcr-ptr:empty { display: none; } }
`;
