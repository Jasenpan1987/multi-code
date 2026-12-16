import { useEffect, useState, useCallback, useRef } from "react";
import { flushSync } from "react-dom";
import { ContactList } from "./components/ContactList";
import { NewInstanceDialog } from "./components/NewInstanceDialog";
import {
  TerminalView,
  cleanupTerminal,
  getTerminal,
  cancelReplyJump,
  scrollToSaid,
  showReplyOnFinish,
} from "./components/TerminalView";
import { ComposeBox } from "./components/ComposeBox";
import { SecretaryBar } from "./components/SecretaryBar";
import { NoteDialog } from "./components/NoteDialog";
import { SessionSearch } from "./components/SessionSearch";
import { saidBy, saidNeedle, searchChord, snippet, type SaidFound } from "./components/searchMatch";
import { formatNoteTime } from "./components/sessionNotes";
import { colorsByProject } from "../shared/projectColors";
import { NoteBar, StartupNotesBar } from "./components/NoteBars";
import { otherBackend } from "./components/duplicateOptions";
import type { DuplicateChoice } from "./components/duplicateOptions";
import { newContactIndex, orderAfterRemove, projectGroups, projectOf } from "../shared/projectGroups";
import {
  focusStillWanted,
  foldForSelect,
  jumpFrom,
  jumpUnlessOvertaken,
  leavesAtJumpStart,
  type PendingJump,
  type SelectionSeq,
  type SelectSource,
} from "./components/sessionJump";
import {
  applyBriefUpdate,
  isReadableBrief,
  mergeBriefSnapshot,
} from "./components/secretaryBrief";
import type { BriefMap } from "./components/secretaryBrief";
import { DiffWindow } from "./components/DiffWindow";
import { DropMessage } from "./components/DropMessage";
import { DropOverlay } from "./components/DropOverlay";
import { FileDropDialog } from "./components/FileDropDialog";
import {
  allOnDisk,
  changeDefaultMessage,
  DeadlineError,
  DROP_LOOKUP_DEADLINE_MS,
  dropStep,
  holdInput,
  lookupTooSlowMessage,
  somewhereElseMessage,
  swallowHeldKeyRepeats,
  withDeadline,
} from "./components/dropFlow";
import type { DropLookup, DropReport } from "./components/dropFlow";
import { COPYING_DELAY_MS, withDropReport } from "./components/dropNotice";
import type { DropNotice } from "./components/dropNotice";
import { MAX_DROP_FILES } from "../shared/dropLimits";
import {
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from "../shared/sidebarWidth";
import { ipcErrorMessage } from "./components/secretaryText";
import { cleanupShellTerminal } from "./components/TerminalSection";
import { Toolbox } from "./components/Toolbox";
import { ThemeToggle } from "./components/ThemeToggle";
import { VersionBadge } from "./components/VersionBadge";
import { useNotifications } from "./hooks/useNotifications";
import { useFileDrop } from "./hooks/useFileDrop";
import { useSidebarFold, type FoldChange } from "./hooks/useSidebarFold";
import { ThemeContext } from "./hooks/useTheme";
import { playMessageSound, playCoughSound, stopMessageSound } from "./audio/sounds";
import {
  acknowledgesShownInstance,
  keyAcknowledgesShownInstance,
} from "./audio/attentionPolicy";
import type {
  Instance,
  BackendName,
  DiffSide,
  DroppedItem,
  ThemeName,
} from "../shared/types";

const DEFAULT_EXPANDED_SECTION = "git";

// A drag whose new order contacts.json refused (handleMove, handleMoveProject).
const MOVE_FAILED = "Could not save the new order. It is still as it was.";
// A fold change main could not save (changeFold).
const FOLDS_FAILED = "Could not save the sidebar's folds. They are as they were.";

// How long after a search pick shows the session its terminal is looked in for the
// match: a terminal shown again first lays out at its size (epic session-search).
const LAND_DELAY_MS = 120;

// A session's terminal takes the focus once React has drawn it, on the next frame,
// unless by then something else has it or a dialog has opened (focusStillWanted). A
// dialog already drawn when asked doesn't count: it is the one just done with.
function focusTerminalSoon(id: string) {
  const asked = document.activeElement;
  const drawn = new Set(document.querySelectorAll(".dialog-overlay"));
  requestAnimationFrame(() => {
    const opened = [...document.querySelectorAll(".dialog-overlay")].some((d) => !drawn.has(d));
    if (focusStillWanted(asked, document.activeElement, document.body, opened)) {
      getTerminal(id)?.focus();
    }
  });
}

// A new contact (+ New, Duplicate, Fork) put where main stores it: the top of its
// project, or the top of the list for a folder with none. `instances` is the stored
// order, so the two stay in step without asking main for the whole list.
function withNewContact(list: Instance[], added: Instance): Instance[] {
  const projectById = new Map(list.map((i) => [i.id, projectOf(i)]));
  const at = newContactIndex(
    list.map((i) => i.id),
    (id) => projectById.get(id),
    projectOf(added)
  );
  return [...list.slice(0, at), added, ...list.slice(at)];
}

export function App() {
  const [instances, setInstances] = useState<Instance[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // Session notes (docs/specs/session-notes): whose note the dialog edits, and the
  // contacts the startup bar lists, from main once per start.
  const [noteEditId, setNoteEditId] = useState<string | null>(null);
  const [startupNoteIds, setStartupNoteIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  // Unread alerts per contact; a contact with none is absent. See useNotifications.
  const [unreadCounts, setUnreadCounts] = useState<Map<string, number>>(
    new Map()
  );
  // The sidebar's project folds (epic projects), kept by main across restarts. Here
  // rather than in the sidebar, because sessions get selected from here too (the
  // bars, New's Go to it, a new session) and those open what folds them away.
  const { fold, updateFold } = useSidebarFold();
  // Every fold change goes through here: the sidebar's clicks and menus, a jump's
  // reveal, a new session's. A save main refuses leaves the folds as they were
  // (useSidebarFold), and the builder is told, once for each change.
  const changeFold = useCallback(
    async (change: FoldChange) => {
      const saved = await updateFold(change);
      if (!saved) window.alert(FOLDS_FAILED);
      return saved;
    },
    [updateFold]
  );
  const [expandedByInstance, setExpandedByInstance] = useState<
    Map<string, string>
  >(new Map());
  const [openPathByInstance, setOpenPathByInstance] = useState<
    Map<string, string>
  >(new Map());
  const [hasOutput, setHasOutput] = useState<Set<string>>(new Set());
  const [toolboxWidth, setToolboxWidth] = useState(480);
  // Any pane can fold to a thin strip, for when only one of them matters. The
  // terminal and the toolbox never fold together, since one of them has to fill
  // the window: one value for the pair, so folding one unfolds the other. Not
  // saved; a restart shows all three.
  const [sidebarFolded, setSidebarFolded] = useState(false);
  // Unfolded, the sidebar's width: dragged by its right edge, saved in settings.json
  // when the drag ends, and read back at launch.
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT_WIDTH);
  const [foldedPane, setFoldedPane] = useState<"content" | "toolbox" | null>(
    null
  );
  const [theme, setThemeState] = useState<ThemeName>("light");
  // A dev run and the installed app can be open at once, on separate data
  // directories. This is what marks which is which.
  const [isDev, setIsDev] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  // For a Duplicate that finishes later (handleDuplicate): whether the builder has
  // moved, or started writing, since they picked it.
  const composeOpenRef = useRef(composeOpen);
  composeOpenRef.current = composeOpen;
  // Every selection takes the next number (sessionJump's SelectionSeq), plain row
  // clicks too: a jump still saving folds drops its select when another selection
  // came meanwhile, and a Duplicate that finishes late joins the list without
  // taking the builder away.
  const selectionMovesRef = useRef(0);
  const selectionSeq = useRef<SelectionSeq>({
    current: () => selectionMovesRef.current,
    next: () => ++selectionMovesRef.current,
  }).current;
  // The file the diff window is showing, or null when it's closed. Not
  // per-instance: a diff belongs to a moment, so switching instances closes it
  // rather than remembering one per contact.
  const [diffTarget, setDiffTarget] = useState<{
    relPath: string;
    side: DiffSide;
    // Only for a rename; git needs both paths to detect one.
    oldPath?: string;
  } | null>(null);
  // Text pushed into the compose box from outside it — the diff window's
  // "Ask agent". The nonce is what makes the same reference insertable twice.
  const [composeSeed, setComposeSeed] = useState<{
    text: string;
    nonce: number;
  } | null>(null);

  // Voice secretary (epics voice-secretary, secretary-bar). The mode and every live
  // brief as main pushes them; the bar at the top shows them one at a time.
  const [secretaryMode, setSecretaryMode] = useState(false);
  const [briefs, setBriefs] = useState<BriefMap>({});
  // File drop (epic file-drop). What the last few drops came to, for the message at
  // the bottom of the window: the copy running, its outcomes, or why nothing was
  // copied.
  const [dropNotices, setDropNotices] = useState<DropNotice[]>([]);
  // The drop waiting on its dialog (PRD Story 3): its paths, what they are, and the
  // default folder offered. `picking`: one of the dialog's pickers is open.
  const [dropPrompt, setDropPrompt] = useState<{
    drop: number;
    target: Instance;
    sources: string[];
    items: DroppedItem[];
    folder: string;
    display: string;
    picking: boolean;
  } | null>(null);
  // The shown instance, for listeners subscribed once.
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const { notify, markRead, readFromBar, readOnPhone } = useNotifications();
  // Per-instance timestamp of the last audible alert, for the
  // burst-collapse cooldown. Only real alerts record here, so a
  // suppressed-while-watching event doesn't eat cooldown. Lifted out of the
  // effect below because the effect re-subscribes on every instances change
  // and a ref inside it would reset the cooldown each time.

  // Load saved contacts on startup
  useEffect(() => {
    window.electronAPI.loadContacts().then((saved) => {
      if (saved.length > 0) {
        setInstances(saved);
      }
      // After the load, which is what gives main its notes.
      void window.electronAPI.takeStartupNotes().then((ids) => {
        if (ids.length > 0) setStartupNoteIds(new Set(ids));
      });
    });
  }, []);

  // Context usage is polled, not watched. It only moves when a turn completes,
  // and the main process throttles the underlying transcript read, so asking is
  // cheap. Two triggers: agent activity (a turn just ended, so the number just
  // changed) and a slow interval as a backstop for anything that ends without
  // firing an activity event.
  //
  // Only the fields main reads on a listing are merged in: the usage figure, and the
  // first message a row named after its folder shows (epic projects), which comes in
  // on the same triggers plus a turn starting. The rest of each instance is owned by
  // the event handlers below, and replacing whole objects here would race with them.
  const refreshContextUsage = useCallback(() => {
    void window.electronAPI.listInstances().then((fresh) => {
      const byId = new Map(fresh.map((i) => [i.id, i]));
      setInstances((prev) =>
        prev.map((inst) => {
          const next = byId.get(inst.id);
          if (!next) return inst;
          if (
            next.contextUsage?.inputTokens === inst.contextUsage?.inputTokens &&
            next.contextUsage?.updatedAt === inst.contextUsage?.updatedAt &&
            next.firstMessage === inst.firstMessage &&
            next.projectCwd === inst.projectCwd
          ) {
            // Same object back so the list doesn't re-render on every poll.
            return inst;
          }
          // projectCwd too: main may match a worktree to another contact's spelling of
          // its main folder once that contact is added.
          return {
            ...inst,
            contextUsage: next.contextUsage,
            firstMessage: next.firstMessage,
            projectCwd: next.projectCwd,
          };
        })
      );
    });
  }, []);

  useEffect(() => {
    refreshContextUsage();
    const timer = setInterval(refreshContextUsage, 30_000);
    return () => clearInterval(timer);
  }, [refreshContextUsage]);

  useEffect(() => {
    return window.electronAPI.onInstanceActivity(() => refreshContextUsage());
  }, [refreshContextUsage]);

  // Load saved theme on startup and apply to <html>, and the sidebar's width.
  useEffect(() => {
    window.electronAPI.getSettings().then((settings) => {
      setThemeState(settings.theme);
      document.documentElement.dataset.theme = settings.theme;
      setSidebarWidth(settings.sidebarWidth);
    });
  }, []);

  // A drag of the sidebar's right edge. It grows into the pane that fills the rest
  // of the row (the terminal, or the toolbox while the terminal is folded) only as
  // far as that pane keeps its 280px; the toolbox's own width stays as it is.
  // Saved once, on mouse-up.
  const startSidebarResize = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const sidebar = e.currentTarget.closest(".sidebar");
    if (!sidebar) return;
    const startX = e.clientX;
    const startWidth = sidebar.getBoundingClientRect().width;
    const filler =
      document.querySelector(".app-body > .content:not([hidden])") ??
      document.querySelector(".app-body > .toolbox:not([hidden])");
    const room = Math.max(0, (filler?.getBoundingClientRect().width ?? 0) - 280);
    const max = Math.max(
      SIDEBAR_MIN_WIDTH,
      Math.min(SIDEBAR_MAX_WIDTH, Math.floor(startWidth + room))
    );
    let width = Math.round(startWidth);
    let moved = false;
    // The terminals refit as each new width is drawn (the layout-resize effect).
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(
        SIDEBAR_MIN_WIDTH,
        Math.min(max, Math.round(startWidth + ev.clientX - startX))
      );
      if (next === width) return;
      width = next;
      moved = true;
      setSidebarWidth(next);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      if (!moved) return;
      window.electronAPI.setSidebarWidth(width).catch((err: unknown) => {
        console.warn("Could not save the sidebar's width", err);
      });
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  const setTheme = useCallback((next: ThemeName) => {
    setThemeState(next);
    document.documentElement.dataset.theme = next;
    void window.electronAPI.setTheme(next);
  }, []);

  // Subscribed before the initial values are fetched, so a push in between isn't
  // lost; for an instance a push has already touched, the push wins over the
  // snapshot. Nothing plays on arrival: only the bar's Play does (secretary-bar
  // Story 3).
  useEffect(() => {
    let live = true;
    let modePushed = false;
    const touched = new Set<string>();
    const offBrief = window.electronAPI.onSecretaryBrief((id, state) => {
      touched.add(id);
      setBriefs((prev) => applyBriefUpdate(prev, id, state));
    });
    const offMode = window.electronAPI.onSecretaryMode((enabled) => {
      modePushed = true;
      setSecretaryMode(enabled);
    });
    // On as main has it: saved on, and the `claude` CLI found.
    void window.electronAPI.getSecretarySettings().then((settings) => {
      if (live && !modePushed) setSecretaryMode(settings.secretaryMode && settings.claudeFound);
    });
    void window.electronAPI.getSecretaryBriefs().then((snapshot) => {
      if (live) setBriefs((prev) => mergeBriefSnapshot(prev, snapshot, touched));
    });
    return () => {
      live = false;
      offBrief();
      offMode();
    };
  }, []);

  // Listen for unread updates
  useEffect(() => {
    const handler = (e: Event) => {
      const { unread } = (e as CustomEvent).detail;
      setUnreadCounts(new Map(unread));
    };
    window.addEventListener("unread-update", handler);
    return () => window.removeEventListener("unread-update", handler);
  }, []);

  // The Dock icon carries the total, the way a chat app shows its unread count.
  let unreadTotal = 0;
  for (const n of unreadCounts.values()) unreadTotal += n;
  useEffect(() => {
    window.electronAPI.setDockBadge(unreadTotal);
  }, [unreadTotal]);

  // Dispatch PTY output to terminal views (no notification logic here)
  useEffect(() => {
    const cleanup = window.electronAPI.onPtyOutput((id, data) => {
      const event = new CustomEvent("pty-data", { detail: { id, data } });
      window.dispatchEvent(event);
      setHasOutput((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    });
    return cleanup;
  }, []);

  // Every attention event, "waiting" (finished) or "prompt" (needs you), for any
  // instance: chime, and one more on its red badge and the Dock's count. Nothing is
  // suppressed for the instance being watched, and nothing clears on a timer: the
  // alert stays until the builder acknowledges it (below) or reads it on a paired
  // phone. See audio/attentionPolicy.ts.
  useEffect(() => {
    const cleanup = window.electronAPI.onInstanceActivity((id) => {
      playMessageSound(id);
      const inst = instances.find((i) => i.id === id);
      if (inst) notify(id, inst.name);
    });
    return cleanup;
  }, [instances, notify]);

  // Read on a paired phone: opened there, or reporting while one shows it. Its red
  // dot and its share of the Dock's count go; main sends this right after the
  // activity it covers, so a count still in the debounce never lands. The chime
  // has played: the builder may be at the desk as well.
  useEffect(() => {
    return window.electronAPI.onInstanceReadOnPhone((id) => readOnPhone(id));
  }, [readOnPhone]);

  // A finished turn: its terminal shows the conclusion from the first line, so the
  // builder coming back at the chime starts reading there. Claude Code's classic
  // renderer and OpenCode; see shared/replyStart.ts.
  const instancesRef = useRef(instances);
  instancesRef.current = instances;
  useEffect(() => {
    return window.electronAPI.onInstanceActivity((id, type) => {
      if (type !== "waiting") return;
      showReplyOnFinish(id, instancesRef.current.find((i) => i.id === id)?.backend);
    });
  }, []);

  // Acknowledging the shown instance: any key press, or a click in its page.
  // Stops its chime and clears its red dot. Window focus alone clears nothing.
  //
  // Capture phase, because xterm handles keys on its own hidden textarea and some
  // components stop propagation, so a bubble-phase listener would miss input.
  useEffect(() => {
    const acknowledge = (e: Event) => {
      const id = selectedIdRef.current;
      if (!id || !acknowledgesShownInstance(e.target)) return;
      if (e instanceof KeyboardEvent && !keyAcknowledgesShownInstance(e)) return;
      stopMessageSound(id);
      markRead(id);
    };
    window.addEventListener("keydown", acknowledge, true);
    window.addEventListener("pointerdown", acknowledge, true);
    return () => {
      window.removeEventListener("keydown", acknowledge, true);
      window.removeEventListener("pointerdown", acknowledge, true);
    };
  }, [markRead]);

  // Listen for instance exit
  useEffect(() => {
    const cleanup = window.electronAPI.onInstanceExit((id) => {
      setInstances((prev) =>
        prev.map((inst) =>
          inst.id === id
            ? { ...inst, status: "stopped" as const, working: undefined }
            : inst
        )
      );
      setHasOutput((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    });
    return cleanup;
  }, []);

  useEffect(() => {
    window.electronAPI.isDevBuild().then(setIsDev);
  }, []);

  // A context figure main changed outside a turn (OpenCode's home screen).
  useEffect(() => {
    return window.electronAPI.onInstanceContextUsage((id, usage) => {
      setInstances((prev) =>
        prev.map((inst) =>
          inst.id === id ? { ...inst, contextUsage: usage ?? undefined } : inst
        )
      );
    });
  }, []);

  // An instance that started or stopped working on a turn: its avatar moves. A turn
  // starting also ends any wait to show the last one's conclusion, and is when a new
  // session's first message is in (main read it just before), so the list is asked.
  useEffect(() => {
    return window.electronAPI.onInstanceWorking((id, working) => {
      if (working) cancelReplyJump(id);
      setInstances((prev) =>
        prev.map((inst) =>
          inst.id === id ? { ...inst, working: working || undefined } : inst
        )
      );
      if (working) refreshContextUsage();
    });
  }, [refreshContextUsage]);

  // An instance whose alerts stopped (or started) working, and why.
  useEffect(() => {
    return window.electronAPI.onInstanceAlertsDegraded((id, degraded, reason) => {
      setInstances((prev) =>
        prev.map((inst) =>
          inst.id === id
            ? {
                ...inst,
                alertsDegraded: degraded || undefined,
                alertsDegradedReason: degraded ? reason : undefined,
              }
            : inst
        )
      );
    });
  }, []);

  // Listen for session-id matched (used by Resume Elsewhere button). The context
  // figure belongs to the session too: main dropped the old one's, so ask now rather
  // than show it until the next poll (opencode-v2 PRD Story 4: within 2s).
  useEffect(() => {
    const cleanup = window.electronAPI.onInstanceSessionId((id, sessionId) => {
      setInstances((prev) =>
        prev.map((inst) => (inst.id === id ? { ...inst, sessionId } : inst))
      );
      refreshContextUsage();
    });
    return cleanup;
  }, [refreshContextUsage]);

  // Compose box: Cmd+L (dispatched from TerminalView's key handler) summons the
  // box for a running instance. Gated here so the hotkey is a no-op for stopped
  // instances. Both backends drive their TUI over the same bracketed-paste + \r
  // channel, so the box works for claude and opencode alike. The box is per the
  // selected instance and mounted with key={selectedId}, so it always targets
  // selectedId.
  useEffect(() => {
    const handler = (e: Event) => {
      const { id } = (e as CustomEvent).detail;
      const inst = instances.find((i) => i.id === id);
      if (!inst || inst.status !== "running") {
        return;
      }
      setComposeOpen(true);
      // The box opens over the terminal, so a folded terminal comes back.
      setFoldedPane((p) => (p === "content" ? null : p));
    };
    window.addEventListener("compose-open", handler);
    return () => window.removeEventListener("compose-open", handler);
  }, [instances]);

  // Discard the draft when the selected instance changes: the box is keyed by
  // selectedId so it unmounts (cleaning up its temp images) and closing it here
  // ensures returning to the original instance shows an empty box (Story 5).
  useEffect(() => {
    setComposeOpen(false);
    setDiffTarget(null);
    // A stale reference must not reappear in another instance's box.
    setComposeSeed(null);
  }, [selectedId]);

  const closeCompose = useCallback(() => {
    setComposeOpen(false);
    if (selectedId) getTerminal(selectedId)?.focus();
  }, [selectedId]);

  // The Git section's "View" tag. One file at a time; opening another replaces it.
  const handleViewDiff = useCallback(
    (relPath: string, side: DiffSide, oldPath?: string) => {
      setDiffTarget({ relPath, side, oldPath });
    },
    []
  );

  const closeDiff = useCallback(() => {
    setDiffTarget(null);
    if (selectedId) getTerminal(selectedId)?.focus();
  }, [selectedId]);

  // Every change of selection, whatever made it (a row, a key, a jump, a new
  // session), is when that session was last used: the search box's Recent order
  // (epic session-search). Main saves it; the time it returns goes on the contact.
  useEffect(() => {
    if (!selectedId) return;
    const id = selectedId;
    void window.electronAPI
      .markSelected(id)
      .then((at) => {
        if (at === null) return;
        setInstances((prev) =>
          prev.map((inst) => (inst.id === id ? { ...inst, lastSelectedAt: at } : inst))
        );
      })
      .catch(() => {});
  }, [selectedId]);

  // "Ask agent" in the diff window: put the reference in the compose box and open
  // it. The diff window stays open — it isn't modal, and the question is usually
  // about what's still on screen.
  const handleAskAgent = useCallback((ref: string) => {
    setComposeSeed({ text: `${ref} `, nonce: Date.now() });
    setComposeOpen(true);
    setFoldedPane((p) => (p === "content" ? null : p));
  }, []);

  // Selecting a contact acknowledges that contact, never the one being left. It
  // plays nothing, red dot or not: briefs play from the secretary bar's Play.
  const handleSelect = useCallback(
    (id: string) => {
      selectionSeq.next();
      setSelectedId(id);
      // At once, for a jump counting from it before React draws it (jumpFrom).
      selectedIdRef.current = id;
      stopMessageSound(id);
      markRead(id);
    },
    [markRead]
  );

  // Where the unread keys and the "N notes" line count from: a jump's target while
  // it is still saving, so quick presses go on down the list (sessionJump).
  const pendingJumpRef = useRef<PendingJump | null>(null);
  const jumpOrigin = useCallback(
    () =>
      jumpFrom(pendingJumpRef.current, selectionSeq.current(), selectedIdRef.current, (id) =>
        instancesRef.current.some((i) => i.id === id)
      ),
    [selectionSeq]
  );

  // Show a session selected by anything but a click on its row: a bar's title, New's
  // Go to it, the unread keys and digits, the "N notes" line. What folds it away in
  // the sidebar opens first, for the sources that need it (sessionJump), so its row
  // is drawn when it is shown. These leave focus where it was, which may be the
  // terminal of the session being left: it loses the focus as the jump starts, and
  // the shown one takes it once React has drawn it, unless a dialog is open by then.
  const openSession = useCallback(
    // Resolves to whether it selected the session: false when overtaken.
    async (id: string, source: SelectSource): Promise<boolean> => {
      // A selection made while the folds were saving wins: this one then neither
      // selects nor takes the focus.
      return jumpUnlessOvertaken(selectionSeq, id, source, {
        pending: pendingJumpRef,
        leave: () => {
          const focused = document.activeElement;
          if (focused instanceof HTMLElement && leavesAtJumpStart(focused)) focused.blur();
        },
        changeFold,
        items: () => instancesRef.current,
        select: () => handleSelect(id),
        dialogOpen: () => document.querySelector(".dialog-overlay") !== null,
        focus: () => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          focusTerminalSoon(id);
        },
      });
    },
    [handleSelect, changeFold, selectionSeq]
  );

  // The search box (epic session-search): open or not, and what had the focus when
  // it opened, which gets it back when the box closes with no pick.
  const [searchOpen, setSearchOpen] = useState(false);
  const searchFocusRef = useRef<Element | null>(null);
  const openSearch = useCallback(() => {
    searchFocusRef.current = document.activeElement;
    setSearchOpen(true);
  }, []);
  const closeSearch = useCallback(() => {
    // An Esc held from the box never repeats into what gets the focus.
    swallowHeldKeyRepeats(window);
    flushSync(() => setSearchOpen(false));
    const back = searchFocusRef.current;
    searchFocusRef.current = null;
    if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus();
    else if (selectedIdRef.current) focusTerminalSoon(selectedIdRef.current);
  }, []);
  // The match a "Said in a session" pick couldn't be scrolled to, quoted above that
  // session's terminal until ✕ or another session is selected (Story 5).
  const [foundQuote, setFoundQuote] = useState<{ id: string; said: SaidFound } | null>(null);
  useEffect(() => {
    setFoundQuote((q) => (q && q.id !== selectedId ? null : q));
  }, [selectedId]);
  // A pick: the box goes first, synchronously, so the jump sees no dialog open and
  // gives the session's terminal the focus; an Enter held from the box is swallowed
  // there. What folds the session away opens (sessionJump, "search"). A match in
  // what was said is then shown: its row in a Claude Code classic terminal that still
  // holds it, else a quote of it. Once the terminal is drawn, so it has its size.
  const pickFromSearch = useCallback(
    (id: string, said?: SaidFound) => {
      swallowHeldKeyRepeats(window);
      flushSync(() => setSearchOpen(false));
      searchFocusRef.current = null;
      setFoundQuote(null);
      // The builder asked for this line: a turn's end waiting to show its conclusion
      // would scroll away from it once the terminal shows.
      if (said) cancelReplyJump(id);
      void openSession(id, "search").then((selected) => {
        // Overtaken by another selection, even one that ended on this session: that
        // one is the builder's choice now.
        if (!selected || !said || selectedIdRef.current !== id) return;
        // Any selection after this one, the same session's again included, wins.
        const seq = selectionSeq.current();
        setTimeout(() => {
          if (selectionSeq.current() !== seq || selectedIdRef.current !== id) return;
          const needle = saidNeedle(said.hit.text, said.words);
          if (needle && scrollToSaid(id, needle)) return;
          setFoundQuote({ id, said });
        }, LAND_DELAY_MS);
      });
    },
    [openSession, selectionSeq]
  );
  // ⌘F opens the box from anywhere, and closes it again. Not over another dialog:
  // what is half typed in it stays. Cmd chords never reach a terminal, so this takes
  // no key from one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const open = document.querySelector(".search-overlay") !== null;
      const other = document.querySelector(".dialog-overlay:not(.search-overlay)") !== null;
      const chord = searchChord(e, open, other);
      if (chord === "none") return;
      e.preventDefault();
      e.stopPropagation();
      if (chord === "close") closeSearch();
      else openSearch();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [openSearch, closeSearch]);

  // A new contact the builder will see: its project opens if folded (sessionJump,
  // "new"). `added` may not be in `instances` yet, so it is passed in.
  const revealNew = useCallback(
    (added: Instance) => {
      const items = [...instancesRef.current.filter((i) => i.id !== added.id), added];
      void changeFold((f) => foldForSelect(f, items, added.id, "new"));
    },
    [changeFold]
  );

  // The bar's "Got it", or a Finished brief played to the end on it (secretary-bar
  // Story 4): main marks that brief seen, red dot or not, and tells the phone; then
  // its session is read here as a click on it would read it. Only for the brief
  // read, by its seq: main or this window may have a newer one for the session by
  // then, and that one wasn't read.
  const briefsRef = useRef(briefs);
  briefsRef.current = briefs;
  const handleBriefRead = useCallback(
    (id: string, seq: number) => {
      if (!isReadableBrief(briefsRef.current, id, seq)) return;
      void window.electronAPI
        .secretarySeen(id, seq)
        .then((read) => {
          if (!read || !isReadableBrief(briefsRef.current, id, seq)) return;
          stopMessageSound(id);
          readFromBar(id);
        })
        .catch(() => {});
    },
    [readFromBar]
  );

  const handleNewInstance = useCallback(
    async (cwd: string, alias?: string, backend?: BackendName) => {
      const instance = await window.electronAPI.createInstance(
        cwd,
        alias,
        backend
      );
      setInstances((prev) => withNewContact(prev, instance));
      selectionSeq.next();
      setSelectedId(instance.id);
      revealNew(instance);
      setDialogOpen(false);
      playCoughSound();
      // A refused start still makes the contact, stopped with its reason: no pick.
      return instance.status === "running";
    },
    [revealNew]
  );

  // Drag-to-reorder. Only the intent is sent; the main process owns the order (it is
  // the contacts.json layout) and applies the move to what it has stored. Rendering
  // what comes back rather than updating optimistically keeps the two in step. A
  // move contacts.json refuses leaves main's order as it was, so the list stays too,
  // and the builder is told.
  const handleMove = useCallback(
    async (dragId: string, targetId: string, placeBefore: boolean) => {
      try {
        setInstances(await window.electronAPI.moveContact(dragId, targetId, placeBefore));
      } catch {
        window.alert(MOVE_FAILED);
      }
    },
    []
  );

  // One project drag (epic projects), sent and drawn the same way.
  const handleMoveProject = useCallback(
    async (dragCwd: string, targetCwd: string, placeBefore: boolean) => {
      try {
        setInstances(await window.electronAPI.moveProject(dragCwd, targetCwd, placeBefore));
      } catch {
        window.alert(MOVE_FAILED);
      }
    },
    []
  );

  // A fresh session in a project's folder from its header's "+" or a menu (epic
  // projects): no dialog, no alias. At the top of its project and shown, like a
  // contact just made with + New.
  const handleNewSessionInProject = useCallback(
    async (cwd: string, backend: BackendName): Promise<Instance | null> => {
      try {
        const instance = await window.electronAPI.newSessionInProject(cwd, backend);
        setInstances((prev) => withNewContact(prev, instance));
        selectionSeq.next();
        setSelectedId(instance.id);
        revealNew(instance);
        playCoughSound();
        return instance;
      } catch (err) {
        window.alert(ipcErrorMessage(err) || "Could not start the session.");
        return null;
      }
    },
    [revealNew]
  );

  const handleStart = useCallback(async (id: string) => {
    const instance = await window.electronAPI.startInstance(id);
    if (instance) {
      setInstances((prev) =>
        prev.map((inst) => (inst.id === id ? instance : inst))
      );
      selectionSeq.next();
      setSelectedId(id);
      playCoughSound();
    }
  }, []);

  const handleRestart = useCallback(async (id: string) => {
    cleanupTerminal(id);
    const newInstance = await window.electronAPI.restartInstance(id);
    if (newInstance) {
      setInstances((prev) =>
        prev.map((inst) => (inst.id === id ? newInstance : inst))
      );
      selectionSeq.next();
      setSelectedId(newInstance.id);
    }
  }, [selectionSeq]);

  // At the top of its project and shown, like a contact just made with + New.
  // Duplicate's choice (epic duplicate-options). The dialog's Enter would repeat
  // into the new contact's terminal once it has the focus, so held keys are
  // swallowed first.
  // An OpenCode fork waits on the service: if the builder has gone to another
  // session meanwhile (even and back), or opened the compose box, it joins the list
  // without taking them away from what they are doing there.
  const handleDuplicate = useCallback(async (id: string, choice: DuplicateChoice) => {
    swallowHeldKeyRepeats(window);
    const source = instancesRef.current.find((i) => i.id === id);
    const shownBefore = selectedIdRef.current;
    const movesBefore = selectionMovesRef.current;
    try {
      const instance =
        choice === "fork"
          ? await window.electronAPI.forkInstance(id)
          : await window.electronAPI.duplicateInstance(
              id,
              choice === "other" && source ? otherBackend(source.backend) : undefined
            );
      if (!instance) return;
      setInstances((prev) => withNewContact(prev, instance));
      const stayed =
        selectedIdRef.current === shownBefore &&
        selectionMovesRef.current === movesBefore &&
        !composeOpenRef.current;
      // Shown, and its project opened, only if the builder is still where they were.
      if (stayed) {
        selectionSeq.next();
        setSelectedId(instance.id);
        revealNew(instance);
      }
      playCoughSound();
    } catch (err) {
      window.alert(ipcErrorMessage(err) || "Could not duplicate the session.");
    }
  }, [revealNew]);

  const handleRename = useCallback(async (id: string, name: string) => {
    const renamed = await window.electronAPI.setAlias(id, name);
    if (!renamed) return;
    // The first message too: main drops it on a rename and reads it again when the
    // name goes back to the folder's, so a cleared name shows it at once.
    setInstances((prev) =>
      prev.map((inst) =>
        inst.id === id
          ? {
              ...inst,
              alias: renamed.alias,
              name: renamed.name,
              firstMessage: renamed.firstMessage,
            }
          : inst
      )
    );
  }, []);

  // Saves, replaces or (blank) clears a contact's note, and says whether it did:
  // main refuses (null) or its write fails (a rejection). Only the note is merged
  // in: the rest of the contact is owned by the event handlers.
  const handleSetNote = useCallback(async (id: string, text: string): Promise<boolean> => {
    let updated: Instance | null;
    try {
      updated = await window.electronAPI.setNote(id, text);
    } catch {
      return false;
    }
    if (!updated) return false;
    const note = updated.note;
    setInstances((prev) =>
      prev.map((inst) => (inst.id === id ? { ...inst, note } : inst))
    );
    // Cleared: it leaves the startup bar for good, so a note written later in the
    // run doesn't bring it back there.
    if (!note) {
      setStartupNoteIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
    return true;
  }, []);

  // Back to the shown session's terminal once a note button or the dialog is done
  // with, so the next keys go where they went before. A key still held from the
  // dialog (Enter on Save) would repeat into it, where an Enter can answer a
  // question, so its repeats are swallowed first, as after a file drop.
  const refocusShownTerminal = useCallback(() => {
    swallowHeldKeyRepeats(window);
    const id = selectedIdRef.current;
    if (id) focusTerminalSoon(id);
  }, []);

  const handleRemove = useCallback(
    (id: string) => {
      cleanupTerminal(id);
      cleanupShellTerminal(id);
      // Its count would stay on the Dock with nothing left to clear it.
      stopMessageSound(id);
      markRead(id);
      window.electronAPI.removeInstance(id);
      // Its project keeps its place, in the order main now stores (orderAfterRemove).
      setInstances((prev) => {
        const byId = new Map(prev.map((inst) => [inst.id, inst]));
        const order = orderAfterRemove(
          prev.map((inst) => inst.id),
          (key) => {
            const inst = byId.get(key);
            return inst && projectOf(inst);
          },
          id
        );
        return order.flatMap((key) => byId.get(key) ?? []);
      });
      setExpandedByInstance((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
      setOpenPathByInstance((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
      if (selectedId === id) {
        setSelectedId(null);
      }
    },
    [selectedId, markRead]
  );

  const handleExpandSection = useCallback(
    (sectionId: string) => {
      if (!selectedId) return;
      setExpandedByInstance((prev) => {
        const next = new Map(prev);
        next.set(selectedId, sectionId);
        return next;
      });
    },
    [selectedId]
  );

  const handleOpenPath = useCallback(
    (path: string) => {
      if (!selectedId) return;
      setOpenPathByInstance((prev) => {
        const next = new Map(prev);
        next.set(selectedId, path);
        return next;
      });
    },
    [selectedId]
  );

  // Open a file in the Markdown View AND expand the View section, in one action.
  // Used by the Git section's per-file "View" affordance for .md entries and by
  // clicking a .md path in the terminal.
  const handlePreviewInView = useCallback(
    (path: string) => {
      if (!selectedId) return;
      setOpenPathByInstance((prev) => {
        const next = new Map(prev);
        next.set(selectedId, path);
        return next;
      });
      setExpandedByInstance((prev) => {
        const next = new Map(prev);
        next.set(selectedId, "view");
        return next;
      });
    },
    [selectedId]
  );

  // Clicking a .md path in the terminal (TerminalView's link provider) opens
  // that file in the Markdown View and expands the View section — same action
  // as the Git section's per-file "View" affordance. Only acts on the event's
  // own instance so a click never targets the wrong toolbox.
  useEffect(() => {
    const handler = (e: Event) => {
      const { id, path } = (e as CustomEvent).detail;
      if (id !== selectedId || typeof path !== "string" || !path) return;
      handlePreviewInView(path);
    };
    window.addEventListener("md-open", handler);
    return () => window.removeEventListener("md-open", handler);
  }, [selectedId, handlePreviewInView]);

  const selectedInstance = selectedId
    ? instances.find((i) => i.id === selectedId)
    : null;
  const noteEditInstance = noteEditId
    ? instances.find((i) => i.id === noteEditId)
    : null;
  // The sidebar's list, grouped by project folder (shared/projectGroups.ts): what it
  // draws, and the order the keys and bars walk.
  const grouped = projectGroups(instances, unreadCounts, fold, selectedId);
  // In the sidebar's list order, folded sessions too. A contact drops out once its
  // note is cleared, and the bar goes when none is left.
  const instanceById = new Map(instances.map((inst) => [inst.id, inst]));
  const startupNotes = grouped.listOrder.flatMap((id) => {
    const inst = instanceById.get(id);
    return inst && startupNoteIds.has(id) && inst.note
      ? [{ id, name: inst.name, note: inst.note }]
      : [];
  });

  // Files dragged onto the window go into the selected contact's project (epic
  // file-drop): through the picker while the project has no default folder, else
  // through the dialog. A drop past the limits (shared/dropLimits.ts) gets only a
  // message. Nothing on the way writes to the session.

  // Drops are numbered as they come, so each one's report goes to its own message.
  const dropCountRef = useRef(0);
  const reportDrop = useCallback((drop: number, report: DropReport) => {
    setDropNotices((notices) => withDropReport(notices, drop, report));
  }, []);
  const dismissDrop = useCallback((drop: number) => {
    setDropNotices((notices) => notices.filter((n) => n.drop !== drop));
  }, []);

  // A drop between its release and its dialog or first picker. Another drop then
  // is ignored, as one is while the dialog is open.
  const dropBusyRef = useRef(false);
  // The keyboard while a drop holds it: where it was when the files were dropped
  // (the terminal, usually, or the compose box), and the hold's release.
  const dropKeysRef = useRef<{ was: HTMLElement | null; release: () => void } | null>(
    null
  );

  // At once on a drop, before anything is awaited: the folder lookup can be slow,
  // and a key typed or a paste meanwhile must reach no terminal or compose box.
  // Only the drop's dialog gets input, or the focus, until the hold is given back.
  const takeDropKeys = useCallback(() => {
    const was = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    was?.blur();
    dropKeysRef.current = {
      was,
      release: holdInput(
        window,
        (to) => to instanceof Element && to.closest(".file-drop-dialog") !== null
      ),
    };
  }, []);

  // The dialog or picker is gone, or the drop failed before either: the keys go
  // back where they were, else to the shown terminal as after the other dialogs,
  // and never a held key's repeats.
  const returnDropKeys = useCallback(() => {
    const keys = dropKeysRef.current;
    if (!keys) return;
    dropKeysRef.current = null;
    keys.release();
    swallowHeldKeyRepeats(window);
    if (keys.was?.isConnected && keys.was !== document.body) keys.was.focus();
    else if (selectedIdRef.current) getTerminal(selectedIdRef.current)?.focus();
  }, []);

  // Into `folder`, saved first as the project's default when asked. Never rejects:
  // every outcome, failures included, goes to the report.
  const copyDrop = useCallback(
    async (
      drop: number,
      target: Instance,
      sources: string[],
      folder: string,
      asDefault: boolean
    ) => {
      // "Copying…" only once the copy takes a moment; a quick one goes straight to
      // where the files went.
      const slow = setTimeout(() => reportDrop(drop, { kind: "copying" }), COPYING_DELAY_MS);
      try {
        if (asDefault) await window.electronAPI.setDropFolder(target.id, folder);
        const outcomes = await window.electronAPI.copyDropped(target.id, sources, folder);
        reportDrop(drop, { kind: "copied", outcomes });
      } catch (err) {
        reportDrop(drop, { kind: "error", message: ipcErrorMessage(err) });
      } finally {
        clearTimeout(slow);
      }
    },
    [reportDrop]
  );

  const handleFileDrop = useCallback(
    (files: File[], target: Instance) => {
      if (dropBusyRef.current) return;
      const drop = ++dropCountRef.current;
      const sources = files.map((f) => window.electronAPI.getPathForFile(f));
      if (!allOnDisk(sources)) {
        reportDrop(drop, { kind: "only-finder" });
        return;
      }
      dropBusyRef.current = true;
      takeDropKeys();
      void (async () => {
        const api = window.electronAPI;
        // For the message, should the lookups run out of time.
        let waitingOn: DropLookup = "focus";
        // When the drop is given up. Main brings the window forward only before
        // then: the call can reach it after the renderer has handed the keys back.
        const until = Date.now() + DROP_LOOKUP_DEADLINE_MS;
        try {
          // Everything up to the dialog, the picker or the past-limit message, while
          // the keyboard is held, under one deadline: a lookup that never returns
          // must not keep the keys. Only lookups in here; a late answer is dropped,
          // and acts on nothing.
          const { folder, items } = await withDeadline(async (signal) => {
            // Before the dialog or picker: Finder may still be the active app.
            await api.focusDropWindow(until);
            signal.throwIfAborted();
            waitingOn = "folder";
            const folder = await api.getDropFolder(target.id);
            signal.throwIfAborted();
            // The limits (Story 6), before the picker and the dialog. Folders and
            // the total size need the items; too many are refused by the count.
            if (sources.length > MAX_DROP_FILES) return { folder, items: [] };
            waitingOn = "items";
            return { folder, items: await api.describeDropped(sources) };
          }, DROP_LOOKUP_DEADLINE_MS);
          const next = dropStep(folder, target, sources.length, items);
          if (next.kind === "refuse") {
            returnDropKeys();
            reportDrop(drop, next.report);
            return;
          }
          // The picker has no deadline: the builder may take their time.
          if (next.kind === "pick") {
            const picked = await api
              .pickDropFolder(next.message, next.start)
              .finally(returnDropKeys);
            if (picked !== null) void copyDrop(drop, target, sources, picked, true);
            return;
          }
          setDropPrompt({
            drop,
            target,
            sources,
            items,
            folder: next.folder,
            display: next.display,
            picking: false,
          });
        } catch (err) {
          returnDropKeys();
          reportDrop(drop, {
            kind: "error",
            message:
              err instanceof DeadlineError
                ? lookupTooSlowMessage(waitingOn)
                : ipcErrorMessage(err),
          });
        } finally {
          dropBusyRef.current = false;
        }
      })();
    },
    [copyDrop, reportDrop, takeDropKeys, returnDropKeys]
  );
  const fileDrop = useFileDrop(selectedInstance ?? null, handleFileDrop);

  const closeDropPrompt = useCallback(() => {
    setDropPrompt(null);
    returnDropKeys();
  }, [returnDropKeys]);

  const putDropHere = () => {
    if (!dropPrompt || dropPrompt.picking) return;
    closeDropPrompt();
    void copyDrop(
      dropPrompt.drop,
      dropPrompt.target,
      dropPrompt.sources,
      dropPrompt.folder,
      false
    );
  };

  // The dialog's two pickers, both starting in the default folder. The dialog stays
  // up behind the picker. Cancelling copies nothing and leaves the default as it was.
  const pickForDrop = async (asDefault: boolean) => {
    if (!dropPrompt || dropPrompt.picking) return;
    const prompt = dropPrompt;
    setDropPrompt({ ...prompt, picking: true });
    const message = asDefault
      ? changeDefaultMessage(prompt.target.name)
      : somewhereElseMessage(prompt.display);
    try {
      const picked = await window.electronAPI
        .pickDropFolder(message, prompt.folder)
        .finally(closeDropPrompt);
      if (picked !== null) {
        void copyDrop(prompt.drop, prompt.target, prompt.sources, picked, asDefault);
      }
    } catch (err) {
      reportDrop(prompt.drop, { kind: "error", message: ipcErrorMessage(err) });
    }
  };

  // Backend of the currently selected instance drives the outer-chrome skin
  // (blue for claude, green for opencode). Backend is per-instance, so this
  // rides selection rather than the global <html data-theme>. Falls back to
  // claude when nothing is selected so the empty state keeps the classic look.
  const activeBackend: BackendName = selectedInstance?.backend ?? "claude";
  // The toolbox only exists for a selected session, so without one nothing is
  // folded and the terminal area fills the window.
  const folded = selectedInstance ? foldedPane : null;

  // Folding or unfolding a pane resizes the others, and terminals only refit
  // when told to. So does the secretary bar coming or going with the mode, and the
  // sidebar's width (a drag, or the saved one arriving at launch).
  // The note bar and the startup bar change the terminal's height too.
  const shownNote = selectedInstance?.note?.text;
  const startupNotesShown = startupNotes.length;
  useEffect(() => {
    window.dispatchEvent(new Event("layout-resize"));
  }, [sidebarFolded, sidebarWidth, folded, secretaryMode, shownNote, startupNotesShown]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
    <div
      className="app-container"
      data-backend={activeBackend}
      data-dev={isDev ? "true" : undefined}
    >
      <VersionBadge dev={isDev} />
      <ThemeToggle />
      {secretaryMode ? (
        <SecretaryBar
          briefs={briefs}
          instances={instances}
          onOpenSession={(id) => void openSession(id, "secretary")}
          onRead={handleBriefRead}
        />
      ) : null}
      {startupNotes.length > 0 && (
        <StartupNotesBar
          notes={startupNotes}
          onOpen={(id) => {
            // An Enter held on the item would repeat into the session's terminal.
            swallowHeldKeyRepeats(window);
            void openSession(id, "startup-notes");
          }}
          onClose={() => setStartupNoteIds(new Set())}
        />
      )}
      <div className="app-body">
        <ContactList
          instances={instances}
          grouped={grouped}
          updateFold={changeFold}
          jumpFrom={jumpOrigin}
          selectedId={selectedId}
          unreadCounts={unreadCounts}
          onSelect={handleSelect}
          onOpenSession={openSession}
          onNew={() => setDialogOpen(true)}
          onMove={handleMove}
          onMoveProject={handleMoveProject}
          onNewSession={handleNewSessionInProject}
          onStart={handleStart}
          onRestart={handleRestart}
          onRemove={handleRemove}
          onDuplicate={handleDuplicate}
          onRename={handleRename}
          onEditNote={setNoteEditId}
          onFind={openSearch}
          folded={sidebarFolded}
          onToggleFolded={() => setSidebarFolded((f) => !f)}
          width={sidebarWidth}
          onResizeStart={startSidebarResize}
        />
        {/* Hidden rather than unmounted: its terminals keep their scrollback. */}
        <main className="content" hidden={folded === "content"}>
          {selectedInstance && (
            <div className="content-header">
              <span className="content-header-name">
                {selectedInstance.name || ""}
              </span>
              <span
                className="content-header-backend"
                data-backend={selectedInstance.backend}
              >
                {selectedInstance.backend === "opencode"
                  ? "OpenCode"
                  : "Claude Code"}
              </span>
              <button
                type="button"
                className="content-header-note"
                onClick={() => setNoteEditId(selectedInstance.id)}
                title={
                  selectedInstance.note
                    ? "Edit your note on this session"
                    : "Leave a note on this session for later"
                }
              >
                {selectedInstance.note ? "Edit note" : "Note"}
                {/* The only pencil: on what edits a note, after its text. */}
                <span className="note-pencil" aria-hidden="true">
                  ✎
                </span>
              </button>
              <span className="content-header-status">
                {selectedInstance.status === "running" ? "Online" : "Offline"}
              </span>
            </div>
          )}
          {selectedInstance?.note && (
            <NoteBar
              note={selectedInstance.note}
              onEdit={() => setNoteEditId(selectedInstance.id)}
              onDone={() => {
                const id = selectedInstance.id;
                void handleSetNote(id, "").then((cleared) => {
                  if (!cleared) window.alert("Could not clear the note. It is still there.");
                });
                refocusShownTerminal();
              }}
            />
          )}
          {selectedInstance && foundQuote?.id === selectedInstance.id && (
            // A match the terminal can't be scrolled to: OpenCode and Claude's
            // fullscreen renderer scroll themselves, a stopped session has no screen
            // of it (session-search Story 5).
            <div className="found-bar" role="status">
              <span className="found-bar-label">Found here:</span>
              <q className="found-bar-text" title={foundQuote.said.hit.text}>
                {snippet(foundQuote.said.hit.text, foundQuote.said.words)}
              </q>
              <span className="found-bar-who">
                {saidBy(foundQuote.said.hit.who, selectedInstance.backend)}
                {foundQuote.said.hit.at ? ` · ${formatNoteTime(foundQuote.said.hit.at)}` : ""}
              </span>
              <button
                type="button"
                className="found-bar-close"
                title="Close"
                aria-label="Close"
                onClick={() => {
                  setFoundQuote(null);
                  refocusShownTerminal();
                }}
              >
                ✕
              </button>
            </div>
          )}
          {selectedInstance?.status === "running" && selectedInstance.alertsDegraded && (
            // PRD Story 6: say so rather than go quiet. No fallback guesses at the
            // state instead; see docs/specs/attention-alerts/prd.md. OpenCode has two
            // ways to fail (opencode-v2 Story 9). Keyed on the backend first: a reason
            // left out arrives as "hooks", which is never OpenCode's.
            selectedInstance.backend === "opencode" ? (
              selectedInstance.alertsDegradedReason === "service" ? (
                <div
                  className="alerts-degraded-bar"
                  title={
                    "OpenCode 2 runs sessions in one background service shared by every " +
                    "opencode, and Multi-Code listens to it to hear when a session finishes or " +
                    "needs you. Likely causes: the service was stopped or is restarting, or it " +
                    "was started with a different setup. This bar goes away by itself once " +
                    "Multi-Code reaches it again."
                  }
                >
                  Multi-Code can&apos;t reach OpenCode&apos;s background service, so it can&apos;t
                  tell you when this session finishes or needs you. Check on it yourself.
                </div>
              ) : (
                <div
                  className="alerts-degraded-bar"
                  title={
                    "Multi-Code loads a report-only plugin into the opencode terminals it starts, " +
                    "and that plugin tells it which session the terminal shows. This one never " +
                    "reported. Likely causes: an OPENCODE_CLI_CONFIG_CONTENT in Multi-Code's " +
                    "environment, or a cli.json Multi-Code couldn't read."
                  }
                >
                  Multi-Code&apos;s terminal plugin didn&apos;t load in this OpenCode, so Multi-Code
                  can&apos;t follow which session it shows. Check on it yourself.
                </div>
              )
            ) : (
              <div
                className="alerts-degraded-bar"
                title={
                  "Multi-Code hears when a session finishes or needs you through hooks it passes " +
                  "to claude at launch, and none have arrived from this one. Likely causes: " +
                  '"disableAllHooks": true in your Claude settings, or a managed policy that ' +
                  "allows only managed hooks."
                }
              >
                Hooks aren&apos;t running in this session, so Multi-Code can&apos;t tell you when it
                finishes or needs you. Check on it yourself.
              </div>
            )
          )}
          <div className="content-terminal">
            {instances.filter((i) => i.status === "running").length > 0 ? (
              instances
                .filter((i) => i.status === "running")
                .map((inst) => (
                  <TerminalView
                    key={inst.id}
                    instanceId={inst.id}
                    active={inst.id === selectedId}
                    backend={inst.backend}
                  />
                ))
            ) : (
              <div className="content-placeholder">
                Click &quot;+ New&quot; to create a Claude Code instance
              </div>
            )}
            {(() => {
              if (!selectedInstance) return null;
              if (selectedInstance.status === "stopped") {
                return (
                  <div className="content-offline-overlay">
                    <div className="content-offline-text">Offline</div>
                    {selectedInstance.startError ? (
                      // Why the last start launched nothing (OpenCode 1.x), with the
                      // fix in it. Selectable, so the upgrade command can be copied.
                      <div className="content-offline-error">
                        {selectedInstance.startError}
                      </div>
                    ) : null}
                  </div>
                );
              }
              if (
                selectedInstance.status === "running" &&
                !hasOutput.has(selectedInstance.id)
              ) {
                const label =
                  selectedInstance.backend === "opencode"
                    ? "OpenCode"
                    : "Claude Code";
                return (
                  <div className="content-starting-overlay">
                    <div className="content-spinner" />
                    <div className="content-starting-text">
                      Starting {label}…
                    </div>
                  </div>
                );
              }
              return null;
            })()}
            {(() => {
              if (
                !composeOpen ||
                !selectedInstance ||
                selectedInstance.status !== "running"
              ) {
                return null;
              }
              return (
                <ComposeBox
                  key={selectedInstance.id}
                  instanceId={selectedInstance.id}
                  onClose={closeCompose}
                  seed={composeSeed}
                />
              );
            })()}
          </div>
        </main>
        {folded === "content" && (
          <button
            type="button"
            className="fold-strip"
            onClick={() => setFoldedPane(null)}
            title="Show the terminal"
            aria-label="Show the terminal"
          >
            ›
          </button>
        )}

        {(() => {
          if (!selectedInstance) return null;
          const isOffline = selectedInstance.status === "stopped";
          return (
            <>
              {folded === null && (
                <div
                  className="resizer"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    const startX = e.clientX;
                    const startWidth = toolboxWidth;
                    let raf = 0;
                    const dispatchLayoutResize = () => {
                      if (raf) return;
                      raf = requestAnimationFrame(() => {
                        raf = 0;
                        window.dispatchEvent(new Event("layout-resize"));
                      });
                    };
                    // The sidebar is narrower when folded, which leaves the toolbox
                    // more room to grow into.
                    const sidebarWidth =
                      document.querySelector(".sidebar")?.getBoundingClientRect()
                        .width ?? 0;
                    const onMove = (ev: MouseEvent) => {
                      const delta = startX - ev.clientX;
                      const next = Math.max(
                        280,
                        Math.min(
                          window.innerWidth - 280 - sidebarWidth,
                          startWidth + delta
                        )
                      );
                      setToolboxWidth(next);
                      dispatchLayoutResize();
                    };
                    const onUp = () => {
                      document.removeEventListener("mousemove", onMove);
                      document.removeEventListener("mouseup", onUp);
                      document.body.style.cursor = "";
                      document.body.style.userSelect = "";
                      if (raf) cancelAnimationFrame(raf);
                      // Final fit after resize finishes
                      window.dispatchEvent(new Event("layout-resize"));
                    };
                    document.addEventListener("mousemove", onMove);
                    document.addEventListener("mouseup", onUp);
                    document.body.style.cursor = "col-resize";
                    document.body.style.userSelect = "none";
                  }}
                >
                  {/* Each tab sits on the edge of the pane it folds and points the
                      way that pane goes. */}
                  <button
                    type="button"
                    className="fold-tab"
                    data-edge="content"
                    // Not the start of a drag.
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setFoldedPane("content")}
                    title="Hide the terminal, the toolbox takes its room"
                    aria-label="Hide the terminal"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="fold-tab"
                    data-edge="toolbox"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setFoldedPane("toolbox")}
                    title="Hide the toolbox"
                    aria-label="Hide the toolbox"
                  >
                    ›
                  </button>
                </div>
              )}
              {folded === "toolbox" && (
                <button
                  type="button"
                  className="fold-strip"
                  data-pane="toolbox"
                  onClick={() => setFoldedPane(null)}
                  title="Show the toolbox"
                  aria-label="Show the toolbox"
                >
                  ‹
                </button>
              )}
              <Toolbox
                instance={selectedInstance}
                expandedSection={
                  isOffline
                    ? ""
                    : (expandedByInstance.get(selectedInstance.id) ??
                      DEFAULT_EXPANDED_SECTION)
                }
                onExpandSection={isOffline ? () => {} : handleExpandSection}
                openPath={openPathByInstance.get(selectedInstance.id) ?? ""}
                onOpenPath={isOffline ? () => {} : handleOpenPath}
                onPreviewInView={isOffline ? () => {} : handlePreviewInView}
                onViewDiff={handleViewDiff}
                // With the terminal folded, the toolbox fills the window.
                width={folded === "content" ? null : toolboxWidth}
                hidden={folded === "toolbox"}
              />
            </>
          );
        })()}
      </div>

      {/* Mounted only while open, so each opening starts empty. */}
      {searchOpen && (
        <SessionSearch
          instances={grouped.listOrder.flatMap((id) => instanceById.get(id) ?? [])}
          unreadCounts={unreadCounts}
          selectedId={selectedId}
          colorOf={colorsByProject([...grouped.running, ...grouped.stopped])}
          onPick={pickFromSearch}
          onClose={closeSearch}
        />
      )}

      {/* Mounted only while open, so each opening starts from the saved text. */}
      {noteEditInstance && (
        <NoteDialog
          key={noteEditInstance.id}
          sessionName={noteEditInstance.name}
          initialText={noteEditInstance.note?.text ?? ""}
          onClose={() => {
            setNoteEditId(null);
            refocusShownTerminal();
          }}
          onSave={async (text) => {
            const saved = await handleSetNote(noteEditInstance.id, text);
            if (saved) {
              setNoteEditId(null);
              refocusShownTerminal();
            }
            return saved;
          }}
        />
      )}

      <NewInstanceDialog
        open={dialogOpen}
        instances={instances}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleNewInstance}
        onGoTo={(id) => {
          setDialogOpen(false);
          void openSession(id, "go-to");
        }}
      />

      {/* No key on purpose: pointing the window at another file re-fetches inside
          the same window, keeping wherever the user moved and sized it. */}
      {diffTarget && selectedInstance && (
        <DiffWindow
          instanceId={selectedInstance.id}
          cwd={selectedInstance.cwd}
          relPath={diffTarget.relPath}
          side={diffTarget.side}
          oldPath={diffTarget.oldPath}
          running={selectedInstance.status === "running"}
          onClose={closeDiff}
          onAskAgent={handleAskAgent}
        />
      )}

      {dropPrompt && (
        <FileDropDialog
          project={dropPrompt.target.name}
          folder={dropPrompt.display}
          items={dropPrompt.items}
          picking={dropPrompt.picking}
          onPutHere={putDropHere}
          onSomewhereElse={() => void pickForDrop(false)}
          onChangeDefault={() => void pickForDrop(true)}
          onClose={closeDropPrompt}
        />
      )}

      <DropMessage notices={dropNotices} onDismiss={dismissDrop} />
      <DropOverlay state={fileDrop} />
    </div>
    </ThemeContext.Provider>
  );
}
