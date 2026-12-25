// Debugging playbook: six broken pods, each stopped at a different step.
//
// After this, the reader can answer: this pod is broken, where do I look first? (Its state says
// which step stopped: finding a node, pulling the image, starting, staying up or being ready.
// Events explain four of them, and the logs of the dead container explain the fifth.)
//
// The reader reads one line of `kubectl get pods`, names the step, opens places to look, and names
// the cause. Every look is counted, also the ones that show nothing useful.
//
// The outputs are shortened. Their wording follows the Kubernetes source for scheduler events,
// kubelet events and log errors; the applications' own log lines are made up.
// Simplified: one container per pod, and a look always takes the same time.
// Pure state + step, tested in tests/kubernetes-debugging-playbook.test.ts.

export const STEPS = [
  { id: "schedule", name: "Find a node" },
  { id: "pull", name: "Pull the image" },
  { id: "start", name: "Start" },
  { id: "stay", name: "Stay up" },
  { id: "ready", name: "Be ready" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];
export type Place = "describe" | "logs" | "previous";
export const PLACES: { id: Place; cmd: string; gives: string }[] = [
  { id: "describe", cmd: "kubectl describe pod", gives: "last state and events" },
  { id: "logs", cmd: "kubectl logs", gives: "the container of now" },
  { id: "previous", cmd: "kubectl logs --previous", gives: "the container that died" },
];

export interface Look { text: string; clue: boolean }
export interface Case {
  id: string;
  ready: string;
  status: string;
  restarts: string;
  stopped: StepId;
  /** why the state means this step */
  because: string;
  looks: Record<Place, Look>;
  /** the first one is right; the view shows them in `shown` order */
  causes: [string, string, string];
  shown: [number, number, number];
  fix: string;
}

const none = (text: string): Look => ({ text, clue: false });
const clue = (text: string): Look => ({ text, clue: true });
const noPrevious = none('previous terminated container "app" in pod "app" not found');
const waiting = (why: string) => none(`container "app" in pod "app" is waiting to start: ${why}`);

export const CASES: Case[] = [
  {
    id: "memory", ready: "0/1", status: "Pending", restarts: "0", stopped: "schedule",
    because: "Pending with no node means that the scheduler has not placed it.",
    looks: { describe: clue("FailedScheduling: 0/3 nodes are available: 3 Insufficient memory."), logs: none("(no output)"), previous: none("(no output)") },
    causes: ["It asks for more memory than any node has free", "The program runs out of memory", "The image is too big"], shown: [1, 0, 2],
    fix: "Lower the request, or add a node.",
  },
  {
    id: "tag", ready: "0/1", status: "ImagePullBackOff", restarts: "0", stopped: "pull",
    because: "The node was found. The image did not arrive, and the kubelet waits before it tries again.",
    looks: { describe: clue('Failed to pull image "registry.example.com/app:1.9.0": not found'), logs: waiting("trying and failing to pull image"), previous: noPrevious },
    causes: ["No image with this tag was pushed", "The registry refused the login", "The program crashed at startup"], shown: [1, 2, 0],
    fix: "Push the image, or correct the tag.",
  },
  {
    id: "config", ready: "0/1", status: "CreateContainerConfigError", restarts: "0", stopped: "start",
    because: "The image is there. The container could not be created from the pod's settings.",
    looks: { describe: clue("Error: couldn't find key ledger-url in ConfigMap prod/app"), logs: waiting("CreateContainerConfigError"), previous: noPrevious },
    causes: ["The pod names a ConfigMap key that does not exist", "The program cannot reach the ledger", "The node is out of disk"], shown: [1, 0, 2],
    fix: "Add the key. The kubelet tries again by itself.",
  },
  {
    id: "oom", ready: "0/1", status: "CrashLoopBackOff", restarts: "5 (40s ago)", stopped: "stay",
    because: "It started five times and died five times. CrashLoopBackOff is only the wait before the next try.",
    looks: {
      describe: clue("Last State: Terminated. Reason: OOMKilled. Exit Code: 137"),
      logs: none("loading price table\n400000 of 900000 rows"), previous: none("loading price table\n400000 of 900000 rows"),
    },
    causes: ["It hit its memory limit", "The price table has a bad row", "The liveness probe is too strict"], shown: [1, 2, 0],
    fix: "Raise the limit, or load the table in parts.",
  },
  {
    id: "panic", ready: "1/1", status: "Running", restarts: "14 (20s ago)", stopped: "stay",
    because: "Running looks fine. Fourteen restarts, the last one 20 seconds ago, do not.",
    looks: {
      describe: none("Last State: Terminated. Reason: Error. Exit Code: 1"),
      logs: none("starting app 2.4.0\nlistening on :8080"),
      previous: clue('listening on :8080\nfatal: rates.csv line 4118: bad decimal "1,20"'),
    },
    causes: ["It exits when it reads a bad line in a file", "It hit its memory limit", "The node restarts it for an update"], shown: [1, 2, 0],
    fix: "Correct the line, and make the program skip and report such lines.",
  },
  {
    id: "loopback", ready: "0/1", status: "Running", restarts: "0", stopped: "ready",
    because: "It runs and has never restarted. READY 0/1 means that the readiness probe does not pass.",
    looks: {
      describe: clue('Readiness probe failed: Get "http://10.244.1.7:8080/readyz": dial tcp 10.244.1.7:8080: connect: connection refused'),
      logs: clue("listening on 127.0.0.1:8080"), previous: noPrevious,
    },
    causes: ["It accepts connections only from inside the pod", "Its database is down", "The scheduler chose a bad node"], shown: [2, 1, 0],
    fix: "Listen on all addresses. The probe comes to the pod's address.",
  },
];

export interface Done { id: string; looks: number; empty: number; wrong: number }
export interface State {
  index: number;
  phase: "step" | "look" | "done";
  looked: Place[];
  wrong: number;
  note: { ok: boolean; text: string } | null;
  solved: Done[];
}
export type Action = { type: "step"; step: StepId } | { type: "look"; place: Place } | { type: "cause"; cause: number } | { type: "next" } | { type: "reset" };

export const init = (): State => ({ index: 0, phase: "step", looked: [], wrong: 0, note: null, solved: [] });
export const current = (s: State) => CASES[s.index];
export const finished = (s: State) => s.solved.length === CASES.length;
/** In how many cases does plain `kubectl logs` show the cause? */
export const logsAlone = (cases: Case[]) => cases.filter((c) => c.looks.logs.clue).length;

export function totals(s: State) {
  const sum = (f: (d: Done) => number) => s.solved.reduce((n, d) => n + f(d), 0);
  return { pods: s.solved.length, looks: sum((d) => d.looks), empty: sum((d) => d.empty), wrong: sum((d) => d.wrong), logs: logsAlone(CASES.filter((c) => s.solved.some((d) => d.id === c.id))) };
}

/** Why the chosen step is not the one that stopped. */
function notThis(c: Case, chosen: StepId): string {
  const at = STEPS.findIndex((x) => x.id === chosen), real = STEPS.findIndex((x) => x.id === c.stopped);
  return at < real ? `That step is behind it. STATUS ${c.status}, READY ${c.ready} and RESTARTS ${c.restarts} say it got further.` : `It did not get that far. Read STATUS ${c.status} again.`;
}

export function step(s: State, a: Action): State {
  const c = current(s);
  switch (a.type) {
    case "reset": return init();
    case "step":
      if (s.phase !== "step") return s;
      return a.step === c.stopped ? { ...s, phase: "look", note: { ok: true, text: c.because } } : { ...s, wrong: s.wrong + 1, note: { ok: false, text: notThis(c, a.step) } };
    case "look":
      return s.phase !== "look" || s.looked.includes(a.place) ? s : { ...s, looked: [...s.looked, a.place], note: null };
    case "cause": {
      if (s.phase !== "look" || s.looked.length === 0) return s;
      if (a.cause !== 0) return { ...s, wrong: s.wrong + 1, note: { ok: false, text: s.looked.some((p) => c.looks[p].clue) ? "The output says something else. Read it again." : "Nothing you opened says that. Look in another place." } };
      const d: Done = { id: c.id, looks: s.looked.length, empty: s.looked.filter((p) => !c.looks[p].clue).length, wrong: s.wrong };
      return { ...s, phase: "done", solved: [...s.solved, d], note: { ok: true, text: `Yes. ${c.fix}` } };
    }
    case "next":
      return s.phase !== "done" || s.index + 1 >= CASES.length ? s : { ...init(), index: s.index + 1, solved: s.solved };
  }
}
