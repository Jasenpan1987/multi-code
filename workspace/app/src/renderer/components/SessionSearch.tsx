import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import {
  SHOWN_LABEL,
  emptyList,
  highlightRanges,
  matchSessions,
  searchItems,
  searchWords,
  shownText,
  snippet,
  type SearchItem,
  type SessionMatch,
} from "./searchMatch";
import type { ProjectColors } from "../../shared/projectColors";
import type { Instance } from "../../shared/types";

// The search box (docs/specs/session-search/prd.md; the mock
// .omt/probes/session-search/session-search.html): one place to get to any session
// in the sidebar. Opened by ⌘F or the bar above the list (App), closed by Esc, ⌘F
// again, a click outside, or a pick.

export const SEARCH_PLACEHOLDER = "Find a session: name, project, note, or something said in it";
export const NO_MATCH = "No session in the list matches.";

interface SessionSearchProps {
  // Every session of the sidebar, in its list order.
  instances: Instance[];
  unreadCounts: ReadonlyMap<string, number>;
  selectedId: string | null;
  // Each project's colours by its folder, as the sidebar draws them.
  colorOf: ReadonlyMap<string, ProjectColors>;
  onPick: (id: string) => void;
  onClose: () => void;
}

// One row the highlight can be on.
interface Row {
  key: string;
  item: SearchItem;
  match?: SessionMatch;
  onScreen?: boolean;
}

interface Section {
  title: string;
  rows: Row[];
}

function formatUnread(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** `text` with the typed words marked. */
function Marked({ text, words }: { text: string; words: readonly string[] }) {
  const ranges = highlightRanges(text, words);
  if (ranges.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<mark key={start}>{text.slice(start, end)}</mark>);
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

export function SessionSearch({
  instances,
  unreadCounts,
  selectedId,
  colorOf,
  onPick,
  onClose,
}: SessionSearchProps) {
  const [query, setQuery] = useState("");
  // What the list matches: the box's text, held back while an input method composes,
  // so the pinyin letters typed on the way to a character never filter the list.
  const [settled, setSettled] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const byId = useMemo(() => new Map(instances.map((i) => [i.id, i])), [instances]);
  const items = useMemo(() => searchItems(instances, unreadCounts), [instances, unreadCounts]);
  const words = useMemo(() => searchWords(settled), [settled]);

  const sections = useMemo((): Section[] => {
    if (words.length === 0) {
      const { waiting, recent } = emptyList(items, selectedId);
      const out: Section[] = [];
      if (waiting.length > 0) {
        out.push({ title: "Waiting for you", rows: waiting.map((item) => ({ key: item.id, item })) });
      }
      out.push({
        title: "Recent",
        rows: recent.map((item) => ({ key: item.id, item, onScreen: item.id === selectedId })),
      });
      return out;
    }
    const found = matchSessions(words, items);
    return found.length === 0
      ? []
      : [{ title: "Sessions", rows: found.map((m) => ({ key: m.item.id, item: m.item, match: m })) }];
  }, [words, items, selectedId]);

  const rows = useMemo(() => sections.flatMap((s) => s.rows), [sections]);
  const activeIndex = Math.min(active, Math.max(0, rows.length - 1));

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // The highlighted row stays in sight as the arrows move it.
  useLayoutEffect(() => {
    resultsRef.current
      ?.querySelector<HTMLElement>(".search-row.active")
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, rows]);

  const pick = (row: Row | undefined) => {
    if (row) onPick(row.item.id);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // An input method's own keys: Enter confirms its characters, the arrows pick
    // among them.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(rows.length - 1, activeIndex + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(0, activeIndex - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(rows[activeIndex]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  const typed = (value: string, composing: boolean) => {
    setQuery(value);
    if (composing) return;
    setSettled(value);
    setActive(0);
  };

  let index = 0;
  const renderRow = (row: Row) => {
    const i = index++;
    const inst = byId.get(row.item.id);
    const { item, match } = row;
    const colors = colorOf.get(item.projectCwd);
    const look = inst?.status === "running" ? colors?.live : colors?.dead;
    const second = match?.shown ? `${SHOWN_LABEL[match.shown]}: ${snippet(shownText(match), words)}` : null;
    const unread = item.unread;
    return (
      <div
        key={row.key}
        className={`search-row${i === activeIndex ? " active" : ""}${inst?.status === "stopped" ? " stopped" : ""}`}
        data-id={item.id}
        role="option"
        aria-selected={i === activeIndex}
        onMouseMove={() => {
          if (i !== activeIndex) setActive(i);
        }}
        // Before the input loses the focus, so the box never blinks out of focus.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => pick(row)}
      >
        {inst && (
          <Avatar
            backend={inst.backend}
            online={inst.status === "running"}
            working={inst.working}
            alert={false}
          />
        )}
        <div className="search-main">
          <div className="search-line1">
            <span className={`search-name${item.placeholder ? " row-default" : ""}`}>
              <Marked text={item.name} words={words} />
              {item.worktree !== undefined && (
                <span className="row-worktree">
                  ⑂{item.worktree ? " " : ""}
                  <Marked text={item.worktree} words={words} />
                </span>
              )}
            </span>
            <span
              className="search-project"
              style={look ? { background: look.bar, color: look.text } : undefined}
            >
              <Marked text={item.project} words={words} />
            </span>
          </div>
          {second && (
            <div className="search-why">
              <Marked text={second} words={words} />
            </div>
          )}
        </div>
        <div className="search-tail">
          {row.onScreen ? (
            <span className="search-state">on screen</span>
          ) : inst?.status === "stopped" ? (
            <span className="search-state">stopped</span>
          ) : inst?.working ? (
            <span className="search-state">working</span>
          ) : null}
          {unread > 0 && <span className="unread-badge">{formatUnread(unread)}</span>}
        </div>
      </div>
    );
  };

  return (
    <div
      className="dialog-overlay search-overlay"
      // A press outside the box closes it; one inside never reaches here.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="search-box" role="dialog" aria-label="Find a session">
        <input
          ref={inputRef}
          className="search-input"
          value={query}
          placeholder={SEARCH_PLACEHOLDER}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded="true"
          aria-controls="search-results"
          onChange={(e) => typed(e.target.value, (e.nativeEvent as InputEvent).isComposing === true)}
          onCompositionEnd={(e) => typed(e.currentTarget.value, false)}
          onKeyDown={onKeyDown}
        />
        <div className="search-results" id="search-results" role="listbox" ref={resultsRef}>
          {rows.length === 0 ? (
            <div className="search-empty">{NO_MATCH}</div>
          ) : (
            sections.map((s) => (
              <div key={s.title} className="search-section">
                <div className="search-head">{s.title}</div>
                {s.rows.map(renderRow)}
              </div>
            ))
          )}
        </div>
        <div className="search-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> open
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
          <span className="grow" />
          <span>Sessions in the list only</span>
        </div>
      </div>
    </div>
  );
}
