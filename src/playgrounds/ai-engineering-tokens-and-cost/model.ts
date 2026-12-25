// After this, the reader can answer: why does the same ticket cost different amounts in different
// languages and formats, and which numbers do I need to estimate a bill?
// A real byte-pair tokenizer, trained in the browser on a page of English support text. Real
// tokenizers are trained on far more text, so their counts are lower and the gaps are smaller.

const TRAINING = `
Hello, my payment failed twice but the money left my account. Please check the order and refund the charge.
Thank you for the payment. We checked your account and the refund is on its way. The refund takes five days.
I ordered two items and only one of them arrived. Please send the other one or refund the charge to my card.
The invoice shows the wrong address. Please change the address on the invoice and send it to me again.
We have refunded the second charge. You will see the money in your account in three to five days.
My card was charged twice for the same order. I want one of the charges refunded to my card.
Please check the status of my order. The order was shipped, but the package has not arrived at my address.
Your order has shipped. You can check the status of the package in your account at any time.
I cannot log in to my account. The password reset email has not arrived. Please send the email again.
We have sent the password reset email again. Please check your inbox and the spam folder as well.
I want to cancel my plan at the end of the month. Please confirm that my card will not be charged again.
Your plan is cancelled and your card will not be charged again. You can use the account until the end of the month.
The payment was declined by the bank. Please check the card number and try the payment again, or use another card.
The payment failed because the card has expired. Please add another card to your account and try again.
I have two accounts with the same email. Can you move the orders from one account to the other account?
We have moved the orders to your other account. Please check that all of the orders are there.
When will the money be back on my card? The support team said two days and it has been a week.
The refund left our account on Monday. The bank needs a few days before the money is on your card.
`;
const MERGES = 320;
const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: true });
/** Words with their leading space, runs of up to three digits, runs of symbols. Merges never cross these. */
const SPLIT = / ?\p{L}[\p{L}\p{M}]*| ?\p{N}{1,3}| ?[^\s\p{L}\p{N}]+|\s+/gu;
const key = (a: number, b: number) => a * 4096 + b;

function train() {
  const rank = new Map<number, number>(); // pair -> token id
  const bytes: number[][] = Array.from({ length: 256 }, (_, i) => [i]);
  const words = new Map<string, { ids: number[]; n: number }>();
  for (const w of TRAINING.match(SPLIT)!) { const e = words.get(w); if (e) e.n++; else words.set(w, { ids: [...enc.encode(w)], n: 1 }); }
  for (let m = 0; m < MERGES; m++) {
    const count = new Map<number, number>();
    for (const { ids, n } of words.values()) for (let i = 1; i < ids.length; i++) count.set(key(ids[i - 1], ids[i]), (count.get(key(ids[i - 1], ids[i])) ?? 0) + n);
    let best = -1, top = 1;
    for (const [k, c] of count) if (c > top) { top = c; best = k; }
    if (best < 0) break;
    const id = bytes.length, a = Math.floor(best / 4096), b = best % 4096;
    rank.set(best, id); bytes.push([...bytes[a], ...bytes[b]]);
    for (const w of words.values()) w.ids = merge(w.ids, best, id);
  }
  return { rank, bytes };
}
function merge(ids: number[], pair: number, id: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < ids.length; i++) if (i + 1 < ids.length && key(ids[i], ids[i + 1]) === pair) { out.push(id); i++; } else out.push(ids[i]);
  return out;
}
let trained: ReturnType<typeof train> | null = null;
const vocab = () => (trained ??= train());

export interface Tok { id: number; text: string; bytes: number }
/** Token ids turned back into readable pieces. A piece that is only part of a character shows its bytes. */
export function tokenize(text: string): Tok[] {
  const { rank, bytes } = vocab(), out: Tok[] = [];
  for (const w of text.match(SPLIT) ?? []) {
    let ids = [...enc.encode(w)];
    for (;;) {
      let best = Infinity, pair = -1;
      for (let i = 1; i < ids.length; i++) { const r = rank.get(key(ids[i - 1], ids[i])); if (r !== undefined && r < best) { best = r; pair = key(ids[i - 1], ids[i]); } }
      if (pair < 0) break;
      ids = merge(ids, pair, best);
    }
    for (const id of ids) {
      let t: string;
      try { t = dec.decode(new Uint8Array(bytes[id])); } catch { t = bytes[id].map((b) => b.toString(16).toUpperCase()).join(" "); }
      out.push({ id, text: t, bytes: bytes[id].length });
    }
  }
  return out;
}
export const count = (text: string) => tokenize(text).length;

const EN = "My payment failed twice, but the money left my account. Please check order 4417 and refund one of the two charges.";
export const SAMPLES = {
  en: { label: "English", text: EN },
  de: { label: "German", text: "Meine Zahlung ist zweimal fehlgeschlagen, aber das Geld wurde von meinem Konto abgebucht. Bitte prüfen Sie die Bestellung 4417 und erstatten Sie eine der beiden Abbuchungen." },
  hi: { label: "Hindi", text: "मेरा भुगतान दो बार विफल हुआ, लेकिन पैसे मेरे खाते से कट गए। कृपया ऑर्डर 4417 की जाँच करें और दोनों में से एक राशि वापस करें।" },
  json: { label: "English in JSON", text: `{"ticket_id":"9f1c2e7a-44b0-4d1e-8a35-0c6b7d92e1f4","order":4417,"created_at":"2026-03-14T09:26:53Z","text":"${EN}"}` },
} as const;
export type Sample = keyof typeof SAMPLES;

export interface State { text: string; sample: Sample | null; tickets: number; rules: number; answer: number; inPrice: number; outPrice: number; shown: boolean; prediction: string | null; seen: string[] }
export type Num = "tickets" | "rules" | "answer" | "inPrice" | "outPrice";
export type Action =
  | { type: "predict"; value: string }
  | { type: "show" }
  | { type: "sample"; sample: Sample }
  | { type: "text"; text: string }
  | { type: "set"; name: Num; value: number }
  | { type: "reset" };

export function bill(s: Pick<State, "tickets" | "rules" | "answer" | "inPrice" | "outPrice">, ticketTokens: number) {
  const input = ((s.rules + ticketTokens) * s.tickets * s.inPrice) / 1e6;
  const output = (s.answer * s.tickets * s.outPrice) / 1e6;
  return { input, output, total: input + output };
}
/** The estimate most people start with: four characters to a token, no answer, no rules. */
export const guess = (s: State) => ((s.text.length / 4) * s.tickets * s.inPrice) / 1e6;

export const init = (): State => ({ text: EN, sample: "en", tickets: 100_000, rules: 150, answer: 120, inPrice: 1, outPrice: 5, shown: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.shown ? s : { ...s, prediction: a.value };
    case "show": return { ...s, shown: true, sample: "hi", text: SAMPLES.hi.text };
    case "sample": return see({ ...s, sample: a.sample, text: SAMPLES[a.sample].text }, a.sample);
    case "text": return see({ ...s, sample: null, text: a.text.slice(0, 600) }, "own");
    case "set": { const v = Number.isFinite(a.value) ? Math.max(0, Math.min(a.value, 1e9)) : 0; return see({ ...s, [a.name]: v }, a.name); }
    case "reset": return init();
  }
}
const see = (s: State, what: string): State => ({ ...s, seen: s.seen.includes(what) ? s.seen : [...s.seen, what] });
