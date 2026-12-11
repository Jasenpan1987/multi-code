import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { ConfirmDialog } from "./ConfirmDialog";
import { Avatar } from "./Avatar";
import { RenameSessionDialog } from "./RenameSessionDialog";
import { DuplicateDialog } from "./DuplicateDialog";
import type { DuplicateChoice } from "./duplicateOptions";
import { vsCodeErrorMessage } from "./QuickActionsSection";
import { contextFillHue, formatContextPercent, formatTokens } from "./formatTokens";
import { dropIntent, inPreviewOrder, slotMove } from "./contactOrder";
import { hotkeyTargets, listenForContactHotkeys, nextUnread } from "./contactHotkeys";
import { clip, firstLine, formatNoteTime, nextNoted, notesLabel } from "./sessionNotes";
import { swallowHeldKeyRepeats } from "./dropFlow";
import { headerColors, type ProjectColors } from "./projectColors";
import {
  HIDE_STOPPED_LABEL,
  HIDE_STOPPED_TITLE,
  foldAllOthers,
  headerTitle,
  hiddenUnread,
  memberRowName,
  newSessionChoices,
  projectNameSplitter,
  setStoppedShown,
  showStoppedLabel,
  showStoppedTitle,
  stoppedProjectsTitle,
  worktreeTag,
  toggleProjectFold,
  toggleStoppedProjects,
  unfoldAll,
  type SplitName,
} from "./projectRows";
import type { FoldChange } from "../hooks/useSidebarFold";
import type { SelectSource } from "./sessionJump";
import {
  type GroupedList,
  type ProjectGroup,
} from "../../shared/projectGroups";
import type {
  BackendAvailability,
  BackendName,
  ContextUsage,
  Instance,
} from "../../shared/types";

// The row shows an abbreviated count, plus a percentage **only when the window size
// is actually known**; the exact figures, the model and the age go in the tooltip.
// Neither CLI records the window in its transcript, so it is resolved from the user's
// own config and is often unavailable — a session with no denominator shows the bare
// count rather than a guessed percentage.
function contextTitle(usage: ContextUsage): string {
  const parts = [`${usage.inputTokens.toLocaleString()} tokens in context`];
  if (usage.contextWindow) {
    parts.push(`of ${usage.contextWindow.toLocaleString()}`);
  }
  if (usage.model) parts.push(usage.model);
  if (usage.updatedAt > 0) {
    parts.push(`as of ${new Date(usage.updatedAt).toLocaleTimeString()}`);
  }
  return parts.join(" · ");
}

// A project's name with the start other projects share drawn apart, so that start
// gives way first when the sidebar cuts the name (projectNameSplitter).
function ProjectName({ parts, className }: { parts: SplitName; className: string }) {
  if (!parts.shared) return <span className={className}>{parts.own}</span>;
  return (
    <span className={`${className} split-name`}>
      {/* A cut text always keeps its first letter, which crowds out the "…"; the
          zero-width space is that letter, so only "…" shows. */}
      <span className="name-shared">{"\u200B" + parts.shared}</span>
      <span className="name-own">{parts.own}</span>
    </span>
  );
}

// The name, or one of its parts, ends in an ellipsis. CSS can't tell.
function isCut(name: HTMLElement): boolean {
  return [name, ...name.querySelectorAll<HTMLElement>("span")].some(
    (el) => el.scrollWidth > el.clientWidth
  );
}

// The percentage *replaces* the count rather than joining it, and only because of
// space: showing both ("275k · 27%") pushed the project name down to two characters
// at the current sidebar width, which defeats the point of a contact list. The exact
// count and the window are in the tooltip either way.
//
// Sessions whose window can't be resolved keep the bare count — that is the whole
// distinction this feature rests on.
function contextLabel(usage: ContextUsage): string {
  const percent = formatContextPercent(usage.inputTokens, usage.contextWindow);
  return percent || formatTokens(usage.inputTokens);
}

// Absent when the window isn't known, so nothing is tinted on a guess.
function fillBand(usage: ContextUsage): string | undefined {
  if (!usage.contextWindow) return undefined;
  const ratio = usage.inputTokens / usage.contextWindow;
  if (ratio >= 0.9) return "high";
  if (ratio >= 0.7) return "medium";
  return "low";
}

// The note mark's tooltip: when, and the start of the note.
function noteTitle(inst: Instance): string {
  if (!inst.note) return "";
  return `Your note, ${formatNoteTime(inst.note.writtenAt)}:\n${clip(inst.note.text, 200)}`;
}

// Two digits at most, so the badge stays a small circle.
function formatUnread(count: number): string {
  return count > 99 ? "99+" : String(count);
}

// What is being dragged, and the list as drawn meanwhile (PRD v1.7, B4; contactOrder):
// one session, among the rows of its project in its own state, or a whole project, by
// its header, among the projects of its section. `start` is that scope top to bottom
// when the drag began and `order` where the gap has taken it since; `slot` draws the
// dragged one as the gap, once the browser has taken the drag's picture.
type Drag = (
  | { kind: "session"; cwd: string; status: Instance["status"] }
  | { kind: "project"; section: Section }
) & {
  /** The row's id, or the project's folder. */
  key: string;
  start: readonly string[];
  order: readonly string[];
  slot: boolean;
};

// The drag's own data type: not text, so a text field it is let go over takes nothing,
// and the list's handlers tell it from files dragged in from Finder.
const DRAG_TYPE = "application/x-multi-code-sidebar";

// A drag event of the list's own drag, while one is on. Only its own: files dragged in
// from Finder must never drop as a move, whatever state a drag left behind.
function ownDrag(e: React.DragEvent, drag: Drag | null): drag is Drag {
  return drag !== null && e.dataTransfer.types.includes(DRAG_TYPE);
}

// How long a row or project takes to slide aside for the gap, as in the mock.
const SLIDE_MS = 140;

// Each sliding element's one listener for the end of its slide, so a slide cut short
// by the next one leaves none behind.
const slideEnds = new WeakMap<HTMLElement, AbortController>();

// What the drag moves, by key: the rows of its scope, or the blocks of its section's
// projects. Only these slide; a project's rows ride along with its block.
function dragTargets(list: HTMLElement, drag: Drag): Map<string, HTMLElement> {
  const scope = new Set(drag.start);
  const found = new Map<string, HTMLElement>();
  const selector = drag.kind === "session" ? ".contact-item[data-id]" : ".project-group[data-cwd]";
  for (const el of list.querySelectorAll<HTMLElement>(selector)) {
    const key = drag.kind === "session" ? el.dataset.id : el.dataset.cwd;
    if (key !== undefined && scope.has(key)) found.set(key, el);
  }
  return found;
}

// An element's top inside the list's content, from layout alone: offsetTop leaves out
// the slides' transforms, so a row in mid-slide never sends the gap back and forth.
// The list is positioned, so the chain ends there.
function layoutTop(el: HTMLElement, list: HTMLElement): number {
  let top = 0;
  for (let at: Element | null = el; at instanceof HTMLElement && at !== list; at = at.offsetParent) {
    top += at.offsetTop;
  }
  return top;
}

type Section = "running" | "stopped";

// An open menu: a row's right-click, a header's right-click, or a header's "+".
type Menu =
  | { kind: "session"; x: number; y: number; instanceId: string }
  | { kind: "project"; x: number; y: number; cwd: string }
  // `flipY`: the header's top, which the "+" menu opens upward from near the bottom.
  | { kind: "add"; x: number; y: number; flipY?: number; cwd: string };

type Availability = Readonly<Record<BackendName, BackendAvailability | null>>;
const UNCHECKED: Availability = { claude: null, opencode: null };

interface ContactListProps {
  instances: Instance[];
  // `instances` grouped by project folder, under the folds (App; projectGroups).
  grouped: GroupedList<Instance>;
  // Changes the folds; main keeps them (useSidebarFold, held by App). Only ever
  // called for the builder's own clicks: an alert never folds or unfolds anything.
  updateFold: (change: FoldChange) => Promise<boolean>;
  selectedId: string | null;
  // Unread alerts per contact; absent means none.
  unreadCounts: ReadonlyMap<string, number>;
  // A click on a row.
  onSelect: (id: string) => void;
  // A session selected by a key or the "N notes" line: App opens what folds it
  // away, shows it and gives its terminal the focus (sessionJump).
  onOpenSession: (id: string, source: SelectSource) => void;
  // The session the unread keys and the "N notes" line count from: a jump's target
  // while it is still saving, else the one shown (sessionJump's jumpFrom).
  jumpFrom: () => string | null;
  onNew: () => void;
  onStart: (id: string) => void;
  onRestart: (id: string) => void;
  onRemove: (id: string) => void;
  // A new contact on the same project: a fork of this one's session, a fresh session,
  // or a fresh session with the other tool (epic duplicate-options).
  onDuplicate: (id: string, choice: DuplicateChoice) => void;
  // The name this list shows; blank goes back to the folder name.
  onRename: (id: string, name: string) => void;
  // Opens the note dialog for this contact (epic session-notes).
  onEditNote: (id: string) => void;
  // One session drag, as an intent: `dragId` before or after `targetId`, both in one
  // project. Main applies it inside the project (moveInProject). Settles once the
  // list main sends back is drawn, or the move is refused.
  onMove: (dragId: string, targetId: string, placeBefore: boolean) => Promise<void>;
  // One project drag, as an intent: dragCwd's project before or after targetCwd's.
  onMoveProject: (dragCwd: string, targetCwd: string, placeBefore: boolean) => Promise<void>;
  // A fresh session in a project's folder, from a header's "+" or a menu, with no
  // dialog. Resolves to it once it is listed and shown, or null when it can't start.
  onNewSession: (cwd: string, backend: BackendName) => Promise<Instance | null>;
  // Folded to a thin strip that unfolds it again; see the fold rules in App.
  folded: boolean;
  onToggleFolded: () => void;
  // Unfolded, the list is this many pixels wide, and a drag of its right edge
  // resizes it: App does the maths and saves the width once the drag ends.
  width: number;
  onResizeStart: (e: React.MouseEvent<HTMLElement>) => void;
}

export function ContactList({
  instances,
  grouped,
  updateFold,
  selectedId,
  unreadCounts,
  onSelect,
  onOpenSession,
  jumpFrom,
  onNew,
  onStart,
  onRestart,
  onRemove,
  onDuplicate,
  onRename,
  onEditNote,
  onMove,
  onMoveProject,
  onNewSession,
  folded,
  onToggleFolded,
  width,
  onResizeStart,
}: ContactListProps) {
  const [contextMenu, setContextMenu] = useState<Menu | null>(null);
  // Whether each tool can start, for the new-session items: asked each time a menu
  // with them opens, so a tool installed meanwhile is offered at once.
  const [availability, setAvailability] = useState<Availability>(UNCHECKED);
  const availabilityAsk = useRef(0);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  // The Remove waiting for the builder to confirm it.
  const [confirm, setConfirm] = useState<{
    action: "remove";
    instanceId: string;
  } | null>(null);
  // What is being dragged and where its gap is, so the builder sees the result before
  // letting go. Mirrored in a ref for the drag's events, which can come faster than
  // React draws.
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragNow = useRef<Drag | null>(null);
  const setDragNow = (next: Drag | null) => {
    dragNow.current = next;
    if (!next) dragSource.current = null;
    setDrag(next);
  };
  // A drop's order, drawn until main's answer is, so no frame shows the old order.
  const [settling, setSettling] = useState<Drag | null>(null);
  // Set by a drop on the list; a drag that ends without one (Esc, or let go outside
  // the list) slides everything back.
  const dropped = useRef(false);
  // The element the drag started on. Its dragend is what ends the drag, so the drag
  // also ends once that element is off the page (the layout effect below).
  const dragSource = useRef<HTMLElement | null>(null);
  // Where the drag's targets were on screen before a change moved them, for the slide.
  const slideFrom = useRef<{ drag: Drag; tops: Map<string, number> } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The bubble beside the row or header under the pointer, in viewport coordinates:
  // a row's full name, when the sidebar cuts it short; for a header, the project by
  // its folder, whose name and lines are read as it is drawn, so a fold under the
  // pointer shows at once.
  const [nameTip, setNameTip] = useState<{
    lines: string[];
    project?: string;
    left: number;
    top: number;
  } | null>(null);

  // Grouped by project folder (epic projects): projects with a running session, then
  // "Stopped projects"; inside each, running sessions first, then stopped, each in
  // stored order. Only the view: `instances` stays in stored order, which drags
  // change, so a project whose last session stops comes back to its place.
  const { listOrder } = grouped;

  // Cmd+1…9 and the digits shown while Cmd is held, and Option+Shift+Up/Down;
  // see contactHotkeys. The digits go to the rows in sight, top to bottom.
  const [showHotkeys, setShowHotkeys] = useState(false);
  const hotkeyIds = hotkeyTargets(grouped.visibleRows.map((id) => ({ id })));
  // Over every project in the list, folded or not, so a name splits the same way
  // whichever projects are in sight.
  const splitName = projectNameSplitter([...grouped.running, ...grouped.stopped].map((g) => g.name));
  // For the key listener, subscribed once.
  const hotkeyRef = useRef({ hotkeyIds, listOrder, unreadCounts, jumpFrom, onOpenSession });
  hotkeyRef.current = { hotkeyIds, listOrder, unreadCounts, jumpFrom, onOpenSession };

  // Before the folded return: the keys still switch with the list folded away.
  useEffect(
    () =>
      listenForContactHotkeys(window, {
        targets: () => hotkeyRef.current.hotkeyIds,
        unreadTarget: (step) => {
          const { listOrder: order, unreadCounts: unread, jumpFrom: from } = hotkeyRef.current;
          // Every session in list order, folded ones too: App opens what folds the
          // target away. A second press while the first jump saves goes on from its
          // target.
          return nextUnread(order, unread, from(), step);
        },
        // A click on a row takes focus out of the terminal, a key doesn't: the
        // hidden terminal of the contact being left would get what is typed next.
        // So App gives the shown one the focus once React has drawn it.
        select: (id, by) => hotkeyRef.current.onOpenSession(id, by),
        showHints: setShowHotkeys,
        paused: () => document.querySelector(".dialog-overlay") !== null,
      }),
    []
  );

  // Before a change that moves the drag's targets: where they are on screen now,
  // mid-slide included, so a slide picks up where the last one is.
  const markSlide = (d: Drag) => {
    const list = listRef.current;
    if (!list) return;
    const tops = new Map<string, number>();
    for (const [key, el] of dragTargets(list, d)) tops.set(key, el.getBoundingClientRect().top);
    slideFrom.current = { drag: d, tops };
  };

  // Each target the last change moved slides from where it was to where it is
  // (FLIP): set back by the difference, then let go with a transition.
  const slide = () => {
    const list = listRef.current;
    const from = slideFrom.current;
    if (!list || !from) return;
    slideFrom.current = null;
    for (const [key, el] of dragTargets(list, from.drag)) {
      const top = from.tops.get(key);
      if (top === undefined) continue;
      // Measured without a slide still under way, which would be counted twice: the
      // recorded top has it already.
      slideEnds.get(el)?.abort();
      el.style.transition = "none";
      el.style.transform = "";
      const dy = top - el.getBoundingClientRect().top;
      if (dy === 0) {
        el.style.transition = "";
        continue;
      }
      el.style.transform = `translateY(${dy}px)`;
      // Lays the start out, so the transition runs from it.
      void el.offsetHeight;
      el.style.transition = `transform ${SLIDE_MS}ms ease`;
      el.style.transform = "";
      const ends = new AbortController();
      slideEnds.set(el, ends);
      // Ended or cut short; its own slide only, not a child's transition bubbling up.
      const settle = (ev: TransitionEvent) => {
        if (ev.target !== el || ev.propertyName !== "transform") return;
        el.style.transition = "";
        ends.abort();
      };
      el.addEventListener("transitionend", settle, { signal: ends.signal });
      el.addEventListener("transitioncancel", settle, { signal: ends.signal });
    }
  };

  useLayoutEffect(() => {
    slide();
    // A drag that can't go on ends here, sliding back as for Esc: the element it
    // started on left the page (its project moved to the other section and was drawn
    // anew there, or the sidebar folded), so its dragend never comes; or the session
    // dragged started or stopped, so the rows it was among are no longer its own.
    const d = dragNow.current;
    if (!d) return;
    const session = d.kind === "session" ? instances.find((i) => i.id === d.key) : undefined;
    if (dragSource.current?.isConnected && (d.kind === "project" || session?.status === d.status)) {
      return;
    }
    markSlide(d);
    setDragNow(null);
  });

  const endDrag = () => {
    const d = dragNow.current;
    if (!d) return;
    // No drop on the list: everything slides back to the order before the drag.
    if (!dropped.current) markSlide(d);
    setDragNow(null);
  };

  if (folded) {
    // Still `.sidebar`, so a click here never acknowledges the shown session
    // (attentionPolicy). The dot says some session is waiting, without unfolding.
    return (
      <aside className="sidebar folded">
        <button
          type="button"
          className="fold-strip"
          onClick={onToggleFolded}
          title="Show the session list"
          aria-label="Show the session list"
        >
          ›
          {unreadCounts.size > 0 && <span className="fold-strip-dot" />}
        </button>
      </aside>
    );
  }

  const sectionCwds = (section: Section) =>
    (section === "running" ? grouped.running : grouped.stopped).map((g) => g.cwd);
  // Every project, top to bottom: each has a header (PRD v1.7).
  const headerCwds = [...grouped.running, ...grouped.stopped].map((g) => g.cwd);
  const groupAt = (cwd: string) =>
    [...grouped.running, ...grouped.stopped].find((g) => g.cwd === cwd);
  // Each header's colour, top to bottom: its folder's own, or the next where it would
  // match the header above (projectColors).
  const colorOf = new Map<string, ProjectColors>(
    headerColors(headerCwds).map((c, i) => [headerCwds[i], c])
  );

  const openMenu = (menu: Menu, withNewSessions: boolean) => {
    setNameTip(null);
    setContextMenu(menu);
    if (!withNewSessions) return;
    const ask = ++availabilityAsk.current;
    setAvailability(UNCHECKED);
    for (const backend of ["claude", "opencode"] as const) {
      void window.electronAPI
        .backendAvailability(backend)
        .catch((): BackendAvailability => ({ ok: false, reason: "missing" }))
        .then((answer) => {
          // A menu opened again since asks again; this answer is for the old one.
          if (availabilityAsk.current === ask) {
            setAvailability((prev) => ({ ...prev, [backend]: answer }));
          }
        });
    }
  };

  // A fresh session in that folder, no dialog. App shows it and opens its project if
  // folded, as for any new session.
  const startNewSession = (cwd: string, backend: BackendName) => {
    void onNewSession(cwd, backend);
  };

  const newSessionItems = (cwd: string): ContextMenuItem[] =>
    newSessionChoices(availability).map((choice) => ({
      label: choice.label,
      detail: choice.detail,
      disabled: choice.disabled,
      onClick: () => startNewSession(cwd, choice.backend),
    }));

  const openInVSCode = async (cwd: string) => {
    const result = await window.electronAPI.openInVSCode(cwd);
    if (!result.ok) window.alert(vsCodeErrorMessage(result.error));
  };

  const contextInstance =
    contextMenu?.kind === "session"
      ? instances.find((i) => i.id === contextMenu.instanceId)
      : null;
  const renameInstance = renameId
    ? instances.find((i) => i.id === renameId)
    : null;
  const confirmInstance = confirm
    ? instances.find((i) => i.id === confirm.instanceId)
    : null;
  const duplicateInstance = duplicateId
    ? instances.find((i) => i.id === duplicateId)
    : null;
  const noted = new Set(instances.filter((i) => i.note).map((i) => i.id));

  // The "N notes" line: the next noted session after the shown one, in list order,
  // folded ones too; App opens what folds it away and gives its terminal the focus,
  // as for the unread keys. An Enter held on the line would repeat into it, so its
  // repeats are swallowed.
  const openNextNoted = () => {
    const id = nextNoted(listOrder, noted, jumpFrom());
    if (!id) return;
    swallowHeldKeyRepeats(window);
    onOpenSession(id, "notes");
  };

  // The drawn order: a drag's, or a drop's until main's answer is drawn.
  const preview = drag ?? settling;

  // A drag's scope as the list is now: its section's projects, or its project's rows
  // drawn in the dragged session's state.
  const scopeNow = (d: Drag): string[] => {
    if (d.kind === "project") return sectionCwds(d.section);
    const g = groupAt(d.cwd);
    return g ? g.shown.filter((s) => s.status === d.status).map((s) => s.id) : [];
  };

  const startDrag = (e: React.DragEvent<HTMLElement>, next: Drag) => {
    // A row's dragstart stops here, so nothing its project's block may handle takes it.
    e.stopPropagation();
    dragSource.current = e.currentTarget;
    setNameTip(null);
    dropped.current = false;
    setDragNow(next);
    e.dataTransfer.effectAllowed = "move";
    // Some data is required or the drag is cancelled.
    e.dataTransfer.setData(DRAG_TYPE, next.key);
    // The gap only once the browser has the drag's picture, or the picture is the gap.
    setTimeout(() => {
      const d = dragNow.current;
      if (d && d.key === next.key && !d.slot) setDragNow({ ...d, slot: true });
    }, 0);
  };

  // Anywhere over the list takes the drop, so letting go keeps the gap where it is;
  // without preventDefault the drop never fires. The gap moves past the target under
  // the pointer once the pointer is beyond its middle (slotMove), by layout position.
  const overList = (e: React.DragEvent<HTMLDivElement>) => {
    const d = dragNow.current;
    if (!ownDrag(e, d)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const list = e.currentTarget;
    const y = e.clientY - list.getBoundingClientRect().top - list.clientTop + list.scrollTop;
    for (const [key, el] of dragTargets(list, d)) {
      const top = layoutTop(el, list);
      if (y < top || y >= top + el.offsetHeight) continue;
      const order = slotMove(d.order, d.key, key, y, top + el.offsetHeight / 2);
      if (order !== d.order) {
        markSlide(d);
        setDragNow({ ...d, order });
      }
      return;
    }
  };

  // Letting go over the list: the gap's place, sent as one intent. Main applies it
  // to the order it has stored (moveInstance, moveProject).
  const dropOnList = (e: React.DragEvent<HTMLDivElement>) => {
    const d = dragNow.current;
    if (!ownDrag(e, d)) return;
    e.preventDefault();
    dropped.current = true;
    setDragNow(null);
    const intent = dropIntent(d.start, d.order, d.key, scopeNow(d));
    if (!intent) return;
    const settle = { ...d, slot: false };
    setSettling(settle);
    const sent =
      d.kind === "session"
        ? onMove(d.key, intent.targetKey, intent.placeBefore)
        : onMoveProject(d.key, intent.targetKey, intent.placeBefore);
    void sent.finally(() => setSettling((now) => (now === settle ? null : now)));
  };

  // One session's row, under its project's header: indented, named by the session
  // itself (memberRowName). Drags among its project's rows in its own state: a running
  // row let go among stopped ones would go back up at once.
  const renderRow = (inst: Instance, g: ProjectGroup<Instance>) => {
    const label = memberRowName(inst);
    // In a git worktree: its folder, small and grey after the name (PRD v1.3, B1).
    // Inside the name's own line, so the ellipsis eats the tag before the name.
    const tag = worktreeTag(inst, label.text);
    const tagText = tag === null ? null : tag ? `⑂ ${tag}` : "⑂";
    const tagEl = tagText && (
      <span className="row-worktree" title={`In the git worktree ${inst.cwd}`}>
        {tagText}
      </span>
    );
    const nameClass = `contact-name${label.placeholder ? " row-default" : ""}`;
    // The name's own line: the name, and right after it the footnote mark of a note.
    const nameLine = (
      <span className="row-name-line">
        <span className={nameClass}>
          {label.text}
          {tagEl}
        </span>
        {inst.note && (
          <span
            className="contact-note"
            title={noteTitle(inst)}
            role="img"
            aria-label="Has a note"
          >
            *
          </span>
        )}
      </span>
    );
    return (
      <div
        key={inst.id}
        className={`contact-item ${selectedId === inst.id ? "selected" : ""} ${inst.status === "stopped" ? "stopped" : ""} ${unreadCounts.has(inst.id) ? "unread" : ""}`}
        data-id={inst.id}
        onClick={() => onSelect(inst.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          openMenu({ kind: "session", x: e.clientX, y: e.clientY, instanceId: inst.id }, false);
        }}
        onMouseEnter={(e) => {
          const name = e.currentTarget.querySelector<HTMLElement>(".contact-name");
          // Only a name the sidebar cuts short gets a bubble. Measured here,
          // because CSS can't tell whether the ellipsis is showing.
          if (!name || !isCut(name)) return;
          const row = e.currentTarget.getBoundingClientRect();
          setNameTip({
            lines: [tagText ? `${label.text}  ${tagText}` : label.text],
            left: row.right,
            top: row.top + row.height / 2,
          });
        }}
        onMouseLeave={() => setNameTip(null)}
        draggable
        data-slot={drag?.slot && drag.key === inst.id ? "true" : undefined}
        onDragStart={(e) => {
          const scope = g.shown.filter((s) => s.status === inst.status).map((s) => s.id);
          startDrag(e, {
            kind: "session",
            cwd: g.cwd,
            status: inst.status,
            key: inst.id,
            start: scope,
            order: scope,
            slot: false,
          });
        }}
        onDragEnd={endDrag}
      >
        <Avatar
          backend={inst.backend}
          online={inst.status === "running"}
          working={inst.working}
          alert={unreadCounts.has(inst.id)}
        />
        {nameLine}
        {showHotkeys && hotkeyIds.includes(inst.id) && (
          <span className="contact-hotkey">{hotkeyIds.indexOf(inst.id) + 1}</span>
        )}
        {inst.contextUsage && (
          <span
            className="contact-context"
            title={contextTitle(inst.contextUsage)}
            // Only present when the window size is known, so the row can be
            // tinted by fullness without pretending to know it otherwise.
            data-fill={fillBand(inst.contextUsage)}
            style={
              {
                "--fill-hue": contextFillHue(
                  inst.contextUsage.inputTokens,
                  inst.contextUsage.contextWindow
                ),
              } as React.CSSProperties
            }
          >
            {contextLabel(inst.contextUsage)}
          </span>
        )}
        {unreadCounts.has(inst.id) && (
          <span className="unread-badge">
            {formatUnread(unreadCounts.get(inst.id) ?? 0)}
          </span>
        )}
        {inst.status === "stopped" && (
          <button
            className="start-btn"
            onClick={(e) => {
              e.stopPropagation();
              onStart(inst.id);
            }}
            title="Start"
          >
            ▶
          </button>
        )}
      </div>
    );
  };

  // One project: a header the builder folds with a click, then its rows, also for a
  // project with one session (PRD v1.7). Unfolded, "N stopped" or "hide stopped"
  // follows the rows when the project runs and has stopped sessions. Folded, the
  // header sums up what it hides: the count, the unread total, a dot while one works,
  // and a mark when the session shown is inside. Hovering it shows "+", a new session
  // in that folder.
  const renderProject = (g: ProjectGroup<Instance>, section: Section) => {
    const hidden = hiddenUnread(g, unreadCounts);
    // The header's own buttons: a click on one leaves the header's fold alone.
    // "▸ N stopped" under the project's rows, "▾ hide stopped" once they show: a line
    // of its own, so the header keeps its width for the project's name.
    const stoppedLine = (shown: boolean, label: string, title: string) => (
      <button
        type="button"
        className="group-stopped"
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          void updateFold((f) => setStoppedShown(f, g.cwd, shown));
        }}
      >
        <span className="group-stopped-arrow" aria-hidden="true">
          {shown ? "▸" : "▾"}
        </span>
        {label}
        {/* Alerts of the stopped sessions it hides, which nothing else shows. */}
        {shown && hidden > 0 && (
          <span className="unread-badge group-stopped-unread">{formatUnread(hidden)}</span>
        )}
      </button>
    );
    const addOpen = contextMenu?.kind === "add" && contextMenu.cwd === g.cwd;
    const colors = colorOf.get(g.cwd);
    // Muted in "Stopped projects". For the header, its rows' stripes and the stopped line.
    const look = colors && (section === "running" ? colors.live : colors.dead);
    const lookStyle = look && ({
      "--project-bar": look.bar,
      "--project-bar-hover": look.barHover,
      "--project-text": look.text,
      "--project-soft": look.soft,
      "--project-stripe": look.stripe,
    } as React.CSSProperties);
    return (
      <div
        key={g.cwd}
        className="project-group"
        style={lookStyle}
        data-cwd={g.cwd}
        data-slot={drag?.slot && drag.key === g.cwd ? "true" : undefined}
      >
        <div
          className={`group-head${section === "running" ? "" : " dead"}${g.holdsSelected ? " has-selected" : ""}`}
          role="button"
          aria-expanded={!g.folded}
          // What the bubble shows, for a screen reader.
          aria-description={headerTitle(g.cwd, g.holdsSelected)}
          // The project and its folder in a bubble rather than a title, so they show
          // at once and without a second tooltip; not over "+", which has its own.
          onMouseOver={(e) => {
            if ((e.target as HTMLElement).closest(".group-add")) {
              setNameTip(null);
              return;
            }
            if (nameTip?.project === g.cwd) return;
            const head = e.currentTarget.getBoundingClientRect();
            setNameTip({ lines: [], project: g.cwd, left: head.right, top: head.top + head.height / 2 });
          }}
          onMouseLeave={() => setNameTip(null)}
          onClick={() => void updateFold((f) => toggleProjectFold(f, g.cwd))}
          onContextMenu={(e) => {
            e.preventDefault();
            openMenu({ kind: "project", x: e.clientX, y: e.clientY, cwd: g.cwd }, true);
          }}
          draggable
          onDragStart={(e) => {
            const scope = sectionCwds(section);
            startDrag(e, { kind: "project", section, key: g.cwd, start: scope, order: scope, slot: false });
          }}
          onDragEnd={endDrag}
        >
          <span className="group-chevron" aria-hidden="true">
            {g.folded ? "▶" : "▼"}
          </span>
          <ProjectName parts={splitName(g.name)} className="group-name" />
          {g.folded && <span className="group-count">{g.sessions.length}</span>}
          <span className="group-tail">
            {g.folded && g.working && (
              <span className="group-working" title="A session is working" />
            )}
            {g.folded && g.unread > 0 && (
              <span className="unread-badge">{formatUnread(g.unread)}</span>
            )}
            <button
              type="button"
              className="group-add"
              title={`New session in ${g.name}`}
              aria-label={`New session in ${g.name}`}
              aria-expanded={addOpen}
              onClick={(e) => {
                e.stopPropagation();
                // Under the header, from the button's left edge. A button not drawn
                // (no hover: a click from a script) measures 0, so the header's
                // right edge stands in.
                const at = e.currentTarget.getBoundingClientRect();
                const head = e.currentTarget.closest(".group-head")?.getBoundingClientRect();
                const x = at.width > 0 ? at.left : (head?.right ?? 0) - 20;
                openMenu(
                  { kind: "add", x, y: (head?.bottom ?? at.bottom) + 1, flipY: head?.top, cwd: g.cwd },
                  true
                );
              }}
            >
              +
            </button>
          </span>
        </div>
        {!g.folded && (
          <div className="group-body">
            {inPreviewOrder(
              g.shown,
              (s) => s.id,
              preview?.kind === "session" && preview.cwd === g.cwd ? preview.order : null
            ).map((inst) => renderRow(inst, g))}
            {/* Both are false on a folded header (projectGroups). */}
            {g.hiddenStopped > 0 &&
              stoppedLine(
                true,
                showStoppedLabel(g.hiddenStopped),
                showStoppedTitle(g.hiddenStopped)
              )}
            {g.stoppedOpen && stoppedLine(false, HIDE_STOPPED_LABEL, HIDE_STOPPED_TITLE)}
          </div>
        )}
      </div>
    );
  };

  const stoppedUnread = grouped.stopped.reduce((n, g) => n + g.unread, 0);

  // A section's projects as drawn: in a project drag's order inside its own section.
  const projectsAsDrawn = (section: Section) =>
    inPreviewOrder(
      section === "running" ? grouped.running : grouped.stopped,
      (g) => g.cwd,
      preview?.kind === "project" && preview.section === section ? preview.order : null
    );

  // The bubble as drawn: a header's from its project as it is now.
  const tipProject = nameTip?.project !== undefined ? groupAt(nameTip.project) : undefined;
  const tip =
    nameTip &&
    (nameTip.project === undefined
      ? { ...nameTip, title: undefined }
      : tipProject && {
          ...nameTip,
          title: tipProject.name,
          lines: headerTitle(tipProject.cwd, tipProject.holdsSelected).split("\n"),
        });

  // The open menu's items.
  const menuItems = (menu: Menu): ContextMenuItem[] => {
    if (menu.kind === "add") return newSessionItems(menu.cwd);
    if (menu.kind === "project") {
      const cwd = menu.cwd;
      return [
        ...newSessionItems(cwd),
        {
          label: "Fold all other projects",
          separatorBefore: true,
          onClick: () => void updateFold((f) => foldAllOthers(f, headerCwds, cwd)),
        },
        { label: "Unfold all", onClick: () => void updateFold(unfoldAll) },
        {
          label: "Open in VS Code",
          separatorBefore: true,
          onClick: () => void openInVSCode(cwd),
        },
      ];
    }
    if (!contextInstance) return [];
    const id = menu.instanceId;
    return [
      { label: "Rename…", onClick: () => setRenameId(id) },
      {
        label: contextInstance.note ? "Edit note…" : "Leave a note…",
        onClick: () => onEditNote(id),
      },
      { label: "Duplicate…", onClick: () => setDuplicateId(id) },
      {
        label: "Restart",
        onClick: () => onRestart(id),
        disabled: contextInstance.status === "running",
      },
      {
        label: "Remove…",
        onClick: () => setConfirm({ action: "remove", instanceId: id }),
      },
    ];
  };

  return (
    <aside
      className="sidebar"
      style={{ width }}
    >
      {/* The right edge, to drag. Under the fold tab, which stays clickable on it. */}
      <div className="sidebar-resizer" onMouseDown={onResizeStart} aria-hidden="true" />
      <button
        type="button"
        className="fold-tab"
        data-edge="sidebar"
        onClick={onToggleFolded}
        title="Hide the session list"
        aria-label="Hide the session list"
      >
        ‹
      </button>
      {noted.size > 0 && (
        <button
          type="button"
          className="notes-jump"
          onClick={openNextNoted}
          title="Open the next session with a note"
        >
          {notesLabel(noted.size)}
        </button>
      )}
      {/* A scrolled row leaves its bubble behind, so scrolling drops it. */}
      <div
        ref={listRef}
        className="contact-list"
        onScroll={() => setNameTip(null)}
        onDragOver={overList}
        onDrop={dropOnList}
      >
        {instances.length === 0 ? (
          <div className="sidebar-placeholder">No instances</div>
        ) : (
          <>
            {projectsAsDrawn("running").map((g) => renderProject(g, "running"))}
            {/* Projects with nothing running, folded by default. One whose session
                starts goes back up to its place among the running ones. */}
            {grouped.stopped.length > 0 && (
              <div
                className={`section-label${grouped.stoppedHoldsSelected ? " has-selected" : ""}`}
                role="button"
                aria-expanded={grouped.stoppedProjectsOpen}
                title={
                  stoppedProjectsTitle(grouped.stopped) +
                  (grouped.stoppedHoldsSelected ? "\nThe session shown is in here" : "")
                }
                onClick={() => void updateFold(toggleStoppedProjects)}
              >
                <span className="group-chevron" aria-hidden="true">
                  {grouped.stoppedProjectsOpen ? "▼" : "▶"}
                </span>
                <span className="section-name">Stopped projects</span>
                <span className="section-count">({grouped.stopped.length})</span>
                {!grouped.stoppedProjectsOpen && stoppedUnread > 0 && (
                  <span className="unread-badge">{formatUnread(stoppedUnread)}</span>
                )}
              </div>
            )}
            {grouped.stoppedProjectsOpen &&
              projectsAsDrawn("stopped").map((g) => renderProject(g, "stopped"))}
          </>
        )}
      </div>
      <div className="sidebar-actions">
        <button className="new-instance-btn-bottom" onClick={onNew}>
          + New
        </button>
      </div>

      {tip && (
        <div className="name-tip" style={{ left: tip.left, top: tip.top }} aria-hidden="true">
          {tip.title && <strong className="name-tip-title">{tip.title}</strong>}
          {tip.lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}

      {contextMenu && (contextMenu.kind !== "session" || contextInstance) && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          flipY={contextMenu.kind === "add" ? contextMenu.flipY : undefined}
          onClose={() => setContextMenu(null)}
          items={menuItems(contextMenu)}
        />
      )}

      {confirm && confirmInstance && (
        <ConfirmDialog
          title={`Remove “${confirmInstance.name}”?`}
          message={
            (confirmInstance.status === "running"
              ? "Its session stops and it leaves the list. The conversation itself is not deleted."
              : "It leaves the list. The conversation itself is not deleted.") +
            (confirmInstance.note
              ? ` Your note on it goes too: “${clip(firstLine(confirmInstance.note.text), 80)}”`
              : "")
          }
          confirmLabel="Remove"
          danger
          onConfirm={() => onRemove(confirmInstance.id)}
          onClose={() => setConfirm(null)}
        />
      )}

      {/* Mounted only while open, so each opening asks main afresh. */}
      {duplicateInstance && (
        <DuplicateDialog
          source={duplicateInstance}
          onPick={(choice) => {
            setDuplicateId(null);
            onDuplicate(duplicateInstance.id, choice);
          }}
          onClose={() => setDuplicateId(null)}
        />
      )}

      {/* Mounted only while open, so each opening starts from the current name. */}
      {renameInstance && (
        <RenameSessionDialog
          open
          title="Rename"
          label="Name in the session list (blank uses the folder name)"
          initialName={renameInstance.alias ?? ""}
          placeholder={renameInstance.cwd.split("/").pop() || ""}
          allowBlank
          onClose={() => setRenameId(null)}
          onSubmit={(name) => {
            onRename(renameInstance.id, name);
            setRenameId(null);
          }}
        />
      )}
    </aside>
  );
}
