/**
 * Branching Undo/Redo history engine.
 * `undoStack` holds all currently applied transactions in chronological order,
 * serving both Undo and Time-Lapse Replay without a redundant shadow log.
 */

import { createEmptyBoard } from "./state.js";

/**
 * Applies a newly committed transaction to undoStack and clears redoStack
 * to start a fresh history branch.
 */
export function recordTransaction(state, transaction) {
  if (!transaction || !Array.isArray(transaction.changes) || transaction.changes.length === 0) {
    return false;
  }

  state.undoStack.push(transaction);
  state.redoStack = [];
  return true;
}

/**
 * Reverses the latest applied transaction, restores `before` values onto
 * state.board, and moves it to redoStack.
 */
export function undoTransaction(state) {
  if (state.undoStack.length === 0) {
    return null;
  }

  const transaction = state.undoStack.pop();
  state.redoStack.push(transaction);

  for (let i = transaction.changes.length - 1; i >= 0; i--) {
    const change = transaction.changes[i];
    state.board[change.index] = change.before;
  }

  return transaction;
}

/**
 * Reapplies the latest undone transaction, restores `after` values onto
 * state.board, and moves it back to undoStack.
 */
export function redoTransaction(state) {
  if (state.redoStack.length === 0) {
    return null;
  }

  const transaction = state.redoStack.pop();
  state.undoStack.push(transaction);

  for (let i = 0; i < transaction.changes.length; i++) {
    const change = transaction.changes[i];
    state.board[change.index] = change.after;
  }

  return transaction;
}

/**
 * Resets board, history stacks, and active drawing state.
 */
export function clearAllHistory(state) {
  state.board = createEmptyBoard();
  state.undoStack = [];
  state.redoStack = [];
  state.currentStroke = null;
  state.isDrawing = false;
}
