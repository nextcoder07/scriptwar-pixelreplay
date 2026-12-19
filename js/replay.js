/**
 * Time-Lapse Replay engine for PIXEL_REPLAY.
 * Reads a snapshot of `state.undoStack` (already the exact chronological
 * applied history) and never mutates `state.board` or editing history.
 */

import { clearVisualGrid, renderBoard, renderCell, setFlashCell } from "./grid.js";
import { VALID_SPEEDS } from "./state.js";

const BASE_STROKE_STEP_MS = 140;
const BASE_FILL_STEP_MS = 240;
const FINISH_HOLD_MS = 260;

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

function getFinishHoldMs(speed) {
  const safeSpeed = VALID_SPEEDS.includes(speed) ? speed : 1;
  return Math.max(16, Math.round(FINISH_HOLD_MS / safeSpeed));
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

  // Timer metadata so live speed changes preserve remaining duration and finish-hold mode
  let scheduledAt = 0;
  let scheduledDelay = 0;
  let scheduledIsFinishHold = false;
  let scheduledStep = null;

  function clearScheduledTimer() {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  }

  function scheduleNext(activeToken, delayMs, { isFinishHold = false, step = null } = {}) {
    clearScheduledTimer();
    scheduledAt = performance.now();
    scheduledDelay = Math.max(16, delayMs);
    scheduledIsFinishHold = isFinishHold;
    scheduledStep = step;

    timerId = window.setTimeout(() => {
      if (activeToken !== sessionToken || !state.isReplaying) {
        return;
      }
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

    if (stepIndex >= steps.length) {
      scheduleNext(activeToken, getFinishHoldMs(state.replaySpeed), { isFinishHold: true });
    } else {
      scheduleNext(activeToken, getStepDelayMs(step, state.replaySpeed), {
        isFinishHold: false,
        step
      });
    }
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
    scheduleNext(activeToken, Math.max(40, Math.round(120 / state.replaySpeed)), {
      isFinishHold: false,
      step: null
    });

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
    scheduledIsFinishHold = false;
    scheduledStep = null;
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
      const newFullDelay = scheduledIsFinishHold
        ? getFinishHoldMs(state.replaySpeed)
        : scheduledStep
          ? getStepDelayMs(scheduledStep, state.replaySpeed)
          : Math.max(40, Math.round(120 / state.replaySpeed));
      const remaining = Math.max(16, Math.round(newFullDelay * (1 - progress)));

      scheduleNext(sessionToken, remaining, {
        isFinishHold: scheduledIsFinishHold,
        step: scheduledStep
      });
    }

    return state.replaySpeed;
  }

  return {
    start,
    stop,
    updateSpeed
  };
}
