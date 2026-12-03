// Wall-clock boundary (docs/testing.md §3): injected instead of calling Date directly.
export interface Clock {
  nowIso(): string;
  monotonicMs(): number;
}
