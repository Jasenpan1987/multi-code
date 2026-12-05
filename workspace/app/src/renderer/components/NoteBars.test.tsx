// The pencil is only on what edits a note, the session header's button
// (rough-edges Story 2): the two bars' titles have none.

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NoteBar, StartupNotesBar } from "./NoteBars";

const note = { text: "Check the login redirect", writtenAt: Date.UTC(2026, 11, 5, 9, 30) };
const noop = () => {};

describe("NoteBar", () => {
  it("is titled Your note, with no pencil", () => {
    const html = renderToStaticMarkup(<NoteBar note={note} onEdit={noop} onDone={noop} />);
    expect(html).toContain('<span class="note-bar-title">Your note</span>');
    expect(html).not.toContain("✎");
  });
});

describe("StartupNotesBar", () => {
  it("is titled Notes you left, with no pencil", () => {
    const html = renderToStaticMarkup(
      <StartupNotesBar notes={[{ id: "a", name: "Shop", note }]} onOpen={noop} onClose={noop} />
    );
    expect(html).toContain('<span class="startup-notes-title">Notes you left</span>');
    expect(html).not.toContain("✎");
  });
});
