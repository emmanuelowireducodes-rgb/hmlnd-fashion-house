import { describe, expect, it } from "vitest";
import {
  canRedo,
  canUndo,
  createDesignHistory,
  recordDesignHistory,
  redoDesignHistory,
  undoDesignHistory,
} from "./designHistory";

describe("design history", () => {
  it("undoes, redoes, and branches after an undo", () => {
    let history = createDesignHistory({ title: "one" });
    history = recordDesignHistory(history, { title: "two" });
    history = recordDesignHistory(history, { title: "three" });
    expect(canUndo(history)).toBe(true);
    const undone = undoDesignHistory(history);
    expect(undone.value.title).toBe("two");
    const redone = redoDesignHistory(undone.history);
    expect(redone.value.title).toBe("three");
    const branch = recordDesignHistory(undone.history, { title: "alternate" });
    expect(canRedo(branch)).toBe(false);
    expect(branch.entries.map((entry) => entry.title)).toEqual(["one", "two", "alternate"]);
  });

  it("bounds retained snapshots", () => {
    let history = createDesignHistory(0, 3);
    for (const value of [1, 2, 3, 4]) history = recordDesignHistory(history, value);
    expect(history.entries).toEqual([2, 3, 4]);
    expect(history.index).toBe(2);
  });
});
