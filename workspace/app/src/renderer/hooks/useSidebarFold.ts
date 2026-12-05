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
// refused save keeps what was drawn; it is logged, and the change resolves to false,
// so App tells the builder.

import { useCallback, useEffect, useRef, useState } from "react";
import { EMPTY_FOLD, type FoldState } from "../../shared/projectGroups";

export type FoldChange = (fold: FoldState) => FoldState;

export interface FoldKeeper {
  /**
   * Apply `change` to the latest saved state and save the result. Resolves once it is
   * saved, refused, or skipped: to false when main refused the save, else true. A
   * change that returns its argument saves nothing.
   */
  update(change: FoldChange): Promise<boolean>;
  /** No more onChange calls, for an unmounted sidebar. */
  stop(): void;
}

export interface FoldStore {
  load: () => Promise<FoldState>;
  save: (fold: FoldState) => Promise<FoldState>;
  onChange: (fold: FoldState) => void;
  onError: (action: "load" | "save", err: unknown) => void;
}

/**
 * The folds the sidebar starts with: as saved, but with "Stopped projects" open when
 * no session runs. When nothing came back running at launch, a section left shut made
 * the whole list that one line (QA, T-1411; the builder's call, 2026-12-05). Not
 * saved by itself: the next fold change saves the folds as drawn, the section open
 * with them. A click shuts it as ever. A reload with sessions running keeps the folds.
 */
export function foldAtStart(
  fold: FoldState,
  sessions: readonly { status: "running" | "stopped" }[]
): FoldState {
  if (fold.stoppedProjectsOpen || sessions.some((s) => s.status === "running")) return fold;
  return { ...fold, stoppedProjectsOpen: true };
}

/**
 * The saved folds as foldAtStart draws them at launch, from the list as it is after
 * the restore of the sessions that were open (rough-edges Story 5): main answers
 * loadContacts once that is done, whoever asks first. A plain listing could come back
 * before the contacts were even loaded, with nothing running. A list that can't be
 * read leaves the saved folds as they are.
 */
export async function loadStartFold(api: {
  getSidebarFold: () => Promise<FoldState>;
  loadContacts: () => Promise<readonly { status: "running" | "stopped" }[]>;
}): Promise<FoldState> {
  const [saved, sessions] = await Promise.all([
    api.getSidebarFold(),
    api.loadContacts().catch(() => null),
  ]);
  return sessions ? foldAtStart(saved, sessions) : saved;
}

export function createFoldKeeper(store: FoldStore): FoldKeeper {
  let current = EMPTY_FOLD;
  let stopped = false;
  const apply = (fold: FoldState) => {
    current = fold;
    if (!stopped) store.onChange(fold);
  };
  let queue: Promise<unknown> = store.load().then(apply, (err: unknown) => {
    store.onError("load", err);
  });
  return {
    update(change) {
      const done = queue.then(async () => {
        if (stopped) return true;
        const next = change(current);
        if (next === current) return true;
        try {
          apply(await store.save(next));
          return true;
        } catch (err) {
          store.onError("save", err);
          return false;
        }
      });
      queue = done;
      return done;
    },
    stop() {
      stopped = true;
    },
  };
}

/**
 * The folds and a way to change them. `updateFold` takes a change rather than a
 * state, applied to the latest saved state, and resolves to whether it is saved
 * (FoldKeeper.update).
 */
export function useSidebarFold(): {
  fold: FoldState;
  updateFold: (change: FoldChange) => Promise<boolean>;
} {
  const [fold, setFold] = useState<FoldState>(EMPTY_FOLD);
  const keeperRef = useRef<FoldKeeper | null>(null);

  useEffect(() => {
    const keeper = createFoldKeeper({
      load: () => loadStartFold(window.electronAPI),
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
    (change: FoldChange) => keeperRef.current?.update(change) ?? Promise.resolve(true),
    []
  );

  return { fold, updateFold };
}
