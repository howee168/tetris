'use strict';

const assert = require('assert');
const T = require('../js/themes');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

console.log('Running Tetris Themes & Codec Test Suite...\n');

test('normalizeHex validates 3-digit and 6-digit hex and falls back safely', () => {
  assert.strictEqual(T.normalizeHex('#ABC', '#000000'), '#aabbcc');
  assert.strictEqual(T.normalizeHex('  #12Ef34 ', '#000000'), '#12ef34');
  assert.strictEqual(T.normalizeHex('javascript:alert(1)', '#ff0000'), '#ff0000');
  assert.strictEqual(T.normalizeHex('#12345', '#00ff00'), '#00ff00');
  assert.strictEqual(T.normalizeHex(null, '#0000ff'), '#0000ff');
});

test('derivePiecePalette produces valid main, light, dark, and rgba glow shades', () => {
  const p = T.derivePiecePalette('#2962ff');
  assert.strictEqual(p.main, '#2962ff');
  assert.ok(/^#[0-9a-f]{6}$/.test(p.light));
  assert.ok(/^#[0-9a-f]{6}$/.test(p.dark));
  assert.notStrictEqual(p.light, p.main);
  assert.notStrictEqual(p.dark, p.main);
  assert.strictEqual(p.glow, 'rgba(41, 98, 255, 0.45)');
});

test('All 6 built-in presets and 5 skins pass strict schema validation', () => {
  assert.strictEqual(T.PRESETS.length, 6);
  assert.strictEqual(T.SKINS.length, 5);
  assert.deepStrictEqual(T.SKIN_IDS, ['bevel', 'neon', 'candy', 'flat', 'pixel']);

  for (const preset of T.PRESETS) {
    const normalized = T.createTheme(preset);
    assert.strictEqual(normalized.id, preset.id);
    assert.ok(T.SKIN_IDS.includes(normalized.skin));
    for (const k of T.PIECE_KEYS) {
      assert.ok(/^#[0-9a-f]{6}$/.test(normalized.pieces[k]), `${preset.id}.${k} valid hex`);
    }
    const resolved = T.resolveRenderTheme(normalized);
    assert.strictEqual(resolved.skin, preset.skin);
    assert.ok(resolved.pieces.I && resolved.pieces.G);
  }
});

test('Light vs dark luminance detection identifies Sakura Light and Game Boy vs Neon Arcade', () => {
  const neon = T.getPresetById('neon-arcade');
  const sakura = T.getPresetById('sakura-light');
  const gameboy = T.getPresetById('gameboy');

  assert.strictEqual(T.isLightColor(neon.ui.boardBg), false);
  assert.strictEqual(T.isLightColor(sakura.ui.boardBg), true);
  assert.strictEqual(T.isLightColor(gameboy.ui.boardBg), true);
});

test('encodeThemeToHash and decodeThemeFromHash round-trip custom themes accurately', () => {
  const custom = T.createTheme({
    id: 'user-123',
    name: 'Midnight Mint',
    skin: 'pixel',
    pieces: {
      I: '#11ffee',
      O: '#ffee22',
      T: '#cc44ff',
      S: '#22dd77',
      Z: '#ff3366',
      J: '#3377ff',
      L: '#ff9911'
    },
    ui: {
      pageBg: '#101420',
      boardBg: '#0c101a',
      gridColor: '#445577',
      panelBg: '#182032',
      accent: '#11ffee',
      textMain: '#eef2ff'
    }
  });

  const hash = T.encodeThemeToHash(custom);
  assert.ok(hash.startsWith('#theme='));

  const decoded = T.decodeThemeFromHash(hash);
  assert.ok(decoded, 'Decoded theme should not be null');
  assert.strictEqual(decoded.name, 'Midnight Mint');
  assert.strictEqual(decoded.skin, 'pixel');
  assert.deepStrictEqual(decoded.pieces, custom.pieces);
  assert.deepStrictEqual(decoded.ui, custom.ui);
});

test('decodeThemeFromHash safely rejects malformed hashes and sanitizes invalid values', () => {
  assert.strictEqual(T.decodeThemeFromHash(''), null);
  assert.strictEqual(T.decodeThemeFromHash('#theme=!!!not-base64!!!'), null);
  assert.strictEqual(T.decodeThemeFromHash('#other=123'), null);

  // Valid base64url JSON with invalid skin & XSS color strings -> sanitized safely!
  const badPayload = Buffer.from(
    JSON.stringify({ s: 'evil-skin', p: { I: 'red;background:url(x)' }, u: { accent: '#abc' } }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const sanitized = T.decodeThemeFromHash(`#theme=${badPayload}`);
  assert.ok(sanitized);
  assert.strictEqual(sanitized.skin, 'bevel', 'Unknown skin falls back to default');
  assert.strictEqual(sanitized.pieces.I, '#00f0f0', 'Invalid color falls back to default');
  assert.strictEqual(sanitized.ui.accent, '#aabbcc', 'Valid 3-digit hex expands cleanly');
});

console.log(`\nAll ${passed} theme test suites passed!`);
