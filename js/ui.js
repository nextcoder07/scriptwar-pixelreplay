/**
 * Safe DOM rendering module for PIXEL_REPLAY.
 * Uses createElement and textContent exclusively — zero innerHTML injection.
 */

import { GRID_SIZE, PALETTE_COLORS, countPaintedCells } from "./state.js";

const STATUS_LABELS = {
  idle: "STUDIO READY",
  drawing: "PAINTING",
  replaying: "REPLAYING",
  error: "ERROR"
};

function createEl(tag, className, textContent) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (textContent !== undefined) el.textContent = textContent;
  return el;
}

export function createDomRefs() {
  return {
    statusPill: document.getElementById("status-pill"),
    statusText: document.getElementById("status-text"),
    paintedCount: document.getElementById("painted-count"),
    saveStatus: document.getElementById("save-status"),
    btnExport: document.getElementById("btn-export"),
    storageWarning: document.getElementById("storage-warning"),
    storageWarningText: document.getElementById("storage-warning-text"),

    toolGroup: document.getElementById("tool-group"),
    toolButtons: Array.from(document.querySelectorAll(".tool-btn")),
    colorPalette: document.getElementById("color-palette"),
    customColorInput: document.getElementById("custom-color-input"),
    activeColorHex: document.getElementById("active-color-hex"),
    toggleGridlines: document.getElementById("toggle-gridlines"),

    gridElement: document.getElementById("pixel-grid"),
    activeToolBadge: document.getElementById("active-tool-badge"),
    hoverCoords: document.getElementById("hover-coords"),
    replayLockChip: document.getElementById("replay-lock-chip"),

    replayProgressWrap: document.getElementById("replay-progress-wrap"),
    replayProgressLabel: document.getElementById("replay-progress-label"),
    replayProgressSpeed: document.getElementById("replay-progress-speed"),
    replayProgressFill: document.getElementById("replay-progress-fill"),

    feedbackBanner: document.getElementById("feedback-banner"),
    feedbackCode: document.getElementById("feedback-code"),
    feedbackMessage: document.getElementById("feedback-message"),

    undoCount: document.getElementById("undo-count"),
    redoCount: document.getElementById("redo-count"),
    btnUndo: document.getElementById("btn-undo"),
    btnRedo: document.getElementById("btn-redo"),
    btnClear: document.getElementById("btn-clear"),

    replayCount: document.getElementById("replay-count"),
    speedGroup: document.getElementById("speed-group"),
    speedButtons: Array.from(document.querySelectorAll(".speed-btn")),
    btnReplay: document.getElementById("btn-replay"),
    btnStopReplay: document.getElementById("btn-stop-replay"),

    timelineTotal: document.getElementById("timeline-total"),
    actionLog: document.getElementById("action-log")
  };
}

export function buildPaletteSwatches(dom) {
  dom.colorPalette.textContent = "";
  const buttons = [];

  for (const hex of PALETTE_COLORS) {
    const btn = createEl("button", "swatch-btn");
    btn.type = "button";
    btn.dataset.color = hex;
    btn.style.setProperty("--swatch", hex);
    btn.setAttribute("aria-label", `Select color ${hex.toUpperCase()}`);
    btn.setAttribute("aria-pressed", "false");
    dom.colorPalette.appendChild(btn);
    buttons.push(btn);
  }

  return buttons;
}

export function renderHeader(dom, state) {
  dom.statusPill.dataset.state = state.status;
  dom.statusText.textContent = STATUS_LABELS[state.status] || "STUDIO READY";

  const painted = countPaintedCells(state.board);
  dom.paintedCount.textContent = `${painted} / 256 PX`;
  dom.btnExport.disabled = state.isReplaying;

  const saveLabels = {
    saved: { text: "SAVED", cls: "tag tag-lime" },
    unsaved: { text: "UNSAVED", cls: "tag tag-yellow" },
    error: { text: "SAVE ERR", cls: "tag tag-danger" },
    session: { text: "SESSION ONLY", cls: "tag tag-yellow" }
  };
  const saveMeta = saveLabels[state.saveStatus] || saveLabels.saved;
  dom.saveStatus.textContent = saveMeta.text;
  dom.saveStatus.className = saveMeta.cls;

  if (!state.storageAvailable || state.storageError) {
    dom.storageWarning.hidden = false;
    dom.storageWarningText.textContent =
      state.storageError || "localStorage is unavailable. Changes will not persist across reloads.";
  } else {
    dom.storageWarning.hidden = true;
    dom.storageWarningText.textContent = "";
  }
}

export function renderToolsAndPalette(dom, swatchButtons, state) {
  const locked = state.isReplaying;

  dom.toolButtons.forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.tool === state.activeTool));
    btn.disabled = locked;
  });

  swatchButtons.forEach((btn) => {
    const isMatch = btn.dataset.color === state.activeColor && state.activeTool !== "eraser";
    btn.setAttribute("aria-pressed", String(isMatch));
    btn.disabled = locked;
  });

  dom.customColorInput.value = state.activeColor;
  dom.customColorInput.disabled = locked;
  dom.activeColorHex.textContent = state.activeColor.toUpperCase();

  const toolLabels = { brush: "BRUSH", eraser: "ERASER", fill: "FLOOD FILL" };
  dom.activeToolBadge.textContent = `TOOL: ${toolLabels[state.activeTool] || "BRUSH"}`;

  dom.toggleGridlines.checked = state.showGridlines;
  dom.gridElement.classList.toggle("show-gridlines", state.showGridlines);
  dom.gridElement.classList.toggle("is-replaying", locked);
  dom.replayLockChip.hidden = !locked;
}

export function renderHoverCoords(dom, index) {
  if (index === null || index < 0) {
    dom.hoverCoords.textContent = "CELL: —";
    return;
  }
  const row = Math.floor(index / GRID_SIZE);
  const col = index % GRID_SIZE;
  dom.hoverCoords.textContent = `(${col}, ${row}) · #${index}`;
}

export function renderHistoryControls(dom, state) {
  const undoLen = state.undoStack.length;
  const redoLen = state.redoStack.length;

  dom.undoCount.textContent = `UNDO ${undoLen}`;
  dom.redoCount.textContent = `REDO ${redoLen}`;

  dom.btnUndo.disabled = state.isReplaying || undoLen === 0;
  dom.btnRedo.disabled = state.isReplaying || redoLen === 0;
  // Clear Board intentionally stays enabled during replay so users can cancel & clear immediately
  dom.btnClear.disabled = false;
}

export function renderReplayControls(dom, state) {
  const totalTx = state.undoStack.length;
  dom.replayCount.textContent = `${totalTx} ${totalTx === 1 ? "STROKE" : "STROKES"}`;

  dom.speedButtons.forEach((btn) => {
    const speedVal = Number(btn.dataset.speed);
    btn.setAttribute("aria-pressed", String(speedVal === state.replaySpeed));
  });

  dom.btnReplay.disabled = state.isReplaying || totalTx === 0;
  dom.btnStopReplay.disabled = !state.isReplaying;

  if (state.replayProgress.active) {
    dom.replayProgressWrap.hidden = false;
    const { step, total } = state.replayProgress;
    const pct = total > 0 ? Math.min(100, Math.round((step / total) * 100)) : 0;
    dom.replayProgressLabel.textContent = `REPLAYING STEP ${step} / ${total}`;
    dom.replayProgressSpeed.textContent = `${state.replaySpeed}× SPEED`;
    dom.replayProgressFill.style.setProperty("--replay-pct", `${pct}%`);
  } else {
    dom.replayProgressWrap.hidden = true;
    dom.replayProgressFill.style.setProperty("--replay-pct", "0%");
  }
}

export function renderActionLog(dom, state) {
  dom.actionLog.textContent = "";
  const total = state.undoStack.length;
  dom.timelineTotal.textContent = `${total} ACTIVE`;

  if (total === 0) {
    dom.actionLog.appendChild(
      createEl(
        "p",
        "empty-log",
        "No recorded strokes yet. Paint on the grid to populate the replay timeline."
      )
    );
    return;
  }

  // Show latest 8 applied transactions (newest first for readability)
  const start = Math.max(0, total - 8);
  for (let i = total - 1; i >= start; i--) {
    const tx = state.undoStack[i];
    const item = createEl("div", "log-item");

    const left = createEl("div", "log-item-left");
    const dot = createEl("span", `log-color-dot${tx.tool === "eraser" ? " is-eraser" : ""}`);
    if (tx.color) {
      dot.style.setProperty("--dot-color", tx.color);
    }
    left.appendChild(dot);

    const toolName = tx.tool === "fill" ? "FILL" : tx.tool === "eraser" ? "ERASE" : "BRUSH";
    left.appendChild(createEl("span", "", `#${i + 1} ${toolName}`));
    item.appendChild(left);

    const count = tx.changes.length;
    item.appendChild(createEl("span", "muted-label", `${count} PX`));
    dom.actionLog.appendChild(item);
  }
}

export function renderFeedback(dom, state) {
  dom.feedbackBanner.dataset.tone = state.feedback.tone;
  dom.feedbackCode.textContent = state.feedback.code;
  dom.feedbackMessage.textContent = state.feedback.message;
}

export function renderAll(dom, swatchButtons, state) {
  renderHeader(dom, state);
  renderToolsAndPalette(dom, swatchButtons, state);
  renderHistoryControls(dom, state);
  renderReplayControls(dom, state);
  renderActionLog(dom, state);
  renderFeedback(dom, state);
}
