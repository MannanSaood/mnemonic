"use client";
// <Playground model="..." /> renders the playground in src/playgrounds/<model>/View.tsx.
// Usable in MDX anywhere. The registry is generated from the folders (scripts/gen-registry.mjs).
//
// Playgrounds render in the browser only. They are interactive simulations, excluded from
// search, and some compute values with Math.log/exp/cos, whose last bit can differ between the
// Node that builds the page and the reader's browser; rendering them on the server could then
// produce a hydration mismatch.
import { Component, Suspense, useEffect, useState, type ReactNode } from "react";
import { REGISTRY } from "./registry.generated";

// A playground's file can fail to load (offline, or the site was redeployed while this page was
// open). Keep the lesson readable and offer a reload instead of losing the whole page.
class LoadGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="pg pg-loading">
        <p className="pg-empty">The playground could not load. Your progress is saved.</p>
        <button className="pg-btn" onClick={() => location.reload()}>Reload the page</button>
      </div>
    );
  }
}

export function Playground({ model }: { model: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const View = REGISTRY[model];
  if (!View) return <p className="pg-empty">Unknown playground “{model}”.</p>;
  const loading = <div className="pg pg-loading" aria-busy="true"><p className="pg-empty">Loading the playground…</p></div>;
  if (!mounted) return loading;
  return <LoadGuard key={model}><Suspense fallback={loading}><View /></Suspense></LoadGuard>;
}
