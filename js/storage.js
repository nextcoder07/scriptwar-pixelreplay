/**
 * Validated localStorage persistence for PIXEL_REPLAY.
 * Saves board, undo/redo stacks (undoStack doubles as replay timeline),
 * and editor settings. Rejects snapshots whose board disagrees with history.
 */

import {
  CELL_COUNT,
  VALID_SPEEDS,
  VALID_TOOLS,
  normalizeHexColor
} from "./state.js";

export const STORAGE_KEY = "pixel-replay-studio-v1";
const PROBE_KEY = "__pixel_replay_probe__";

export function isStorageAvailable() {
  try {
    localStorage.setItem(PROBE_KEY, "1");
    localStorage.removeItem(PROBE_KEY);
    return true;
  } catch {
    return false;
  }
}

function isValidCellColor(value) {
  return value === null || normalizeHexColor(value) !== null;
}

function isValidChange(change) {
  return (
    change &&
    typeof change === "object" &&
    Number.isInteger(change.index) &&
    change.index >= 0 &&
    change.index < CELL_COUNT &&
    isValidCellColor(change.before) &&
    isValidCellColor(change.after)
  );
}

function isValidTransaction(tx) {
  return (
    tx &&
    typeof tx === "object" &&
    typeof tx.id === "string" &&
    (tx.type === "stroke" || tx.type === "fill") &&
    VALID_TOOLS.includes(tx.tool) &&
    isValidCellColor(tx.color ?? null) &&
    Array.isArray(tx.changes) &&
    tx.changes.length > 0 &&
    tx.changes.every(isValidChange)
  );
}

export function validateStoredSnapshot(data) {
  if (!data || typeof data !== "object" || data.version !== 1) {
    return false;
  }

  if (!Array.isArray(data.board) || data.board.length !== CELL_COUNT || !data.board.every(isValidCellColor)) {
    return false;
  }

  if (!Array.isArray(data.undoStack) || !data.undoStack.every(isValidTransaction)) {
    return false;
  }

  if (!Array.isArray(data.redoStack) || !data.redoStack.every(isValidTransaction)) {
    return false;
  }

  // Reconstruct the expected board from undoStack and verify exact match
  const simulated = Array(CELL_COUNT).fill(null);
  for (const tx of data.undoStack) {
    for (const change of tx.changes) {
      if (simulated[change.index] !== change.before) {
        return false;
      }
      simulated[change.index] = change.after;
    }
  }
  for (let i = 0; i < CELL_COUNT; i++) {
    if (simulated[i] !== data.board[i]) {
      return false;
    }
  }

  // Verify redoStack applies cleanly on top of the current board (LIFO order)
  for (let i = data.redoStack.length - 1; i >= 0; i--) {
    for (const change of data.redoStack[i].changes) {
      if (simulated[change.index] !== change.before) {
        return false;
      }
      simulated[change.index] = change.after;
    }
  }

  if (normalizeHexColor(data.activeColor) === null) {
    return false;
  }

  if (!VALID_TOOLS.includes(data.activeTool)) {
    return false;
  }

  if (!VALID_SPEEDS.includes(data.replaySpeed)) {
    return false;
  }

  return true;
}

export function saveStudioState(state) {
  const payload = {
    version: 1,
    board: state.board,
    undoStack: state.undoStack,
    redoStack: state.redoStack,
    activeColor: state.activeColor,
    activeTool: state.activeTool,
    replaySpeed: state.replaySpeed,
    showGridlines: Boolean(state.showGridlines)
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Failed to persist studio state."
    };
  }
}

export function loadStudioState() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return {
      ok: false,
      data: null,
      corrupted: false,
      error: error instanceof Error ? error.message : "Unable to read localStorage."
    };
  }

  if (!raw) {
    return { ok: true, data: null, corrupted: false, error: null };
  }

  try {
    const parsed = JSON.parse(raw);
    if (!validateStoredSnapshot(parsed)) {
      return {
        ok: true,
        data: null,
        corrupted: true,
        error: "Saved artwork data failed validation and was reset."
      };
    }

    return { ok: true, data: parsed, corrupted: false, error: null };
  } catch {
    return {
      ok: true,
      data: null,
      corrupted: true,
      error: "Saved artwork contained malformed JSON and was ignored."
    };
  }
}

export function clearStoredState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Failed to clear saved studio data."
    };
  }
}
