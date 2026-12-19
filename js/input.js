/**
 * Event-delegated pointer input controller for the 16×16 pixel grid.
 * Attaches listeners to the parent container + window (zero per-cell listeners).
 */

function getCellIndexFromEvent(event, gridElement) {
  const target = event.target?.closest?.(".pixel-cell");
  if (target && gridElement.contains(target)) {
    const idx = Number(target.dataset.index);
    return Number.isInteger(idx) ? idx : null;
  }
  return null;
}

/**
 * Uses elementFromPoint as a smooth drag fallback for touch pointers that
 * do not automatically retarget pointermove events to newly entered cells.
 */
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

  function handlePointerDown(event) {
    // Only primary mouse button or touch/pen contact; ignore secondary pointers mid-stroke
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

    const tool = onHoverCell(index, { returnTool: true });
    if (tool === "fill") {
      activePointerId = null;
      onFillClick(index);
      return;
    }

    onStrokeStart(index);
  }

  function handlePointerMove(event) {
    // Hover coordinate readout works even while not drawing
    const hoveredIdx =
      event.pointerType === "mouse"
        ? getCellIndexFromEvent(event, gridElement)
        : getCellIndexFromPoint(event.clientX, event.clientY, gridElement);

    if (hoveredIdx !== null) {
      onHoverCell(hoveredIdx);
    }

    if (activePointerId === null || event.pointerId !== activePointerId) {
      return;
    }

    if (!canEdit()) {
      activePointerId = null;
      onStrokeEnd();
      return;
    }

    const idx =
      event.pointerType === "mouse"
        ? getCellIndexFromEvent(event, gridElement)
        : getCellIndexFromPoint(event.clientX, event.clientY, gridElement);

    if (idx !== null) {
      onStrokeMove(idx);
    }
  }

  function finishActiveStroke(event) {
    if (activePointerId === null) return;
    if (event && event.pointerId !== undefined && event.pointerId !== activePointerId) {
      return;
    }
    activePointerId = null;
    onStrokeEnd();
  }

  function handlePointerLeave() {
    onHoverCell(null);
  }

  function handleDragStart(event) {
    event.preventDefault();
  }

  // Event delegation on parent grid + global pointerup/cancel/blur safety
  gridElement.addEventListener("pointerdown", handlePointerDown);
  gridElement.addEventListener("pointermove", handlePointerMove);
  gridElement.addEventListener("pointerleave", handlePointerLeave);
  gridElement.addEventListener("dragstart", handleDragStart);

  // Listen globally so releasing the pointer outside the grid ALWAYS stops drawing cleanly
  window.addEventListener("pointermove", (event) => {
    if (activePointerId !== null && event.pointerId === activePointerId && event.pointerType !== "mouse") {
      handlePointerMove(event);
    }
  });
  window.addEventListener("pointerup", finishActiveStroke);
  window.addEventListener("pointercancel", finishActiveStroke);
  window.addEventListener("blur", () => finishActiveStroke());

  return {
    cancelActivePointer() {
      activePointerId = null;
    }
  };
}
