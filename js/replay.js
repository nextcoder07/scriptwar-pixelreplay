/**
 * Time-Lapse Replay engine for PIXEL_REPLAY.
 * Reads a snapshot of `state.undoStack` (already the exact chronological
 * applied history) and never mutates `state.board` or editing history.
 */

import { clearVisualGrid, renderBoard, renderCell, setFlashCell } from "./grid.js";
import { VALID_SPEEDS } from "./state.js";

const BASE_DELAY_MS = {
  start: 120,
  cell: 140,
  fill: 240,
  hold: 260
};

/**
 * Flattens applied transactions into ordered playback steps.
 * Strokes animate cell-by-cell; flood-fills animate as one burst step.
 */
export function buildReplaySteps(transactions) {
  if (!Array.isArray(transactions)) return [];
  const steps = [];

  for (const tx of transactions) {
    if (!tx || !Array.isArray(tx.changes) || tx.changes.length === 0) continue;

    if (tx.type === "fill") {
      steps.push({
        type: "fill",
        tool: tx.tool,
        changes: tx.changes.map((c) => ({ index: c.index, after: c.after }))
      });
    } else {
      for (const change of tx.changes) {
        steps.push({ type: "cell", tool: tx.tool, index: change.index, after: change.after });
      }
    }
  }

  return steps;
}

function scaleDelay(baseMs, speed) {
  const safeSpeed = VALID_SPEEDS.includes(speed) ? speed : 1;
  return Math.max(16, Math.round(baseMs / safeSpeed));
}

export function getStepDelayMs(step, speed) {
  return scaleDelay(step?.type === "fill" ? BASE_DELAY_MS.fill : BASE_DELAY_MS.cell, speed);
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

  let scheduledAt = 0;
  let scheduledDelay = 0;
  let scheduledBaseMs = BASE_DELAY_MS.start;

  function clearScheduledTimer() {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  }

  function scheduleNext(activeToken, delayMs, baseMs) {
    clearScheduledTimer();
    scheduledAt = performance.now();
    scheduledDelay = Math.max(16, delayMs);
    scheduledBaseMs = baseMs;

    timerId = window.setTimeout(() => {
      if (activeToken !== sessionToken || !state.isReplaying) return;
      runNextStep(activeToken);
    }, scheduledDelay);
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

    const nextBaseMs =
      stepIndex >= steps.length
        ? BASE_DELAY_MS.hold
        : step.type === "fill"
          ? BASE_DELAY_MS.fill
          : BASE_DELAY_MS.cell;
    scheduleNext(activeToken, scaleDelay(nextBaseMs, state.replaySpeed), nextBaseMs);
  }

  function start() {
    const nextSteps = buildReplaySteps([...state.undoStack]);
    if (nextSteps.length === 0) {
      return { ok: false, reason: "EMPTY_LOG" };
    }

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
    scheduleNext(activeToken, scaleDelay(BASE_DELAY_MS.start, state.replaySpeed), BASE_DELAY_MS.start);

    return { ok: true, total: steps.length };
  }

  function stop({ restoreBoard = true, silent = false } = {}) {
    const wasRunning = state.isReplaying || timerId !== null;
    sessionToken += 1;
    clearScheduledTimer();
    setFlashCell(cells, null, prevFlashIndex);
    prevFlashIndex = null;
    steps = [];
    stepIndex = 0;
    scheduledAt = 0;
    scheduledDelay = 0;
    scheduledBaseMs = BASE_DELAY_MS.start;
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
   * Changes speed immediately while preserving the fraction of time already
   * elapsed on the pending timeout (and keeping finish-hold timing intact).
   */
  function updateSpeed(nextSpeed) {
    if (!VALID_SPEEDS.includes(nextSpeed)) {
      return state.replaySpeed;
    }

    state.replaySpeed = nextSpeed;

    if (state.isReplaying && timerId !== null) {
      const elapsed = Math.max(0, performance.now() - scheduledAt);
      const progress = scheduledDelay > 0 ? Math.min(1, elapsed / scheduledDelay) : 0;
      const newFullDelay = scaleDelay(scheduledBaseMs, state.replaySpeed);
      const remaining = Math.max(16, Math.round(newFullDelay * (1 - progress)));
      scheduleNext(sessionToken, remaining, scheduledBaseMs);
    }

    return state.replaySpeed;
  }

  return {
    start,
    stop,
    updateSpeed
  };
}
