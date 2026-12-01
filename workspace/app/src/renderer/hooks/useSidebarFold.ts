// The sidebar's folds (epic projects): which project headers are folded, which "N
// stopped" lines are open, and whether "Stopped projects" is open. Main keeps them in
// settings.json across restarts (getSidebarFold, setSidebarFold); the renderer holds
// only what main last said it saved.
//
// Every change goes to main and the sidebar draws main's answer, which may differ (main
// drops entries that aren't folder strings). Changes run one after another, each on
// the state the one before it saved, so two quick clicks both count: the second never
// overwrites the first with a state read before the first came back. A change made
// before the saved state has loaded waits for it, so it can't wipe the saved folds. A
// refused save keeps what was drawn, and is only logged.

import { useCallback, useEffect, useRef, useState } from "react";
import { EMPTY_FOLD, type FoldState } from "../../shared/projectGroups";

export type FoldChange = (fold: FoldState) => FoldState;

export interface FoldKeeper {
  /**
   * Apply `change` to the latest saved state and save the result. Resolves once it is
   * saved, refused, or skipped: a change that returns its argument saves nothing.
   */
  update(change: FoldChange): Promise<void>;
  /** No more onChange calls, for an unmounted sidebar. */
  stop(): void;
}

export interface FoldStore {
  load: () => Promise<FoldState>;
  save: (fold: FoldState) => Promise<FoldState>;
  onChange: (fold: FoldState) => void;
  onError: (action: "load" | "save", err: unknown) => void;
}

export function createFoldKeeper(store: FoldStore): FoldKeeper {
  let current = EMPTY_FOLD;
  let stopped = false;
  const apply = (fold: FoldState) => {
    current = fold;
    if (!stopped) store.onChange(fold);
  };
  let queue: Promise<void> = store.load().then(apply, (err: unknown) => {
    store.onError("load", err);
  });
  return {
    update(change) {
      queue = queue.then(async () => {
        if (stopped) return;
        const next = change(current);
        if (next === current) return;
        try {
          apply(await store.save(next));
        } catch (err) {
          store.onError("save", err);
        }
      });
      return queue;
    },
    stop() {
      stopped = true;
    },
  };
}

/**
 * The folds and a way to change them. `updateFold` takes a change rather than a
 * state, applied to the latest saved state (see createFoldKeeper).
 */
export function useSidebarFold(): {
  fold: FoldState;
  updateFold: (change: FoldChange) => Promise<void>;
} {
  const [fold, setFold] = useState<FoldState>(EMPTY_FOLD);
  const keeperRef = useRef<FoldKeeper | null>(null);

  useEffect(() => {
    const keeper = createFoldKeeper({
      load: () => window.electronAPI.getSidebarFold(),
      save: (next) => window.electronAPI.setSidebarFold(next),
      onChange: setFold,
      onError: (action, err) => {
        console.warn(`[sidebar] could not ${action} the project folds`, err);
      },
    });
    keeperRef.current = keeper;
    return () => {
      keeper.stop();
      keeperRef.current = null;
    };
  }, []);

  const updateFold = useCallback(
    (change: FoldChange) => keeperRef.current?.update(change) ?? Promise.resolve(),
    []
  );

  return { fold, updateFold };
}
