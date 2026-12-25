// After this, the reader can answer: what limits the damage of a stolen credential, and what can a
// scope not do?
export type Way = "password" | "key" | "token";
export type Scope = "invoices:read" | "orders:write" | "refunds:write";
export const SCOPES: { id: Scope; label: string }[] = [
  { id: "invoices:read", label: "read your invoices" },
  { id: "orders:write", label: "change your orders" },
  { id: "refunds:write", label: "refund payments" },
];
export type Deed = "read" | "others" | "orders" | "refund" | "account";
export const DEEDS: { id: Deed; label: string; scope: Scope | null }[] = [
  { id: "read", label: "Read this shop's invoices", scope: "invoices:read" },
  { id: "others", label: "Read invoices of other shops, by trying ids", scope: "invoices:read" },
  { id: "orders", label: "Change orders", scope: "orders:write" },
  { id: "refund", label: "Refund payments to a card of their own", scope: "refunds:write" },
  { id: "account", label: "Change the password and the bank account", scope: null },
];
export const LIFE = [1, 24, 0];

export interface State { way: Way; scopes: Scope[]; hours: number; record: boolean; stolen: boolean; sawOthers: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "way"; value: Way }
  | { type: "scope"; value: Scope }
  | { type: "hours"; value: number }
  | { type: "record" }
  | { type: "steal" }
  | { type: "reset" };
export const init = (): State => ({ way: "token", scopes: ["invoices:read"], hours: 1, record: false, stolen: false, sawOthers: false, prediction: null });

export interface Result { works: boolean; can: { id: Deed; label: string; ok: boolean; why: string }[]; count: number; until: string; stop: string; sees: string }
export function result(s: State): Result {
  const can = DEEDS.map((d) => {
    if (d.id === "account") return { id: d.id, label: d.label, ok: s.way === "password", why: s.way === "password" ? "A password opens the settings too." : "Settings need a person who is signed in." };
    const scope = s.way !== "token" || s.scopes.includes(d.scope!);
    if (!scope) return { id: d.id, label: d.label, ok: false, why: `The token has no ${d.scope}.` };
    if (d.id === "others") return { id: d.id, label: d.label, ok: !s.record, why: s.record ? "Each query also asks for the shop." : "The credential is valid, and nobody asks whose invoice it is." };
    return { id: d.id, label: d.label, ok: true, why: s.way === "token" ? `The customer agreed to ${d.scope}.` : s.way === "key" ? "The key can do all that the shop's programs can." : "The thief is the shop, as far as you can tell." };
  });
  return {
    works: s.way !== "token" || s.scopes.includes("invoices:read"),
    can,
    count: can.filter((c) => c.ok).length,
    until: s.way === "token" && s.hours ? `for ${s.hours === 1 ? "1 hour" : "24 hours"} at most` : "until somebody notices",
    stop: s.way === "token" ? "Remove this one app. Nothing else stops." : s.way === "key" ? "Change the key. The shop's own programs stop too, until they have the new one." : "Change the password, if the thief has not done it first.",
    sees: s.way === "token" ? s.scopes.length ? `Accounting wants to: ${SCOPES.filter((x) => s.scopes.includes(x.id)).map((x) => x.label).join(", ")}` : "Accounting wants nothing" : s.way === "key" ? "Paste your API key here" : "Enter your e-mail and your password",
  };
}
export function step(s: State, a: Action): State {
  const mark = (n: State): State => ({ ...n, sawOthers: n.sawOthers || (n.stolen && n.way === "token" && result(n).can.some((c) => c.id === "others" && c.ok)) });
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "way": return mark({ ...s, way: a.value });
    case "scope": return mark({ ...s, scopes: s.scopes.includes(a.value) ? s.scopes.filter((x) => x !== a.value) : [...s.scopes, a.value] });
    case "hours": return LIFE.includes(a.value) ? { ...s, hours: a.value } : s;
    case "record": return mark({ ...s, record: !s.record });
    case "steal": return mark({ ...s, stolen: true });
    case "reset": return init();
  }
}
