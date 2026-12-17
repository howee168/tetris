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

console.log('Running 1v1 Versus & Multiplayer Mechanics Test Suite...\n');

test('Seeded 7-bag RNG produces identical 50-piece sequence across two engines', () => {
  const e1 = new TetrisEngine({ mode: 'versus', seed: 987654321 });
  const e2 = new TetrisEngine({ mode: 'versus', seed: 987654321 });

  const seq1 = [];
  const seq2 = [];
  for (let i = 0; i < 50; i++) {
    seq1.push(e1.active.type);
    seq2.push(e2.active.type);
    e1.spawnNext();
    e2.spawnNext();
  }
  assert.deepStrictEqual(seq1, seq2, 'Both players must receive identical 7-bag sequence');
});

test('Guideline Versus calculates attacks for Tetris, T-Spin Double, B2B, Combo, and Perfect Clear', () => {
  const eng = new TetrisEngine({ mode: 'versus', versusRuleset: 'guideline' });
  assert.strictEqual(eng.calculateAttack(1, null, false, 0, false), 0);
  assert.strictEqual(eng.calculateAttack(2, null, false, 0, false), 1);
  assert.strictEqual(eng.calculateAttack(3, null, false, 0, false), 2);
  assert.strictEqual(eng.calculateAttack(4, null, false, 0, false), 4);
  assert.strictEqual(eng.calculateAttack(4, null, true, 0, false), 5, 'B2B Tetris = 4 + 1');
  assert.strictEqual(eng.calculateAttack(2, 'full', false, 0, false), 4, 'T-Spin Double = 4');
  assert.strictEqual(eng.calculateAttack(3, 'full', true, 1, false), 8, 'B2B TST + 1-Combo = 6 + 1 + 1');
  assert.strictEqual(eng.calculateAttack(4, null, false, 0, true), 10, 'Perfect Clear = 10');
});

test('Guideline Versus cancels incoming garbage before sending surplus and rises on non-clearing lock', () => {
  const events = [];
  const eng = new TetrisEngine({
    mode: 'versus',
    versusRuleset: 'guideline',
    onEvent: (e) => events.push(e)
  });
  eng.board = eng.createEmptyBoard();

  // Queue 5 incoming garbage lines with hole at col 3
  eng.addIncomingGarbage(5, 3);
  assert.strictEqual(eng.getPendingGarbageCount(), 5);

  // Set up a normal Tetris (leave 1 block on row 19 so it isn't a 10-attack Perfect Clear!)
  eng.board[19][0] = 'L';
  for (let r = 20; r < 24; r++) {
    for (let c = 0; c < 9; c++) eng.board[r][c] = 'I';
  }
  eng.active = { type: 'I', rot: 1, x: 7, y: 20 };
  eng.hardDrop();

  assert.strictEqual(eng.getPendingGarbageCount(), 1, '4 of 5 garbage lines should be cancelled');
  assert.strictEqual(eng.linesSent, 0, 'No surplus attack left to send');
  assert.ok(events.some((e) => e.type === 'garbageCancelled' && e.lines === 4));

  // Now lock a piece without clearing lines -> remaining 1 garbage line rises at bottom with hole at col 3
  eng.active = { type: 'O', rot: 0, x: 0, y: 22 };
  eng.hardDrop();

  assert.strictEqual(eng.getPendingGarbageCount(), 0, 'Remaining garbage should have risen');
  assert.strictEqual(eng.board[23][3], null, 'Garbage row should preserve holeCol=3');
  assert.strictEqual(eng.board[23][0], 'G', 'Garbage row should contain G blocks');
  assert.strictEqual(eng.board[23][9], 'G');
});

test('Classic Simple ruleset sends Double=1/Triple=2/Tetris=4 with no T-spin bonus or cancellation', () => {
  const events = [];
  const eng = new TetrisEngine({
    mode: 'versus',
    versusRuleset: 'classic',
    onEvent: (e) => events.push(e)
  });
  eng.board = eng.createEmptyBoard();

  assert.strictEqual(eng.calculateAttack(2, 'full', true, 5, false), 1, 'Classic ignores T-Spin/B2B/Combo');
  assert.strictEqual(eng.calculateAttack(4, null, true, 3, true), 4, 'Classic Tetris is always 4');

  // Incoming garbage is NOT cancelled in Classic Simple
  eng.addIncomingGarbage(3, 5);
  for (let r = 20; r < 24; r++) {
    for (let c = 0; c < 9; c++) eng.board[r][c] = 'J';
  }
  eng.active = { type: 'I', rot: 1, x: 7, y: 20 };
  eng.hardDrop();

  assert.strictEqual(eng.getPendingGarbageCount(), 3, 'Classic does not cancel pending garbage');
  assert.strictEqual(eng.linesSent, 4, 'Classic still sends full 4 attack lines');
  assert.ok(events.some((e) => e.type === 'attackSent' && e.lines === 4));
});

test('No Garbage Race ruleset sends 0 attack and ignores incoming garbage', () => {
  const eng = new TetrisEngine({ mode: 'versus', versusRuleset: 'race' });
  assert.strictEqual(eng.calculateAttack(4, 'full', true, 5, true), 0);
  eng.addIncomingGarbage(4, 2);
  assert.strictEqual(eng.getPendingGarbageCount(), 0);
});

test('serializeVisibleBoard produces exact 200-char grid including locked and active pieces', () => {
  const eng = new TetrisEngine({ mode: 'versus', seed: 42 });
  eng.board = eng.createEmptyBoard();
  eng.board[23][0] = 'Z'; // Bottom-left visible cell (row 19, col 0 -> index 190)
  eng.active = { type: 'O', rot: 0, x: 3, y: 4 }; // Occupies visible row 0 cols 4,5 and row 1 cols 4,5

  const grid = eng.serializeVisibleBoard();
  assert.strictEqual(grid.length, C.COLS * C.VISIBLE_ROWS);
  assert.strictEqual(grid[4], 'O');
  assert.strictEqual(grid[5], 'O');
  assert.strictEqual(grid[14], 'O');
  assert.strictEqual(grid[15], 'O');
  assert.strictEqual(grid[190], 'Z');
  assert.strictEqual(grid[0], '.');
});

console.log(`\nAll ${passed} versus test suites passed!`);
