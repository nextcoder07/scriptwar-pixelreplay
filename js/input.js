/**
 * Event-delegated pointer input controller for the 16×16 pixel grid.
 * Uses one pointermove listener on document (no duplicate touch/pen processing),
 * interpolates fast drags across intermediate cells, and ends strokes reliably
 * even when released outside the grid.
 */

import { getLineIndices } from "./painting.js";
import { GRID_SIZE } from "./state.js";

// Cap interpolation distance so nearby flicks and brief edge re-entries stay continuous
// without drawing a wild chord if the pointer loops outside and re-enters far away.
const MAX_INTERP_CELL_DISTANCE = 6;

function isWithinInterpRange(fromIndex, toIndex) {
  if (fromIndex === null || fromIndex === toIndex) return false;
  const dx = Math.abs((toIndex % GRID_SIZE) - (fromIndex % GRID_SIZE));
  const dy = Math.abs(Math.floor(toIndex / GRID_SIZE) - Math.floor(fromIndex / GRID_SIZE));
  return Math.max(dx, dy) <= MAX_INTERP_CELL_DISTANCE;
}

function getCellIndex(element, gridElement) {
  const cell = element?.closest?.(".pixel-cell");
  if (!cell || !gridElement.contains(cell)) return null;
  const idx = Number(cell.dataset.index);
  return Number.isInteger(idx) ? idx : null;
}

export function attachGridPointerController({
  gridElement,
  canEdit,
  getActiveTool,
  onStrokeStart,
  onStrokeMove,
  onStrokeEnd,
  onFillClick,
  onHoverCell
}) {
  let activePointerId = null;
  let lastCellIndex = null;

  function resolveIndex(event) {
    const target =
      event.pointerType === "mouse"
        ? event.target
        : document.elementFromPoint(event.clientX, event.clientY);
    return getCellIndex(target, gridElement);
  }

  function handlePointerDown(event) {
    if (activePointerId !== null) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;

    if (!canEdit()) {
      event.preventDefault();
      return;
    }

    const index = getCellIndex(event.target, gridElement);
    if (index === null) return;

    event.preventDefault();
    activePointerId = event.pointerId;
    lastCellIndex = index;
    onHoverCell(index);

    if (getActiveTool() === "fill") {
      activePointerId = null;
      lastCellIndex = null;
      onFillClick(index);
      return;
    }

    onStrokeStart(index);
  }

  // Single pointermove listener handles both hover readouts and active drags
  function handlePointerMove(event) {
    const idx = resolveIndex(event);

    if (activePointerId === null) {
      onHoverCell(idx);
      return;
    }

    if (event.pointerId !== activePointerId) return;

    // Recover immediately if a mouse pointerup was missed outside the window
    if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
      finishActiveStroke();
      return;
    }

    if (!canEdit()) {
      finishActiveStroke();
      return;
    }

    onHoverCell(idx);
    if (idx === null) {
      // Preserve lastCellIndex while the same pointer stays held so re-entry can resume
      return;
    }

    if (idx === lastCellIndex) return;

    const line = isWithinInterpRange(lastCellIndex, idx)
      ? getLineIndices(lastCellIndex, idx)
      : [idx];
    onStrokeMove(line);
    lastCellIndex = idx;
  }

  function finishActiveStroke(event) {
    if (activePointerId === null) return;
    if (event && event.pointerId !== undefined && event.pointerId !== activePointerId) {
      return;
    }
    activePointerId = null;
    lastCellIndex = null;
    onStrokeEnd();
  }

  function handleDragStart(event) {
    event.preventDefault();
  }

  gridElement.addEventListener("pointerdown", handlePointerDown);
  gridElement.addEventListener("dragstart", handleDragStart);
  document.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", finishActiveStroke);
  window.addEventListener("pointercancel", finishActiveStroke);
  window.addEventListener("blur", () => finishActiveStroke());

  return {
    cancelActivePointer() {
      activePointerId = null;
      lastCellIndex = null;
    }
  };
}
