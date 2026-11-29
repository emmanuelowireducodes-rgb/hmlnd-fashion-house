export interface DesignHistory<T> {
  entries: T[];
  index: number;
  limit: number;
}

export function createDesignHistory<T>(initial: T, limit = 100): DesignHistory<T> {
  return { entries: [clone(initial)], index: 0, limit: Math.max(2, limit) };
}

export function recordDesignHistory<T>(history: DesignHistory<T>, value: T): DesignHistory<T> {
  const entries = history.entries.slice(0, history.index + 1);
  const current = entries[entries.length - 1];
  if (equal(current, value)) return history;
  entries.push(clone(value));
  const trimmed =
    entries.length > history.limit ? entries.slice(entries.length - history.limit) : entries;
  return { ...history, entries: trimmed, index: trimmed.length - 1 };
}

export function undoDesignHistory<T>(history: DesignHistory<T>): {
  history: DesignHistory<T>;
  value: T;
} {
  const index = Math.max(0, history.index - 1);
  return { history: { ...history, index }, value: clone(history.entries[index]!) };
}

export function redoDesignHistory<T>(history: DesignHistory<T>): {
  history: DesignHistory<T>;
  value: T;
} {
  const index = Math.min(history.entries.length - 1, history.index + 1);
  return { history: { ...history, index }, value: clone(history.entries[index]!) };
}

export function canUndo<T>(history: DesignHistory<T>): boolean {
  return history.index > 0;
}

export function canRedo<T>(history: DesignHistory<T>): boolean {
  return history.index < history.entries.length - 1;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function equal<T>(left: T | undefined, right: T): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
