// RBAC: trim a deploy job's rights until only its job is left.
//
// After this, the reader can answer: I removed the rule for Secrets, so can this account still get
// them? (Look at every binding, because rules only add up. Then look at the rights that lead there
// by another road: who can start a pod, or change what a pod mounts, can use any Secret of that
// namespace.)
//
// The deploy job of the payments team needs three things. Its service account got rights from three
// bindings over the years. The reader switches rules off and sees what still works and what a
// stolen token could still do.
// Simplified: a handful of resources, two namespaces, and an admission policy that is one switch.
// Pure state + step, tested in tests/kubernetes-rbac-and-api-security.test.ts.

export type Resource = "deployments" | "pods" | "pods/exec" | "secrets" | "configmaps";
export type Verb = "get" | "list" | "watch" | "create" | "patch";
export type Ns = "payments" | "refunds";
export const APP = "payments";

export interface Rule { id: string; verbs: Verb[]; resources: Resource[]; /** limited to these object names */ names?: string[] }
export interface Binding { name: string; kind: "ClusterRoleBinding" | "RoleBinding"; subject: string; /** "*" means every namespace */ ns: Ns | "*"; rules: Rule[] }
export interface Request { verb: Verb; resource: Resource; ns: Ns; name?: string }

const READ: Verb[] = ["get", "list", "watch"];
export const BINDINGS: Binding[] = [
  { name: "deployer", kind: "RoleBinding", subject: "the service account deployer", ns: "payments", rules: [
    { id: "read", verbs: READ, resources: ["deployments"] },
    { id: "patch", verbs: ["patch"], resources: ["deployments"] },
    { id: "secrets", verbs: ["get", "list"], resources: ["secrets"] },
    { id: "pods", verbs: ["create"], resources: ["pods"] },
    { id: "exec", verbs: ["create"], resources: ["pods/exec"] },
  ] },
  { name: "team-defaults", kind: "RoleBinding", subject: "the group of all service accounts in payments", ns: "payments", rules: [
    { id: "team", verbs: ["get", "list"], resources: ["configmaps", "secrets"] },
  ] },
  { name: "old-ci", kind: "ClusterRoleBinding", subject: "the service account deployer", ns: "*", rules: [
    { id: "all-read", verbs: READ, resources: ["deployments", "pods"] },
    { id: "all-secrets", verbs: ["get", "list"], resources: ["secrets"] },
  ] },
];
export const RULE_IDS = BINDINGS.flatMap((b) => b.rules.map((r) => r.id));

export interface Settings {
  off: string[];
  /** the deployer role names one Deployment */ named: boolean;
  /** an admission policy lets this account change only the image */ guard: boolean;
}
export interface Hit { binding: string; rule: string }
export interface Need { id: string; text: string; req: Request; by: Hit[] }
export interface Reach { id: string; text: string; via: string[] }
export interface Found { direct: boolean; clean: boolean; limit: boolean; broke: boolean }
export interface State { settings: Settings; ask: Request; found: Found }
export type Action =
  | { type: "toggle"; id: string }
  | { type: "set"; patch: Partial<Omit<Settings, "off">> }
  | { type: "ask"; patch: Partial<Request> }
  | { type: "reset" };

/** Every rule that allows the request. Empty means no. No rule can say no. */
export function allowedBy(req: Request, s: Settings): Hit[] {
  return BINDINGS.flatMap((b) => {
    if (b.ns !== "*" && b.ns !== req.ns) return [];
    return b.rules.filter((r) => {
      if (s.off.includes(r.id)) return false;
      const names = b.name === "deployer" && s.named && r.resources[0] === "deployments" ? [APP] : r.names;
      return r.verbs.includes(req.verb) && r.resources.includes(req.resource) && (!names || (!!req.name && names.includes(req.name)));
    }).map((r) => ({ binding: b.name, rule: r.id }));
  });
}

export function needs(s: Settings): Need[] {
  const on = { resource: "deployments", ns: "payments", name: APP } as const;
  return ([
    ["get", "Read the Deployment payments"],
    ["patch", "Change its image"],
    ["watch", "Watch the rollout finish"],
  ] as const).map(([verb, text]) => { const req: Request = { verb, ...on }; return { id: verb, text, req, by: allowedBy(req, s) }; });
}

/** What a stolen token could do beyond the job. */
export function reaches(s: Settings): Reach[] {
  const by = (req: Request) => [...new Set(allowedBy(req, s).map((h) => h.binding))];
  const direct = (req: Request) => by(req).map((b) => `binding ${b}`);
  const patch = by({ verb: "patch", resource: "deployments", ns: "payments", name: APP });
  const podWays = [
    ...by({ verb: "create", resource: "pods", ns: "payments" }).map((b) => `binding ${b}: start a pod that mounts it`),
    ...(s.guard ? [] : patch.map((b) => `binding ${b}: change the Deployment so that its pods mount it`)),
  ];
  return [
    { id: "secrets", text: "Read the Secrets of payments through the API", via: direct({ verb: "list", resource: "secrets", ns: "payments" }) },
    { id: "pod", text: "Use any Secret or service account of payments through a pod", via: podWays },
    { id: "exec", text: "Run commands in the running pods of payments", via: direct({ verb: "create", resource: "pods/exec", ns: "payments", name: "payments-7d4b9" }) },
    { id: "other", text: "Change other Deployments in payments, such as ledger", via: s.guard ? [] : direct({ verb: "patch", resource: "deployments", ns: "payments", name: "ledger" }) },
    { id: "foreign", text: "Read the Secrets of every other team", via: direct({ verb: "list", resource: "secrets", ns: "refunds" }) },
    { id: "look", text: "See the workloads of every other team", via: direct({ verb: "list", resource: "pods", ns: "refunds" }) },
  ];
}
export const extras = (s: Settings) => reaches(s).filter((r) => r.via.length > 0);
export const works = (s: Settings) => needs(s).every((n) => n.by.length > 0);

export function init(): State {
  return { settings: { off: [], named: false, guard: false }, ask: { verb: "list", resource: "secrets", ns: "payments" }, found: { direct: false, clean: false, limit: false, broke: false } };
}

function judge(s: State): State {
  const st = s.settings, left = extras(st), ok = works(st), has = (id: string) => left.some((r) => r.id === id);
  return { ...s, found: {
    direct: s.found.direct || (!has("secrets") && has("pod")),
    limit: s.found.limit || (ok && !st.guard && left.length === 1),
    clean: s.found.clean || (ok && left.length === 0),
    broke: s.found.broke || !ok,
  } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "toggle": {
      if (!RULE_IDS.includes(a.id)) return s;
      const off = s.settings.off.includes(a.id) ? s.settings.off.filter((x) => x !== a.id) : [...s.settings.off, a.id];
      return judge({ ...s, settings: { ...s.settings, off } });
    }
    case "set": return judge({ ...s, settings: { ...s.settings, ...a.patch } });
    case "ask": return { ...s, ask: { ...s.ask, ...a.patch } };
  }
}
