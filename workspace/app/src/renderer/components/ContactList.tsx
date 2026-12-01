import { useEffect, useRef, useState } from "react";
import { ContextMenu } from "./ContextMenu";
import { ConfirmDialog } from "./ConfirmDialog";
import { Avatar } from "./Avatar";
import { RenameSessionDialog } from "./RenameSessionDialog";
import { DuplicateDialog } from "./DuplicateDialog";
import type { DuplicateChoice } from "./duplicateOptions";
import { getTerminal } from "./TerminalView";
import { contextFillHue, formatContextPercent, formatTokens } from "./formatTokens";
import { dropsBefore } from "./contactOrder";
import { hotkeyTargets, listenForContactHotkeys, nextUnread } from "./contactHotkeys";
import { clip, firstLine, formatNoteTime, nextNoted, notesLabel } from "./sessionNotes";
import { swallowHeldKeyRepeats } from "./dropFlow";
import {
  HIDE_STOPPED_LABEL,
  HIDE_STOPPED_TITLE,
  headerTitle,
  memberRowName,
  setStoppedShown,
  showStoppedLabel,
  showStoppedTitle,
  soloProjectLine,
  stoppedProjectsTitle,
  toggleProjectFold,
  toggleStoppedProjects,
} from "./projectRows";
import { useSidebarFold } from "../hooks/useSidebarFold";
import { projectGroups, type ProjectGroup } from "../../shared/projectGroups";
import type { ContextUsage, Instance } from "../../shared/types";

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

interface ContactListProps {
  instances: Instance[];
  selectedId: string | null;
  // Unread alerts per contact; absent means none.
  unreadCounts: ReadonlyMap<string, number>;
  onSelect: (id: string) => void;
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
  // One drag, as an intent: put `dragId` before or after `targetId`.
  onMove: (dragId: string, targetId: string, placeBefore: boolean) => void;
  // Folded to a thin strip that unfolds it again; see the fold rules in App.
  folded: boolean;
  onToggleFolded: () => void;
}

export function ContactList({
  instances,
  selectedId,
  unreadCounts,
  onSelect,
  onNew,
  onStart,
  onRestart,
  onRemove,
  onDuplicate,
  onRename,
  onEditNote,
  onMove,
  folded,
  onToggleFolded,
}: ContactListProps) {
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    instanceId: string;
  } | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  // The Remove waiting for the builder to confirm it.
  const [confirm, setConfirm] = useState<{
    action: "remove";
    instanceId: string;
  } | null>(null);
  // Which row is being dragged, and where it would land. `drop` drives the insertion
  // line, so the user can see the result before letting go.
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; before: boolean } | null>(null);
  // The bubble with the full name of the row under the pointer, when the sidebar
  // cuts that name short. Placed beside the row, in viewport coordinates.
  const [nameTip, setNameTip] = useState<{
    text: string;
    left: number;
    top: number;
  } | null>(null);

  // The sidebar's folds, kept by main across restarts. Changed only by a click here:
  // an alert never folds or unfolds anything.
  const { fold, updateFold } = useSidebarFold();

  // Grouped by project folder (epic projects): projects with a running session, then
  // "Stopped projects"; inside each, running sessions first, then stopped, each in
  // stored order. Only the view: `instances` stays in stored order, which drags
  // change, so a project whose last session stops comes back to its place.
  const grouped = projectGroups(instances, unreadCounts, fold, selectedId);
  const { listOrder } = grouped;

  // Cmd+1…9 and the digits shown while Cmd is held, and Option+Shift+Up/Down;
  // see contactHotkeys. The digits go to the rows in sight, top to bottom.
  const [showHotkeys, setShowHotkeys] = useState(false);
  const hotkeyIds = hotkeyTargets(grouped.visibleRows.map((id) => ({ id })));
  // For the key listener, subscribed once.
  const hotkeyRef = useRef({ hotkeyIds, listOrder, unreadCounts, selectedId, onSelect });
  hotkeyRef.current = { hotkeyIds, listOrder, unreadCounts, selectedId, onSelect };

  // Before the folded return: the keys still switch with the list folded away.
  useEffect(
    () =>
      listenForContactHotkeys(window, {
        targets: () => hotkeyRef.current.hotkeyIds,
        unreadTarget: (step) => {
          const { listOrder: order, unreadCounts: unread, selectedId: current } =
            hotkeyRef.current;
          // Every session in list order, folded ones too. Opening what folds the
          // target away is T-1410's; until then its header marks it.
          return nextUnread(order, unread, current, step);
        },
        select: (id) => {
          hotkeyRef.current.onSelect(id);
          // A click on a row takes focus out of the terminal, a key doesn't: the
          // hidden terminal of the contact being left would get what is typed
          // next. So the shown one takes focus, once React has drawn it.
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          requestAnimationFrame(() => getTerminal(id)?.focus());
        },
        showHints: setShowHotkeys,
        paused: () => document.querySelector(".dialog-overlay") !== null,
      }),
    []
  );

  const endDrag = () => {
    setDragId(null);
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

  const handleContextMenu = (e: React.MouseEvent, instanceId: string) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, instanceId });
  };

  const contextInstance = contextMenu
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
  const dragged = dragId ? instances.find((i) => i.id === dragId) : undefined;
  const noted = new Set(instances.filter((i) => i.note).map((i) => i.id));

  // The "N notes" line: the next noted session after the shown one, in list order,
  // folded ones too (opening their folds is T-1410's). Takes the focus to its
  // terminal, as the unread keys do; an Enter held on the line would repeat into it,
  // so its repeats are swallowed.
  const openNextNoted = () => {
    const id = nextNoted(listOrder, noted, selectedId);
    if (!id) return;
    onSelect(id);
    swallowHeldKeyRepeats(window);
    requestAnimationFrame(() => getTerminal(id)?.focus());
  };

  // One session's row. "member": under a project header, indented and a bit shorter,
  // named by the session itself (memberRowName). "solo": a one-session project's row,
  // with the project's name under the session's when they differ.
  const renderRow = (inst: Instance, kind: "member" | "solo") => {
    const label =
      kind === "member" ? memberRowName(inst) : { text: inst.name, placeholder: false };
    const projectLine = kind === "solo" ? soloProjectLine(inst) : null;
    const nameEl = (
      <span className={`contact-name${label.placeholder ? " row-default" : ""}`}>
        {label.text}
      </span>
    );
    // Drags move a session inside its own project only, and among rows of its own
    // state: a running row dropped among stopped ones would go back up at once. A
    // one-session project has nowhere to go yet (moving projects is T-1409's).
    const draggable = kind === "member";
    return (
      <div
        key={inst.id}
        className={`contact-item ${selectedId === inst.id ? "selected" : ""} ${inst.status === "stopped" ? "stopped" : ""} ${unreadCounts.has(inst.id) ? "unread" : ""}`}
        data-id={inst.id}
        onClick={() => onSelect(inst.id)}
        onContextMenu={(e) => handleContextMenu(e, inst.id)}
        onMouseEnter={(e) => {
          const name = e.currentTarget.querySelector<HTMLElement>(".contact-name");
          // Only a name the sidebar cuts short gets a bubble. Measured here,
          // because CSS can't tell whether the ellipsis is showing.
          if (!name || name.scrollWidth <= name.clientWidth) return;
          const row = e.currentTarget.getBoundingClientRect();
          setNameTip({
            text: label.text,
            left: row.right,
            top: row.top + row.height / 2,
          });
        }}
        onMouseLeave={() => setNameTip(null)}
        draggable={draggable}
        data-dragging={dragId === inst.id ? "true" : undefined}
        data-drop={drop?.id === inst.id ? (drop.before ? "before" : "after") : undefined}
        onDragStart={(e) => {
          if (!draggable) return;
          setNameTip(null);
          setDragId(inst.id);
          e.dataTransfer.effectAllowed = "move";
          // Some data is required or Firefox-style browsers cancel the drag;
          // harmless in Electron and it makes the payload self-describing.
          e.dataTransfer.setData("text/plain", inst.id);
        }}
        onDragOver={(e) => {
          if (!dragged || dragged.id === inst.id) return;
          if (inst.cwd !== dragged.cwd || inst.status !== dragged.status) return;
          // Without preventDefault the drop event never fires at all.
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          const before = dropsBefore(e.clientY, e.currentTarget.getBoundingClientRect());
          setDrop((prev) =>
            prev?.id === inst.id && prev.before === before ? prev : { id: inst.id, before }
          );
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (!dragId || !drop) return endDrag();
          // Only the intent goes across. The main process applies it to the
          // order it actually has stored — see moveInstance.
          onMove(dragId, drop.id, drop.before);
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
          nameEl
        ) : (
          <span className="row-text">
            {nameEl}
            <span className="row-project">{projectLine}</span>
          </span>
        )}
        {inst.note && (
          <span
            className="contact-note"
            title={noteTitle(inst)}
            role="img"
            aria-label="Has a note"
          >
            ✎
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

  // One project. With one session it is that session's row alone; with more, a
  // header the builder folds with a click, then its rows. Unfolded, the header's
  // right side has "N stopped" or "hide stopped" when the project runs and has
  // stopped sessions. Folded, it sums up what it hides: the count, the unread total,
  // a dot while one works, and a mark when the session shown is inside.
  const renderProject = (g: ProjectGroup<Instance>, running: boolean) => {
    if (!g.hasHeader) {
      if (g.shown.length === 0) return null;
      return (
        <div key={g.cwd} className="group-solo" data-cwd={g.cwd}>
          {g.shown.map((inst) => renderRow(inst, "solo"))}
        </div>
      );
    }
    // The header's own button: a click on it opens or closes the stopped rows and
    // leaves the header's fold alone.
    const stoppedButton = (shown: boolean, label: string, title: string) => (
      <button
        type="button"
        className="group-stopped"
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          void updateFold((f) => setStoppedShown(f, g.cwd, shown));
        }}
      >
        {label}
      </button>
    );
    return (
      <div key={g.cwd} className="project-group" data-cwd={g.cwd}>
        <div
          className={`group-head${running ? "" : " dead"}${g.holdsSelected ? " has-selected" : ""}`}
          role="button"
          aria-expanded={!g.folded}
          title={headerTitle(g.cwd, g.holdsSelected)}
          onClick={() => void updateFold((f) => toggleProjectFold(f, g.cwd))}
        >
          <span className="group-chevron" aria-hidden="true">
            {g.folded ? "▶" : "▼"}
          </span>
          <span className="group-name">{g.name}</span>
          {g.folded && <span className="group-count">{g.sessions.length}</span>}
          {/* Right side. Room is left after these for a hover "+" (T-1409). */}
          <span className="group-tail">
            {g.folded && g.working && (
              <span className="group-working" title="A session is working" />
            )}
            {g.folded && g.unread > 0 && (
              <span className="unread-badge">{formatUnread(g.unread)}</span>
            )}
            {/* Both are false on a folded header (projectGroups). */}
            {g.hiddenStopped > 0 &&
              stoppedButton(
                true,
                showStoppedLabel(g.hiddenStopped),
                showStoppedTitle(g.hiddenStopped)
              )}
            {g.stoppedOpen && stoppedButton(false, HIDE_STOPPED_LABEL, HIDE_STOPPED_TITLE)}
          </span>
        </div>
        {!g.folded && (
          <div className="group-body">{g.shown.map((inst) => renderRow(inst, "member"))}</div>
        )}
      </div>
    );
  };

  const stoppedUnread = grouped.stopped.reduce((n, g) => n + g.unread, 0);

  return (
    <aside className="sidebar">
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
          ✎ {notesLabel(noted.size)}
        </button>
      )}
      {/* A scrolled row leaves its bubble behind, so scrolling drops it. */}
      <div className="contact-list" onScroll={() => setNameTip(null)}>
        {instances.length === 0 ? (
          <div className="sidebar-placeholder">No instances</div>
        ) : (
          <>
            {grouped.running.map((g) => renderProject(g, true))}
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
              grouped.stopped.map((g) => renderProject(g, false))}
          </>
        )}
      </div>
      <div className="sidebar-actions">
        <button className="new-instance-btn-bottom" onClick={onNew}>
          + New
        </button>
      </div>

      {nameTip && (
        <div
          className="name-tip"
          style={{ left: nameTip.left, top: nameTip.top }}
          aria-hidden="true"
        >
          {nameTip.text}
        </div>
      )}

      {contextMenu && contextInstance && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          items={[
            {
              label: "Rename…",
              onClick: () => setRenameId(contextMenu.instanceId),
            },
            {
              label: contextInstance.note ? "Edit note…" : "Leave a note…",
              onClick: () => onEditNote(contextMenu.instanceId),
            },
            {
              label: "Duplicate…",
              onClick: () => setDuplicateId(contextMenu.instanceId),
            },
            {
              label: "Restart",
              onClick: () => onRestart(contextMenu.instanceId),
              disabled: contextInstance.status === "running",
            },
            {
              label: "Remove…",
              onClick: () =>
                setConfirm({ action: "remove", instanceId: contextMenu.instanceId }),
            },
          ]}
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
