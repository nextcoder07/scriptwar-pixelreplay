/**
 * Application bootstrap & coordinator for PIXEL_REPLAY.
 * Wires authoritative state, DOM grid, event delegation, painting transactions,
 * branching Undo/Redo, cancellable Time-Lapse Replay, and localStorage persistence.
 */

import {
  state,
  normalizeHexColor,
  setFeedback,
  setStatus
} from "./state.js";
import { buildGrid, exportBoardToPng, renderBoard, renderCell } from "./grid.js";
import {
  applyCellToStroke,
  applyFloodFill,
  beginStroke,
  finalizeStroke,
  getTargetColor
} from "./painting.js";
import {
  clearAllHistory,
  recordTransaction,
  redoTransaction,
  undoTransaction
} from "./history.js";
import { createReplayController } from "./replay.js";
import { attachGridPointerController } from "./input.js";
import {
  clearStoredState,
  isStorageAvailable,
  loadStudioState,
  saveStudioState
} from "./storage.js";
import {
  buildPaletteSwatches,
  createDomRefs,
  renderActionLog,
  renderAll,
  renderFeedback,
  renderHeader,
  renderHistoryControls,
  renderHoverCoords,
  renderReplayControls,
  renderToolsAndPalette
} from "./ui.js";

const dom = createDomRefs();
const swatchButtons = buildPaletteSwatches(dom);
const cells = buildGrid(dom.gridElement);

function persist() {
  if (!state.storageAvailable) {
    state.saveStatus = "session";
    renderHeader(dom, state);
    return;
  }
  const res = saveStudioState(state);
  if (!res.ok) {
    state.saveStatus = "error";
    state.storageError = `Auto-save failed: ${res.error}`;
    renderHeader(dom, state);
  } else {
    state.saveStatus = "saved";
    if (state.storageError?.startsWith("Auto-save failed")) {
      state.storageError = null;
    }
    renderHeader(dom, state);
  }
}

const replayController = createReplayController({
  state,
  cells,
  onProgress() {
    renderReplayControls(dom, state);
  },
  onComplete(totalSteps) {
    setStatus("idle");
    setFeedback(
      "REPLAY COMPLETE",
      `Finished replaying ${totalSteps} ${totalSteps === 1 ? "step" : "steps"} from the active timeline.`,
      "success"
    );
    renderAll(dom, swatchButtons, state);
  },
  onCancel() {
    setStatus("idle");
    setFeedback(
      "REPLAY STOPPED",
      "Playback cancelled and full artwork restored. Editing is unlocked.",
      "info"
    );
    renderAll(dom, swatchButtons, state);
  }
});

function commitActiveStroke() {
  if (!state.isDrawing && !state.currentStroke) {
    return;
  }

  const finished = finalizeStroke(state.currentStroke);
  state.currentStroke = null;
  state.isDrawing = false;

  if (state.status === "drawing") {
    setStatus("idle");
  }

  if (finished) {
    const hadRedoBranch = state.redoStack.length > 0;
    recordTransaction(state, finished);
    persist();

    const pxCount = finished.changes.length;
    setFeedback(
      hadRedoBranch ? "STROKE COMMITTED · REDO CLEARED" : "STROKE COMMITTED",
      `Saved ${pxCount} ${pxCount === 1 ? "pixel" : "pixels"} as 1 ${finished.tool} transaction.${hadRedoBranch ? " Abandoned redo branch discarded." : ""}`,
      "neutral"
    );
  }

  renderAll(dom, swatchButtons, state);
}

function handleUndo() {
  if (state.isReplaying) return;

  if (state.isDrawing) {
    pointerController.cancelActivePointer();
    commitActiveStroke();
  }

  const undone = undoTransaction(state);
  if (!undone) return;

  renderBoard(cells, state.board);
  persist();
  setFeedback(
    "UNDO APPLIED",
    `Reverted ${undone.changes.length} ${undone.changes.length === 1 ? "pixel" : "pixels"} (${undone.tool}). Redo available.`,
    "info"
  );
  renderAll(dom, swatchButtons, state);
}

function handleRedo() {
  if (state.isReplaying) return;

  if (state.isDrawing) {
    pointerController.cancelActivePointer();
    commitActiveStroke();
  }

  const redone = redoTransaction(state);
  if (!redone) return;

  renderBoard(cells, state.board);
  persist();
  setFeedback(
    "REDO APPLIED",
    `Restored ${redone.changes.length} ${redone.changes.length === 1 ? "pixel" : "pixels"} (${redone.tool}).`,
    "info"
  );
  renderAll(dom, swatchButtons, state);
}

function handleClearBoard() {
  // Always cancel active replay & pointer gestures FIRST so stale timers can never fire
  replayController.stop({ restoreBoard: false, silent: true });
  pointerController.cancelActivePointer();

  clearAllHistory(state);
  renderBoard(cells, state.board);
  if (state.storageAvailable) {
    const clearRes = clearStoredState();
    if (!clearRes.ok) {
      state.storageError = `Clear storage warning: ${clearRes.error}`;
    } else {
      persist();
    }
  }

  setStatus("idle");
  setFeedback(
    "BOARD CLEARED",
    "Active replay cancelled, grid cleared, and Undo/Redo/Replay history reset.",
    "warning"
  );
  renderAll(dom, swatchButtons, state);
}

function handleStartReplay() {
  if (state.isReplaying) return;

  if (state.isDrawing) {
    pointerController.cancelActivePointer();
    commitActiveStroke();
  }

  setStatus("replaying");
  const result = replayController.start();
  if (!result.ok) {
    setStatus("idle");
    setFeedback(
      "NOTHING TO REPLAY",
      "Paint at least one stroke before starting Time-Lapse Replay.",
      "warning"
    );
    renderAll(dom, swatchButtons, state);
    return;
  }

  setFeedback(
    "REPLAY ACTIVE",
    `Playing ${result.total} chronological ${result.total === 1 ? "step" : "steps"} at ${state.replaySpeed}× speed. Editing is locked until playback stops.`,
    "info"
  );
  renderAll(dom, swatchButtons, state);
}

function setActiveTool(nextTool) {
  if (state.isReplaying || state.isDrawing) return;
  if (nextTool !== "brush" && nextTool !== "eraser" && nextTool !== "fill") return;
  state.activeTool = nextTool;
  persist();
  renderToolsAndPalette(dom, swatchButtons, state);
}

function setActiveColor(hex) {
  if (state.isReplaying || state.isDrawing) return;
  const normalized = normalizeHexColor(hex);
  if (!normalized) return;
  state.activeColor = normalized;
  if (state.activeTool === "eraser") {
    state.activeTool = "brush";
  }
  persist();
  renderToolsAndPalette(dom, swatchButtons, state);
}

const pointerController = attachGridPointerController({
  gridElement: dom.gridElement,
  canEdit: () => !state.isReplaying,
  onStrokeStart(index) {
    const targetColor = getTargetColor(state.activeTool, state.activeColor);
    state.isDrawing = true;
    state.currentStroke = beginStroke(state.activeTool, state.activeColor);
    setStatus("drawing");

    const step = applyCellToStroke(state.board, state.currentStroke, index, targetColor);
    if (step.changed) {
      state.saveStatus = "unsaved";
      renderCell(cells, index, step.color);
    }
    renderHeader(dom, state);
  },
  onStrokeMove(index) {
    if (!state.isDrawing || !state.currentStroke) return;
    // Use the tool/color locked when this stroke began so mid-drag changes cannot mix operations
    const targetColor = getTargetColor(state.currentStroke.tool, state.currentStroke.color);
    const step = applyCellToStroke(state.board, state.currentStroke, index, targetColor);
    if (step.changed) {
      state.saveStatus = "unsaved";
      renderCell(cells, index, step.color);
      renderHeader(dom, state);
    }
  },
  onStrokeEnd() {
    commitActiveStroke();
  },
  onFillClick(index) {
    const tx = applyFloodFill(state.board, index, state.activeColor);
    if (!tx) {
      setFeedback("NO-OP FILL", "Selected region is already that color — no history entry created.", "neutral");
      renderFeedback(dom, state);
      return;
    }

    const hadRedoBranch = state.redoStack.length > 0;
    recordTransaction(state, tx);
    renderBoard(cells, state.board);
    persist();

    setFeedback(
      hadRedoBranch ? "FLOOD FILL · REDO CLEARED" : "FLOOD FILL APPLIED",
      `Filled ${tx.changes.length} connected ${tx.changes.length === 1 ? "pixel" : "pixels"} as 1 undoable transaction.`,
      "success"
    );
    renderAll(dom, swatchButtons, state);
  },
  onHoverCell(index, options) {
    renderHoverCoords(dom, index);
    if (options?.returnTool) {
      return state.activeTool;
    }
    return undefined;
  }
});

function bindUiEvents() {
  // Event delegation for tool buttons
  dom.toolGroup.addEventListener("click", (event) => {
    const btn = event.target.closest(".tool-btn");
    if (!btn) return;
    setActiveTool(btn.dataset.tool);
  });

  // Event delegation for palette swatches
  dom.colorPalette.addEventListener("click", (event) => {
    const btn = event.target.closest(".swatch-btn");
    if (!btn) return;
    setActiveColor(btn.dataset.color);
  });

  dom.customColorInput.addEventListener("input", () => {
    setActiveColor(dom.customColorInput.value);
  });

  dom.toggleGridlines.addEventListener("change", () => {
    state.showGridlines = dom.toggleGridlines.checked;
    persist();
    renderToolsAndPalette(dom, swatchButtons, state);
  });

  dom.btnUndo.addEventListener("click", handleUndo);
  dom.btnRedo.addEventListener("click", handleRedo);
  dom.btnClear.addEventListener("click", handleClearBoard);

  dom.btnReplay.addEventListener("click", handleStartReplay);
  dom.btnStopReplay.addEventListener("click", () => {
    replayController.stop({ restoreBoard: true });
  });

  // Event delegation for live replay speed changes
  dom.speedGroup.addEventListener("click", (event) => {
    const btn = event.target.closest(".speed-btn");
    if (!btn) return;
    const speed = Number(btn.dataset.speed);
    replayController.updateSpeed(speed);
    persist();
    renderReplayControls(dom, state);

    if (state.isReplaying) {
      setFeedback(
        "SPEED UPDATED",
        `Playback speed switched live to ${state.replaySpeed}× for remaining steps.`,
        "info"
      );
      renderFeedback(dom, state);
    }
  });

  dom.btnExport.addEventListener("click", () => {
    if (state.isReplaying) return;
    const res = exportBoardToPng(state.board, 32);
    if (res.ok) {
      setFeedback("EXPORTED PNG", "Downloaded 512×512 PNG snapshot of the current 16×16 artwork.", "success");
    } else {
      setFeedback("EXPORT FAILED", res.error || "Could not export PNG.", "error");
    }
    renderFeedback(dom, state);
  });

  // Global keyboard shortcuts (never hijack text inputs)
  document.addEventListener("keydown", (event) => {
    const tag = event.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || event.target?.isContentEditable) {
      return;
    }

    const isMod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (isMod && key === "z" && !event.shiftKey) {
      event.preventDefault();
      handleUndo();
      return;
    }

    if ((isMod && key === "y") || (isMod && event.shiftKey && key === "z")) {
      event.preventDefault();
      handleRedo();
      return;
    }

    if (!isMod && !event.altKey && !state.isReplaying && !state.isDrawing) {
      if (key === "b") setActiveTool("brush");
      if (key === "e") setActiveTool("eraser");
      if (key === "g") setActiveTool("fill");
    }
  });
}

function init() {
  state.storageAvailable = isStorageAvailable();

  if (!state.storageAvailable) {
    state.saveStatus = "session";
    state.storageError =
      "localStorage is unavailable in this browser context. Artwork will persist only for this session.";
  } else {
    state.saveStatus = "saved";
    const loaded = loadStudioState();
    if (!loaded.ok) {
      state.storageError = loaded.error;
    } else if (loaded.corrupted) {
      state.storageError = loaded.error;
      clearStoredState();
    } else if (loaded.data) {
      state.board = loaded.data.board;
      state.undoStack = loaded.data.undoStack;
      state.redoStack = loaded.data.redoStack;
      state.activeColor = loaded.data.activeColor;
      state.activeTool = loaded.data.activeTool;
      state.replaySpeed = loaded.data.replaySpeed;
      state.showGridlines = loaded.data.showGridlines !== false;

      if (state.undoStack.length > 0) {
        setFeedback(
          "ARTWORK RESTORED",
          `Loaded ${state.undoStack.length} saved ${state.undoStack.length === 1 ? "stroke" : "strokes"} from localStorage.`,
          "info"
        );
      }
    }
  }

  renderBoard(cells, state.board);
  bindUiEvents();
  renderAll(dom, swatchButtons, state);
}

init();
