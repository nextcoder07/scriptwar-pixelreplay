/**
 * Time-Lapse Replay engine for PIXEL_REPLAY.
 * Reads strictly from the active chronological `replayLog` (never `undoStack`)
 * and never mutates `state.board` or editing history.
 */

import { clearVisualGrid, renderBoard, renderCell, setFlashCell } from "./grid.js";
import { VALID_SPEEDS } from "./state.js";

const BASE_STROKE_STEP_MS = 140;
const BASE_FILL_STEP_MS = 240;
const FINISH_HOLD_MS = 260;

/**
 * Flattens active replayLog transactions into ordered playback steps.
 * Strokes animate cell-by-cell; flood-fills animate as one burst step.
 */
export function buildReplaySteps(replayLog) {
  if (!Array.isArray(replayLog)) return [];
  const steps = [];

  for (const tx of replayLog) {
    if (!tx || !Array.isArray(tx.changes) || tx.changes.length === 0) continue;

    if (tx.type === "fill") {
      steps.push({
        type: "fill",
        tool: tx.tool,
        changes: tx.changes.map((c) => ({ index: c.index, after: c.after }))
      });
    } else {
      for (const change of tx.changes) {
        steps.push({
          type: "cell",
          tool: tx.tool,
          index: change.index,
          after: change.after
        });
      }
    }
  }

  return steps;
}

export function getStepDelayMs(step, speed) {
  const safeSpeed = VALID_SPEEDS.includes(speed) ? speed : 1;
  const base = step?.type === "fill" ? BASE_FILL_STEP_MS : BASE_STROKE_STEP_MS;
  return Math.max(16, Math.round(base / safeSpeed));
}

/**
 * Creates a cancellable replay controller using a monotonically incrementing
 * sessionToken so stale timers can never draw after Stop or Clear Board.
 */
export function createReplayController({ state, cells, onProgress, onComplete, onCancel }) {
  let sessionToken = 0;
  let timerId = null;
  let steps = [];
  let stepIndex = 0;
  let prevFlashIndex = null;

  function clearScheduledTimer() {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  }

  function scheduleNext(activeToken, delayMs) {
    clearScheduledTimer();
    timerId = window.setTimeout(() => {
      if (activeToken !== sessionToken || !state.isReplaying) {
        return; // Stale callback safely ignored
      }
      runNextStep(activeToken);
    }, delayMs);
  }

  function runNextStep(activeToken) {
    if (activeToken !== sessionToken || !state.isReplaying) {
      return;
    }

    if (stepIndex >= steps.length) {
      setFlashCell(cells, null, prevFlashIndex);
      prevFlashIndex = null;
      sessionToken += 1;
      clearScheduledTimer();
      state.isReplaying = false;
      state.replayProgress = { active: false, step: steps.length, total: steps.length };
      renderBoard(cells, state.board);
      onComplete(steps.length);
      return;
    }

    const step = steps[stepIndex];
    if (step.type === "fill") {
      setFlashCell(cells, null, prevFlashIndex);
      prevFlashIndex = null;
      for (const change of step.changes) {
        renderCell(cells, change.index, change.after);
      }
    } else {
      renderCell(cells, step.index, step.after);
      setFlashCell(cells, step.index, prevFlashIndex);
      prevFlashIndex = step.index;
    }

    stepIndex += 1;
    state.replayProgress = {
      active: true,
      step: stepIndex,
      total: steps.length
    };
    onProgress(state.replayProgress);

    const delay =
      stepIndex >= steps.length
        ? Math.round(FINISH_HOLD_MS / state.replaySpeed)
        : getStepDelayMs(step, state.replaySpeed);

    scheduleNext(activeToken, delay);
  }

  function start() {
    const nextSteps = buildReplaySteps(state.replayLog);
    if (nextSteps.length === 0) {
      return { ok: false, reason: "EMPTY_LOG" };
    }

    // Cancel any prior run cleanly before starting
    sessionToken += 1;
    const activeToken = sessionToken;
    clearScheduledTimer();

    steps = nextSteps;
    stepIndex = 0;
    prevFlashIndex = null;
    state.isReplaying = true;
    state.replayProgress = { active: true, step: 0, total: steps.length };

    clearVisualGrid(cells);
    onProgress(state.replayProgress);
    scheduleNext(activeToken, Math.max(40, Math.round(120 / state.replaySpeed)));

    return { ok: true, total: steps.length };
  }

  function stop({ restoreBoard = true, silent = false } = {}) {
    const wasRunning = state.isReplaying || timerId !== null;
    sessionToken += 1; // Immediately invalidates any pending timeout callback
    clearScheduledTimer();
    setFlashCell(cells, null, prevFlashIndex);
    prevFlashIndex = null;
    steps = [];
    stepIndex = 0;
    state.isReplaying = false;
    state.replayProgress = { active: false, step: 0, total: 0 };

    if (restoreBoard) {
      renderBoard(cells, state.board);
    }

    if (wasRunning && !silent) {
      onCancel();
    }
  }

  /**
   * Changes speed immediately, even mid-replay, by rescheduling the pending
   * step timer with the updated delay without losing playback progress.
   */
  function updateSpeed(nextSpeed) {
    if (!VALID_SPEEDS.includes(nextSpeed)) {
      return state.replaySpeed;
    }

    state.replaySpeed = nextSpeed;

    if (state.isReplaying && timerId !== null) {
      const currentStep = steps[Math.max(0, stepIndex - 1)];
      scheduleNext(sessionToken, getStepDelayMs(currentStep, state.replaySpeed));
    }

    return state.replaySpeed;
  }

  return {
    start,
    stop,
    updateSpeed
  };
}
