"use client";

import { Component, type ReactNode } from "react";

/** Catches a crash in the 3D view, so the rest of the page keeps working. Only a class can do this in React. */
export class SceneGuard extends Component<{ onFail?: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.warn("The 3D view stopped:", error);
    this.props.onFail?.();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
