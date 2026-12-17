(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants'));
  } else {
    root.TetrisEngine = factory(root.TetrisConstants);
  }
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  function createSeededRng(seed) {
    let a = (Number(seed) || 1) >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class TetrisEngine {
    static createSeededRng(seed) {
      return createSeededRng(seed);
    }

    constructor(options) {
      const opts = options || {};
      this.rng = typeof opts.seed === 'number' ? createSeededRng(opts.seed) : (opts.rng || Math.random);
      this.onEvent = opts.onEvent || function () {};
      this.mode = opts.mode || 'marathon';
      this.versusRuleset = opts.versusRuleset || 'guideline';
      this.startLevel = Math.max(1, Math.min(20, opts.startLevel || 1));
      this.reset({
        mode: this.mode,
        startLevel: this.startLevel,
        seed: opts.seed,
        versusRuleset: this.versusRuleset
      });
    }

    createEmptyBoard() {
      const board = [];
      for (let r = 0; r < C.TOTAL_ROWS; r++) {
        board.push(new Array(C.COLS).fill(null));
      }
      return board;
    }

    reset(options) {
      const opts = options || {};
      if (opts.mode) this.mode = opts.mode;
      if (opts.versusRuleset) this.versusRuleset = opts.versusRuleset;
      if (typeof opts.seed === 'number') {
        this.rng = createSeededRng(opts.seed);
      } else if (opts.rng) {
        this.rng = opts.rng;
      }
      if (opts.startLevel) {
        this.startLevel = Math.max(1, Math.min(20, opts.startLevel));
      }

      this.board = this.createEmptyBoard();
      this.state = 'playing'; // 'ready' | 'playing' | 'paused' | 'gameover' | 'victory'
      this.score = 0;
      this.lines = 0;
      this.level = this.startLevel;
      this.piecesPlaced = 0;
      this.tetrises = 0;
      this.tspins = 0;
      this.maxCombo = 0;
      this.linesSent = 0;
      this.incomingGarbage = [];

      this.combo = -1;
      this.backToBack = false;

      this.holdPiece = null;
      this.holdUsed = false;
      this.nextQueue = [];

      this.elapsedMs = 0;
      this.gravityTimer = 0;
      this.lockTimer = 0;
      this.lockMoves = 0;
      this.lowestY = 0;

      this.active = null;
      this.lastAction = null;
      this.lastKickIndex = 0;

      this.refillQueue();
      this.spawnNext();
    }

    pause() {
      if (this.state === 'playing') {
        this.state = 'paused';
        this.emit({ type: 'pause', paused: true });
      } else if (this.state === 'paused') {
        this.state = 'playing';
        this.emit({ type: 'pause', paused: false });
      }
    }

    emit(event) {
      if (typeof this.onEvent === 'function') {
        this.onEvent(event);
      }
    }

    refillQueue() {
      while (this.nextQueue.length < C.NEXT_QUEUE_SIZE + 7) {
        const bag = C.PIECE_TYPES.slice();
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          const tmp = bag[i];
          bag[i] = bag[j];
          bag[j] = tmp;
        }
        this.nextQueue.push(...bag);
      }
    }

    spawnNext(overrideType) {
      this.refillQueue();
      const type = overrideType || this.nextQueue.shift();
      this.refillQueue();

      const spawnX = 3;
      let spawnY = C.HIDDEN_ROWS - 1; // y = 3 so bottom of piece enters top visible row (y = 4)

      if (!this.isValidPosition(type, 0, spawnX, spawnY)) {
        spawnY = C.HIDDEN_ROWS - 2;
        if (!this.isValidPosition(type, 0, spawnX, spawnY)) {
          this.active = { type, rot: 0, x: spawnX, y: spawnY };
          this.triggerGameOver();
          return false;
        }
      }

      this.active = {
        type,
        rot: 0,
        x: spawnX,
        y: spawnY
      };

      this.gravityTimer = 0;
      this.lockTimer = 0;
      this.lockMoves = 0;
      this.lowestY = spawnY;
      this.lastAction = 'spawn';
      this.lastKickIndex = 0;
      return true;
    }

    isValidPosition(type, rot, x, y) {
      const matrix = C.SHAPES[type][rot];
      const size = matrix.length;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!matrix[r][c]) continue;
          const bx = x + c;
          const by = y + r;
          if (bx < 0 || bx >= C.COLS || by < 0 || by >= C.TOTAL_ROWS) {
            return false;
          }
          if (this.board[by][bx] !== null) {
            return false;
          }
        }
      }
      return true;
    }

    isGrounded() {
      if (!this.active) return false;
      return !this.isValidPosition(
        this.active.type,
        this.active.rot,
        this.active.x,
        this.active.y + 1
      );
    }

    getGhostY() {
      if (!this.active) return 0;
      let gy = this.active.y;
      while (this.isValidPosition(this.active.type, this.active.rot, this.active.x, gy + 1)) {
        gy++;
      }
      return gy;
    }

    getActiveCells(overrideY, overrideRot) {
      if (!this.active) return [];
      const y = overrideY !== undefined ? overrideY : this.active.y;
      const rot = overrideRot !== undefined ? overrideRot : this.active.rot;
      const matrix = C.SHAPES[this.active.type][rot];
      const cells = [];
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (matrix[r][c]) {
            cells.push({ x: this.active.x + c, y: y + r });
          }
        }
      }
      return cells;
    }

    registerMoveReset() {
      if (!this.active) return;
      if (this.active.y > this.lowestY) {
        this.lowestY = this.active.y;
        this.lockMoves = 0;
        this.lockTimer = 0;
      } else if (this.lockMoves < C.MAX_LOCK_MOVES) {
        this.lockTimer = 0;
        this.lockMoves++;
      }
    }

    move(dx) {
      if (this.state !== 'playing' || !this.active) return false;
      const wasGrounded = this.isGrounded();
      const nx = this.active.x + dx;
      if (!this.isValidPosition(this.active.type, this.active.rot, nx, this.active.y)) {
        return false;
      }
      this.active.x = nx;
      this.lastAction = 'move';
      if (wasGrounded || this.isGrounded()) {
        this.registerMoveReset();
      }
      this.emit({ type: 'move', dx });
      return true;
    }

    rotate(dir) {
      if (this.state !== 'playing' || !this.active) return false;
      const p = this.active;
      const nextRot = (p.rot + dir + 4) % 4;
      const key = `${p.rot}>${nextRot}`;

      let kickTable = C.JLSTZ_KICKS;
      if (p.type === 'I') kickTable = C.I_KICKS;
      else if (p.type === 'O') kickTable = C.O_KICKS;

      const kicks = kickTable[key] || [[0, 0]];
      const wasGrounded = this.isGrounded();

      for (let i = 0; i < kicks.length; i++) {
        const [dx, dy] = kicks[i];
        const nx = p.x + dx;
        const ny = p.y + dy;
        if (this.isValidPosition(p.type, nextRot, nx, ny)) {
          p.rot = nextRot;
          p.x = nx;
          p.y = ny;
          this.lastAction = 'rotate';
          this.lastKickIndex = i;

          if (p.y > this.lowestY) {
            this.lowestY = p.y;
            this.lockMoves = 0;
            this.lockTimer = 0;
          } else if (wasGrounded || this.isGrounded()) {
            this.registerMoveReset();
          }

          const tspin = this.detectTSpin();
          this.emit({ type: 'rotate', dir, kickIndex: i, tspin });
          return true;
        }
      }
      return false;
    }

    softDrop() {
      if (this.state !== 'playing' || !this.active) return false;
      if (this.isValidPosition(this.active.type, this.active.rot, this.active.x, this.active.y + 1)) {
        this.active.y++;
        this.score += 1 * C.SCORE_MULTIPLIER;
        this.gravityTimer = 0;
        this.lastAction = 'softDrop';
        if (this.active.y > this.lowestY) {
          this.lowestY = this.active.y;
          this.lockMoves = 0;
          this.lockTimer = 0;
        }
        this.emit({ type: 'softDrop', cells: 1 });
        return true;
      }
      return false;
    }

    hardDrop() {
      if (this.state !== 'playing' || !this.active) return false;
      const fromY = this.active.y;
      const toY = this.getGhostY();
      const dropped = toY - fromY;
      const pieceType = this.active.type;
      const pieceX = this.active.x;

      this.active.y = toY;
      if (dropped > 0) {
        this.score += dropped * 2 * C.SCORE_MULTIPLIER;
        this.lastAction = 'hardDrop';
      }

      const cells = this.getActiveCells();
      this.emit({
        type: 'hardDrop',
        cells: dropped,
        piece: pieceType,
        x: pieceX,
        fromY,
        toY,
        lockedCells: cells
      });

      this.lockPiece();
      return true;
    }

    hold() {
      if (this.state !== 'playing' || !this.active || this.holdUsed) return false;
      const currentType = this.active.type;
      const prevHold = this.holdPiece;
      this.holdPiece = currentType;
      this.holdUsed = true;

      if (prevHold === null) {
        this.spawnNext();
      } else {
        this.spawnNext(prevHold);
      }

      this.emit({ type: 'hold', piece: this.holdPiece });
      return true;
    }

    isCellOccupiedOrWall(bx, by) {
      if (bx < 0 || bx >= C.COLS || by >= C.TOTAL_ROWS) return true;
      if (by < 0) return false;
      return this.board[by][bx] !== null;
    }

    detectTSpin() {
      if (!this.active || this.active.type !== 'T' || this.lastAction !== 'rotate') {
        return null;
      }
      const { x, y, rot } = this.active;
      const corners = [
        [0, 0],
        [2, 0],
        [0, 2],
        [2, 2]
      ];
      let occupied = 0;
      for (const [cx, cy] of corners) {
        if (this.isCellOccupiedOrWall(x + cx, y + cy)) {
          occupied++;
        }
      }
      if (occupied < 3) return null;

      // Full T-Spin if both front corners are occupied OR the 5th SRS kick (TST/Fin kick) was used
      const front = C.T_FRONT_CORNERS[rot];
      const frontOccupied =
        this.isCellOccupiedOrWall(x + front[0][0], y + front[0][1]) &&
        this.isCellOccupiedOrWall(x + front[1][0], y + front[1][1]);

      if (frontOccupied || this.lastKickIndex === 4) {
        return 'full';
      }
      return 'mini';
    }

    lockPiece() {
      if (!this.active) return;

      const tspin = this.detectTSpin();
      const cells = this.getActiveCells();
      const pieceType = this.active.type;

      let allAboveVisible = true;
      for (const cell of cells) {
        if (cell.y >= 0 && cell.y < C.TOTAL_ROWS && cell.x >= 0 && cell.x < C.COLS) {
          this.board[cell.y][cell.x] = pieceType;
        }
        if (cell.y >= C.HIDDEN_ROWS) {
          allAboveVisible = false;
        }
      }

      this.piecesPlaced++;
      this.holdUsed = false;

      // Guideline Lock Out: piece locked completely above the visible skyline
      if (allAboveVisible) {
        this.triggerGameOver();
        return;
      }

      // Detect cleared rows
      const clearedRows = [];
      for (let r = 0; r < C.TOTAL_ROWS; r++) {
        let full = true;
        for (let c = 0; c < C.COLS; c++) {
          if (this.board[r][c] === null) {
            full = false;
            break;
          }
        }
        if (full) clearedRows.push(r);
      }

      const count = clearedRows.length;
      if (count > 0) {
        for (let i = clearedRows.length - 1; i >= 0; i--) {
          this.board.splice(clearedRows[i], 1);
        }
        while (this.board.length < C.TOTAL_ROWS) {
          this.board.unshift(new Array(C.COLS).fill(null));
        }
      }

      this.emit({ type: 'lock', piece: pieceType, cells });

      // Calculate scoring & labels
      const result = this.processScoring(count, clearedRows, tspin);

      // 1v1 Versus garbage attack, cancellation & rising
      if (this.mode === 'versus') {
        if (count > 0 && result) {
          let attack = this.calculateAttack(
            count,
            tspin,
            result.b2bApplied,
            this.combo,
            result.perfectClear
          );

          if (attack > 0 && this.versusRuleset === 'guideline' && this.incomingGarbage.length > 0) {
            let cancelled = 0;
            while (attack > 0 && this.incomingGarbage.length > 0) {
              const front = this.incomingGarbage[0];
              const take = Math.min(attack, front.lines);
              front.lines -= take;
              attack -= take;
              cancelled += take;
              if (front.lines <= 0) this.incomingGarbage.shift();
            }
            if (cancelled > 0) {
              this.emit({ type: 'garbageCancelled', lines: cancelled });
            }
          }

          if (attack > 0) {
            this.linesSent += attack;
            const holeCol = Math.floor(Math.random() * C.COLS);
            this.emit({ type: 'attackSent', lines: attack, holeCol });
          }
        } else if (count === 0 && this.incomingGarbage.length > 0) {
          const toppedOut = this.applyPendingGarbage();
          if (toppedOut) {
            this.triggerGameOver();
            return;
          }
        }
      }

      // Check mode completion (e.g. 40L Sprint)
      if (this.mode === 'sprint' && this.lines >= 40) {
        this.triggerVictory();
        return;
      }

      this.spawnNext();
    }

    getPendingGarbageCount() {
      let total = 0;
      for (let i = 0; i < this.incomingGarbage.length; i++) {
        total += this.incomingGarbage[i].lines;
      }
      return total;
    }

    addIncomingGarbage(lines, holeCol) {
      if (this.mode !== 'versus' || this.versusRuleset === 'race') return;
      const amount = Math.max(0, Math.min(20, Math.floor(Number(lines) || 0)));
      if (amount <= 0) return;
      const hole =
        typeof holeCol === 'number' && holeCol >= 0 && holeCol < C.COLS
          ? Math.floor(holeCol)
          : Math.floor(Math.random() * C.COLS);
      this.incomingGarbage.push({ lines: amount, holeCol: hole });
      this.emit({ type: 'garbageReceived', lines: amount, totalPending: this.getPendingGarbageCount() });
    }

    calculateAttack(count, tspin, b2bApplied, combo, perfectClear) {
      if (this.mode !== 'versus' || this.versusRuleset === 'race' || count <= 0) {
        return 0;
      }

      if (this.versusRuleset === 'classic') {
        const classicTable = [0, 0, 1, 2, 4];
        return classicTable[count] || 0;
      }

      // Modern Guideline Versus ruleset
      if (perfectClear) return 10;

      let base = 0;
      if (tspin === 'full') {
        const tbl = [0, 2, 4, 6];
        base = tbl[count] !== undefined ? tbl[count] : 6;
      } else if (tspin === 'mini') {
        const tbl = [0, 0, 1, 2];
        base = tbl[count] !== undefined ? tbl[count] : 0;
      } else {
        const tbl = [0, 0, 1, 2, 4];
        base = tbl[count] !== undefined ? tbl[count] : 4;
      }

      const b2bBonus = b2bApplied ? 1 : 0;
      const comboTable = C.VERSUS_COMBO_TABLE || [0, 1, 1, 2, 2, 3, 3, 4, 4, 5];
      const comboBonus = combo > 0 ? (comboTable[Math.min(combo, comboTable.length - 1)] || 0) : 0;
      return base + b2bBonus + comboBonus;
    }

    applyPendingGarbage() {
      const cap = C.MAX_GARBAGE_PER_RISE || 8;
      let remaining = cap;
      const rowsToAdd = [];

      while (remaining > 0 && this.incomingGarbage.length > 0) {
        const entry = this.incomingGarbage[0];
        const take = Math.min(remaining, entry.lines);
        for (let i = 0; i < take; i++) {
          const row = new Array(C.COLS).fill('G');
          row[entry.holeCol] = null;
          rowsToAdd.push(row);
        }
        entry.lines -= take;
        remaining -= take;
        if (entry.lines <= 0) this.incomingGarbage.shift();
      }

      if (rowsToAdd.length === 0) return false;

      let pushedOutTop = false;
      for (let r = 0; r < rowsToAdd.length; r++) {
        for (let c = 0; c < C.COLS; c++) {
          if (this.board[r][c] !== null) {
            pushedOutTop = true;
            break;
          }
        }
        if (pushedOutTop) break;
      }

      this.board.splice(0, rowsToAdd.length);
      this.board.push(...rowsToAdd);
      this.emit({ type: 'garbageRisen', lines: rowsToAdd.length });
      return pushedOutTop;
    }

    serializeVisibleBoard() {
      const grid = [];
      for (let r = C.HIDDEN_ROWS; r < C.TOTAL_ROWS; r++) {
        grid.push(this.board[r].slice());
      }
      if (this.active && this.state === 'playing') {
        const cells = this.getActiveCells();
        for (const cell of cells) {
          const vr = cell.y - C.HIDDEN_ROWS;
          if (vr >= 0 && vr < C.VISIBLE_ROWS && cell.x >= 0 && cell.x < C.COLS) {
            grid[vr][cell.x] = this.active.type;
          }
        }
      }
      let out = '';
      for (let r = 0; r < C.VISIBLE_ROWS; r++) {
        for (let c = 0; c < C.COLS; c++) {
          out += grid[r][c] || '.';
        }
      }
      return out;
    }

    isBoardEmpty() {
      for (let r = 0; r < C.TOTAL_ROWS; r++) {
        for (let c = 0; c < C.COLS; c++) {
          if (this.board[r][c] !== null) return false;
        }
      }
      return true;
    }

    processScoring(count, clearedRows, tspin) {
      if (count === 0) {
        this.combo = -1;
        if (tspin) {
          this.tspins++;
          const pts = (tspin === 'full' ? 400 : 100) * this.level * C.SCORE_MULTIPLIER;
          this.score += pts;
          this.emit({
            type: 'tspinNoLines',
            tspin,
            points: pts,
            label: tspin === 'full' ? 'T-SPIN!' : 'MINI T-SPIN'
          });
        }
        return;
      }

      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      let base = 0;
      let label = '';
      const isDifficult = count === 4 || tspin !== null;

      if (tspin === 'full') {
        this.tspins++;
        const table = [0, 800, 1200, 1600];
        const names = ['', 'T-SPIN SINGLE!', 'T-SPIN DOUBLE!', 'T-SPIN TRIPLE!'];
        base = (table[count] || 1600) * this.level;
        label = names[count] || 'T-SPIN!';
      } else if (tspin === 'mini') {
        this.tspins++;
        const table = [0, 200, 400, 800];
        const names = ['', 'MINI T-SPIN SINGLE', 'MINI T-SPIN DOUBLE', 'MINI T-SPIN'];
        base = (table[count] || 400) * this.level;
        label = names[count] || 'MINI T-SPIN';
      } else {
        if (count === 4) this.tetrises++;
        const table = [0, 100, 300, 500, 800];
        const names = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS!'];
        base = (table[count] || 800) * this.level;
        label = names[count] || 'TETRIS!';
      }

      let b2bApplied = false;
      if (isDifficult) {
        if (this.backToBack) {
          base = Math.floor(base * 1.5);
          b2bApplied = true;
        }
        this.backToBack = true;
      } else {
        this.backToBack = false;
      }

      const comboBonus = this.combo > 0 ? 50 * this.combo * this.level : 0;
      const perfectClear = this.isBoardEmpty();
      let pcBonus = 0;
      if (perfectClear) {
        const pcTable = [0, 800, 1200, 1800, 2000];
        pcBonus = (pcTable[count] || 2000) * this.level;
        if (count === 4 && b2bApplied) {
          pcBonus = 3200 * this.level;
        }
      }

      const totalPoints = (base + comboBonus + pcBonus) * C.SCORE_MULTIPLIER;
      this.score += totalPoints;
      this.lines += count;

      // Level progression (Marathon & Ultra)
      if (this.mode !== 'sprint') {
        const nextLevel = Math.max(this.startLevel, Math.floor(this.lines / 10) + 1);
        if (nextLevel > this.level) {
          this.level = nextLevel;
          this.emit({ type: 'levelUp', level: this.level });
        }
      }

      this.emit({
        type: 'lineClear',
        count,
        rows: clearedRows,
        tspin,
        b2b: b2bApplied,
        combo: this.combo,
        perfectClear,
        points: totalPoints,
        label
      });

      return { count, tspin, b2bApplied, combo: this.combo, perfectClear, points: totalPoints, label };
    }

    triggerVictory() {
      this.state = 'victory';
      this.emit({
        type: 'victory',
        mode: this.mode,
        score: this.score,
        lines: this.lines,
        elapsedMs: this.elapsedMs
      });
    }

    triggerGameOver() {
      this.state = 'gameover';
      this.emit({
        type: 'gameOver',
        mode: this.mode,
        score: this.score,
        lines: this.lines,
        elapsedMs: this.elapsedMs
      });
    }

    update(dtMs) {
      if (this.state !== 'playing' || !this.active) return;

      const dt = Math.max(0, dtMs);
      this.elapsedMs += dt;

      if (this.mode === 'ultra' && this.elapsedMs >= 120000) {
        this.elapsedMs = 120000;
        this.triggerVictory();
        return;
      }

      const gravityMs = C.getGravityMs(this.level);
      this.gravityTimer += dt;

      while (this.gravityTimer >= gravityMs) {
        this.gravityTimer -= gravityMs;
        if (this.isValidPosition(this.active.type, this.active.rot, this.active.x, this.active.y + 1)) {
          this.active.y++;
          if (this.active.y > this.lowestY) {
            this.lowestY = this.active.y;
            this.lockMoves = 0;
            this.lockTimer = 0;
          }
        } else {
          this.gravityTimer = 0;
          break;
        }
      }

      if (this.isGrounded()) {
        this.lockTimer += dt;
        if (this.lockTimer >= C.LOCK_DELAY_MS) {
          this.lockPiece();
        }
      } else {
        this.lockTimer = 0;
      }
    }

    exportState() {
      return {
        mode: this.mode,
        startLevel: this.startLevel,
        board: this.board.map((row) => row.slice()),
        state: this.state,
        score: this.score,
        lines: this.lines,
        level: this.level,
        piecesPlaced: this.piecesPlaced,
        tetrises: this.tetrises,
        tspins: this.tspins,
        maxCombo: this.maxCombo,
        combo: this.combo,
        backToBack: this.backToBack,
        holdPiece: this.holdPiece,
        holdUsed: this.holdUsed,
        nextQueue: this.nextQueue.slice(),
        elapsedMs: this.elapsedMs,
        gravityTimer: this.gravityTimer,
        lockTimer: this.lockTimer,
        lockMoves: this.lockMoves,
        lowestY: this.lowestY,
        active: this.active ? { ...this.active } : null,
        lastAction: this.lastAction,
        lastKickIndex: this.lastKickIndex
      };
    }

    importState(snapshot) {
      if (!snapshot || !Array.isArray(snapshot.board) || snapshot.board.length !== C.TOTAL_ROWS) {
        return false;
      }
      this.mode = snapshot.mode || 'marathon';
      this.startLevel = Math.max(1, Math.min(20, snapshot.startLevel || 1));
      this.board = snapshot.board.map((row) => (Array.isArray(row) && row.length === C.COLS ? row.slice() : new Array(C.COLS).fill(null)));
      this.state = snapshot.state || 'playing';
      this.score = Number(snapshot.score) || 0;
      this.lines = Number(snapshot.lines) || 0;
      this.level = Math.max(1, Number(snapshot.level) || 1);
      this.piecesPlaced = Number(snapshot.piecesPlaced) || 0;
      this.tetrises = Number(snapshot.tetrises) || 0;
      this.tspins = Number(snapshot.tspins) || 0;
      this.maxCombo = Number(snapshot.maxCombo) || 0;
      this.combo = typeof snapshot.combo === 'number' ? snapshot.combo : -1;
      this.backToBack = Boolean(snapshot.backToBack);
      this.holdPiece = snapshot.holdPiece || null;
      this.holdUsed = Boolean(snapshot.holdUsed);
      this.nextQueue = Array.isArray(snapshot.nextQueue) ? snapshot.nextQueue.slice() : [];
      this.refillQueue();
      this.elapsedMs = Number(snapshot.elapsedMs) || 0;
      this.gravityTimer = Number(snapshot.gravityTimer) || 0;
      this.lockTimer = Number(snapshot.lockTimer) || 0;
      this.lockMoves = Number(snapshot.lockMoves) || 0;
      this.lowestY = Number(snapshot.lowestY) || 0;
      this.active = snapshot.active ? { ...snapshot.active } : null;
      this.lastAction = snapshot.lastAction || null;
      this.lastKickIndex = Number(snapshot.lastKickIndex) || 0;
      return true;
    }
  }

  return TetrisEngine;
});
