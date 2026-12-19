/**
 * Branching Undo/Redo history engine synchronized with the active replayLog.
 * Every new edit after Undo clears the abandoned Redo branch.
 */

import { createEmptyBoard } from "./state.js";

/**
 * Applies a newly committed transaction to undoStack and replayLog,
 * clearing redoStack to start a fresh history branch.
 */
export function recordTransaction(state, transaction) {
  if (!transaction || !Array.isArray(transaction.changes) || transaction.changes.length === 0) {
    return false;
  }

  state.undoStack.push(transaction);
  state.redoStack = []; // Discard abandoned redo branch on new edit
  state.replayLog.push(transaction);
  return true;
}

/**
 * Reverses the latest applied transaction, restores `before` values onto
 * state.board, moves it to redoStack, and pops it from replayLog.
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

  // Keep the chronological replay timeline strictly synchronized with applied edits
  if (state.replayLog.length > 0) {
    state.replayLog.pop();
  }

  return transaction;
}

/**
 * Reapplies the latest undone transaction, restores `after` values onto
 * state.board, moves it back to undoStack, and appends it to replayLog.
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

  state.replayLog.push(transaction);
  return transaction;
}

/**
 * Resets board, history stacks, active replay timeline, and drawing state.
 */
export function clearAllHistory(state) {
  state.board = createEmptyBoard();
  state.undoStack = [];
  state.redoStack = [];
  state.replayLog = [];
  state.currentStroke = null;
  state.isDrawing = false;
}
