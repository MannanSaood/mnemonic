// Purpose. After this, the reader can answer: "What should this class hide, and how would I know
// that it is hidden?" Apply the changes that are likely to come and count the files. A getter for
// every field gives the parts away, so a decision about them still reaches every caller. A method
// that does the job keeps the decision in one file.
//
// The model: an Attachment class and the files that use it. Each file needs one job done (make a
// link, read the bytes, delete the file). For each job the class either gives out its parts and
// the file does the job itself, or the class does the job. Which files a change touches follows
// from that choice. Nothing is drawn by hand.
//
// Plain data + pure functions, so it can be tested without a browser.

export type Job = "link" | "read" | "remove";
export const JOBS: Job[] = ["link", "read", "remove"];
/** How the class gives its parts away, for the jobs it does not do itself. */
export type Parts = "fields" | "getters";
export type Face = Record<Job, "parts" | "job">;

export interface File { id: string; name: string; job: Job | null }
export const HOME: File = { id: "attachment", name: "attachment", job: null };
const CALLERS: File[] = [
  { id: "web", name: "web page", job: "link" },
  { id: "email", name: "email", job: "link" },
  { id: "mobile", name: "mobile API", job: "link" },
  { id: "export", name: "zip export", job: "read" },
  { id: "scan", name: "virus scan", job: "read" },
  { id: "cleanup", name: "cleanup", job: "remove" },
  { id: "closure", name: "account closure", job: "remove" },
];
const LATER: File[] = [
  { id: "chat", name: "support chat", job: "link" },
  { id: "admin", name: "admin panel", job: "link" },
  { id: "archive", name: "archive job", job: "read" },
];

export type ChangeId = "expire" | "provider" | "derived" | "retention" | "preview";
export interface Change { id: ChangeId; ask: string; decision: string }
export const CHANGES: Change[] = [
  { id: "expire", ask: "Links stop working after 7 days", decision: "how a link is built" },
  { id: "provider", ask: "Move the files to another storage provider", decision: "where files live and how to reach them" },
  { id: "derived", ask: "Work the key out from the file id instead of storing it", decision: "whether the key is stored" },
  { id: "retention", ask: "Keep deleted files for 30 days", decision: "what deleting means" },
  { id: "preview", ask: "The email links to a small preview", decision: "what the email needs, which is not a hidden decision" },
];

export interface State {
  parts: Parts;
  face: Face;
  more: boolean;
  applied: ChangeId[];
  picked: ChangeId | null;
  open: string;
}
export const init = (): State => ({
  parts: "getters", face: { link: "parts", read: "parts", remove: "parts" },
  more: false, applied: [], picked: null, open: "web",
});

export const files = (more: boolean): File[] => [HOME, ...CALLERS, ...(more ? LATER : [])];

type Design = Pick<State, "parts" | "face" | "more">;

/** The ids of the files that a change makes you edit in this design. */
export function touched(change: ChangeId, d: Design): string[] {
  const inHome = (j: Job) => d.face[j] === "job";
  return files(d.more).filter((f) => {
    const usesParts = f.job !== null && !inHome(f.job);
    switch (change) {
      case "expire": return f.job === null ? inHome("link") : f.job === "link" && usesParts;
      case "provider": return f.job === null ? JOBS.some(inHome) : usesParts;
      // A getter can start to compute its answer. A field cannot, so its readers have to change.
      case "derived": return f.job === null || (usesParts && d.parts === "fields");
      case "retention": return f.job === null ? inHome("remove") : f.job === "remove" && usesParts;
      // A new need. The email changes in any design, and a class that makes links needs a new method.
      case "preview": return f.id === "email" || (f.job === null && inHome("link"));
    }
  }).map((f) => f.id);
}

export const total = (applied: ChangeId[], d: Design) => applied.reduce((sum, c) => sum + touched(c, d).length, 0);

const ALL = (v: "parts" | "job"): Face => ({ link: v, read: v, remove: v });
/** The two designs to compare with, whatever the reader has built. */
export const gettersDesign = (more: boolean): Design => ({ parts: "getters", face: ALL("parts"), more });
export const hiddenDesign = (more: boolean): Design => ({ parts: "getters", face: ALL("job"), more });
export const hiddenJobs = (s: State) => JOBS.filter((j) => s.face[j] === "job").length;
export const done = (s: State) => s.applied.length === CHANGES.length;

export type Action =
  | { type: "apply"; change: ChangeId }
  | { type: "applyAll" }
  | { type: "pick"; change: ChangeId }
  | { type: "face"; job: Job; value: "parts" | "job" }
  | { type: "parts"; value: Parts }
  | { type: "more" }
  | { type: "open"; file: string }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "apply": return s.applied.includes(a.change) ? { ...s, picked: a.change } : { ...s, applied: [...s.applied, a.change], picked: a.change };
    case "applyAll": return { ...s, applied: CHANGES.map((c) => c.id), picked: s.picked ?? "provider" };
    case "pick": return s.applied.includes(a.change) ? { ...s, picked: a.change } : s;
    case "face": return { ...s, face: { ...s.face, [a.job]: a.value } };
    case "parts": return { ...s, parts: a.value };
    case "more": {
      const more = !s.more;
      return { ...s, more, open: files(more).some((f) => f.id === s.open) ? s.open : "web" };
    }
    case "open": return files(s.more).some((f) => f.id === a.file) ? { ...s, open: a.file } : s;
    case "reset": return init();
  }
}

/* ---------------- the code on screen ---------------- */

const JOB_CODE: Record<Job, string> = { link: "file.link()", read: "file.read()", remove: "file.remove()" };

export function code(s: State, id: string): string[] {
  const f = files(s.more).find((x) => x.id === id)!;
  const bucket = s.parts === "fields" ? "file.bucket" : "file.getBucket()";
  const key = s.parts === "fields" ? "file.key" : "file.getKey()";
  if (f.job === null) {
    const open = JOBS.some((j) => s.face[j] === "parts");
    return [
      "class Attachment {",
      ...(open ? (s.parts === "fields" ? ["  bucket", "  key"] : ["  getBucket()", "  getKey()"]) : []),
      ...JOBS.filter((j) => s.face[j] === "job").map((j) => `  ${JOB_CODE[j].slice(5)}`),
      "}",
    ];
  }
  if (s.face[f.job] === "job") return [JOB_CODE[f.job]];
  if (f.job === "link") return ['"https://" + ' + bucket, '  + ".s3.amazonaws.com/" + ' + key];
  return [`s3.${f.job === "read" ? "getObject" : "deleteObject"}({`, `  Bucket: ${bucket},`, `  Key: ${key} })`];
}
