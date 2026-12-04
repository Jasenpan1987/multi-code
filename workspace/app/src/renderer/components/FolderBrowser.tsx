// The New dialog's Open folder mode (epic projects, docs/specs/projects/prd.md, Part
// A): the Project box, Browse…, the path line and one folder's subfolders. The
// state lives in useFolderBrowser, called by the dialog, so it outlasts a switch to
// Clone from Git and gives Create the folder it acts on. Rows, keys and tags are
// worked out in folderBrowsing.ts.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { BackendName, FolderListing, Instance } from "../../shared/types";
import {
  boxIntent,
  browserTarget,
  browserView,
  canGoIn,
  completePath,
  contactTag,
  crumbsOf,
  highlightIndex,
  moveHighlight,
  nameSegments,
  parentFolder,
  pinHighlight,
  pointerActs,
  questionKeyOf,
  questionMountFocus,
  questionTab,
  rowAction,
  type BrowserRow,
  type BrowserView,
  type QuestionButton,
  type QuestionFocus,
} from "./folderBrowsing";
import { ageText, readQuery } from "./folderFilter";

export interface FolderBrowserState {
  home: string | null;
  // The folder the browser is in, before any typed path.
  folder: string | null;
  query: string;
  // The folder the box's text lists (a typed path's), with its filter.
  read: { folder: string; filter: string; isPath: boolean } | null;
  // Null until the listing of read.folder is in.
  view: BrowserView | null;
  highlight: number;
  // What Create and Enter with no row act on (browserTarget).
  target: string | null;
  setQuery: (text: string) => void;
  goTo: (folder: string) => void;
  goIn: (row: BrowserRow) => void;
  goUp: () => void;
  move: (step: 1 | -1) => void;
  setHighlight: (index: number) => void;
  browse: () => Promise<void>;
  // Set by move and goUp: the next drawn list brings the highlight into sight.
  revealRef: RefObject<boolean>;
}

/**
 * The browser of one opening of the dialog: it starts where browseStart says, and
 * lists the folder the box's text names while `active` (Open folder shown).
 * `starting`: a start is being checked, for the folder highlighted now.
 */
export function useFolderBrowser(open: boolean, active: boolean, starting = false): FolderBrowserState {
  const [home, setHome] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [query, setQueryState] = useState("");
  // The highlighted row by its folder, so it stays on the same folder as the list
  // changes under it. Null: the view's first highlight. A folder not in the list
  // highlights nothing.
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ folder: string; listing: FolderListing } | null>(null);
  // The last Browse… pick, as picked: the target while the box still holds it.
  const [picked, setPicked] = useState<string | null>(null);
  // Listings seen since the dialog opened: going back up shows the folder at once,
  // while a fresh listing is read.
  const cache = useRef(new Map<string, FolderListing>());
  // Every read is numbered: only the latest one is shown, and only the latest one of
  // a folder is cached, so an older read that answers late changes nothing. Zero
  // while the dialog is closed.
  const reads = useRef({ seq: 0, latest: 0, latestOf: new Map<string, number>() });
  const revealRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // checkFolder resolves "~" without reading anything: the renderer has no home.
    void Promise.all([window.electronAPI.browseStart(), window.electronAPI.checkFolder("~")]).then(
      ([start, homeFolder]) => {
        if (cancelled) return;
        setHome(homeFolder.path);
        setFolder(start);
      }
    );
    // Cleared as the dialog closes, so the next opening starts from nothing.
    const listings = cache.current;
    const numbering = reads.current;
    return () => {
      cancelled = true;
      setHome(null);
      setFolder(null);
      setQueryState("");
      setHighlightKey(null);
      setLoaded(null);
      setPicked(null);
      listings.clear();
      numbering.latest = 0;
      numbering.latestOf.clear();
    };
  }, [open]);

  const read = useMemo(
    () => (home !== null && folder !== null ? readQuery(query, folder, home) : null),
    [query, folder, home]
  );
  const listedFolder = read?.folder ?? null;

  useEffect(() => {
    if (!open || !active || listedFolder === null) return;
    const numbering = reads.current;
    const seq = ++numbering.seq;
    numbering.latest = seq;
    numbering.latestOf.set(listedFolder, seq);
    const seen = cache.current.get(listedFolder);
    if (seen) setLoaded({ folder: listedFolder, listing: seen });
    void window.electronAPI.listFolder(listedFolder).then((listing) => {
      if (numbering.latestOf.get(listedFolder) === seq) cache.current.set(listedFolder, listing);
      if (numbering.latest === seq) setLoaded({ folder: listedFolder, listing });
    });
  }, [open, active, listedFolder]);

  const current = read && loaded?.folder === read.folder ? loaded.listing : null;

  const view = useMemo(() => (read && current ? browserView(current, read) : null), [read, current]);
  const highlight = highlightIndex(view, highlightKey);
  const row = view?.rows[highlight];
  const target = browserTarget(row, picked, query, read);

  // From the moment a start is asked for, its folder stays highlighted (pinHighlight)
  // until the builder moves the highlight or edits the box, so a listing read while
  // it is checked can't change what it starts in. Before anything else can render.
  useLayoutEffect(() => {
    // Only as a start begins, with the row highlighted then.
    if (starting && active) setHighlightKey((key) => pinHighlight(key, row));
  }, [starting]);

  const setQuery = useCallback((text: string) => {
    setQueryState(text);
    setHighlightKey(null);
    revealRef.current = false;
  }, []);

  const goTo = useCallback(
    (to: string) => {
      setFolder(to);
      setQuery("");
    },
    [setQuery]
  );

  const goIn = useCallback(
    (into: BrowserRow) => {
      if (!canGoIn(into)) return;
      if (read?.isPath) setQuery(completePath(query, into.name));
      else goTo(into.path);
    },
    [read, query, setQuery, goTo]
  );

  const goUp = useCallback(() => {
    if (folder === null) return;
    const parent = parentFolder(folder);
    if (parent === null) return;
    setFolder(parent);
    setQueryState("");
    // The folder we came from, once the parent's listing is in.
    setHighlightKey(folder);
    revealRef.current = true;
  }, [folder]);

  const rows = view?.rows;
  const move = useCallback(
    (step: 1 | -1) => {
      if (!rows) return;
      const next = moveHighlight(highlight, rows.length, step);
      if (next < 0) return;
      setHighlightKey(rows[next].path);
      revealRef.current = true;
    },
    [rows, highlight]
  );

  const setHighlight = useCallback(
    (index: number) => {
      const at = rows?.[index];
      if (at) setHighlightKey(at.path);
    },
    [rows]
  );

  // The system picker, opened where the browser is. Its pick fills the box, as the
  // path field's Browse did, highlighted so Create starts there, and is the target
  // as picked until the box is edited, row or no row.
  const browse = useCallback(async () => {
    const dir = await window.electronAPI.selectDirectory(listedFolder ?? undefined);
    if (!dir) return;
    setQueryState(dir);
    setHighlightKey(dir);
    setPicked(dir);
    revealRef.current = true;
  }, [listedFolder]);

  return {
    home,
    folder,
    query,
    read,
    view,
    highlight,
    target,
    setQuery,
    goTo,
    goIn,
    goUp,
    move,
    setHighlight,
    browse,
    revealRef,
  };
}

// A press on the list or the path line leaves the cursor in the Project box.
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

// "A <backend> session is already running here", shown under the picked folder's
// row (Story A6).
export interface RunningQuestion {
  path: string;
  backendLabel: string;
  name: string;
}

interface FolderBrowserProps {
  browser: FolderBrowserState;
  // The contacts by folder (contactsByFolder), for the rows' tags.
  byFolder: Map<string, Instance[]>;
  backend: BackendName;
  busy: boolean;
  // Pick `folder` as Create does; null is Create with nothing to act on.
  onStart: (folder: string | null) => void;
  // Fires as the box takes text, so the dialog can clear its messages.
  onEdit: () => void;
  question: RunningQuestion | null;
  onGoToRunning: () => void;
  onStartAnother: () => void;
}

export function FolderBrowser({
  browser,
  byFolder,
  backend,
  busy,
  onStart,
  onEdit,
  question,
  onGoToRunning,
  onStartAnother,
}: FolderBrowserProps) {
  const { view, highlight, read } = browser;
  const listRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLInputElement>(null);
  const goToRef = useRef<HTMLButtonElement>(null);
  const anotherRef = useRef<HTMLButtonElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const crumbs = read && browser.home !== null ? crumbsOf(read.folder, browser.home) : [];
  const viewKey = read ? `${read.folder}\n${read.filter}` : "";

  // A new folder or filter shows the list from its top, with its first highlight
  // (a folder named as typed may be far down) in sight; so is a moved highlight
  // (keys, the folder we came from, a Browse pick). A fresh read of the folder
  // shown, or the pointer, moves nothing.
  const shownKey = useRef("");
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !view) return;
    let reveal = browser.revealRef.current;
    if (shownKey.current !== viewKey) {
      shownKey.current = viewKey;
      list.scrollTop = 0;
      reveal = true;
    }
    if (reveal && highlight >= 0) {
      list.querySelector<HTMLElement>(`[data-i="${highlight}"]`)?.scrollIntoView({ block: "nearest" });
      browser.revealRef.current = false;
    }
  }, [view, viewKey, highlight, browser.revealRef]);

  // The question, with its buttons, in sight as it appears, and the focus on Go to
  // it: a fresh Enter then goes to the session, from Enter in the box as from Create
  // (which is disabled while the start was checked, and would hold the focus
  // nowhere). As the buttons mount (questionMountFocus): once per question, so Tab
  // can move on from it, and again for whichever button held the focus when the
  // question moves under its row as the listing comes in, which draws them anew.
  const questionKey = questionKeyOf(question);
  const questionFocus = useRef<QuestionFocus>({ key: null, held: null });
  const mounted = useMemo(() => {
    const ofButton =
      (button: QuestionButton, ref: RefObject<HTMLButtonElement | null>) =>
      (element: HTMLButtonElement | null) => {
        ref.current = element;
        if (!element) return;
        const { focus, next } = questionMountFocus(questionFocus.current, questionKey, button);
        questionFocus.current = next;
        if (focus) element.focus();
      };
    return { goTo: ofButton("go-to", goToRef), another: ofButton("another", anotherRef) };
  }, [questionKey]);
  // Which button holds the focus. A blur as a button is drawn anew goes to no element.
  const heldBy = (button: QuestionButton) => ({
    onFocus: () => {
      questionFocus.current.held = button;
    },
    onBlur: (e: React.FocusEvent) => {
      if (e.relatedTarget) questionFocus.current.held = null;
    },
  });
  useLayoutEffect(() => {
    // Gone: asked again, the question takes the focus again.
    if (questionKey === null) questionFocus.current = { key: null, held: null };
    else listRef.current?.querySelector(".fx-ask")?.scrollIntoView({ block: "nearest" });
  }, [questionKey]);

  // Clicks in the list and on the path line wait while a start is checked (pointerActs).
  const clicks = pointerActs("click", { starting: busy, asking: question !== null });

  // Enter or a click on a row. The row is highlighted first: a pick is for the
  // folder highlighted (the dialog drops one whose folder has changed).
  const activate = (index: number | null) => {
    if (!clicks) return;
    const row = index === null ? undefined : view?.rows[index];
    if (!row || index === null) {
      onStart(browser.target);
      return;
    }
    if (index !== highlight) browser.setHighlight(index);
    // While its question shows, picking the row again means Go to it.
    if (rowAction(row) === "in" && question?.path !== row.path) browser.goIn(row);
    else onStart(row.path);
  };

  const startRow = (index: number) => {
    const row = view?.rows[index];
    if (!row || !clicks) return;
    if (index !== highlight) browser.setHighlight(index);
    onStart(row.path);
  };

  // Tab and Shift+Tab go round the question's buttons and the box; Enter on a
  // button presses it, as on any button.
  const tabFrom = (from: "go-to" | "another") => (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const to = questionTab(from, e.shiftKey);
    (to === "box" ? boxRef : to === "go-to" ? goToRef : anotherRef).current?.focus();
  };

  const questionView = question && (
    <div className="fx-ask">
      <span className="grow">
        A {question.backendLabel} session is already running here: <b>{question.name}</b>
      </span>
      <button
        ref={mounted.goTo}
        className="mini-btn primary"
        onClick={onGoToRunning}
        onKeyDown={tabFrom("go-to")}
        {...heldBy("go-to")}
      >
        Go to it
      </button>
      <button
        ref={mounted.another}
        className="mini-btn"
        onClick={onStartAnother}
        onKeyDown={tabFrom("another")}
        {...heldBy("another")}
      >
        Start another
      </button>
    </div>
  );
  // Under its row; above the list for a typed folder the list has no row for.
  const questionRow = question ? (view?.rows.findIndex((r) => r.path === question.path) ?? -1) : -1;

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const box = e.currentTarget;
    const row = view?.rows[highlight];
    const intent = boxIntent(
      {
        key: e.key,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        isComposing: e.nativeEvent.isComposing,
        keyCode: e.keyCode,
        repeat: e.repeat,
      },
      {
        value: box.value,
        caretAtEnd: box.selectionStart === box.value.length && box.selectionEnd === box.value.length,
      },
      canGoIn(row),
      browser.folder !== null && parentFolder(browser.folder) !== null,
      question !== null,
      busy
    );
    if (intent === null) return;
    e.preventDefault();
    if (intent === "next") browser.move(1);
    else if (intent === "previous") browser.move(-1);
    else if (intent === "in" && row) browser.goIn(row);
    else if (intent === "up") browser.goUp();
    else if (intent === "question") goToRef.current?.focus();
    else if (intent === "question-last") anotherRef.current?.focus();
    else if (intent === "enter") activate(highlight >= 0 ? highlight : null);
  };

  const now = Date.now();
  let headingShown = false;

  return (
    <div className="dialog-field">
      <label htmlFor="fx-box">
        Project <span className="dialog-hint">type to filter this folder, or type a path</span>
      </label>
      <div className="fx-input-row">
        <input
          ref={boxRef}
          id="fx-box"
          type="text"
          className="fx-input"
          value={browser.query}
          placeholder="Filter this folder, e.g. port"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          // Never disabled while a start is checked: that would take the cursor
          // out of the box, and a refusal is answered by typing. Starts are one
          // at a time anyway.
          onChange={(e) => {
            browser.setQuery(e.target.value);
            onEdit();
          }}
          onKeyDown={onKeyDown}
        />
        <button className="browse-btn" disabled={busy} onClick={() => void browser.browse()}>
          Browse…
        </button>
      </div>
      <div className="fx">
        <div className="fx-crumbs" onMouseDown={keepFocus}>
          {crumbs.map((c, i) => (
            <span key={c.path} className="fx-crumb-part">
              {i > 0 && crumbs[i - 1].path !== "/" && <span className="fx-sep">/</span>}
              <span
                className={`fx-crumb${i === crumbs.length - 1 ? " last" : ""}`}
                title={c.path}
                onClick={() => {
                  if (clicks) browser.goTo(c.path);
                }}
              >
                {c.label}
              </span>
            </span>
          ))}
          {read && parentFolder(read.folder) !== null && (
            <span className="fx-up">← in an empty box: up</span>
          )}
        </div>
        <div
          ref={listRef}
          className="fx-list"
          onMouseDown={keepFocus}
          onMouseMove={(e) => {
            const last = pointer.current;
            pointer.current = { x: e.clientX, y: e.clientY };
            const moved = !last || last.x !== e.clientX || last.y !== e.clientY;
            // The question stays with its row while the pointer goes to its buttons,
            // and a start being checked with its folder.
            if (!pointerActs("move", { moved, starting: busy, asking: question !== null })) return;
            const item = (e.target as HTMLElement).closest<HTMLElement>(".fx-item");
            const index = item ? Number(item.dataset.i) : -1;
            if (index >= 0 && index !== highlight) browser.setHighlight(index);
          }}
        >
          {!view && <div className="fx-empty fx-loading">Reading…</div>}
          {questionRow < 0 && questionView}
          {view?.rows.map((row, i) => {
            const tag = contactTag(byFolder, row.path, backend);
            const heading = row.kind === "folder" && !headingShown && view.heading;
            if (heading) headingShown = true;
            return (
              <FolderRowView
                key={row.path}
                row={row}
                index={i}
                heading={heading || null}
                active={i === highlight}
                tag={tag}
                age={row.entry ? ageText(row.entry.changedAt, now) : null}
                onActivate={activate}
                onStart={startRow}
                onGoIn={(into) => {
                  if (clicks) browser.goIn(into);
                }}
                after={i === questionRow ? questionView : null}
              />
            );
          })}
          {view?.note && <BrowserNoteView note={view.note} />}
        </div>
      </div>
    </div>
  );
}

function FolderRowView({
  row,
  index,
  heading,
  active,
  tag,
  age,
  onActivate,
  onStart,
  onGoIn,
  after,
}: {
  row: BrowserRow;
  index: number;
  heading: string | null;
  active: boolean;
  tag: ReturnType<typeof contactTag>;
  age: string | null;
  onActivate: (index: number) => void;
  onStart: (index: number) => void;
  onGoIn: (row: BrowserRow) => void;
  // Drawn under the row: the "already running" question.
  after: React.ReactNode;
}) {
  const goesIn = canGoIn(row);
  return (
    <>
      {heading && <div className="fx-head">{heading}</div>}
      <div
        className={`fx-item${row.kind === "self" ? " self" : ""}${active ? " active" : ""}`}
        data-i={index}
        onClick={() => onActivate(index)}
      >
        <span className="fx-name" title={row.kind === "folder" ? row.name : row.path}>
          {row.kind === "self" ? (
            <>
              Use this folder: <b>{row.name}</b>
            </>
          ) : (
            nameSegments(row.name, row.marks, row.prefixLength).map((s, i) => {
              const text = s.mark ? <mark>{s.text}</mark> : s.text;
              return s.grey ? (
                <span key={i} className="pre">
                  {text}
                </span>
              ) : (
                <span key={i}>{text}</span>
              );
            })
          )}
        </span>
        <span className="fx-meta">
          {tag && (
            <span className={`fx-badge${tag.running ? " run" : ""}`} title={tag.title}>
              {tag.text}
            </span>
          )}
          {age !== null && (
            <span className="fx-age" title="Last changed">
              {age}
            </span>
          )}
          {/* Shown on the highlighted row and under the pointer (CSS). */}
          {rowAction(row) === "start" && (
            <button
              className="fx-start"
              tabIndex={-1}
              title="Start a session here"
              onClick={(e) => {
                e.stopPropagation();
                onStart(index);
              }}
            >
              Start
            </button>
          )}
        </span>
        <button
          className={`fx-in${goesIn ? "" : " none"}`}
          tabIndex={-1}
          title={goesIn ? `Go into ${row.name}` : undefined}
          onClick={(e) => {
            e.stopPropagation();
            onGoIn(row);
          }}
        >
          ›
        </button>
      </div>
      {after}
    </>
  );
}

function BrowserNoteView({ note }: { note: NonNullable<BrowserView["note"]> }) {
  switch (note.kind) {
    case "missing":
      return (
        <div className="fx-empty">
          No folder <b>{note.display}</b>.
          <br />
          Check the path, or use <b>Browse…</b>
        </div>
      );
    case "unreadable":
      return (
        <div className="fx-empty">
          Can&apos;t read this folder.
          <br />
          Go up with ←, or use <b>Browse…</b>
        </div>
      );
    case "no-match":
      return (
        <div className="fx-empty">
          Nothing in <b>{note.display}</b> has “{note.filter}”.
          <br />
          Go up with ←, type a path, or use <b>Browse…</b>
        </div>
      );
    case "no-folders":
      return <div className="fx-empty">No folders in here.</div>;
  }
}
