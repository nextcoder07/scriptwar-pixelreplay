<div align="center">

# PixelReplay — 16×16 Pixel Art Studio

### *Draw. Reverse. Replay.*

A zero-dependency DOM-grid pixel art studio built with pure Vanilla HTML5, CSS3, and ES6+ JavaScript — featuring click-and-drag painting, branching Undo/Redo history, and cancellable Time-Lapse Replay.

<p>
  <kbd>TASK_02 · EASY</kbd>
  &nbsp;
  <kbd>100 POINTS</kbd>
  &nbsp;
  <kbd>VANILLA JS</kbd>
  &nbsp;
  <kbd>DOM CSS GRID</kbd>
  &nbsp;
  <kbd>ZERO DEPENDENCIES</kbd>
</p>

<br>

**[Overview](#overview)** &nbsp;·&nbsp;
**[Features](#features)** &nbsp;·&nbsp;
**[Run Locally](#run-locally--testing)** &nbsp;·&nbsp;
**[Architecture](#architecture--data-flow)** &nbsp;·&nbsp;
**[History & Replay](#history--replay-engine)** &nbsp;·&nbsp;
**[Screenshots](#screenshots)** &nbsp;·&nbsp;
**[Technical Q&A](#technical-qa)**

</div>

---

## Overview

**PixelReplay** renders an interactive **16×16 pixel board** using **256 pure DOM `<div>` cells** laid out with CSS Grid (`grid-template-columns: repeat(16, 1fr)`) — no HTML5 Canvas editor, no UI frameworks, and no external drawing libraries.

The DOM is strictly a visual projection of a single authoritative JavaScript state array: `state.board = Array(256).fill(null)`. Pointer interaction uses **event delegation** on the parent grid container and global window listeners so releasing the pointer outside the grid always ends a stroke cleanly.

---

## Features

<table>
  <thead>
    <tr>
      <th>Feature</th>
      <th>Tier</th>
      <th>What It Does</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><b>16×16 Pure DOM Grid</b></td>
      <td><code>CORE</code></td>
      <td>256 data-attributed cells inside CSS Grid with event delegation (zero per-cell listeners) and optional gridline toggle.</td>
    </tr>
    <tr>
      <td><b>Click &amp; Drag Painting</b></td>
      <td><code>CORE</code></td>
      <td>Single <code>document</code> <code>pointermove</code> listener with Bresenham line interpolation (no skipped pixels on fast drags), touch fallback, locked stroke tool/color, and clean release outside the grid.</td>
    </tr>
    <tr>
      <td><b>Palette, Picker &amp; Eraser</b></td>
      <td><code>CORE</code></td>
      <td>12 preset color swatches, native <code>&lt;input type="color"&gt;</code> custom picker, Eraser tool, and keyboard shortcuts (<code>B</code>, <code>E</code>, <code>G</code>).</td>
    </tr>
    <tr>
      <td><b>Branching Undo / Redo</b></td>
      <td><code>CORE</code></td>
      <td>Groups an entire drag stroke into 1 transaction, supports <code>Ctrl+Z</code> / <code>Ctrl+Y</code> (<code>Cmd+Shift+Z</code>), and discards the abandoned Redo branch on any new edit.</td>
    </tr>
    <tr>
      <td><b>Time-Lapse Replay</b></td>
      <td><code>CORE</code></td>
      <td>Replays the active chronological timeline from a blank visual board at <b>1×</b>, <b>2×</b>, or <b>4×</b> speed (changeable live) with editing locked during playback.</td>
    </tr>
    <tr>
      <td><b>Clear Board &amp; Persistence</b></td>
      <td><code>CORE</code></td>
      <td>Auto-saves board, Undo/Redo stacks, and settings to <code>localStorage</code> with full board-vs-history consistency validation.</td>
    </tr>
    <tr>
      <td><b>Flood Fill (Paint Bucket)</b></td>
      <td><code>OPTIONAL</code></td>
      <td>4-connected iterative BFS fill committed as a single undoable, redoable, and replayable transaction.</td>
    </tr>
    <tr>
      <td><b>Export to PNG</b></td>
      <td><code>OPTIONAL</code></td>
      <td>Downloads a crisp 512×512 PNG snapshot using an offscreen <code>&lt;canvas&gt;</code> only when clicked (editing stays 100% DOM).</td>
    </tr>
  </tbody>
</table>

---

## Architecture & Data Flow

```mermaid
flowchart LR
  P["Pointer Events<br/>(Delegated down + single move)"] --> L["getLineIndices()<br/>(Bresenham interpolation)"]
  L --> S["Active Stroke<br/>(Map: index → before/after)"]
  S -- "pointerup / cancel / blur" --> F["finalizeStroke()<br/>Filters no-ops (before === after)"]
  F --> H["recordTransaction()"]
  H --> U["undoStack.push(tx)"]
  H --> R["redoStack = []"]
  U -- "snapshot [...undoStack]" --> RP["createReplayController()<br/>1× / 2× / 4× + sessionToken"]
  U & R --> ST[("localStorage<br/>pixel-replay-studio-v1")]
```

---

## History & Replay Engine

### Transaction Data Shape

Every completed brush drag, eraser drag, or flood fill is stored as one transaction:

```js
{
  id: "stroke-m1abc2-1",
  type: "stroke",       // "stroke" | "fill"
  tool: "brush",        // "brush" | "eraser" | "fill"
  color: "#ff4b2b",     // null when tool === "eraser"
  changes: [
    { index: 10, before: null,      after: "#ff4b2b" },
    { index: 11, before: null,      after: "#ff4b2b" },
    { index: 12, before: "#0000ff", after: "#ff4b2b" }
  ]
}
```

### Synchronization Rules

| Action | `undoStack` (also Replay source) | `redoStack` | `state.board` |
| :--- | :--- | :--- | :--- |
| New stroke / fill | `push(tx)` | Cleared (`[]`) | Updated with `after` |
| Undo (`Ctrl+Z`) | `pop() → tx` | `push(tx)` | Restored to `before` |
| Redo (`Ctrl+Y`) | `push(tx)` | `pop() → tx` | Reapplied to `after` |
| Replay | Read-only snapshot (`[...undoStack]`) | Unchanged | Unchanged (visual grid only) |
| Clear Board | `[]` | `[]` | Reset to 256 `null`s |

Because `undoStack` already stores the exact currently applied transactions in chronological order (never including abandoned redo branches), replay reads a snapshot of `state.undoStack` directly — no redundant shadow log required.

### Replay Speeds & Cancellation
- **Start lead-in:** `120 ms / speed` (`120 ms` at `1×`, `60 ms` at `2×`, `30 ms` at `4×`).
- **Stroke cells:** `140 ms / speed` (`140 ms` at `1×`, `70 ms` at `2×`, `35 ms` at `4×`).
- **Flood-fill bursts:** `240 ms / speed` (rendered as one clean burst step).
- **Finish hold:** `260 ms / speed` (brief pause before restoring the full board).
- **Cancellation safety:** Every `start()` and `stop()` increments a monotonic `sessionToken` and clears the active `timerId`. Pending callbacks immediately bail out if `activeToken !== sessionToken || !state.isReplaying`, guaranteeing zero stale draws.

---

## Tech Stack & Project Structure

| Layer | Technology |
| :--- | :--- |
| Markup | Semantic HTML5 (`<header>`, `<main>`, `<aside>`, `<section>`, `<output>`, `<footer>`) |
| Styling | Pure CSS3 (CSS Grid `repeat(16, 1fr)`, custom properties, responsive breakpoints, `user-select: none`) |
| Logic | Vanilla ES6+ native modules (`<script type="module">`) |
| Interaction | Pointer Events + DOM event delegation + global `window` release safety |
| Persistence | Web Storage API (`localStorage`) with schema validation |
| Dependencies | **None** — zero frameworks, UI kits, or external CDNs |

```text
scriptwar-pixelreplay/
├── index.html          # Semantic layout, toolbar, 16×16 grid container, history & replay panels
├── css/
│   └── style.css       # Neo-Brutalist tokens, 16×16 checkerboard grid & responsive breakpoints
├── js/
│   ├── app.js          # App bootstrap, event wiring, shortcuts & persistence coordination
│   ├── state.js        # Single authoritative state object, palette & helper utilities
│   ├── grid.js         # 256-cell DOM builder, targeted rendering & optional PNG export
│   ├── input.js        # Delegated pointerdown + single document pointermove, interpolation & release safety
│   ├── painting.js     # Bresenham line helper, stroke Map deduplication, no-op filtering & BFS Flood Fill
│   ├── history.js      # Branching Undo/Redo stacks (undoStack doubles as replay timeline)
│   ├── replay.js       # Cancellable Time-Lapse Replay from undoStack snapshot (1× / 2× / 4× live speed)
│   ├── storage.js      # Schema + board/history consistency validation for localStorage
│   └── ui.js           # Safe DOM rendering (createElement + textContent only)
├── assets/
│   └── screenshots/    # Application screenshots
├── README.md
└── .gitignore
```

---

## Run Locally & Testing

Serve the `scriptwar-pixelreplay` folder over HTTP so browsers allow native ES module imports (opening `index.html` directly via `file://` blocks `<script type="module">` due to CORS):

```bash
cd scriptwar-pixelreplay

# Option 1: Python 3
python -m http.server 4174

# Option 2: Node.js
npx serve -l 4174 .
```

Then open **`http://127.0.0.1:4174`** in your browser.

> **VS Code shortcut:** Open `index.html` with the **Live Server** extension and click **Go Live**.

<details>
<summary><b>Automated Checks Executed (Node.js)</b></summary>

<br>

- `node --check` passed on all 9 JavaScript modules.
- All ES module import/export bindings matched across all 9 files.
- All 34 DOM element IDs queried in `js/ui.js` exist in `index.html`.
- Zero disallowed patterns (`innerHTML`, `document.write`, `eval(`, external URLs/CDNs).
- Unit assertions passed for 256-cell board init, Bresenham interpolation (`0→3`), drag deduplication (revisiting cell `1` preserves original `before: "#ffd12e"`), no-op filtering, Undo/Redo branch clearing, Flood Fill single-transaction 4-directional BFS, `1×`/`2×`/`4×` delay scaling, live speed change halfway through the `260 ms` finish hold (`65 ms` remaining at `2×`), `sessionToken` stale-callback cancellation, full board/`undoStack`/`redoStack` storage validation (including backwards compatibility for legacy `replayLog` keys), and Clear Board reset.

</details>

<details>
<summary><b>Manual Browser Test Cases</b></summary>

<br>

| Scenario | Expected Result |
| :--- | :--- |
| Single click & drag painting | Paints smoothly across cells with zero per-cell listeners |
| Release pointer outside grid | Stops drawing cleanly; next hover does not paint |
| Revisit same cell during drag | Original `before` color preserved when undone |
| Undo → new edit | Abandoned Redo branch cleared (`REDO 0`) |
| Replay at `1×`, `2×`, `4×` | Rebuilds from blank grid including eraser strokes; editing locked |
| Change speed mid-replay | Remaining steps reschedule immediately at the new speed |
| Clear Board mid-replay | Pending timer invalidated immediately; board & history reset |
| Refresh persistence | Artwork, Undo/Redo stacks, color, tool, speed, and gridline toggle restored |
| Flood Fill & PNG Export | Fill undoes/redoes/replays as 1 step; Export downloads 512×512 PNG |

</details>

---

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./assets/screenshots/01-drawing.jpg" alt="Initial two brush strokes totaling 56 pixels with UNDO 2 and REDO 0">
      <br>
      <sub><b>1. Start Painting</b> — Two continuous brush strokes grouped as 2 transactions (<code>56 / 256 PX</code>, <code>SAVED</code>).</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./assets/screenshots/02-next-stroke.jpg" alt="Third crossing brush stroke added totaling 71 pixels with UNDO 3">
      <br>
      <sub><b>2. Next Stroke Added</b> — Crossing black stroke committed (<code>71 / 256 PX</code>, <code>UNDO 3</code>).</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./assets/screenshots/03-eraser.jpg" alt="Eraser stroke removing 10 pixels across all three strokes leaving 61 pixels">
      <br>
      <sub><b>3. Eraser Transaction</b> — Single eraser drag removes 10 pixels across strokes (<code>#4 ERASE 10 PX</code>).</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./assets/screenshots/04-undo.jpg" alt="After undo reverting back to stroke 1 with UNDO 1 and REDO 3 available">
      <br>
      <sub><b>4. Undo / Redo Branching</b> — Reverted back to stroke 1 (<code>UNDO 1 · REDO 3</code> ready to redo or branch).</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="./assets/screenshots/05-replay.jpg" alt="Active Time-Lapse Replay at step 43 of 87 at 1x speed with editing locked and toolbar disabled" width="90%">
      <br>
      <sub><b>5. Play Replay</b> — Active Time-Lapse Replay from a blank visual board (step <b>43 / 87</b>, <b>1×</b> speed, <code>EDIT LOCKED</code>, tools disabled).</sub>
    </td>
  </tr>
</table>

---

## Technical Q&A

### Question 01 — Stroke Transaction & Duplicate-Visit Preservation

> *"When I drag across 5 cells in one go, what exact data are you pushing to undoStack? And if my mouse moves over the same cell twice during that drag, how do you make sure you don't overwrite its original color?"*

**Direct answer:** A 5-cell drag pushes one single transaction object (`{ id, type, tool, color, changes }`) onto `undoStack` containing all 5 `{ index, before, after }` cell edits. A temporary `changesMap` keyed by cell index records `before` only on the first visit and updates only `after` on revisits, so a cell's original pre-stroke color is never overwritten.

**Explanation**

Dragging across 5 cells pushes **one single transaction object** onto `undoStack` (not 5 separate entries).

While dragging, `beginStroke()` (`js/painting.js`) locks the active `tool` and `color` onto `state.currentStroke` (blocking mid-drag tool/color switches) and creates a temporary `changesMap = new Map()` keyed by cell index (`0..255`). Fast drags interpolate intermediate cells with Bresenham's `getLineIndices()` so every crossed cell joins the same transaction. Inside `applyCellToStroke()`:

- **First visit to cell `index`:** snapshots `{ index, before: currentBoardColor, after: targetColor }` into `changesMap`.
- **Second (or subsequent) visit to the same cell during the same drag:** skips setting `before` and updates **only** `existing.after = targetColor` (and `board[index]`). The cell's original pre-stroke color is never overwritten.
- **On `pointerup` / `pointercancel` / `blur`:** `finalizeStroke()` converts `changesMap.values()` into a plain array, strips any no-op entries where `before === after`, and returns the transaction (or `null` if nothing changed).

**Example Transaction Pushed to `undoStack`**

```js
{
  id: "stroke-m1abc2-1",
  type: "stroke",
  tool: "brush",
  color: "#ff4b2b",
  changes: [
    { index: 10, before: null,      after: "#ff4b2b" },
    { index: 11, before: null,      after: "#ff4b2b" },
    { index: 12, before: "#0000ff", after: "#ff4b2b" }, // original blue preserved even if revisited
    { index: 13, before: null,      after: "#ff4b2b" },
    { index: 14, before: null,      after: "#ff4b2b" }
  ]
}
```

**Relevant Code (`js/painting.js`)**

```js
export function applyCellToStroke(board, stroke, index, targetColor) {
  if (!stroke || index < 0 || index >= CELL_COUNT) {
    return { changed: false };
  }

  const currentBoardColor = board[index];
  const existing = stroke.changesMap.get(index);

  if (!existing) {
    // First visit during this stroke: snapshot the original color once
    stroke.changesMap.set(index, {
      index,
      before: currentBoardColor,
      after: targetColor
    });
  } else {
    // Subsequent visit in the same drag: NEVER overwrite `existing.before`
    existing.after = targetColor;
  }

  if (currentBoardColor === targetColor) {
    return { changed: false, color: targetColor };
  }

  board[index] = targetColor;
  return { changed: true, color: targetColor };
}
```

---

### Question 02 — Replay Source, Live Speed Change & Clear Board Mid-Replay

> *"For the replay feature, are you reading from undoStack or a separate log? Show me what happens in your code if I change the speed or hit Clear Board while a replay is running."*

**Direct answer:** Replay reads directly from a snapshot of `state.undoStack` (no separate log). Changing speed mid-replay rescales only the pending timer's remaining duration using the elapsed progress and the step's base delay, while hitting Clear Board calls `replayController.stop()` first to increment `sessionToken` and cancel the pending timer so stale callbacks cannot repaint cleared pixels.

**Explanation**

Replay reads directly from a **snapshot of `state.undoStack`** (`buildReplaySteps([...state.undoStack])`) — **no** redundant shadow log is maintained. Because Undo pops from `undoStack`, Redo pushes back, and any new edit clears `redoStack`, `undoStack` always equals the exact chronological sequence of currently applied transactions (and never contains abandoned redo branches). `start()` in `js/replay.js` clears only the **visual** DOM grid, so `state.board` and editing history are never mutated during playback.

- **Changing speed while a replay is running (`1×`, `2×`, `4×`):** `updateSpeed(nextSpeed)` computes the fraction of time already elapsed on the pending timeout (`elapsed / scheduledDelay`), scales that exact step's `scheduledBaseMs` (`start`, `cell`, `fill`, or `hold`) to the new speed, and reschedules only the **remaining** duration.
- **Hitting Clear Board while a replay is running:** `handleClearBoard()` in `js/app.js` calls `replayController.stop({ restoreBoard: false, silent: true })` **first**. That increments `sessionToken` and clears `timerId`, so any in-flight callback sees `activeToken !== sessionToken` and immediately returns without painting stale pixels. It then cancels any active pointer, runs `clearAllHistory(state)`, re-renders the blank grid, and updates `localStorage`.

**Relevant Code (`js/replay.js` & `js/app.js`)**

```js
// js/replay.js — live speed change preserves elapsed progress & pending step base delay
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

// js/replay.js — token-guarded cancellation
function stop({ restoreBoard = true, silent = false } = {}) {
  const wasRunning = state.isReplaying || timerId !== null;
  sessionToken += 1; // Invalidates any pending timeout callback immediately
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
```

```js
// js/app.js — Clear Board always cancels replay first
function handleClearBoard() {
  replayController.stop({ restoreBoard: false, silent: true });
  pointerController.cancelActivePointer();

  clearAllHistory(state);
  renderBoard(cells, state.board);
  if (state.storageAvailable) {
    const clearRes = clearStoredState();
    if (!clearRes.ok) {
      state.saveStatus = "error";
      state.storageError = `Clear storage warning: ${clearRes.error}`;
    } else {
      persist();
    }
  }

  setStatus("idle");
  setFeedback(
    "BOARD CLEARED",
    "Active replay cancelled, grid cleared, and Undo/Redo history reset.",
    "warning"
  );
  renderAll(dom, swatchButtons, state);
}
```

---

<div align="center">

<sub>Built with pure Vanilla HTML, CSS &amp; JavaScript — <b>by nextcoder07</b></sub>

</div>
