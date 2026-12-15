(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TetrisThemes = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PIECE_KEYS = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

  const SKINS = [
    { id: 'bevel', name: 'Bevel', label: 'Classic Bevel' },
    { id: 'neon', name: 'Neon', label: 'Neon Glow' },
    { id: 'candy', name: 'Candy', label: 'Rounded Candy' },
    { id: 'flat', name: 'Flat', label: 'Flat Minimal' },
    { id: 'pixel', name: '8-Bit', label: '8-Bit Pixel' }
  ];

  const SKIN_IDS = SKINS.map((s) => s.id);

  const PRESETS = [
    {
      id: 'neon-arcade',
      name: 'Neon Arcade',
      skin: 'bevel',
      pieces: {
        I: '#00f0f0',
        O: '#f0d800',
        T: '#b833ff',
        S: '#00e65b',
        Z: '#ff2e4c',
        J: '#2962ff',
        L: '#ff8800'
      },
      ui: {
        pageBg: '#060913',
        boardBg: '#090d1a',
        gridColor: '#94a3b8',
        panelBg: '#0f172a',
        accent: '#00f0f0',
        textMain: '#f8fafc'
      }
    },
    {
      id: 'pastel-dream',
      name: 'Pastel Dream',
      skin: 'candy',
      pieces: {
        I: '#7dd3fc',
        O: '#fde68a',
        T: '#d8b4fe',
        S: '#86efac',
        Z: '#fda4af',
        J: '#93c5fd',
        L: '#fdba74'
      },
      ui: {
        pageBg: '#1b1528',
        boardBg: '#140f21',
        gridColor: '#c4b5fd',
        panelBg: '#251d38',
        accent: '#f0abfc',
        textMain: '#faf5ff'
      }
    },
    {
      id: 'vaporwave',
      name: 'Vaporwave',
      skin: 'neon',
      pieces: {
        I: '#05ffa1',
        O: '#fffb96',
        T: '#b967ff',
        S: '#01cdfe',
        Z: '#ff71ce',
        J: '#3a86ff',
        L: '#ff9f1c'
      },
      ui: {
        pageBg: '#120428',
        boardBg: '#0b031a',
        gridColor: '#ff71ce',
        panelBg: '#1f0a3d',
        accent: '#ff71ce',
        textMain: '#fef2ff'
      }
    },
    {
      id: 'gameboy',
      name: 'Game Boy',
      skin: 'pixel',
      pieces: {
        I: '#306230',
        O: '#0f380f',
        T: '#306230',
        S: '#4a7a3a',
        Z: '#0f380f',
        J: '#265326',
        L: '#3b6d32'
      },
      ui: {
        pageBg: '#8bac0f',
        boardBg: '#9bbc0f',
        gridColor: '#306230',
        panelBg: '#7a9c0d',
        accent: '#0f380f',
        textMain: '#0f380f'
      }
    },
    {
      id: 'cyber-mono',
      name: 'Cyber Mono',
      skin: 'neon',
      pieces: {
        I: '#e2e8f0',
        O: '#cbd5e1',
        T: '#38bdf8',
        S: '#94a3b8',
        Z: '#f8fafc',
        J: '#64748b',
        L: '#7dd3fc'
      },
      ui: {
        pageBg: '#05070a',
        boardBg: '#090c12',
        gridColor: '#64748b',
        panelBg: '#111622',
        accent: '#38bdf8',
        textMain: '#f1f5f9'
      }
    },
    {
      id: 'sakura-light',
      name: 'Sakura Light',
      skin: 'candy',
      pieces: {
        I: '#0ea5e9',
        O: '#eab308',
        T: '#c084fc',
        S: '#22c55e',
        Z: '#f43f5e',
        J: '#6366f1',
        L: '#f97316'
      },
      ui: {
        pageBg: '#fff1f5',
        boardBg: '#ffffff',
        gridColor: '#f472b6',
        panelBg: '#ffe4ec',
        accent: '#e11d48',
        textMain: '#2b1521'
      }
    }
  ];

  function normalizeHex(value, fallback) {
    if (typeof value !== 'string') return fallback;
    const trimmed = value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed.toLowerCase();
    }
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      const r = trimmed[1];
      const g = trimmed[2];
      const b = trimmed[3];
      return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
    }
    return fallback;
  }

  function hexToRgb(hex) {
    const clean = normalizeHex(hex, '#000000').slice(1);
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }

  function rgbToHex(r, g, b) {
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
    return (
      '#' +
      [clamp(r), clamp(g), clamp(b)]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function shadeHex(hex, ratio) {
    const { r, g, b } = hexToRgb(hex);
    if (ratio >= 0) {
      return rgbToHex(
        r + (255 - r) * ratio,
        g + (255 - g) * ratio,
        b + (255 - b) * ratio
      );
    }
    const factor = 1 + ratio;
    return rgbToHex(r * factor, g * factor, b * factor);
  }

  function hexToRgba(hex, alpha) {
    const { r, g, b } = hexToRgb(hex);
    const a = Math.max(0, Math.min(1, alpha));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function isLightColor(hex) {
    const { r, g, b } = hexToRgb(hex);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.58;
  }

  function derivePiecePalette(hex) {
    const main = normalizeHex(hex, '#00f0f0');
    return {
      main,
      light: shadeHex(main, 0.44),
      dark: shadeHex(main, -0.36),
      glow: hexToRgba(main, 0.45)
    };
  }

  function getDefaultTheme() {
    return createTheme(PRESETS[0]);
  }

  function getPresetById(id) {
    const found = PRESETS.find((p) => p.id === id);
    return found ? createTheme(found) : null;
  }

  function createTheme(partial) {
    const base = PRESETS[0];
    const src = partial && typeof partial === 'object' ? partial : {};
    const srcPieces = src.pieces && typeof src.pieces === 'object' ? src.pieces : {};
    const srcUi = src.ui && typeof src.ui === 'object' ? src.ui : {};

    const pieces = {};
    for (const k of PIECE_KEYS) {
      pieces[k] = normalizeHex(srcPieces[k], base.pieces[k]);
    }

    const ui = {
      pageBg: normalizeHex(srcUi.pageBg, base.ui.pageBg),
      boardBg: normalizeHex(srcUi.boardBg, base.ui.boardBg),
      gridColor: normalizeHex(srcUi.gridColor, base.ui.gridColor),
      panelBg: normalizeHex(srcUi.panelBg, base.ui.panelBg),
      accent: normalizeHex(srcUi.accent, base.ui.accent),
      textMain: normalizeHex(srcUi.textMain, base.ui.textMain)
    };

    const skin = SKIN_IDS.includes(src.skin) ? src.skin : base.skin;

    return {
      id: typeof src.id === 'string' ? src.id : 'custom',
      name: typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 32) : 'Custom',
      skin,
      pieces,
      ui
    };
  }

  function resolveRenderTheme(theme) {
    const t = createTheme(theme);
    const pieces = {};
    for (const k of PIECE_KEYS) {
      pieces[k] = derivePiecePalette(t.pieces[k]);
    }
    pieces.G = derivePiecePalette('#64748b');

    const lightBoard = isLightColor(t.ui.boardBg);
    return {
      skin: t.skin,
      pieces,
      boardBg: t.ui.boardBg,
      boardBgBottom: lightBoard ? shadeHex(t.ui.boardBg, -0.05) : shadeHex(t.ui.boardBg, 0.06),
      gridStroke: hexToRgba(t.ui.gridColor, lightBoard ? 0.22 : 0.14),
      accent: t.ui.accent,
      textMain: t.ui.textMain,
      calloutStroke: lightBoard ? 'rgba(255, 255, 255, 0.92)' : 'rgba(6, 10, 22, 0.9)',
      lightBoard
    };
  }

  function applyThemeToDocument(theme) {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const t = createTheme(theme);
    const style = document.documentElement.style;
    const lightPage = isLightColor(t.ui.pageBg);
    const lightPanel = isLightColor(t.ui.panelBg);

    const mutedText = lightPanel
      ? shadeHex(t.ui.textMain, 0.34)
      : shadeHex(t.ui.textMain, -0.35);

    style.setProperty('--bg-deep', t.ui.pageBg);
    style.setProperty('--bg-page-end', lightPage ? shadeHex(t.ui.pageBg, -0.06) : shadeHex(t.ui.pageBg, 0.06));
    style.setProperty('--bg-panel', hexToRgba(t.ui.panelBg, 0.88));
    style.setProperty('--bg-panel-solid', t.ui.panelBg);
    style.setProperty('--bg-control', lightPanel ? shadeHex(t.ui.panelBg, -0.08) : shadeHex(t.ui.panelBg, 0.12));
    style.setProperty('--bg-control-active', hexToRgba(t.ui.accent, lightPanel ? 0.22 : 0.18));
    style.setProperty('--border-subtle', hexToRgba(t.ui.textMain, lightPanel ? 0.18 : 0.16));
    style.setProperty('--border-glow', hexToRgba(t.ui.accent, 0.45));
    style.setProperty('--text-main', t.ui.textMain);
    style.setProperty('--text-muted', mutedText);
    style.setProperty('--accent-cyan', t.ui.accent);
    style.setProperty('--accent-glow', hexToRgba(t.ui.accent, 0.24));
    style.setProperty('--accent-secondary-glow', hexToRgba(t.pieces.T, 0.14));
    style.setProperty('--board-frame-top', t.ui.panelBg);
    style.setProperty('--board-frame-bottom', t.ui.boardBg);
    style.setProperty('--overlay-bg', hexToRgba(t.ui.boardBg, 0.86));
    style.setProperty('--kbd-bg', lightPanel ? shadeHex(t.ui.panelBg, -0.1) : shadeHex(t.ui.panelBg, 0.15));
    style.setProperty('--btn-primary-text', isLightColor(t.ui.accent) ? '#0f172a' : '#ffffff');
  }

  function toBase64Url(str) {
    let b64;
    if (typeof Buffer !== 'undefined') {
      b64 = Buffer.from(str, 'utf8').toString('base64');
    } else {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      b64 = btoa(bin);
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(b64url) {
    if (typeof b64url !== 'string' || !/^[A-Za-z0-9\-_]+$/.test(b64url)) {
      return null;
    }
    let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(b64, 'base64').toString('utf8');
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function encodeThemeToHash(theme) {
    const t = createTheme(theme);
    const payload = {
      n: t.name,
      s: t.skin,
      p: t.pieces,
      u: t.ui
    };
    return `#theme=${toBase64Url(JSON.stringify(payload))}`;
  }

  function decodeThemeFromHash(hash) {
    if (typeof hash !== 'string') return null;
    const match = hash.match(/theme=([A-Za-z0-9\-_]+)/);
    if (!match) return null;
    try {
      const jsonStr = fromBase64Url(match[1]);
      if (!jsonStr || jsonStr.length > 4096) return null;
      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed !== 'object') return null;
      if (!parsed.p && !parsed.u && !parsed.s) return null;
      return createTheme({
        id: 'shared',
        name: typeof parsed.n === 'string' ? parsed.n : 'Shared Theme',
        skin: parsed.s,
        pieces: parsed.p,
        ui: parsed.u
      });
    } catch (_) {
      return null;
    }
  }

  return {
    PIECE_KEYS,
    SKINS,
    SKIN_IDS,
    PRESETS,
    normalizeHex,
    hexToRgb,
    rgbToHex,
    shadeHex,
    hexToRgba,
    isLightColor,
    derivePiecePalette,
    getDefaultTheme,
    getPresetById,
    createTheme,
    resolveRenderTheme,
    applyThemeToDocument,
    encodeThemeToHash,
    decodeThemeFromHash
  };
});
