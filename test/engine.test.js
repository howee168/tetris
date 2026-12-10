'use strict';

const assert = require('assert');
const C = require('../js/constants');
const TetrisEngine = require('../js/engine');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

console.log('Running Guideline Tetris Engine Test Suite...\n');

test('7-Bag Randomizer guarantees every piece appears once per 7-piece bag', () => {
  const eng = new TetrisEngine();
  const seenPieces = [eng.active.type, ...eng.nextQueue.slice(0, 13)];
  const bag1 = seenPieces.slice(0, 7).sort();
  const bag2 = seenPieces.slice(7, 14).sort();
  const expected = C.PIECE_TYPES.slice().sort();

  assert.deepStrictEqual(bag1, expected, 'First 7-bag should contain all 7 tetrominoes');
  assert.deepStrictEqual(bag2, expected, 'Second 7-bag should contain all 7 tetrominoes');
});

test('SRS Wall Kicks allow vertical I-piece against left and right walls to rotate horizontally', () => {
  const eng = new TetrisEngine();
  eng.active = { type: 'I', rot: 3, x: -1, y: 10 }; // Vertical I flush against col 0
  assert.strictEqual(eng.isValidPosition('I', 3, -1, 10), true);
  const rotatedLeft = eng.rotate(1); // 3 -> 0
  assert.strictEqual(rotatedLeft, true, 'Should wall-kick off left wall');
  assert.strictEqual(eng.active.x, 0);

  eng.active = { type: 'I', rot: 1, x: 7, y: 10 }; // Vertical I flush against col 9
  assert.strictEqual(eng.isValidPosition('I', 1, 7, 10), true);
  const rotatedRight = eng.rotate(-1); // 1 -> 0
  assert.strictEqual(rotatedRight, true, 'Should wall-kick off right wall');
  assert.strictEqual(eng.active.x, 6);
});

test('T-Spin Double with SRS overhang tuck + Hard Drop lock scores 1200 and triggers B2B', () => {
  const events = [];
  const eng = new TetrisEngine({ onEvent: (e) => events.push(e) });
  eng.board = eng.createEmptyBoard();

  // Build a T-Spin Double cavity near the bottom (rows 21, 22, 23):
  // Row 23 (bottom): filled except col 4 (T nose)
  // Row 22: filled except cols 3, 4, 5 (T crossbar)
  // Row 21: overhang block at col 3 so 3 corners of T's 3x3 box at (x=3, y=21) are occupied!
  for (let c = 0; c < C.COLS; c++) {
    if (c !== 4) eng.board[23][c] = 'G';
    if (c < 3 || c > 5) eng.board[22][c] = 'G';
  }
  // Block (6, 21) and (3, 20) as well so kick 0 (0,0) and kick 1 (-1,0) collide, forcing SRS kick 2 (dx=-1, dy=+1) into (x=3, y=21)!
  eng.board[21][3] = 'G'; // Top-left overhang of the T-slot
  eng.board[21][6] = 'G'; // Blocks un-kicked rotation at x=4, y=20
  eng.board[21][2] = 'G'; // Blocks (-1, 0) horizontal kick at x=3, y=20 ( wait: at y=20, T rot=2 occupies row 21 cols x..x+2 -> (3,21) already blocks (-1, 0)! )

  eng.active = { type: 'T', rot: 3, x: 4, y: 20 };
  assert.strictEqual(eng.isValidPosition('T', 3, 4, 20), true, 'Pre-tuck T position should be valid');

  const ok = eng.rotate(-1); // 3 -> 2 (CCW) kicks (-1, +1) into (x=3, y=21, rot=2)
  assert.strictEqual(ok, true, 'SRS tuck rotation should succeed');
  assert.strictEqual(eng.active.x, 3);
  assert.strictEqual(eng.active.y, 21);
  assert.strictEqual(eng.active.rot, 2);
  assert.strictEqual(eng.detectTSpin(), 'full', 'Should detect Full T-Spin');

  // Immediately press Hard Drop (0 cells dropped) — must preserve T-Spin!
  eng.hardDrop();

  const clearEv = events.find((e) => e.type === 'lineClear');
  assert.ok(clearEv, 'Should emit lineClear event');
  assert.strictEqual(clearEv.count, 2);
  assert.strictEqual(clearEv.tspin, 'full');
  assert.strictEqual(clearEv.points, 1200);
  assert.strictEqual(eng.backToBack, true);
});

test('Back-to-Back Tetris + Combo awards 1.5x B2B bonus and combo bonus', () => {
  const events = [];
  const eng = new TetrisEngine({ onEvent: (e) => events.push(e) });
  eng.board = eng.createEmptyBoard();

  // Fill rows 16..23 except col 9 (8 rows ready for two consecutive vertical I Tetrises)
  for (let r = 16; r < 24; r++) {
    for (let c = 0; c < 9; c++) {
      eng.board[r][c] = 'G';
    }
  }

  // First Tetris
  eng.active = { type: 'I', rot: 1, x: 7, y: 16 }; // Col 9, rows 16..19 -> drops to 20..23
  eng.hardDrop();
  assert.strictEqual(eng.lines, 4);
  assert.strictEqual(eng.backToBack, true);

  // Second consecutive Tetris (B2B 800 * 1.5 = 1200 + 1-Combo 50 + Perfect Clear 3200!)
  eng.active = { type: 'I', rot: 1, x: 7, y: 20 };
  const scoreBefore = eng.score;
  eng.hardDrop();

  const clears = events.filter((e) => e.type === 'lineClear');
  assert.strictEqual(clears.length, 2);
  assert.strictEqual(clears[1].b2b, true);
  assert.strictEqual(clears[1].combo, 1);
  assert.strictEqual(clears[1].perfectClear, true);
  assert.strictEqual(eng.score - scoreBefore, 1200 + 50 + 3200);
});

test('Hold piece swaps once per turn and unlocks after piece lock', () => {
  const eng = new TetrisEngine();
  const first = eng.active.type;
  const second = eng.nextQueue[0];

  assert.strictEqual(eng.hold(), true);
  assert.strictEqual(eng.holdPiece, first);
  assert.strictEqual(eng.active.type, second);
  assert.strictEqual(eng.hold(), false, 'Cannot hold twice before locking');

  eng.hardDrop();
  assert.strictEqual(eng.holdUsed, false, 'Hold resets after locking');
  assert.strictEqual(eng.hold(), true, 'Can hold again on next piece');
  assert.strictEqual(eng.active.type, first, 'Swaps back the held piece');
});

test('Lock delay waits 500ms when grounded and resets on horizontal movement up to 15 times', () => {
  const eng = new TetrisEngine();
  eng.active = { type: 'O', rot: 0, x: 0, y: 22 }; // Grounded at bottom (rows 22, 23)
  assert.strictEqual(eng.isGrounded(), true);

  eng.update(400);
  assert.strictEqual(eng.piecesPlaced, 0, 'Should not lock at 400ms');

  eng.move(1); // Move reset!
  assert.strictEqual(eng.lockTimer, 0, 'Horizontal move while grounded resets lock timer');

  eng.update(400);
  assert.strictEqual(eng.piecesPlaced, 0, 'Still should not lock 400ms after reset');

  eng.update(150);
  assert.strictEqual(eng.piecesPlaced, 1, 'Should lock once 500ms elapses without reset');
});

test('40L Sprint and 2m Ultra victory conditions trigger properly', () => {
  const sprint = new TetrisEngine({ mode: 'sprint' });
  sprint.lines = 39;
  for (let c = 0; c < 9; c++) sprint.board[23][c] = 'G';
  sprint.active = { type: 'I', rot: 1, x: 7, y: 20 };
  sprint.hardDrop();
  assert.strictEqual(sprint.lines, 40);
  assert.strictEqual(sprint.state, 'victory', 'Sprint finishes at 40 lines');

  const ultra = new TetrisEngine({ mode: 'ultra' });
  for (let i = 0; i < 1205; i++) {
    ultra.update(100);
    if (ultra.state === 'victory') break;
  }
  assert.strictEqual(ultra.state, 'victory', 'Ultra finishes at 120 seconds');
  assert.strictEqual(ultra.elapsedMs, 120000);
});

console.log(`\nAll ${passed} test suites passed!`);
