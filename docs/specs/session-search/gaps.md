# Session search — Gaps

Raised with the PRD on 2026-12-16 (`docs/timeline/2026-12-16_session-search-ideation.md`).

## Resolved Gaps

| ID | Question | Resolution | Resolved |
|----|----------|------------|----------|
| G-1407 | Search what was said in a session, or only names and details? | What was said too: prompts and replies, no tool output, sidebar sessions only. | 2026-12-16 builder |
| G-1408 | A clickable way to open the box: a bar above the list, a button next to "+ New", or none? | The bar above the list, as in the mock. The builder first picked the button next to "+ New", then said the mock was right as it was. | 2026-12-16 builder |
| G-1409 | Which key opens the box: ⌘K (as in the mock) or ⌘F? | ⌘F: the builder finds it the most natural. ⌘F is then not free for finding text inside a terminal later. | 2026-12-16 builder |
| G-1401 | With nothing typed, what comes first: the most recently used sessions, or the ones waiting for the builder? | As in the mock: "Waiting for you" first, then "Recent". The builder found the question unclear and said the mock was right as it was. | 2026-12-16 builder |

## Open Gaps

| ID | Question | Impacts | Ask | Status |
|----|----------|---------|-----|--------|
| G-1402 | Keep when each session was last selected across restarts? | Story 2 | ⚠️ Assumption: yes; it loses nothing. | assumed |
| G-1403 | Keep the conversation text in memory only, or also in a file for a faster start? | Story 4, privacy | ⚠️ Assumption: memory only; no second copy of conversations on disk. Read again at each launch. | assumed |
| G-1404 | ⌘F while another dialog is open: nothing, or close that dialog and open the box? | Story 1 | ⚠️ Assumption: nothing, so a half-filled dialog is never lost. | assumed |
| G-1405 | Pinyin initials (`ss` finds a name written in Chinese characters)? | Story 3 | ⚠️ Assumption: not now. 10 of 43 names contain Chinese characters, and typing the characters finds them. | assumed |
| G-1406 | OpenCode: jump to the matched message with the keys Multi-Code binds, instead of only quoting it? | Story 5 | ⚠️ Assumption: later. A quote bar first. | assumed |
