/**
 * Event-delegated pointer input controller for the 16×16 pixel grid.
 * Uses one pointermove listener on document (no duplicate touch/pen processing),
 * interpolates fast drags across intermediate cells, and ends strokes reliably
 * even when released outside the grid.
 */

import { getLineIndices } from "./painting.js";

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

    if (!canEdit()) {
      finishActiveStroke();
      return;
    }

    onHoverCell(idx);
    if (idx === null) {
      // Break interpolation segment while outside the grid so re-entering doesn't draw a stray chord
      lastCellIndex = null;
      return;
    }

    if (idx === lastCellIndex) return;

    const line = getLineIndices(lastCellIndex, idx);
    for (const cellIdx of line) {
      onStrokeMove(cellIdx);
    }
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
