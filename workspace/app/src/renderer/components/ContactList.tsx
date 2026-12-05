import { useEffect, useRef, useState } from "react";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { ConfirmDialog } from "./ConfirmDialog";
import { Avatar } from "./Avatar";
import { RenameSessionDialog } from "./RenameSessionDialog";
import { DuplicateDialog } from "./DuplicateDialog";
import type { DuplicateChoice } from "./duplicateOptions";
import { vsCodeErrorMessage } from "./QuickActionsSection";
import { contextFillHue, formatContextPercent, formatTokens } from "./formatTokens";
import { dropsBefore } from "./contactOrder";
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
  projectDropChanges,
  projectNameSplitter,
  setStoppedShown,
  showStoppedLabel,
  showStoppedTitle,
  soloProjectLine,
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
  projectName,
  projectOf,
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

// What is being dragged: one session, inside its own project, or a whole project, by
// its header or by a one-session project's row, among the projects of its section.
type Drag =
  | { kind: "session"; id: string }
  | { kind: "project"; cwd: string; section: Section };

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
  // project. Main applies it inside the project (moveInProject).
  onMove: (dragId: string, targetId: string, placeBefore: boolean) => void;
  // One project drag, as an intent: dragCwd's project before or after targetCwd's.
  onMoveProject: (dragCwd: string, targetCwd: string, placeBefore: boolean) => void;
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
  // What is being dragged, and where it would land: a session row (by id) or a
  // project (by folder), and on which side. `drop` drives the insertion line, so the
  // builder can see the result before letting go.
  const [drag, setDrag] = useState<Drag | null>(null);
  const [drop, setDrop] = useState<{ key: string; before: boolean } | null>(null);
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

  const endDrag = () => {
    setDrag(null);
    setDrop(null);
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

  const storedIds = instances.map((i) => i.id);
  // Each contact's project: its folder, or its repository's main folder for a worktree.
  const cwdById = new Map(instances.map((i) => [i.id, projectOf(i)]));
  const cwdOf = (id: string) => cwdById.get(id);
  const sectionCwds = (section: Section) =>
    (section === "running" ? grouped.running : grouped.stopped).map((g) => g.cwd);
  // Every project with a header, for "Fold all other projects".
  const headerCwds = [...grouped.running, ...grouped.stopped]
    .filter((g) => g.hasHeader)
    .map((g) => g.cwd);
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

  const newSessionItems = (cwd: string, project?: string): ContextMenuItem[] =>
    newSessionChoices(availability, project).map((choice) => ({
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
  const draggedSession =
    drag?.kind === "session" ? instances.find((i) => i.id === drag.id) : undefined;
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

  const startDrag = (e: React.DragEvent, next: Drag, payload: string) => {
    // A row's drag would bubble to its project's wrapper, which starts nothing.
    e.stopPropagation();
    setNameTip(null);
    setDrag(next);
    e.dataTransfer.effectAllowed = "move";
    // Some data is required or Firefox-style browsers cancel the drag; harmless in
    // Electron and it makes the payload self-describing.
    e.dataTransfer.setData("text/plain", payload);
  };

  // Over a place the drag can land: the line goes on the side the pointer is on.
  // Without preventDefault the drop event never fires at all.
  const overDrop = (e: React.DragEvent<HTMLElement>, key: string, before: boolean) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDrop((prev) => (prev?.key === key && prev.before === before ? prev : { key, before }));
  };

  // One session's row. "member": under a project header, indented and shorter,
  // named by the session itself (memberRowName); drags inside its project. "solo": a
  // one-session project's row, with the project's name under the session's when they
  // differ; dragging it moves the project.
  const renderRow = (inst: Instance, kind: "member" | "solo", section: Section) => {
    const label =
      kind === "member" ? memberRowName(inst) : { text: inst.name, placeholder: false };
    const projectLine = kind === "solo" ? soloProjectLine(inst) : null;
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
    const nameEl =
      // Not for a worktree: its folder isn't a project's name, and it has the tag.
      kind === "solo" && label.text === projectName(inst.cwd) && tagText === null ? (
        <ProjectName parts={splitName(label.text)} className={nameClass} />
      ) : (
        <span className={nameClass}>
          {label.text}
          {tagEl}
        </span>
      );
    // The name's own line: the name, and right after it the footnote mark of a note.
    const nameLine = (
      <span className="row-name-line">
        {nameEl}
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
          // A one-session project has no header, so its row offers what one would.
          openMenu(
            { kind: "session", x: e.clientX, y: e.clientY, instanceId: inst.id },
            kind === "solo"
          );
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
        data-dragging={drag?.kind === "session" && drag.id === inst.id ? "true" : undefined}
        data-drop={
          drag?.kind === "session" && drop?.key === inst.id
            ? drop.before
              ? "before"
              : "after"
            : undefined
        }
        onDragStart={(e) =>
          kind === "solo"
            ? startDrag(e, { kind: "project", cwd: projectOf(inst), section }, projectOf(inst))
            : startDrag(e, { kind: "session", id: inst.id }, inst.id)
        }
        onDragOver={(e) => {
          // Only among rows of its own project and its own state: a running row
          // dropped among stopped ones would go back up at once. Main refuses a
          // drop in another project anyway. A project drag goes on to the wrapper.
          if (!draggedSession || draggedSession.id === inst.id) return;
          if (projectOf(inst) !== projectOf(draggedSession)) return;
          if (inst.status !== draggedSession.status) return;
          e.stopPropagation();
          overDrop(e, inst.id, dropsBefore(e.clientY, e.currentTarget.getBoundingClientRect()));
        }}
        onDrop={(e) => {
          if (drag?.kind !== "session") return;
          e.preventDefault();
          e.stopPropagation();
          // Only the intent goes across. The main process applies it to the
          // order it actually has stored — see moveInstance.
          if (drop) onMove(drag.id, drop.key, drop.before);
          endDrag();
        }}
        onDragEnd={endDrag}
      >
        <Avatar
          backend={inst.backend}
          online={inst.status === "running"}
          working={inst.working}
          alert={unreadCounts.has(inst.id)}
        />
        {projectLine === null ? (
          nameLine
        ) : (
          <span className="row-text">
            {nameLine}
            <ProjectName parts={splitName(projectLine)} className="row-project" />
          </span>
        )}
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

  // A project's drop target, its whole block: a project lands before or after
  // another of its own section, and the line runs along the block's top or bottom
  // edge. A drop that leaves the section's order as it was shows no line and sends
  // nothing (projectDropChanges).
  const projectDropProps = (g: ProjectGroup<Instance>, section: Section) => ({
    "data-cwd": g.cwd,
    "data-dragging":
      drag?.kind === "project" && drag.cwd === g.cwd ? ("true" as const) : undefined,
    "data-drop":
      drag?.kind === "project" && drop?.key === g.cwd
        ? drop.before
          ? ("before" as const)
          : ("after" as const)
        : undefined,
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (drag?.kind !== "project" || drag.section !== section || drag.cwd === g.cwd) return;
      const before = dropsBefore(e.clientY, e.currentTarget.getBoundingClientRect());
      if (!projectDropChanges(storedIds, cwdOf, sectionCwds(section), drag.cwd, g.cwd, before)) {
        setDrop(null);
        return;
      }
      overDrop(e, g.cwd, before);
    },
    onDrop: (e: React.DragEvent<HTMLElement>) => {
      if (drag?.kind !== "project") return;
      e.preventDefault();
      if (drop) onMoveProject(drag.cwd, drop.key, drop.before);
      endDrag();
    },
  });

  // One project. With one session it is that session's row alone; with more, a
  // header the builder folds with a click, then its rows. Unfolded, the header's
  // right side has "N stopped" or "hide stopped" when the project runs and has
  // stopped sessions. Folded, it sums up what it hides: the count, the unread total,
  // a dot while one works, and a mark when the session shown is inside. Hovering it
  // shows "+", a new session in that folder.
  const renderProject = (g: ProjectGroup<Instance>, section: Section) => {
    if (!g.hasHeader) {
      if (g.shown.length === 0) return null;
      return (
        <div key={g.cwd} className="group-solo" {...projectDropProps(g, section)}>
          {g.shown.map((inst) => renderRow(inst, "solo", section))}
        </div>
      );
    }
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
      <div key={g.cwd} className="project-group" style={lookStyle} {...projectDropProps(g, section)}>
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
          onDragStart={(e) => startDrag(e, { kind: "project", cwd: g.cwd, section }, g.cwd)}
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
            {g.shown.map((inst) => renderRow(inst, "member", section))}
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
    const project = groupAt(projectOf(contextInstance));
    const solo = project !== undefined && !project.hasHeader;
    const inProject = solo
      ? newSessionItems(project.cwd, project.name).map((item, i) =>
          i === 0 ? { ...item, separatorBefore: true } : item
        )
      : [];
    return [
      { label: "Rename…", onClick: () => setRenameId(id) },
      {
        label: contextInstance.note ? "Edit note…" : "Leave a note…",
        onClick: () => onEditNote(id),
      },
      { label: "Duplicate…", onClick: () => setDuplicateId(id) },
      ...inProject,
      {
        label: "Restart",
        separatorBefore: solo,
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
      // Over a place the drag can't land (another section, another project, a
      // header or a gap), the line goes: no place took this dragover (overDrop).
      onDragOver={(e) => {
        if (drag && !e.defaultPrevented) setDrop(null);
      }}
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
      <div className="contact-list" onScroll={() => setNameTip(null)}>
        {instances.length === 0 ? (
          <div className="sidebar-placeholder">No instances</div>
        ) : (
          <>
            {grouped.running.map((g) => renderProject(g, "running"))}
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
              grouped.stopped.map((g) => renderProject(g, "stopped"))}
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
