/**
 * Authoritative central state for PIXEL_REPLAY.
 * The DOM grid is strictly a visual projection of state.board.
 */

export const GRID_SIZE = 16;
export const CELL_COUNT = GRID_SIZE * GRID_SIZE; // 256
export const VALID_SPEEDS = [1, 2, 4];
export const VALID_TOOLS = ["brush", "eraser", "fill"];

export const PALETTE_COLORS = [
  "#0f0f0f",
  "#ffffff",
  "#295bff",
  "#b8f229",
  "#ffd12e",
  "#ff4b2b",
  "#ff6b9d",
  "#7b2cbf",
  "#00b4d8",
  "#2a9d8f",
  "#8d5524",
  "#6c757d"
];

export function createEmptyBoard() {
  return Array(CELL_COUNT).fill(null);
}

export const state = {
  board: createEmptyBoard(),

  activeColor: "#0f0f0f",
  activeTool: "brush", // "brush" | "eraser" | "fill"
  showGridlines: true,

  undoStack: [], // Applied stroke/fill transactions
  redoStack: [], // Undone transactions
  replayLog: [], // Chronological active timeline synchronized with applied history

  isDrawing: false,
  isReplaying: false,
  currentStroke: null,

  replaySpeed: 1,
  replayProgress: {
    active: false,
    step: 0,
    total: 0
  },

  storageAvailable: true,
  storageError: null,
  saveStatus: "saved", // "saved" | "unsaved" | "error" | "session"

  status: "idle", // idle | drawing | replaying | error
  feedback: {
    tone: "neutral",
    code: "STUDIO READY",
    message: "Click or drag across the 16×16 grid to paint. Shortcuts: B Brush, E Eraser, G Fill, Ctrl+Z Undo, Ctrl+Y Redo."
  }
};

export function setFeedback(code, message, tone = "neutral") {
  state.feedback = { code, message, tone };
}

export function setStatus(nextStatus) {
  state.status = nextStatus;
}

export function countPaintedCells(board = state.board) {
  let count = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== null) count++;
  }
  return count;
}

export function normalizeHexColor(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(trimmed) ? trimmed : null;
}
