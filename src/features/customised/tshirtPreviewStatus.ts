import { useSyncExternalStore } from "react";

export type TShirtPreviewStatus =
  | { phase: "loading"; progress: number; item?: string }
  | { phase: "preparing"; progress: number }
  | { phase: "ready" }
  | { phase: "error"; message: string };

let status: TShirtPreviewStatus = { phase: "loading", progress: 0 };
const listeners = new Set<() => void>();

export function setTShirtPreviewStatus(next: TShirtPreviewStatus) {
  if (JSON.stringify(status) === JSON.stringify(next)) return;
  status = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTShirtPreviewStatus() {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => status,
  );
}
