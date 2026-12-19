/**
 * Pure DOM 16×16 grid creation, targeted cell rendering, and optional PNG export.
 * No per-cell event listeners are attached here (handled via event delegation in input.js).
 */

import { CELL_COUNT, GRID_SIZE } from "./state.js";

/**
 * Generates 256 data-attributed grid cell elements using a DocumentFragment.
 * Returns the cached array of cell elements indexed 0..255.
 */
export function buildGrid(gridElement) {
  gridElement.textContent = "";
  const fragment = document.createDocumentFragment();
  const cells = new Array(CELL_COUNT);

  for (let index = 0; index < CELL_COUNT; index++) {
    const row = Math.floor(index / GRID_SIZE);
    const col = index % GRID_SIZE;
    const cell = document.createElement("div");
    cell.className = "pixel-cell";
    cell.setAttribute("role", "gridcell");
    cell.dataset.index = String(index);
    cell.dataset.row = String(row);
    cell.dataset.col = String(col);
    fragment.appendChild(cell);
    cells[index] = cell;
  }

  gridElement.appendChild(fragment);
  return cells;
}

/**
 * Updates a single cell's background color.
 */
export function renderCell(cells, index, color) {
  const cell = cells[index];
  if (!cell) return;
  cell.style.backgroundColor = color || "transparent";
}

/**
 * Projects a 256-entry board array onto the DOM grid.
 */
export function renderBoard(cells, board) {
  for (let index = 0; index < CELL_COUNT; index++) {
    renderCell(cells, index, board[index]);
  }
}

/**
 * Clears all visual cells to transparent without mutating state.board.
 */
export function clearVisualGrid(cells) {
  for (let index = 0; index < CELL_COUNT; index++) {
    cells[index].style.backgroundColor = "transparent";
    cells[index].classList.remove("is-flash");
  }
}

/**
 * Moves the replay highlight outline cleanly to the active cell.
 */
export function setFlashCell(cells, nextIndex, prevIndex) {
  if (prevIndex !== null && cells[prevIndex]) {
    cells[prevIndex].classList.remove("is-flash");
  }
  if (nextIndex !== null && cells[nextIndex]) {
    cells[nextIndex].classList.add("is-flash");
  }
}

/**
 * Optional utility: exports state.board to a crisp PNG file using an
 * offscreen <canvas> ONLY on user click (editor itself stays 100% DOM).
 */
export function exportBoardToPng(board, pixelScale = 32) {
  try {
    const size = GRID_SIZE * pixelScale;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      return { ok: false, error: "Canvas 2D context is unavailable in this browser." };
    }

    ctx.clearRect(0, 0, size, size);

    for (let index = 0; index < CELL_COUNT; index++) {
      const color = board[index];
      if (!color) continue;
      const row = Math.floor(index / GRID_SIZE);
      const col = index % GRID_SIZE;
      ctx.fillStyle = color;
      ctx.fillRect(col * pixelScale, row * pixelScale, pixelScale, pixelScale);
    }

    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `pixel-replay-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "PNG export failed."
    };
  }
}
