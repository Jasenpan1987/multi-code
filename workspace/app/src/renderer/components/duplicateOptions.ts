// What Duplicate offers (docs/specs/duplicate-options/prd.md): each choice's label,
// the line under it, and whether it can be picked, from what main says about the
// contact. No React, so it can be tested on its own.

import { OPENCODE_UPGRADE_COMMAND } from "../../shared/types";
import type { BackendAvailability, BackendName } from "../../shared/types";

export type DuplicateChoice = "fork" | "new" | "other";

export interface DuplicateOption {
  choice: DuplicateChoice;
  label: string;
  detail: string;
  disabled: boolean;
}

export function backendLabel(backend: BackendName): string {
  return backend === "opencode" ? "OpenCode" : "Claude Code";
}

export function otherBackend(backend: BackendName): BackendName {
  return backend === "claude" ? "opencode" : "claude";
}

// `canFork` and `other` are null while main hasn't answered yet.
export function duplicateOptions(
  backend: BackendName,
  canFork: boolean | null,
  other: BackendAvailability | null
): DuplicateOption[] {
  const tool = backendLabel(backend);
  const otherTool = backendLabel(otherBackend(backend));
  return [
    {
      choice: "fork",
      label: "Fork this session",
      detail:
        canFork === null
          ? "Checking for a conversation to copy…"
          : canFork
            ? "Copies this conversation into a new session. Both work on the same files."
            : "Nothing to fork yet: no message has been sent in this session.",
      disabled: canFork !== true,
    },
    {
      choice: "new",
      label: "New session",
      detail: `A fresh session in this project, with ${tool}.`,
      disabled: false,
    },
    {
      choice: "other",
      label: `New session with ${otherTool}`,
      detail: otherDetail(otherTool, other),
      disabled: other?.ok !== true,
    },
  ];
}

function otherDetail(otherTool: string, other: BackendAvailability | null): string {
  return (
    unavailableReason(otherTool, other) ??
    `A fresh session in this project, with ${otherTool}. No conversation is carried over.`
  );
}

/**
 * Why a tool can't start a session yet, or null when it can: still being checked, too
 * old, or not installed. Duplicate's other tool and the sidebar's new-session items
 * (epic projects) say it the same way.
 */
export function unavailableReason(
  tool: string,
  availability: BackendAvailability | null
): string | null {
  if (availability === null) return `Checking for ${tool}…`;
  if (availability.ok) return null;
  if (availability.reason === "outdated") {
    return `${tool} ${availability.version} is too old for Multi-Code. Upgrade with: ${OPENCODE_UPGRADE_COMMAND}`;
  }
  return `${tool} isn't installed.`;
}
