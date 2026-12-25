// After this, the reader can answer: how does the place of a cut decide whether a passage can be
// found, and whether it still says enough to answer the question?
// Real text processing: the document is really cut, and each passage is scored by the words it
// shares with the question, with rare words counting more. No model is called.

export interface Section { heading: string; text: string }
export const DOC: { title: string; sections: Section[] } = {
  title: "Returns policy",
  sections: [
    { heading: "Clothing and shoes", text: "You can send items back within 60 days. They must be unworn and have the label. We refund the full price to your card. If the sole of a shoe shows marks, we refund half." },
    { heading: "Electronics", text: "You can send items back within 14 days. If the seal is broken, we refund 80 percent of the price. Batteries that leak go to a recycling centre and must not be sent by post." },
    { heading: "Gift cards", text: "These cannot be sent back. If a card does not work, write to us with the number on the back. We replace it within 5 days." },
    { heading: "Who pays for the parcel", text: "You pay for the parcel. We pay if the item is broken or wrong. Large items are collected at your door within 14 days, and the driver needs a signature." },
  ],
};
export type Cut = "size" | "heading";
export const SIZES = [120, 200, 320, 800] as const;
export interface Setup { cut: Cut; size: number; path: boolean }
export interface Chunk { id: number; text: string; /** heading path put in front, if any */ path: string; from: number; to: number }

/** The document as one string, with the place where each section starts. */
export const FLAT = DOC.sections.map((s) => `${s.heading}\n${s.text}`).join("\n");
const STARTS = DOC.sections.reduce<number[]>((a, s, i) => [...a, i ? a[i - 1] + DOC.sections[i - 1].heading.length + DOC.sections[i - 1].text.length + 2 : 0], []);
const headingAt = (pos: number) => { let k = 0; STARTS.forEach((s, i) => { if (s <= pos) k = i; }); return DOC.sections[k].heading; };

export function chunks(s: Setup): Chunk[] {
  const spans: [number, number][] = [];
  if (s.cut === "size") for (let i = 0; i < FLAT.length; i += s.size) spans.push([i, Math.min(FLAT.length, i + s.size)]);
  else STARTS.forEach((from, i) => {
    const end = STARTS[i + 1] ?? FLAT.length;
    let at = from + DOC.sections[i].heading.length + 1; // the heading goes into the path, not into the text
    let begin = at;
    for (const sentence of DOC.sections[i].text.split(/(?<=\.) /)) {
      if (at + sentence.length - begin > s.size && at > begin) { spans.push([begin, at]); begin = at; }
      at += sentence.length + 1;
    }
    spans.push([begin, end]);
  });
  return spans.map(([from, to], i) => ({ id: i + 1, from, to, text: FLAT.slice(from, to).trim(), path: s.path ? `${DOC.title} > ${headingAt(from)}` : "" }));
}

const STOP = new Set("a an and are be by can do does for from get have how i if in is it many must my not of on or our the they this to us we what when who will with you your".split(" "));
const stem = (w: string) => w.replace(/(ies|es|s)$/, "");
export const words = (t: string) => (t.toLowerCase().match(/[a-z]+|\d+/g) ?? []).filter((w) => !STOP.has(w)).map(stem);

export interface Ranked { chunk: Chunk; score: number }
export function rank(cs: Chunk[], question: string): Ranked[] {
  const bags = cs.map((c) => words(`${c.path} ${c.text}`)), avg = bags.reduce((n, b) => n + b.length, 0) / bags.length;
  const q = [...new Set(words(question))];
  return cs.map((chunk, i) => ({
    chunk,
    score: q.reduce((sum, w) => { // BM25, the usual formula for word search
      const df = bags.filter((b) => b.includes(w)).length, tf = bags[i].filter((x) => x === w).length;
      return sum + (df ? Math.log(1 + (cs.length - df + 0.5) / (df + 0.5)) * ((tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * bags[i].length) / avg))) : 0);
    }, 0),
  })).sort((a, b) => b.score - a.score || a.chunk.id - b.chunk.id);
}

export interface Question { id: string; text: string; heading: string; fact: string }
export const QUESTIONS: Question[] = [
  { id: "days", text: "How many days do I have to send electronics back?", heading: "Electronics", fact: "within 14 days" },
  { id: "seal", text: "What refund do I get for electronics with a broken seal?", heading: "Electronics", fact: "we refund 80 percent of the price" },
  { id: "shoe", text: "Do I get a refund for shoes with marks on the sole?", heading: "Clothing and shoes", fact: "we refund half" },
];
export interface Verdict { top: Chunk; fact: boolean; subject: boolean; ok: boolean }
/** Does the best passage hold the fact, and does it say what the fact is about? */
export function judge(s: Setup, q: Question): Verdict {
  const top = rank(chunks(s), q.text)[0].chunk, all = `${top.path}\n${top.text}`;
  const at = FLAT.indexOf(q.fact, FLAT.indexOf(q.heading)), fact = top.from <= at && top.to >= at + q.fact.length;
  const subject = all.includes(q.heading);
  return { top, fact, subject, ok: fact && subject };
}

export interface State extends Setup { asked: boolean; prediction: string | null; question: string }
export type Action = { type: "predict"; value: string } | { type: "ask" } | { type: "question"; id: string } | { type: "cut"; cut: Cut } | { type: "size"; size: number } | { type: "path"; on: boolean } | { type: "reset" };
export const init = (): State => ({ cut: "size", size: 200, path: false, asked: false, prediction: null, question: "days" });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.asked ? s : { ...s, prediction: a.value };
    case "ask": return { ...s, asked: true };
    case "question": return { ...s, question: a.id };
    case "cut": return { ...s, cut: a.cut };
    case "size": return { ...s, size: a.size };
    case "path": return { ...s, path: a.on };
    case "reset": return init();
  }
}
