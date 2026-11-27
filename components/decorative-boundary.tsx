"use client"

import { Component, type ReactNode } from "react"

// A failed optional renderer must not unmount the page around it.
export class DecorativeBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback ?? null : this.props.children
  }
}
