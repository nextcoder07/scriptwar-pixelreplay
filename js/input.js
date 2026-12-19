/**
 * Event-delegated pointer input controller for the 16×16 pixel grid.
 * Uses one pointermove listener on document (no duplicate touch/pen processing),
 * interpolates fast drags across intermediate cells, and ends strokes reliably
 * even when released outside the grid.
 */

import { getLineIndices } from "./painting.js";

function getCellIndexFromEvent(event, gridElement) {
  const target = event.target?.closest?.(".pixel-cell");
  if (target && gridElement.contains(target)) {
    const idx = Number(target.dataset.index);
    return Number.isInteger(idx) ? idx : null;
  }
  return null;
}

function getCellIndexFromPoint(clientX, clientY, gridElement) {
  const el = document.elementFromPoint(clientX, clientY);
  const cell = el?.closest?.(".pixel-cell");
  if (cell && gridElement.contains(cell)) {
    const idx = Number(cell.dataset.index);
    return Number.isInteger(idx) ? idx : null;
  }
  return null;
}

export function attachGridPointerController({
  gridElement,
  canEdit,
  onStrokeStart,
  onStrokeMove,
  onStrokeEnd,
  onFillClick,
  onHoverCell
}) {
  let activePointerId = null;
  let lastCellIndex = null;

  function resolveIndex(event) {
    return event.pointerType === "mouse"
      ? getCellIndexFromEvent(event, gridElement)
      : getCellIndexFromPoint(event.clientX, event.clientY, gridElement);
  }

  function handlePointerDown(event) {
    if (activePointerId !== null) {
      return;
    }

    if (event.button !== 0 && event.pointerType === "mouse") {
      return;
    }

    if (!canEdit()) {
      event.preventDefault();
      return;
    }

    const index = getCellIndexFromEvent(event, gridElement);
    if (index === null) return;

    event.preventDefault();
    activePointerId = event.pointerId;
    lastCellIndex = index;

    const tool = onHoverCell(index, { returnTool: true });
    if (tool === "fill") {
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

    if (event.pointerId !== activePointerId) {
      return;
    }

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
