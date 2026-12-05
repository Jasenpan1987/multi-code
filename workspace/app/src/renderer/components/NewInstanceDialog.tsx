import { useEffect, useMemo, useRef, useState } from "react";
import {
  OPENCODE_UPGRADE_COMMAND,
  type BackendAvailability,
  type BackendName,
  type CloneProgress,
  type CloneResult,
  type Instance,
  type TypedFolder,
} from "../../shared/types";
import { cloneUrlOf, folderNameProblem, repoNameOf } from "../../shared/gitUrl";
import { swallowHeldKeyRepeats } from "./dropFlow";
import { backendLabel } from "./duplicateOptions";
import { FolderBrowser, useFolderBrowser } from "./FolderBrowser";
import {
  closesDialog,
  contactsByFolder,
  pickAction,
  runningAt,
  startThenRemember,
  submitsFromAlias,
} from "./folderBrowsing";

const LAST_BACKEND_KEY = "multicode.lastBackend";
const LAST_MODE_KEY = "multicode.lastNewMode";

// Open folder: a folder that exists, found in the folder browser (epic projects) or
// made, if need be, with the picker's New Folder. Clone from Git: a repo cloned into
// a folder the builder picks. Epic new-project.
type Mode = "open" | "clone";

function readLastBackend(): BackendName {
  const stored = window.localStorage.getItem(LAST_BACKEND_KEY);
  return stored === "opencode" ? "opencode" : "claude";
}

function readLastMode(): Mode {
  return window.localStorage.getItem(LAST_MODE_KEY) === "clone" ? "clone" : "open";
}

// Saves where the next New opens. A failure is only logged: it never holds up a start.
function rememberPick(folder: string) {
  window.electronAPI.rememberPick(folder).catch((err: unknown) => {
    console.warn(`[new-instance] could not remember the pick: ${String(err)}`);
  });
}

// Whether `path` is a folder, without changing it. checkFolder trims, so a folder
// whose name ends in a space is looked up by listing it, which takes a path as given.
async function exactFolder(path: string): Promise<{ path: string; exists: boolean }> {
  if (path === path.trim()) {
    const folder = await window.electronAPI.checkFolder(path);
    return { path: folder.path, exists: folder.kind === "directory" };
  }
  const listing = await window.electronAPI.listFolder(path);
  return { path: listing.path, exists: listing.kind !== "missing" };
}

// Same words as main's NOT_A_FOLDER, for the folder it resolved.
const notAFolder = (path: string) =>
  `This folder does not exist: ${path}. To make a new one, use Browse, then New Folder.`;

interface NewInstanceDialogProps {
  open: boolean;
  // The contacts, for the browser's "● running" and "N in Multi-Code" tags.
  instances: Instance[];
  onClose: () => void;
  // Resolves once the session has started; rejects when it couldn't.
  // Resolves to whether the session started: false for a contact made but refused.
  onSubmit: (
    cwd: string,
    alias?: string,
    backend?: BackendName
  ) => void | boolean | Promise<void | boolean>;
  // Go to it: show this contact's session (the dialog has closed).
  onGoTo: (id: string) => void;
}

export function NewInstanceDialog({
  open,
  instances,
  onClose,
  onSubmit,
  onGoTo,
}: NewInstanceDialogProps) {
  const [mode, setMode] = useState<Mode>("open");
  // One submission at a time (Create, Clone, Open it), from the click until the
  // session has started: a second click, Cancel or a mode change in between would
  // otherwise act on what the first one was still checking. The ref is the guard,
  // the state what the buttons show.
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const browser = useFolderBrowser(open, mode === "open", busy);
  const [alias, setAlias] = useState("");
  const [backend, setBackend] = useState<BackendName>("claude");
  const [error, setError] = useState("");
  const [showDuplicateWarning, setShowDuplicateWarning] = useState(false);
  // Open folder's "already running here" question (Story A6), and the folder and
  // backend the builder chose Start another for.
  const [question, setQuestion] = useState<{
    path: string;
    backend: BackendName;
    contact: Instance;
  } | null>(null);
  const [anotherFor, setAnotherFor] = useState<{ path: string; backend: BackendName } | null>(null);
  const byFolder = useMemo(() => contactsByFolder(instances), [instances]);
  const aliasRef = useRef<HTMLInputElement>(null);
  // Set to put the cursor in Alias once the start that asked for it is over (Alias
  // is disabled while busy).
  const focusAlias = useRef(false);
  // Whether OpenCode can start, while it's selected. A problem is a warning, not a
  // block, as a missing `opencode` always was: it can be installed or upgraded
  // before the contact's next start.
  const [opencode, setOpencode] = useState<BackendAvailability>({ ok: true });

  // Clone from Git. `checked` is what main found at a "Clone into"/<folder name>,
  // with the typed path it was asked about.
  const [url, setUrl] = useState("");
  const [parent, setParent] = useState("");
  const [folderName, setFolderName] = useState("");
  const [checked, setChecked] = useState<{ typed: string; folder: TypedFolder } | null>(null);
  const [cloning, setCloning] = useState(false);
  const [progress, setProgress] = useState<CloneProgress | null>(null);
  const [gitFailure, setGitFailure] = useState<{
    output: string;
    hint?: string;
    kept?: string;
  } | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!open) return;
    setBackend(readLastBackend());
    setMode(readLastMode());
    let cancelled = false;
    // Unless the builder has typed one meanwhile.
    window.electronAPI.cloneDefaultParent().then((folder) => {
      if (!cancelled) setParent((typed) => typed || folder);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Check opencode availability when dialog is open and opencode is selected
  useEffect(() => {
    if (!open) return;
    if (backend !== "opencode") {
      setOpencode({ ok: true });
      return;
    }
    let cancelled = false;
    window.electronAPI.backendAvailability("opencode").then((availability) => {
      if (!cancelled) setOpencode(availability);
    });
    return () => {
      cancelled = true;
    };
  }, [open, backend]);

  // A refusal is about the folder and backend it was for: moving to another folder
  // or backend clears it. The rows' "● running" tag tells beforehand.
  const openTarget = browser.target;
  const typed = browser.query;
  useEffect(() => {
    if (mode !== "open") return;
    setShowDuplicateWarning(false);
    setError("");
  }, [mode, openTarget, backend, typed]);

  // The question and Start another are about one folder and backend: gone once Open
  // folder points elsewhere. By what it points at, not by its changing: a click on
  // another row moves the highlight and asks in one go.
  useEffect(() => {
    if (question && (question.path !== openTarget || question.backend !== backend)) {
      setQuestion(null);
    }
    if (anotherFor && (anotherFor.path !== openTarget || anotherFor.backend !== backend)) {
      setAnotherFor(null);
    }
  }, [question, anotherFor, openTarget, backend]);

  useEffect(() => {
    if (busy || !focusAlias.current) return;
    focusAlias.current = false;
    aliasRef.current?.focus();
  }, [busy]);

  // The Open folder start in progress, as a token: a start goes on only while it is
  // still this one. Another start replaces it, and Open folder pointing at another
  // folder or backend ends it, for good: pointing back doesn't bring it back.
  const liveStart = useRef<{ path: string; backend: BackendName } | null>(null);
  useEffect(() => {
    const start = liveStart.current;
    if (start && (start.path !== openTarget || start.backend !== backend)) liveStart.current = null;
  }, [openTarget, backend]);

  // The folder git would make, and whether something is there already. Empty folder
  // name means the repo's, as `git clone <url>`.
  const cloneName = folderName.trim() || repoNameOf(url);
  const typedTarget =
    parent.trim() && cloneName ? `${parent.trim().replace(/\/+$/, "")}/${cloneName}` : null;
  useEffect(() => {
    if (!open || mode !== "clone" || typedTarget === null) {
      setChecked(null);
      return;
    }
    let cancelled = false;
    window.electronAPI.checkFolder(typedTarget).then((folder) => {
      if (!cancelled) setChecked({ typed: typedTarget, folder });
    });
    return () => {
      cancelled = true;
    };
    // `cloning`: a finished or cancelled clone changes what is at the target.
  }, [open, mode, typedTarget, cloning]);

  useEffect(() => {
    if (!open) return;
    return window.electronAPI.onCloneProgress(setProgress);
  }, [open]);

  // Esc closes the dialog wherever the focus is (closesDialog): it may be behind the
  // dialog (Clone from Git has no field focused as it opens), even in a terminal, or
  // on nothing (a click on the dialog's text). On the window, before anything else
  // hears it: it is the dialog's Esc only, and a terminal behind it would send it to
  // its session, a diff window's listener on the document would close that too.
  const closeRef = useRef(() => {});
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const inDiffWindow = e.target instanceof Element && e.target.closest(".diff-window") !== null;
      if (!closesDialog(e, inDiffWindow)) return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current();
    };
    const capture = { capture: true };
    window.addEventListener("keydown", onKeyDown, capture);
    return () => window.removeEventListener("keydown", onKeyDown, capture);
  }, [open]);

  if (!open) return null;

  const clearMessages = () => {
    setError("");
    setGitFailure(null);
    setNotice("");
  };

  const reset = () => {
    setAlias("");
    setQuestion(null);
    setAnotherFor(null);
    setUrl("");
    setParent("");
    setFolderName("");
    setProgress(null);
    clearMessages();
    setShowDuplicateWarning(false);
  };

  const exclusive = async (run: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await run();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // Every way into a session: the folder exists, the alias rule holds. `stillWanted`
  // is asked once the check is back: false drops the start.
  const startIn = async (folder: string, nextMode: Mode, stillWanted = () => true) => {
    const duplicate = await window.electronAPI.hasRunningInstanceAt(folder, backend);
    if (!stillWanted()) return;
    if (duplicate && !alias.trim()) {
      if (nextMode === "open") {
        setShowDuplicateWarning(true);
        focusAlias.current = true;
      }
      setError("Alias is required when a duplicate instance exists");
      return;
    }
    window.localStorage.setItem(LAST_BACKEND_KEY, backend);
    window.localStorage.setItem(LAST_MODE_KEY, nextMode);
    // The Enter that started it, still held, would repeat into the new session's
    // terminal, where it can answer a question.
    swallowHeldKeyRepeats(window);
    // A session started from the browser is a pick: the next New opens beside it.
    // Only once it has started: a failed start leaves the start folder as it was.
    try {
      await startThenRemember(
        () => onSubmit(folder, alias.trim() || undefined, backend),
        () => {
          if (nextMode === "open") rememberPick(folder);
        }
      );
    } catch (err) {
      setError(`Could not start the session: ${String(err)}`);
      return;
    }
    reset();
  };

  // Go to it: the session running in the picked folder, instead of a second one.
  const goToRunning = () => {
    if (!question) return;
    const { path } = question;
    const id = question.contact.id;
    // As after a start: a held Enter must not go on into that session's terminal.
    swallowHeldKeyRepeats(window);
    reset();
    onGoTo(id);
    // A pick, once it is gone to.
    rememberPick(path);
  };

  const handleBrowseParent = async () => {
    const dir = await window.electronAPI.selectDirectory(parent, "Choose where to clone");
    if (dir) {
      setParent(dir);
      clearMessages();
    }
  };

  // Open folder's Create, and Enter or a click on a row that starts (FolderBrowser).
  // `path` is exact: a row's folder, a Browse… pick as picked, or a typed path
  // readQuery has trimmed. A session running there with the chosen backend is asked
  // about first; while the question shows, a pick of the folder is Go to it.
  // `another`: Start another.
  const startOn = (path: string | null, another = false) => exclusive(async () => {
    clearMessages();
    if (!path) {
      setError("Please select a project directory");
      return;
    }
    const askingFor = question?.backend === backend ? question.path : null;
    const anotherPath = another ? path : anotherFor?.backend === backend ? anotherFor.path : null;
    // While the question shows, at once: nothing to look up.
    if (pickAction(path, null, askingFor, anotherPath) === "go-to") {
      goToRunning();
      return;
    }
    const mine = { path, backend };
    liveStart.current = mine;
    const stillWanted = () => liveStart.current === mine;
    const folder = await exactFolder(path);
    if (!stillWanted()) return;
    if (!folder.exists) {
      setError(notAFolder(folder.path));
      return;
    }
    // By the folder as resolved ("…/app/." is "…/app"), as the contacts' folders are.
    const running = runningAt(byFolder, folder.path, backend);
    if (pickAction(path, running, askingFor, anotherPath) === "ask" && running) {
      setQuestion({ path, backend, contact: running });
      return;
    }
    await startIn(folder.path, "open", stillWanted);
  });

  const handleClone = () => exclusive(async () => {
    clearMessages();
    if (!url.trim()) {
      setError("Paste a Git URL");
      return;
    }
    if (!cloneUrlOf(url)) {
      setError("This is not a Git URL. Paste an https:// link or an SSH link (git@…).");
      return;
    }
    const nameProblem = cloneName ? folderNameProblem(cloneName) : "Enter a folder name";
    if (nameProblem) {
      setError(nameProblem);
      return;
    }
    setProgress(null);
    setCloning(true);
    // A rejection would leave the dialog stuck at "Cloning…".
    const result: CloneResult = await window.electronAPI
      .cloneRepo(url, parent, folderName)
      .catch((err: unknown) => ({ kind: "refused", reason: String(err) }));
    setCloning(false);
    switch (result.kind) {
      case "done":
        await startIn(result.path, "clone");
        break;
      case "refused":
        setError(result.reason);
        break;
      case "failed":
        setGitFailure({
          output: result.output,
          hint: result.hint,
          kept: result.removed ? undefined : result.path,
        });
        break;
      case "cancelled":
        setNotice(
          result.removed
            ? `Clone cancelled. The partial folder ${result.path} was removed.`
            : `Clone cancelled. The partial folder ${result.path} could not be removed; delete it in Finder.`
        );
        break;
    }
  });

  const handleClose = () => {
    if (busyRef.current) return;
    reset();
    onClose();
  };
  closeRef.current = handleClose;

  // Only what was found at the path typed now: a check for an earlier name can't
  // turn Clone off or point Open it at the wrong folder.
  const target = checked && checked.typed === typedTarget ? checked.folder : null;
  const targetTaken = mode === "clone" && target !== null && target.kind !== "missing";

  return (
    <div className="dialog-overlay new-instance-overlay" onClick={handleClose}>
      <div
        className="dialog new-instance-dialog"
        onClick={(e) => e.stopPropagation()}
        // Only a fresh Enter presses anything here: a held one would go on to answer
        // what its first press opened (the "already running" question, Go to it).
        onKeyDownCapture={(e) => {
          if (e.key !== "Enter" || !e.repeat) return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <h3 className="dialog-title">New Instance</h3>

        <div className="mode-tabs">
          {(["open", "clone"] as const).map((m) => (
            <button
              key={m}
              className={`mode-tab${mode === m ? " active" : ""}`}
              disabled={busy}
              onClick={() => {
                setMode(m);
                clearMessages();
              }}
            >
              {m === "open" ? "Open folder" : "Clone from Git"}
            </button>
          ))}
        </div>

        <div className="dialog-field">
          <label>Backend</label>
          <div className="backend-options">
            <label className="backend-option">
              <input
                type="radio"
                name="backend"
                value="claude"
                checked={backend === "claude"}
                disabled={busy}
                onChange={() => setBackend("claude")}
              />
              Claude Code
            </label>
            <label className="backend-option">
              <input
                type="radio"
                name="backend"
                value="opencode"
                checked={backend === "opencode"}
                disabled={busy}
                onChange={() => setBackend("opencode")}
              />
              OpenCode
            </label>
          </div>
          {!opencode.ok && opencode.reason === "missing" && (
            <div className="dialog-warning">
              <code>opencode</code> not found on PATH. The instance will fail
              to start. Install OpenCode CLI first, or pick Claude Code.
            </div>
          )}
          {!opencode.ok && opencode.reason === "outdated" && (
            <div className="dialog-warning">
              OpenCode {opencode.version} found. Multi-Code needs
              OpenCode 2: run{" "}
              <code>{OPENCODE_UPGRADE_COMMAND}</code>
            </div>
          )}
        </div>

        {mode === "open" && (
          <>
            <FolderBrowser
              browser={browser}
              byFolder={byFolder}
              backend={backend}
              busy={busy}
              onStart={(folder) => void startOn(folder)}
              onEdit={() => setError("")}
              question={
                question && {
                  path: question.path,
                  backendLabel: backendLabel(backend),
                  name: question.contact.name,
                }
              }
              onGoToRunning={() => {
                if (!busyRef.current) goToRunning();
              }}
              onStartAnother={() => {
                if (!question) return;
                setQuestion(null);
                setAnotherFor({ path: question.path, backend: question.backend });
                void startOn(question.path, true);
              }}
            />

            {showDuplicateWarning && (
              <div className="dialog-warning">
                An instance with this backend is already running in this directory.
                Please provide an alias.
              </div>
            )}
          </>
        )}

        {mode === "clone" && (
          <>
            <div className="dialog-field">
              <label>Git URL</label>
              <input
                type="text"
                value={url}
                disabled={busy}
                onChange={(e) => {
                  setUrl(e.target.value);
                  clearMessages();
                }}
                placeholder="git@github.com:owner/repo.git or https://github.com/owner/repo"
                className="dialog-input full"
              />
            </div>
            <div className="dialog-field">
              <label>Clone into</label>
              <div className="path-input-row">
                <input
                  type="text"
                  value={parent}
                  disabled={busy}
                  onChange={(e) => {
                    setParent(e.target.value);
                    clearMessages();
                  }}
                  placeholder="/path/to/parent"
                  className="dialog-input"
                />
                <button className="browse-btn" disabled={busy} onClick={handleBrowseParent}>
                  Browse
                </button>
              </div>
            </div>
            <div className="dialog-field">
              <label>
                Folder name (optional, like the last argument of <code>git clone</code>)
              </label>
              <input
                type="text"
                value={folderName}
                disabled={busy}
                onChange={(e) => {
                  setFolderName(e.target.value);
                  clearMessages();
                }}
                placeholder={repoNameOf(url) || "the repo's name"}
                className="dialog-input full"
              />
              {target && <div className="target-path">→ {target.path}</div>}
            </div>

            {targetTaken && !cloning && (
              <div className="dialog-warning">
                {target.path} already exists.
                {target.kind === "directory" ? (
                  <>
                    {" "}Open it, or type another folder name.
                    <button
                      className="inline-btn"
                      disabled={busy}
                      onClick={() => {
                        clearMessages();
                        void exclusive(() => startIn(target.path, "clone"));
                      }}
                    >
                      Open it
                    </button>
                  </>
                ) : (
                  " Type another folder name."
                )}
              </div>
            )}

            {cloning && (
              <div className="clone-progress">
                {/* git's own first line already names the target. */}
                <div className="line">{progress?.line ?? "Starting git…"}</div>
                {progress?.percent != null && (
                  <div className="bar">
                    <div style={{ width: `${progress.percent}%` }} />
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {notice && <div className="dialog-info">{notice}</div>}

        <div className="dialog-field">
          <label>
            Alias {showDuplicateWarning ? "(required)" : "(optional)"}{" "}
            <span className="dialog-hint">the session&apos;s name in the sidebar</span>
          </label>
          <input
            type="text"
            ref={aliasRef}
            value={alias}
            disabled={busy}
            onChange={(e) => setAlias(e.target.value)}
            onKeyDown={(e) => {
              const k = {
                key: e.key,
                shiftKey: e.shiftKey,
                altKey: e.altKey,
                ctrlKey: e.ctrlKey,
                metaKey: e.metaKey,
                isComposing: e.nativeEvent.isComposing,
                keyCode: e.keyCode,
                repeat: e.repeat,
              };
              if (!submitsFromAlias(k)) return;
              e.preventDefault();
              // What Create (or Clone) would do, as that button stands.
              if (mode === "open") void startOn(openTarget);
              else if (!(busy || targetTaken)) void handleClone();
            }}
            placeholder="e.g. frontend, api-fix"
            className="dialog-input full"
          />
        </div>

        {error && <div className="dialog-error">{error}</div>}
        {gitFailure && (
          <div className="dialog-error">
            {gitFailure.kept
              ? `git clone failed, and the partial folder ${gitFailure.kept} could not be removed; delete it in Finder. git said:`
              : "git clone failed. Nothing was kept. git said:"}
            <pre>{gitFailure.output}</pre>
            {gitFailure.hint}
          </div>
        )}

        <div className="dialog-actions">
          {mode === "open" && (
            <span className="dialog-keys">
              <kbd>↑</kbd>
              <kbd>↓</kbd> choose · <kbd>Enter</kbd> start or open · <kbd>→</kbd> go in ·{" "}
              <kbd>←</kbd> back · <kbd>Esc</kbd> close
            </span>
          )}
          <button
            className="dialog-btn cancel"
            disabled={busy && !cloning}
            onClick={cloning ? () => void window.electronAPI.cancelClone() : handleClose}
          >
            {cloning ? "Cancel clone" : "Cancel"}
          </button>
          {mode === "open" ? (
            <button
              className="dialog-btn primary"
              disabled={busy}
              onClick={() => void startOn(openTarget)}
            >
              Create
            </button>
          ) : (
            <button
              className="dialog-btn primary"
              disabled={busy || targetTaken}
              onClick={handleClone}
            >
              {cloning ? "Cloning…" : "Clone"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
