// After this, the reader can answer: is this class worth having, and would joining two of them help?
// The insight: a module gives you the work it hides and costs you the things you must know to use it.
// Joining two classes helps only when callers were carrying knowledge between them.

export type ClassId = "splitter" | "hasher" | "sender" | "retrier" | "session" | "thumbnail";
export const CLASSES: { id: ClassId; name: string; lines: number; does: string }[] = [
  { id: "splitter", name: "Splitter", lines: 14, does: "cuts the file into parts" },
  { id: "hasher", name: "Hasher", lines: 8, does: "computes a checksum" },
  { id: "sender", name: "Sender", lines: 18, does: "sends one part" },
  { id: "retrier", name: "Retrier", lines: 16, does: "waits and tries again" },
  { id: "session", name: "Session", lines: 19, does: "starts and completes an upload" },
  { id: "thumbnail", name: "Thumbnail", lines: 17, does: "makes a small preview image" },
];
const INDEX = Object.fromEntries(CLASSES.map((c, i) => [c.id, i])) as Record<ClassId, number>;

/** One thing a caller must know. It disappears when every class it is about sits in the same module. */
export interface Fact { id: string; text: string; about: ClassId[]; always?: boolean }
export const FACTS: Fact[] = [
  { id: "ask", text: "give it a name and a file", about: ["session"], always: true },
  { id: "fails", text: "after an error, start again from the beginning of the file", about: ["session"], always: true },
  { id: "partSize", text: "every part except the last must be at least 5 MB", about: ["splitter", "session"] },
  { id: "split", text: "split the file first, then loop over the parts", about: ["splitter", "sender"] },
  { id: "hash", text: "hash each part before you send it", about: ["hasher", "sender"] },
  { id: "encoding", text: "the checksum goes along as base64, not hex", about: ["hasher", "sender"] },
  { id: "number", text: "count the parts from 1", about: ["sender", "session"] },
  { id: "uploadId", text: "start first, and pass its id to every send", about: ["sender", "session"] },
  { id: "receipts", text: "keep every receipt, in order, for complete", about: ["sender", "session"] },
  { id: "wrap", text: "put the retrier around send and around nothing else", about: ["retrier", "sender"] },
  { id: "which", text: "retry timeouts, and give up at once on a rejection", about: ["retrier", "sender"] },
  { id: "image", text: "thumbnail works on images only", about: ["thumbnail"], always: true },
  { id: "width", text: "tell it how wide the preview should be", about: ["thumbnail"], always: true },
];

export type OptionId = "progress" | "partSize" | "tries";
export const OPTIONS: { id: OptionId; label: string; text: string; needed: boolean }[] = [
  { id: "progress", label: "Report progress", text: "pass a function to hear how far it is", needed: true },
  { id: "partSize", label: "Set the part size", text: "choose a part size that suits your files", needed: false },
  { id: "tries", label: "Set the number of tries", text: "choose how often to try again", needed: false },
];

/** joined[i] is true when class i and class i + 1 are one module. */
export interface State { joined: boolean[]; options: OptionId[]; touched: boolean }
export const init = (): State => ({ joined: CLASSES.slice(1).map(() => false), options: [], touched: false });

export type Action =
  | { type: "seam"; index: number }
  | { type: "joinUpload" }
  | { type: "option"; id: OptionId }
  | { type: "reset" };

const UPLOAD_SEAMS = INDEX.session;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "seam":
      if (a.index < 0 || a.index >= s.joined.length) return s;
      return { ...s, touched: true, joined: s.joined.map((j, i) => (i === a.index ? !j : j)) };
    case "joinUpload":
      return { ...s, touched: true, joined: s.joined.map((j, i) => i < UPLOAD_SEAMS || j) };
    case "option":
      if (!whole(s)) return s;
      return { ...s, options: s.options.includes(a.id) ? s.options.filter((o) => o !== a.id) : [...s.options, a.id] };
    case "reset":
      return init();
  }
}

/** The module number of each class. */
const homes = (s: State) => CLASSES.reduce<number[]>((h, _, i) => [...h, i === 0 ? 0 : h[i - 1] + (s.joined[i - 1] ? 0 : 1)], []);

/** All five upload classes are one module. Only then is there a single place to put an option. */
export const whole = (s: State) => s.joined.slice(0, UPLOAD_SEAMS).every(Boolean);

export function visible(s: State, f: Fact): boolean {
  if (f.always) return true;
  const h = homes(s);
  return new Set(f.about.map((c) => h[INDEX[c]])).size > 1;
}

export interface Module { classes: ClassId[]; name: string; lines: number; facts: number }
export function modules(s: State): Module[] {
  const h = homes(s), opts = whole(s) ? s.options.length : 0;
  return [...new Set(h)].map((m) => {
    const cs = CLASSES.filter((_, i) => h[i] === m), ids = cs.map((c) => c.id);
    return {
      classes: ids,
      name: cs.length === 1 ? cs[0].name : ids.includes("thumbnail") && ids.length > 1 ? (ids.includes("splitter") ? "Uploader and previews" : "Joined") : ids.length === 5 ? "Uploader" : "Joined",
      lines: cs.reduce((n, c) => n + c.lines, 0),
      facts: FACTS.filter((f) => visible(s, f) && f.about.some((c) => ids.includes(c))).length + (ids.includes("session") ? opts : 0),
    };
  });
}

/** What someone must know to upload a file: every visible fact of every module that takes part. */
export function uploadFacts(s: State): { text: string; hidden: boolean; extra?: boolean }[] {
  const mods = modules(s).filter((m) => m.classes.some((c) => c !== "thumbnail"));
  const used = new Set(mods.flatMap((m) => m.classes));
  const own = FACTS.filter((f) => f.about.some((c) => used.has(c))).map((f) => ({ text: f.text, hidden: !visible(s, f), extra: f.about[0] === "thumbnail" }));
  const opts = whole(s) ? OPTIONS.filter((o) => s.options.includes(o.id)).map((o) => ({ text: o.text, hidden: false, extra: !o.needed })) : [];
  return [...own, ...opts];
}
export const toKnow = (s: State) => uploadFacts(s).filter((f) => !f.hidden).length;

export const START = toKnow(init());

/** The web page shows a progress bar. Without that option it cannot use the module and needs its own loop. */
export const webPage = (s: State): "loop" | "stuck" | "ok" => (!whole(s) ? "loop" : s.options.includes("progress") ? "ok" : "stuck");

export function verdict(s: State): string {
  const k = toKnow(s), mixed = whole(s) && s.joined[UPLOAD_SEAMS], spare = OPTIONS.filter((o) => !o.needed && s.options.includes(o.id)).length;
  if (!whole(s)) return "Callers still carry knowledge from one class to the next. Join the classes it runs between.";
  if (mixed) return "The preview came along for nothing. Nobody carried knowledge between the two, so joining them hid nothing, and people who upload now read about previews too.";
  if (webPage(s) === "stuck") return `The report and the backup need ${k} things. The web page needs one more, because it shows a progress bar, and without it that page must write the whole loop again.`;
  if (spare > 0) return `${spare === 1 ? "One setting is" : "Two settings are"} there that none of the three callers uses. Each asks every reader for an answer that the module could find itself.`;
  return "Everything a caller needs is there, and nothing else. This is as small as the interface should get.";
}
