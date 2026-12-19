/**
 * Painting & stroke transaction engine for PIXEL_REPLAY.
 * Groups continuous drags into one transaction and preserves each cell's
 * original pre-stroke color using a Map keyed by cell index.
 */

import { CELL_COUNT, GRID_SIZE } from "./state.js";

let transactionSeq = 0;

export function createTransactionId(prefix = "stroke") {
  transactionSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${transactionSeq}`;
}

export function getTargetColor(tool, activeColor) {
  return tool === "eraser" ? null : activeColor;
}

/**
 * Computes all cell indices along the discrete line between two grid cells
 * (Bresenham's algorithm) so fast drags never skip pixels.
 */
export function getLineIndices(fromIndex, toIndex) {
  if (fromIndex === null || fromIndex === toIndex) {
    return [toIndex];
  }

  let x0 = fromIndex % GRID_SIZE;
  let y0 = Math.floor(fromIndex / GRID_SIZE);
  const x1 = toIndex % GRID_SIZE;
  const y1 = Math.floor(toIndex / GRID_SIZE);

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  const indices = [];
  while (true) {
    indices.push(y0 * GRID_SIZE + x0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }

  return indices;
}

/**
 * Starts a new in-progress stroke session.
 * changesMap maps cell index -> { index, before, after }.
 */
export function beginStroke(tool, color) {
  return {
    id: createTransactionId("stroke"),
    type: "stroke",
    tool,
    color: tool === "eraser" ? null : color,
    changesMap: new Map()
  };
}

/**
 * Applies a single cell edit inside an active stroke.
 * If the pointer visits the same cell twice during one drag, the original
 * `before` color is preserved and only `after` (and board[index]) is updated.
 */
export function applyCellToStroke(board, stroke, index, targetColor) {
  if (!stroke || index < 0 || index >= CELL_COUNT) {
    return { changed: false };
  }

  const currentBoardColor = board[index];
  const existing = stroke.changesMap.get(index);

  if (!existing) {
    // First visit during this stroke: snapshot the original color once
    stroke.changesMap.set(index, {
      index,
      before: currentBoardColor,
      after: targetColor
    });
  } else {
    // Subsequent visit in the same drag: NEVER overwrite `existing.before`
    existing.after = targetColor;
  }

  if (currentBoardColor === targetColor) {
    return { changed: false, color: targetColor };
  }

  board[index] = targetColor;
  return { changed: true, color: targetColor };
}

/**
 * Finalizes a stroke into a clean serializable transaction.
 * Filters out no-op cells (before === after) and returns null if nothing changed.
 */
export function finalizeStroke(stroke) {
  if (!stroke) return null;

  const changes = [];
  for (const entry of stroke.changesMap.values()) {
    if (entry.before !== entry.after) {
      changes.push({
        index: entry.index,
        before: entry.before,
        after: entry.after
      });
    }
  }

  if (changes.length === 0) {
    return null;
  }

  return {
    id: stroke.id,
    type: "stroke",
    tool: stroke.tool,
    color: stroke.color,
    changes
  };
}

/**
 * Optional Paint Bucket (Flood Fill) using iterative 4-connected BFS.
 * Commits all filled pixels as a single undoable/redoable/replayable transaction.
 */
export function applyFloodFill(board, startIndex, targetColor) {
  if (startIndex < 0 || startIndex >= CELL_COUNT) {
    return null;
  }

  const sourceColor = board[startIndex];
  if (sourceColor === targetColor) {
    return null;
  }

  const queue = [startIndex];
  const visited = new Set([startIndex]);
  const changes = [];

  while (queue.length > 0) {
    const idx = queue.shift();
    if (board[idx] !== sourceColor) continue;

    changes.push({
      index: idx,
      before: sourceColor,
      after: targetColor
    });
    board[idx] = targetColor;

    const row = Math.floor(idx / GRID_SIZE);
    const col = idx % GRID_SIZE;

    const neighbors = [];
    if (row > 0) neighbors.push(idx - GRID_SIZE);
    if (row < GRID_SIZE - 1) neighbors.push(idx + GRID_SIZE);
    if (col > 0) neighbors.push(idx - 1);
    if (col < GRID_SIZE - 1) neighbors.push(idx + 1);

    for (const next of neighbors) {
      if (!visited.has(next) && board[next] === sourceColor) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  if (changes.length === 0) {
    return null;
  }

  return {
    id: createTransactionId("fill"),
    type: "fill",
    tool: "fill",
    color: targetColor,
    changes
  };
}
