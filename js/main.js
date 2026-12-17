(function () {
  'use strict';

  const C = window.TetrisConstants;
  const T = window.TetrisThemes;
  const TetrisEngine = window.TetrisEngine;
  const TetrisAudio = window.TetrisAudio;
  const TetrisRenderer = window.TetrisRenderer;
  const TetrisMultiplayer = window.TetrisMultiplayer;

  const STORAGE_KEY = 'neon_guideline_tetris_v1';
  const RESUME_STATE_KEY = 'neon_guideline_tetris_resume_v1';
  const THEME_STORAGE_KEY = 'neon_guideline_tetris_theme_v1';
  const CUSTOM_PRESETS_KEY = 'neon_guideline_tetris_custom_presets_v1';
  const NICKNAME_KEY = 'neon_guideline_tetris_nick_v1';

  const UI_COLOR_FIELDS = [
    { key: 'pageBg', label: 'Page' },
    { key: 'boardBg', label: 'Board' },
    { key: 'gridColor', label: 'Grid' },
    { key: 'panelBg', label: 'Panel' },
    { key: 'accent', label: 'Accent' },
    { key: 'textMain', label: 'Text' }
  ];

  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {
      bestMarathon: 0,
      bestUltra: 0,
      bestSprintMs: null,
      sfx: true,
      music: false,
      ghost: true,
      fx: true
    };
  }

  function saveStorage(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  function loadNickname() {
    try {
      const n = localStorage.getItem(NICKNAME_KEY);
      if (n && n.trim()) return n.trim().slice(0, 18);
    } catch (_) {}
    return '';
  }

  function saveNickname(name) {
    try {
      localStorage.setItem(NICKNAME_KEY, String(name || '').trim().slice(0, 18));
    } catch (_) {}
  }

  function loadSavedTheme() {
    try {
      const raw = localStorage.getItem(THEME_STORAGE_KEY);
      if (raw) return T.createTheme(JSON.parse(raw));
    } catch (_) {}
    return T.getDefaultTheme();
  }

  function saveActiveTheme(theme) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
    } catch (_) {}
  }

  function loadCustomPresets() {
    try {
      const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        return parsed.map((item) => T.createTheme(item));
      }
    } catch (_) {}
    return [];
  }

  function saveCustomPresets(presets) {
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
    } catch (_) {}
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (_) {}
    document.body.removeChild(ta);
  }

  function formatTime(ms) {
    const totalSec = Math.max(0, ms) / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const centis = Math.floor((ms % 1000) / 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const store = loadStorage();

    // Core DOM Elements
    const arcadeStage = document.getElementById('arcade-stage');
    const boardCanvas = document.getElementById('board-canvas');
    const holdCanvas = document.getElementById('hold-canvas');
    const nextCanvas = document.getElementById('next-canvas');
    const oppCanvas = document.getElementById('opponent-canvas');

    const scoreEl = document.getElementById('stat-score');
    const bestEl = document.getElementById('stat-best');
    const bestLabelEl = document.getElementById('stat-best-label');
    const linesEl = document.getElementById('stat-lines');
    const levelEl = document.getElementById('stat-level');
    const timeEl = document.getElementById('stat-time');
    const ppsEl = document.getElementById('stat-pps');
    const b2bBadge = document.getElementById('badge-b2b');
    const comboBadge = document.getElementById('badge-combo');

    const overlayEl = document.getElementById('board-overlay');
    const overlayTitleEl = document.getElementById('overlay-title');
    const overlaySubEl = document.getElementById('overlay-subtitle');
    const overlayBtnEl = document.getElementById('overlay-action-btn');

    const modeBtns = document.querySelectorAll('[data-mode]');
    const levelSelect = document.getElementById('start-level-select');
    const btnTheme = document.getElementById('btn-theme');
    const btnPause = document.getElementById('btn-pause');
    const btnRestart = document.getElementById('btn-restart');
    const btnSfx = document.getElementById('btn-sfx');
    const btnMusic = document.getElementById('btn-music');
    const btnGhost = document.getElementById('btn-ghost');

    // Theme Drawer DOM Elements
    const themeDrawer = document.getElementById('theme-drawer');
    const btnThemeClose = document.getElementById('btn-theme-close');
    const presetsGrid = document.getElementById('theme-presets-grid');
    const skinsGrid = document.getElementById('theme-skins-grid');
    const pieceColorsGrid = document.getElementById('piece-colors-grid');
    const uiColorsGrid = document.getElementById('ui-colors-grid');
    const presetNameInput = document.getElementById('preset-name-input');
    const btnSavePreset = document.getElementById('btn-save-preset');
    const customPresetsList = document.getElementById('custom-presets-list');
    const btnShareTheme = document.getElementById('btn-share-theme');
    const btnResetTheme = document.getElementById('btn-reset-theme');

    // 1v1 Private Room DOM Elements
    const oppPanel = document.getElementById('opponent-panel');
    const oppNameEl = document.getElementById('opp-name');
    const connBadgeEl = document.getElementById('conn-badge');
    const matchScoreTextEl = document.getElementById('match-score-text');
    const matchRulesetTagEl = document.getElementById('match-ruleset-tag');
    const oppScoreEl = document.getElementById('opp-score');
    const oppSentEl = document.getElementById('opp-sent');
    const oppPpsEl = document.getElementById('opp-pps');
    const oppEmoteBubbleEl = document.getElementById('opp-emote-bubble');
    const btnOpenLobby = document.getElementById('btn-open-lobby');
    const btnLeaveRoomHud = document.getElementById('btn-leave-room-hud');

    const roomModal = document.getElementById('room-modal');
    const btnRoomModalClose = document.getElementById('btn-room-modal-close');
    const roomEntryView = document.getElementById('room-entry-view');
    const roomLobbyView = document.getElementById('room-lobby-view');
    const roomNicknameInput = document.getElementById('room-nickname-input');
    const btnCreateRoom = document.getElementById('btn-create-room');
    const roomCodeInput = document.getElementById('room-code-input');
    const btnJoinRoom = document.getElementById('btn-join-room');
    const roomErrorEl = document.getElementById('room-error');

    const lobbyRoomCodeEl = document.getElementById('lobby-room-code');
    const lobbyConnStatusEl = document.getElementById('lobby-conn-status');
    const btnCopyInvite = document.getElementById('btn-copy-invite');
    const lobbyHostNameEl = document.getElementById('lobby-host-name');
    const lobbyHostReadyEl = document.getElementById('lobby-host-ready');
    const lobbyGuestNameEl = document.getElementById('lobby-guest-name');
    const lobbyGuestReadyEl = document.getElementById('lobby-guest-ready');
    const roomRulesetSelect = document.getElementById('room-ruleset-select');
    const roomBestOfSelect = document.getElementById('room-bestof-select');
    const roomLevelSelect = document.getElementById('room-level-select');
    const lobbyEmoteFeedEl = document.getElementById('lobby-emote-feed');
    const btnRoomReady = document.getElementById('btn-room-ready');
    const btnRoomLeave = document.getElementById('btn-room-leave');
    const emoteBtns = document.querySelectorAll('.emote-btn');

    const audio = new TetrisAudio();
    audio.sfxEnabled = store.sfx !== false;
    audio.musicEnabled = Boolean(store.music);

    const renderer = new TetrisRenderer(boardCanvas, holdCanvas, nextCanvas);
    renderer.showGhost = store.ghost !== false;
    renderer.enableFX = store.fx !== false;

    function fitCanvases() {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const isVersus = typeof versus !== 'undefined' && versus.inRoom;
      let cell = 30;
      if (vw < 540) {
        cell = Math.max(20, Math.min(26, Math.floor((vw - 155) / 10)));
      } else if (isVersus && vw < 1120) {
        cell = Math.max(22, Math.min(27, Math.floor((vw - 500) / 10)));
      } else if (vh < 760) {
        cell = Math.max(22, Math.min(30, Math.floor((vh - 150) / 20)));
      } else {
        cell = 30;
      }
      renderer.resize(cell);
    }
    fitCanvases();
    window.addEventListener('resize', fitCanvases);

    const engine = new TetrisEngine({
      mode: 'marathon',
      startLevel: 1,
      onEvent: (ev) => handleEngineEvent(ev)
    });

    // =========================================================================
    // Theme Studio State & Controls
    // =========================================================================
    let customPresets = loadCustomPresets();
    const sharedFromHash = T.decodeThemeFromHash(window.location.hash);
    let activeTheme = sharedFromHash || loadSavedTheme();
    let isThemeDrawerOpen = false;
    let pausedByThemeDrawer = false;
    let overlayHiddenByThemeDrawer = false;

    const pieceColorInputs = {};
    const uiColorInputs = {};
    const presetCardEls = {};
    const skinBtnEls = {};

    function applyActiveTheme(theme, persist) {
      activeTheme = T.createTheme(theme);
      T.applyThemeToDocument(activeTheme);
      renderer.setTheme(activeTheme);
      if (persist !== false) {
        saveActiveTheme(activeTheme);
      }
      syncThemeDrawerUI();
    }

    function buildThemeDrawerControls() {
      presetsGrid.innerHTML = '';
      T.PRESETS.forEach((preset) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-card';
        btn.dataset.presetId = preset.id;

        const nameEl = document.createElement('div');
        nameEl.className = 'preset-name';
        nameEl.textContent = preset.name;

        const swatches = document.createElement('div');
        swatches.className = 'preset-swatches';
        [preset.ui.boardBg, preset.pieces.I, preset.pieces.T, preset.pieces.L, preset.ui.accent].forEach((hex) => {
          const dot = document.createElement('span');
          dot.className = 'preset-dot';
          dot.style.background = hex;
          swatches.appendChild(dot);
        });

        btn.appendChild(nameEl);
        btn.appendChild(swatches);
        btn.addEventListener('click', () => applyActiveTheme(preset, true));
        presetsGrid.appendChild(btn);
        presetCardEls[preset.id] = btn;
      });

      skinsGrid.innerHTML = '';
      T.SKINS.forEach((skin) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'skin-btn';
        btn.textContent = skin.name;
        btn.title = skin.label;
        btn.addEventListener('click', () => {
          applyActiveTheme({ ...activeTheme, id: 'custom', skin: skin.id }, true);
        });
        skinsGrid.appendChild(btn);
        skinBtnEls[skin.id] = btn;
      });

      pieceColorsGrid.innerHTML = '';
      T.PIECE_KEYS.forEach((pieceKey) => {
        const label = document.createElement('label');
        label.className = 'color-item';
        const span = document.createElement('span');
        span.textContent = pieceKey;
        const input = document.createElement('input');
        input.type = 'color';
        input.setAttribute('aria-label', `${pieceKey} piece color`);
        input.addEventListener('input', () => {
          const nextPieces = { ...activeTheme.pieces, [pieceKey]: input.value };
          applyActiveTheme({ ...activeTheme, id: 'custom', pieces: nextPieces }, true);
        });
        label.appendChild(span);
        label.appendChild(input);
        pieceColorsGrid.appendChild(label);
        pieceColorInputs[pieceKey] = input;
      });

      uiColorsGrid.innerHTML = '';
      UI_COLOR_FIELDS.forEach((field) => {
        const label = document.createElement('label');
        label.className = 'color-item';
        const span = document.createElement('span');
        span.textContent = field.label;
        const input = document.createElement('input');
        input.type = 'color';
        input.setAttribute('aria-label', `${field.label} color`);
        input.addEventListener('input', () => {
          const nextUi = { ...activeTheme.ui, [field.key]: input.value };
          applyActiveTheme({ ...activeTheme, id: 'custom', ui: nextUi }, true);
        });
        label.appendChild(span);
        label.appendChild(input);
        uiColorsGrid.appendChild(label);
        uiColorInputs[field.key] = input;
      });
    }

    function renderCustomPresetsList() {
      customPresetsList.innerHTML = '';
      if (!customPresets.length) {
        const empty = document.createElement('div');
        empty.className = 'custom-preset-empty';
        empty.textContent = 'No saved custom presets yet.';
        customPresetsList.appendChild(empty);
        return;
      }

      customPresets.forEach((preset) => {
        const row = document.createElement('div');
        row.className = 'custom-preset-chip';
        if (activeTheme.id === preset.id) row.classList.add('active');

        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = 'custom-preset-load';

        const dot = document.createElement('span');
        dot.className = 'preset-dot';
        dot.style.background = preset.ui.accent;
        dot.style.flexShrink = '0';

        const text = document.createElement('span');
        text.textContent = preset.name;

        loadBtn.appendChild(dot);
        loadBtn.appendChild(text);
        loadBtn.addEventListener('click', () => applyActiveTheme(preset, true));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'custom-preset-del';
        delBtn.textContent = '×';
        delBtn.title = `Delete ${preset.name}`;
        delBtn.addEventListener('click', () => {
          customPresets = customPresets.filter((p) => p.id !== preset.id);
          saveCustomPresets(customPresets);
          renderCustomPresetsList();
        });

        row.appendChild(loadBtn);
        row.appendChild(delBtn);
        customPresetsList.appendChild(row);
      });
    }

    function syncThemeDrawerUI() {
      Object.keys(presetCardEls).forEach((id) => {
        presetCardEls[id].classList.toggle('active', activeTheme.id === id);
      });
      Object.keys(skinBtnEls).forEach((id) => {
        skinBtnEls[id].classList.toggle('active', activeTheme.skin === id);
      });
      T.PIECE_KEYS.forEach((k) => {
        if (pieceColorInputs[k]) pieceColorInputs[k].value = activeTheme.pieces[k];
      });
      UI_COLOR_FIELDS.forEach((f) => {
        if (uiColorInputs[f.key]) uiColorInputs[f.key].value = activeTheme.ui[f.key];
      });
      renderCustomPresetsList();
    }

    function openThemeDrawer() {
      if (isThemeDrawerOpen) return;
      isThemeDrawerOpen = true;
      resetInputState();
      themeDrawer.classList.remove('hidden');
      document.body.classList.add('drawer-open');
      btnTheme.classList.add('active');
      renderer.previewWhilePaused = true;

      if (engine.mode !== 'versus') {
        if (engine.state === 'playing') {
          pausedByThemeDrawer = true;
          engine.state = 'paused';
          audio.stopMusic();
        } else if (engine.state === 'paused' && !overlayEl.classList.contains('hidden')) {
          overlayHiddenByThemeDrawer = true;
          hideOverlay();
        }
      }
      syncThemeDrawerUI();
    }

    function closeThemeDrawer() {
      if (!isThemeDrawerOpen) return;
      isThemeDrawerOpen = false;
      themeDrawer.classList.add('hidden');
      document.body.classList.remove('drawer-open');
      btnTheme.classList.remove('active');
      renderer.previewWhilePaused = false;

      if (pausedByThemeDrawer) {
        pausedByThemeDrawer = false;
        if (engine.state === 'paused') {
          engine.state = 'playing';
          if (audio.musicEnabled) audio.startMusic();
        }
      } else if (overlayHiddenByThemeDrawer) {
        overlayHiddenByThemeDrawer = false;
        if (engine.state === 'paused') {
          showOverlay('PAUSED', 'Press P or Esc to resume', 'Resume Game');
        }
      }
    }

    buildThemeDrawerControls();
    applyActiveTheme(activeTheme, true);

    btnTheme.addEventListener('click', () => {
      if (isThemeDrawerOpen) closeThemeDrawer();
      else openThemeDrawer();
    });
    btnThemeClose.addEventListener('click', closeThemeDrawer);

    function handleSaveCustomPreset() {
      const rawName = presetNameInput.value.trim();
      const name = rawName || `Custom #${customPresets.length + 1}`;
      const saved = T.createTheme({ ...activeTheme, id: `user-${Date.now()}`, name });
      customPresets.unshift(saved);
      if (customPresets.length > 20) customPresets = customPresets.slice(0, 20);
      saveCustomPresets(customPresets);
      presetNameInput.value = '';
      applyActiveTheme(saved, true);
    }

    btnSavePreset.addEventListener('click', handleSaveCustomPreset);
    presetNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSaveCustomPreset();
      }
    });

    let shareFeedbackTimer = null;
    btnShareTheme.addEventListener('click', () => {
      const hash = T.encodeThemeToHash(activeTheme);
      const baseUrl = window.location.href.split('#')[0];
      copyTextToClipboard(`${baseUrl}${hash}`).then(() => {
        btnShareTheme.textContent = 'Link Copied!';
        if (shareFeedbackTimer) clearTimeout(shareFeedbackTimer);
        shareFeedbackTimer = setTimeout(() => {
          btnShareTheme.textContent = 'Copy Share Link';
        }, 1800);
      });
    });

    btnResetTheme.addEventListener('click', () => applyActiveTheme(T.getDefaultTheme(), true));

    window.addEventListener('hashchange', () => {
      const decoded = T.decodeThemeFromHash(window.location.hash);
      if (decoded) {
        applyActiveTheme(decoded, true);
        renderer.addCallout('SHARED THEME!', activeTheme.ui.accent, renderer.boardHeight * 0.28, 1.05);
      }
    });

    // =========================================================================
    // 1v1 Private Room Multiplayer Controller
    // =========================================================================
    const versus = {
      inRoom: false,
      phase: 'idle', // 'idle' | 'lobby' | 'countdown' | 'playing' | 'roundEnd' | 'matchEnd'
      settings: { ruleset: 'guideline', bestOf: 3, startLevel: 1 },
      myReady: false,
      peerReady: false,
      myWins: 0,
      oppWins: 0,
      round: 0,
      roundResolved: false,
      oppName: 'Waiting...',
      oppState: null,
      countdownTimer: null,
      nextRoundTimer: null,
      emoteTimer: null,
      lobbyEmoteTimer: null
    };

    roomNicknameInput.value = loadNickname() || '';

    function setRoomError(msg) {
      if (!msg) {
        roomErrorEl.classList.add('hidden');
        roomErrorEl.textContent = '';
      } else {
        roomErrorEl.textContent = msg;
        roomErrorEl.classList.remove('hidden');
      }
    }

    function openRoomModal() {
      setRoomError('');
      roomModal.classList.remove('hidden');
      if (versus.inRoom) {
        roomEntryView.classList.add('hidden');
        roomLobbyView.classList.remove('hidden');
        syncLobbyUI();
      } else {
        roomLobbyView.classList.add('hidden');
        roomEntryView.classList.remove('hidden');
        if (engine.state === 'playing' && engine.mode !== 'versus') {
          engine.pause();
        }
      }
    }

    function closeRoomModal() {
      roomModal.classList.add('hidden');
      if (!versus.inRoom) {
        syncModeButtons(engine.mode);
      }
    }

    function syncModeButtons(activeMode) {
      modeBtns.forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-mode') === activeMode);
      });
    }

    function clearVersusTimers() {
      if (versus.countdownTimer) { clearInterval(versus.countdownTimer); versus.countdownTimer = null; }
      if (versus.nextRoundTimer) { clearTimeout(versus.nextRoundTimer); versus.nextRoundTimer = null; }
    }

    function showOpponentEmote(text, senderName) {
      const clean = String(text || '').slice(0, 16);
      if (!clean) return;
      audio.playTone(620, 840, 0.09, 'triangle', 0.08);

      oppEmoteBubbleEl.textContent = clean;
      oppEmoteBubbleEl.classList.remove('hidden');
      if (versus.emoteTimer) clearTimeout(versus.emoteTimer);
      versus.emoteTimer = setTimeout(() => oppEmoteBubbleEl.classList.add('hidden'), 2400);

      lobbyEmoteFeedEl.textContent = `${senderName || versus.oppName}: ${clean}`;
      lobbyEmoteFeedEl.classList.remove('hidden');
      if (versus.lobbyEmoteTimer) clearTimeout(versus.lobbyEmoteTimer);
      versus.lobbyEmoteTimer = setTimeout(() => lobbyEmoteFeedEl.classList.add('hidden'), 2800);
    }

    function updateConnectionBadges(info) {
      const { transport, status, pingMs } = info;
      let text = 'Waiting...';
      let cls = 'conn-badge';
      if (transport === 'p2p' && status === 'connected') {
        text = pingMs ? `P2P • ${pingMs}ms` : 'P2P Live';
        cls = 'conn-badge p2p';
      } else if (transport === 'relay' && status === 'connected') {
        text = 'Relay Mode';
        cls = 'conn-badge relay';
      } else if (status === 'connecting') {
        text = 'Connecting...';
      } else if (status === 'disconnected') {
        text = 'Disconnected';
      }
      connBadgeEl.className = cls;
      connBadgeEl.textContent = text;
      lobbyConnStatusEl.className = cls;
      lobbyConnStatusEl.textContent = text;
    }

    function syncLobbyUI() {
      if (!mp.room) return;
      const r = mp.room;
      lobbyRoomCodeEl.textContent = r.code || '------';

      const hostName = r.host ? r.host.nickname : 'Host';
      const hasGuest = Boolean(r.guest && !r.guestLeft);
      const guestName = hasGuest ? r.guest.nickname : 'Waiting for friend...';

      lobbyHostNameEl.textContent = mp.role === 'host' ? `${hostName} (You)` : hostName;
      lobbyGuestNameEl.textContent = hasGuest
        ? (mp.role === 'guest' ? `${guestName} (You)` : guestName)
        : 'Waiting for friend...';
      lobbyGuestNameEl.classList.toggle('muted', !hasGuest);

      const hostReady = mp.role === 'host' ? versus.myReady : versus.peerReady;
      const guestReady = mp.role === 'guest' ? versus.myReady : versus.peerReady;

      lobbyHostReadyEl.textContent = hostReady ? 'Ready' : 'Not Ready';
      lobbyHostReadyEl.classList.toggle('ready', hostReady);

      lobbyGuestReadyEl.textContent = !hasGuest ? 'Empty' : guestReady ? 'Ready' : 'Not Ready';
      lobbyGuestReadyEl.classList.toggle('ready', hasGuest && guestReady);

      versus.oppName = mp.role === 'host' ? (hasGuest ? r.guest.nickname : 'Waiting...') : hostName;
      oppNameEl.textContent = versus.oppName;

      // Sync Host Settings controls
      const isHost = mp.role === 'host';
      roomRulesetSelect.value = versus.settings.ruleset;
      roomBestOfSelect.value = String(versus.settings.bestOf);
      roomLevelSelect.value = String(versus.settings.startLevel);
      roomRulesetSelect.disabled = !isHost;
      roomBestOfSelect.disabled = !isHost;
      roomLevelSelect.disabled = !isHost;

      const rulesetMeta = C.VERSUS_RULESETS[versus.settings.ruleset] || C.VERSUS_RULESETS.guideline;
      matchRulesetTagEl.textContent = rulesetMeta.id === 'guideline' ? 'Guideline' : rulesetMeta.id === 'classic' ? 'Classic' : 'Race';
      matchScoreTextEl.textContent = `${versus.myWins} — ${versus.oppWins}`;

      if (!hasGuest) {
        btnRoomReady.disabled = true;
        btnRoomReady.textContent = 'Waiting for Opponent';
      } else {
        btnRoomReady.disabled = false;
        btnRoomReady.textContent = versus.myReady ? 'Cancel Ready' : 'Ready Up!';
      }
    }

    function maybeHostStartMatch() {
      if (!versus.inRoom || mp.role !== 'host') return;
      if (versus.phase !== 'lobby') return;
      if (!versus.myReady || !versus.peerReady) return;
      const seed = (Math.floor(Math.random() * 0x7fffffff) || 1);
      const payload = {
        seed,
        round: 1,
        resetMatch: true,
        settings: { ...versus.settings }
      };
      mp.sendEvent('countdown', payload);
      startRoundCountdown(payload);
    }

    function startRoundCountdown(payload) {
      clearVersusTimers();
      if (payload.settings) {
        versus.settings = { ...payload.settings };
      }
      if (payload.resetMatch) {
        versus.myWins = 0;
        versus.oppWins = 0;
      }
      versus.round = payload.round || (versus.round + 1);
      versus.roundResolved = false;
      versus.phase = 'countdown';
      versus.myReady = false;
      versus.peerReady = false;
      versus.oppState = { grid: '', score: 0, lines: 0, level: versus.settings.startLevel, pendingGarbage: 0, linesSent: 0, pps: 0, state: 'playing' };

      roomModal.classList.add('hidden');
      oppPanel.classList.remove('hidden');
      arcadeStage.classList.add('versus-active');
      syncModeButtons('versus');
      syncLobbyUI();

      engine.reset({
        mode: 'versus',
        seed: payload.seed,
        versusRuleset: versus.settings.ruleset,
        startLevel: versus.settings.startLevel
      });
      engine.state = 'paused';
      resetInputState();
      audio.setTempoForLevel(engine.level);

      let count = 3;
      const rulesetName = (C.VERSUS_RULESETS[versus.settings.ruleset] || C.VERSUS_RULESETS.guideline).name;
      showOverlay(`ROUND ${versus.round} — ${count}`, `${rulesetName} • First to ${Math.ceil(versus.settings.bestOf / 2)}`, 'Get Ready');
      overlayBtnEl.classList.add('hidden');
      audio.move();

      versus.countdownTimer = setInterval(() => {
        count--;
        if (count > 0) {
          showOverlay(`ROUND ${versus.round} — ${count}`, `${rulesetName} • First to ${Math.ceil(versus.settings.bestOf / 2)}`, 'Get Ready');
          audio.move();
        } else {
          clearInterval(versus.countdownTimer);
          versus.countdownTimer = null;
          versus.phase = 'playing';
          engine.state = 'playing';
          overlayBtnEl.classList.remove('hidden');
          hideOverlay();
          audio.levelUp();
          if (audio.musicEnabled) audio.startMusic();
          renderer.addCallout('GO!', activeTheme.ui.accent, renderer.boardHeight * 0.36, 1.35);
          broadcastBoardNow();
        }
      }, 850);
    }

    function finishVersusRound(iWon) {
      clearVersusTimers();
      audio.stopMusic();
      resetInputState();
      overlayBtnEl.classList.remove('hidden');

      const winsNeeded = Math.ceil(versus.settings.bestOf / 2);
      matchScoreTextEl.textContent = `${versus.myWins} — ${versus.oppWins}`;

      if (versus.myWins >= winsNeeded || versus.oppWins >= winsNeeded) {
        versus.phase = 'matchEnd';
        const title = iWon ? 'MATCH VICTORY!' : 'MATCH DEFEAT';
        showOverlay(
          title,
          `Final ${versus.myWins} – ${versus.oppWins} • Lines Sent: ${engine.linesSent}`,
          'Back to Lobby / Rematch'
        );
      } else {
        versus.phase = 'roundEnd';
        const title = iWon ? `ROUND ${versus.round} WON!` : `ROUND ${versus.round} LOST`;
        showOverlay(
          title,
          `Score ${versus.myWins} – ${versus.oppWins} • Next round starting...`,
          'Lobby'
        );
        if (mp.role === 'host') {
          versus.nextRoundTimer = setTimeout(() => {
            if (!versus.inRoom || versus.phase !== 'roundEnd') return;
            const seed = (Math.floor(Math.random() * 0x7fffffff) || 1);
            const nextPayload = {
              seed,
              round: versus.round + 1,
              resetMatch: false,
              settings: { ...versus.settings }
            };
            mp.sendEvent('countdown', nextPayload);
            startRoundCountdown(nextPayload);
          }, 3000);
        }
      }
    }

    function broadcastBoardNow() {
      if (!versus.inRoom || engine.mode !== 'versus') return;
      const sec = engine.elapsedMs / 1000;
      const pps = sec > 0.5 ? Number((engine.piecesPlaced / sec).toFixed(2)) : 0;
      mp.sendBoard({
        grid: engine.serializeVisibleBoard(),
        score: engine.score,
        lines: engine.lines,
        level: engine.level,
        pendingGarbage: engine.getPendingGarbageCount(),
        linesSent: engine.linesSent,
        pps,
        state: engine.state
      });
    }

    function exitPrivateRoom(returnToMarathon) {
      clearVersusTimers();
      mp.leaveRoom();
      versus.inRoom = false;
      versus.phase = 'idle';
      versus.myReady = false;
      versus.peerReady = false;
      versus.oppState = null;

      oppPanel.classList.add('hidden');
      arcadeStage.classList.remove('versus-active');
      fitCanvases();
      roomModal.classList.add('hidden');
      overlayBtnEl.classList.remove('hidden');

      // Remove ?room= query param cleanly from URL bar
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('room')) {
          url.searchParams.delete('room');
          window.history.replaceState({}, '', url.toString());
        }
      } catch (_) {}

      if (returnToMarathon) {
        syncModeButtons('marathon');
        startNewGame('marathon');
      }
    }

    const mp = new TetrisMultiplayer({
      onRoomUpdate: (room) => {
        if (room && room.settings && mp.role === 'guest') {
          versus.settings = { ...room.settings };
        }
        syncLobbyUI();
      },
      onConnectionChange: (info) => {
        updateConnectionBadges(info);
      },
      onOpponentBoard: (state) => {
        versus.oppState = state;
        oppScoreEl.textContent = (state.score || 0).toLocaleString();
        oppSentEl.textContent = String(state.linesSent || 0);
        oppPpsEl.textContent = Number(state.pps || 0).toFixed(2);
      },
      onEvent: (ev) => {
        switch (ev.type) {
          case 'settings':
            if (ev.data && mp.role === 'guest') {
              versus.settings = { ...ev.data };
              versus.myReady = false;
              versus.peerReady = false;
              syncLobbyUI();
            }
            break;
          case 'ready':
            versus.peerReady = Boolean(ev.data && ev.data.ready);
            syncLobbyUI();
            maybeHostStartMatch();
            break;
          case 'countdown':
            if (ev.data) {
              startRoundCountdown(ev.data);
            }
            break;
          case 'attack':
            if (versus.phase === 'playing' && ev.data && ev.data.lines > 0) {
              engine.addIncomingGarbage(ev.data.lines, ev.data.holeCol);
            }
            break;
          case 'ko':
            if (versus.phase === 'playing' && !versus.roundResolved) {
              versus.roundResolved = true;
              versus.myWins++;
              engine.state = 'victory';
              if (versus.oppState) versus.oppState.state = 'gameover';
              audio.victory();
              finishVersusRound(true);
            }
            break;
          case 'emote':
            if (ev.data && ev.data.text) {
              showOpponentEmote(ev.data.text, versus.oppName);
            }
            break;
          case 'peerLeft':
            if (versus.inRoom) {
              clearVersusTimers();
              versus.peerReady = false;
              versus.myReady = false;
              if (versus.phase === 'playing' || versus.phase === 'countdown') {
                engine.state = 'paused';
                versus.phase = 'lobby';
                showOverlay('OPPONENT LEFT', 'Your friend disconnected from the room', 'Open Lobby');
                overlayBtnEl.classList.remove('hidden');
              }
              syncLobbyUI();
            }
            break;
        }
      },
      onError: (msg) => {
        if (!roomModal.classList.contains('hidden')) {
          setRoomError(msg);
        }
      }
    });

    btnRoomModalClose.addEventListener('click', closeRoomModal);
    btnOpenLobby.addEventListener('click', () => {
      versus.phase = versus.phase === 'playing' ? versus.phase : 'lobby';
      openRoomModal();
    });
    btnLeaveRoomHud.addEventListener('click', () => exitPrivateRoom(true));
    btnRoomLeave.addEventListener('click', () => exitPrivateRoom(true));

    btnCreateRoom.addEventListener('click', async () => {
      audio.ensureContext();
      setRoomError('');
      const nick = roomNicknameInput.value.trim() || 'Host';
      saveNickname(nick);
      btnCreateRoom.disabled = true;
      btnCreateRoom.textContent = 'Creating Room...';
      try {
        versus.settings = {
          ruleset: roomRulesetSelect.value,
          bestOf: parseInt(roomBestOfSelect.value, 10) || 3,
          startLevel: parseInt(roomLevelSelect.value, 10) || 1
        };
        await mp.createRoom(nick, versus.settings);
        versus.inRoom = true;
        versus.phase = 'lobby';
        versus.myReady = false;
        versus.peerReady = false;
        versus.myWins = 0;
        versus.oppWins = 0;
        roomEntryView.classList.add('hidden');
        roomLobbyView.classList.remove('hidden');
        oppPanel.classList.remove('hidden');
        arcadeStage.classList.add('versus-active');
        fitCanvases();
        syncModeButtons('versus');
        syncLobbyUI();
      } catch (err) {
        setRoomError(err.message || 'Failed to create room');
      } finally {
        btnCreateRoom.disabled = false;
        btnCreateRoom.textContent = 'Create Private Room';
      }
    });

    async function handleJoinRoomClick() {
      audio.ensureContext();
      setRoomError('');
      const code = roomCodeInput.value.trim().toUpperCase();
      if (!/^[A-Z2-9]{6}$/.test(code)) {
        setRoomError('Enter a valid 6-character room code (e.g. K7M9XP).');
        return;
      }
      const nick = roomNicknameInput.value.trim() || 'Challenger';
      saveNickname(nick);
      btnJoinRoom.disabled = true;
      btnJoinRoom.textContent = 'Joining...';
      try {
        const data = await mp.joinRoom(code, nick);
        versus.inRoom = true;
        versus.phase = 'lobby';
        versus.myReady = false;
        versus.peerReady = false;
        versus.myWins = 0;
        versus.oppWins = 0;
        if (data.room && data.room.settings) {
          versus.settings = { ...data.room.settings };
        }
        roomEntryView.classList.add('hidden');
        roomLobbyView.classList.remove('hidden');
        oppPanel.classList.remove('hidden');
        arcadeStage.classList.add('versus-active');
        fitCanvases();
        syncModeButtons('versus');
        syncLobbyUI();
      } catch (err) {
        setRoomError(err.message || 'Could not join room');
      } finally {
        btnJoinRoom.disabled = false;
        btnJoinRoom.textContent = 'Join Room';
      }
    }

    btnJoinRoom.addEventListener('click', handleJoinRoomClick);
    roomCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleJoinRoomClick();
      }
    });

    let inviteFeedbackTimer = null;
    btnCopyInvite.addEventListener('click', () => {
      if (!mp.code) return;
      const base = `${window.location.origin}${window.location.pathname}`;
      const inviteUrl = `${base}?room=${mp.code}`;
      copyTextToClipboard(inviteUrl).then(() => {
        btnCopyInvite.textContent = 'Copied Link!';
        if (inviteFeedbackTimer) clearTimeout(inviteFeedbackTimer);
        inviteFeedbackTimer = setTimeout(() => {
          btnCopyInvite.textContent = 'Copy Invite Link';
        }, 1800);
      });
    });

    function onHostSettingChanged() {
      if (!versus.inRoom || mp.role !== 'host') return;
      versus.settings = {
        ruleset: roomRulesetSelect.value,
        bestOf: parseInt(roomBestOfSelect.value, 10) || 3,
        startLevel: parseInt(roomLevelSelect.value, 10) || 1
      };
      versus.myReady = false;
      versus.peerReady = false;
      mp.updateSettings(versus.settings);
      syncLobbyUI();
    }

    roomRulesetSelect.addEventListener('change', onHostSettingChanged);
    roomBestOfSelect.addEventListener('change', onHostSettingChanged);
    roomLevelSelect.addEventListener('change', onHostSettingChanged);

    btnRoomReady.addEventListener('click', () => {
      audio.ensureContext();
      versus.myReady = !versus.myReady;
      mp.sendEvent('ready', { ready: versus.myReady });
      syncLobbyUI();
      maybeHostStartMatch();
    });

    emoteBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!versus.inRoom) return;
        audio.ensureContext();
        const text = btn.getAttribute('data-emote');
        mp.sendEvent('emote', { text });
        lobbyEmoteFeedEl.textContent = `You: ${text}`;
        lobbyEmoteFeedEl.classList.remove('hidden');
        if (versus.lobbyEmoteTimer) clearTimeout(versus.lobbyEmoteTimer);
        versus.lobbyEmoteTimer = setTimeout(() => lobbyEmoteFeedEl.classList.add('hidden'), 2000);
        if (versus.phase === 'playing') {
          renderer.addCallout(text, activeTheme.ui.accent, renderer.boardHeight * 0.24, 1.0);
        }
      });
    });

    window.addEventListener('beforeunload', () => {
      if (versus.inRoom) mp.leaveRoom();
    });

    // =========================================================================
    // Seamless Auto-Update (Deferred while in active Versus round)
    // =========================================================================
    function restoreSeamlessState() {
      try {
        const raw = localStorage.getItem(RESUME_STATE_KEY);
        if (!raw) return;
        localStorage.removeItem(RESUME_STATE_KEY);
        const snap = JSON.parse(raw);
        if (!snap || !snap.engine || Date.now() - (snap.savedAt || 0) > 120000) return;
        if (snap.engine.mode === 'versus') return;
        if (engine.importState(snap.engine)) {
          syncModeButtons(engine.mode);
          levelSelect.value = String(engine.startLevel);
          audio.setTempoForLevel(engine.level);
          if (engine.state === 'paused') {
            const sub = snap.reason === 'auto-update'
              ? 'Game updated! Press P or click Resume to continue'
              : 'Press P or Esc to resume';
            showOverlay(snap.reason === 'auto-update' ? 'UPDATED!' : 'PAUSED', sub, 'Resume Game');
          } else if (engine.state === 'playing') {
            renderer.addCallout('UPDATED!', activeTheme.ui.accent, renderer.boardHeight * 0.28, 1.05);
          }
        }
      } catch (_) {}
    }

    let updateCheckInFlight = false;
    let lastUpdateCheckAt = 0;
    async function checkForUpdates() {
      if (updateCheckInFlight || window.location.protocol === 'file:') return;
      if (versus.inRoom && (versus.phase === 'playing' || versus.phase === 'countdown')) return;
      const now = Date.now();
      if (now - lastUpdateCheckAt < 5000) return;
      lastUpdateCheckAt = now;
      updateCheckInFlight = true;
      try {
        const res = await fetch(`./version.json?t=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.version && data.version !== C.APP_VERSION) {
          if (engine.state === 'playing') {
            engine.pause();
          }
          resetInputState();
          showOverlay('UPDATING...', 'Game paused. Refreshing to latest version...', 'Refreshing');
          try {
            localStorage.setItem(
              RESUME_STATE_KEY,
              JSON.stringify({
                savedAt: Date.now(),
                reason: 'auto-update',
                engine: engine.exportState()
              })
            );
          } catch (_) {}
          setTimeout(() => window.location.reload(), 250);
          return;
        }
      } catch (_) {
      } finally {
        updateCheckInFlight = false;
      }
    }

    // =========================================================================
    // Engine Events & Solo Controls
    // =========================================================================
    function handleEngineEvent(ev) {
      switch (ev.type) {
        case 'move':
          audio.move();
          break;
        case 'rotate':
          audio.rotate(ev.tspin);
          break;
        case 'softDrop':
          audio.softDrop();
          break;
        case 'hardDrop':
          audio.hardDrop();
          renderer.triggerHardDropFX(ev);
          break;
        case 'hold':
          audio.hold();
          break;
        case 'lock':
          audio.lock();
          break;
        case 'tspinNoLines':
          audio.tspinNoLines();
          renderer.addCallout(`${ev.label} +${ev.points}`, activeTheme.pieces.T, renderer.boardHeight * 0.42, 1.0);
          break;
        case 'lineClear':
          audio.lineClear(ev);
          renderer.triggerLineClearFX(ev);
          checkRecords();
          break;
        case 'attackSent':
          if (versus.inRoom && versus.phase === 'playing') {
            mp.sendEvent('attack', { lines: ev.lines, holeCol: ev.holeCol });
            renderer.addCallout(`SENT +${ev.lines}!`, '#ff8800', renderer.boardHeight * 0.32, 1.1);
          }
          break;
        case 'garbageCancelled':
          renderer.addCallout(`COUNTER -${ev.lines}!`, '#00e65b', renderer.boardHeight * 0.34, 1.0);
          break;
        case 'garbageReceived':
          audio.playTone(150, 90, 0.09, 'sawtooth', 0.11);
          break;
        case 'garbageRisen':
          audio.playTone(110, 65, 0.12, 'square', 0.12);
          break;
        case 'levelUp':
          audio.levelUp();
          audio.setTempoForLevel(ev.level);
          renderer.addCallout(`LEVEL ${ev.level}!`, activeTheme.pieces.O, renderer.boardHeight * 0.28, 1.15);
          break;
        case 'pause':
          if (ev.paused) {
            audio.stopMusic();
            showOverlay('PAUSED', 'Press P or Esc to resume', 'Resume Game');
          } else {
            if (audio.musicEnabled) audio.startMusic();
            hideOverlay();
          }
          break;
        case 'victory':
          audio.stopMusic();
          audio.victory();
          checkRecords(true);
          if (ev.mode === 'sprint') {
            showOverlay('40 LINES CLEARED!', `Final Time: ${formatTime(ev.elapsedMs)}`, 'Play Again');
          } else {
            showOverlay('TIME UP!', `Final Score: ${ev.score.toLocaleString()}`, 'Play Again');
          }
          break;
        case 'gameOver':
          audio.stopMusic();
          audio.gameOver();
          if (ev.mode === 'versus' && versus.inRoom) {
            if (!versus.roundResolved) {
              versus.roundResolved = true;
              versus.oppWins++;
              mp.sendEvent('ko', { round: versus.round });
              broadcastBoardNow();
              finishVersusRound(false);
            }
          } else {
            checkRecords(false);
            showOverlay('GAME OVER', `Score: ${ev.score.toLocaleString()} • Lines: ${ev.lines}`, 'Play Again');
          }
          break;
      }
    }

    function checkRecords(completed) {
      let changed = false;
      if (engine.mode === 'marathon' && engine.score > (store.bestMarathon || 0)) {
        store.bestMarathon = engine.score;
        changed = true;
      } else if (engine.mode === 'ultra' && engine.score > (store.bestUltra || 0)) {
        store.bestUltra = engine.score;
        changed = true;
      } else if (engine.mode === 'sprint' && completed && engine.lines >= 40) {
        if (!store.bestSprintMs || engine.elapsedMs < store.bestSprintMs) {
          store.bestSprintMs = engine.elapsedMs;
          changed = true;
        }
      }
      if (changed) saveStorage(store);
    }

    function showOverlay(title, subtitle, btnText) {
      overlayTitleEl.textContent = title;
      overlaySubEl.textContent = subtitle;
      overlayBtnEl.textContent = btnText;
      overlayEl.classList.remove('hidden');
    }

    function hideOverlay() {
      overlayEl.classList.add('hidden');
    }

    function startNewGame(modeOverride) {
      if (isThemeDrawerOpen) {
        pausedByThemeDrawer = false;
        overlayHiddenByThemeDrawer = false;
        closeThemeDrawer();
      }
      const mode = modeOverride || engine.mode;
      const startLevel = parseInt(levelSelect.value, 10) || 1;
      engine.reset({ mode, startLevel, rng: Math.random });
      audio.setTempoForLevel(engine.level);
      if (audio.musicEnabled) {
        audio.stopMusic();
        audio.startMusic();
      }
      hideOverlay();
      resetInputState();
      updateHUD();
    }

    function syncToggleButtons() {
      btnSfx.classList.toggle('active', audio.sfxEnabled);
      btnSfx.textContent = audio.sfxEnabled ? 'SFX: ON' : 'SFX: OFF';

      btnMusic.classList.toggle('active', audio.musicEnabled);
      btnMusic.textContent = audio.musicEnabled ? 'BGM: ON' : 'BGM: OFF';

      btnGhost.classList.toggle('active', renderer.showGhost);
      btnGhost.textContent = renderer.showGhost ? 'Ghost: ON' : 'Ghost: OFF';
    }
    syncToggleButtons();

    overlayBtnEl.addEventListener('click', () => {
      audio.ensureContext();
      if (versus.inRoom) {
        versus.phase = 'lobby';
        versus.myReady = false;
        hideOverlay();
        openRoomModal();
        return;
      }
      if (engine.state === 'paused') {
        engine.pause();
      } else {
        startNewGame();
      }
    });

    btnPause.addEventListener('click', () => {
      if (versus.inRoom && versus.phase === 'playing') return;
      if (isThemeDrawerOpen) {
        closeThemeDrawer();
        return;
      }
      if (engine.state === 'playing' || engine.state === 'paused') {
        engine.pause();
      }
    });

    btnRestart.addEventListener('click', () => {
      audio.ensureContext();
      if (versus.inRoom) {
        openRoomModal();
        return;
      }
      startNewGame();
    });

    btnSfx.addEventListener('click', () => {
      audio.sfxEnabled = !audio.sfxEnabled;
      store.sfx = audio.sfxEnabled;
      saveStorage(store);
      syncToggleButtons();
      if (audio.sfxEnabled) audio.move();
    });

    btnMusic.addEventListener('click', () => {
      audio.ensureContext();
      audio.setMusicEnabled(!audio.musicEnabled);
      store.music = audio.musicEnabled;
      saveStorage(store);
      syncToggleButtons();
    });

    btnGhost.addEventListener('click', () => {
      renderer.showGhost = !renderer.showGhost;
      store.ghost = renderer.showGhost;
      saveStorage(store);
      syncToggleButtons();
    });

    levelSelect.addEventListener('change', () => {
      if (!versus.inRoom) startNewGame();
      levelSelect.blur();
    });

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = btn.getAttribute('data-mode');
        if (m === 'versus') {
          syncModeButtons('versus');
          openRoomModal();
          return;
        }
        if (versus.inRoom) {
          exitPrivateRoom(false);
        }
        syncModeButtons(m);
        startNewGame(m);
      });
    });

    // DAS / ARR Frame-Driven Input Controller
    const DAS_MS = 130;
    const ARR_MS = 28;
    const SDF_MS = 30;

    const input = {
      leftHeld: false,
      rightHeld: false,
      downHeld: false,
      horizDir: 0,
      dasTimer: 0,
      arrTimer: 0,
      softDropTimer: 0
    };

    function resetInputState() {
      input.leftHeld = false;
      input.rightHeld = false;
      input.downHeld = false;
      input.horizDir = 0;
      input.dasTimer = 0;
      input.arrTimer = 0;
      input.softDropTimer = 0;
    }

    window.addEventListener('blur', () => resetInputState());

    function pressHoriz(dir) {
      if (dir === -1) input.leftHeld = true;
      if (dir === 1) input.rightHeld = true;
      input.horizDir = dir;
      input.dasTimer = 0;
      input.arrTimer = 0;
      engine.move(dir);
    }

    function releaseHoriz(dir) {
      if (dir === -1) input.leftHeld = false;
      if (dir === 1) input.rightHeld = false;
      if (dir === input.horizDir) {
        if (input.leftHeld) {
          input.horizDir = -1;
          input.dasTimer = 0;
          input.arrTimer = 0;
        } else if (input.rightHeld) {
          input.horizDir = 1;
          input.dasTimer = 0;
          input.arrTimer = 0;
        } else {
          input.horizDir = 0;
        }
      }
    }

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !roomModal.classList.contains('hidden')) {
        e.preventDefault();
        closeRoomModal();
        return;
      }
      if (e.code === 'Escape' && isThemeDrawerOpen) {
        e.preventDefault();
        closeThemeDrawer();
        return;
      }

      if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
      if (isThemeDrawerOpen || !roomModal.classList.contains('hidden')) return;

      const code = e.code;
      const handledCodes = [
        'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp',
        'Space', 'KeyZ', 'KeyX', 'KeyA', 'KeyC',
        'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
        'KeyP', 'Escape', 'KeyR'
      ];

      if (handledCodes.includes(code)) {
        e.preventDefault();
      } else {
        return;
      }

      if (e.repeat) return;
      audio.ensureContext();

      if (code === 'KeyP' || code === 'Escape') {
        if (versus.inRoom && (versus.phase === 'playing' || versus.phase === 'countdown')) return;
        if (engine.state === 'playing' || engine.state === 'paused') {
          engine.pause();
        }
        return;
      }

      if (code === 'KeyR') {
        if (versus.inRoom) return;
        startNewGame();
        return;
      }

      if (engine.state === 'gameover' || engine.state === 'victory') {
        if (code === 'Space' && !versus.inRoom) startNewGame();
        return;
      }

      if (engine.state !== 'playing') return;

      switch (code) {
        case 'ArrowLeft': pressHoriz(-1); break;
        case 'ArrowRight': pressHoriz(1); break;
        case 'ArrowDown':
          input.downHeld = true;
          input.softDropTimer = 0;
          engine.softDrop();
          break;
        case 'ArrowUp':
        case 'KeyX': engine.rotate(1); break;
        case 'KeyZ':
        case 'ControlLeft':
        case 'ControlRight': engine.rotate(-1); break;
        case 'KeyA': engine.rotate(2); break;
        case 'Space': engine.hardDrop(); break;
        case 'KeyC':
        case 'ShiftLeft':
        case 'ShiftRight': engine.hold(); break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'ArrowLeft': releaseHoriz(-1); break;
        case 'ArrowRight': releaseHoriz(1); break;
        case 'ArrowDown': input.downHeld = false; break;
      }
    });

    function bindTouchButton(id, onDown, onUp) {
      const el = document.getElementById(id);
      if (!el) return;
      const start = (ev) => { ev.preventDefault(); audio.ensureContext(); onDown(); };
      const end = (ev) => { ev.preventDefault(); if (onUp) onUp(); };
      el.addEventListener('pointerdown', start);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('pointerleave', end);
    }

    bindTouchButton('touch-left', () => pressHoriz(-1), () => releaseHoriz(-1));
    bindTouchButton('touch-right', () => pressHoriz(1), () => releaseHoriz(1));
    bindTouchButton(
      'touch-down',
      () => { input.downHeld = true; input.softDropTimer = 0; engine.softDrop(); },
      () => { input.downHeld = false; }
    );
    bindTouchButton('touch-rot-ccw', () => engine.rotate(-1));
    bindTouchButton('touch-rot-cw', () => engine.rotate(1));
    bindTouchButton('touch-drop', () => engine.hardDrop());
    bindTouchButton('touch-hold', () => engine.hold());

    function processHeldInput(dtMs) {
      if (engine.state !== 'playing') return;

      if (input.horizDir !== 0) {
        input.dasTimer += dtMs;
        if (input.dasTimer >= DAS_MS) {
          input.arrTimer += dtMs;
          while (input.arrTimer >= ARR_MS) {
            input.arrTimer -= ARR_MS;
            if (!engine.move(input.horizDir)) break;
          }
        }
      }

      if (input.downHeld) {
        input.softDropTimer += dtMs;
        while (input.softDropTimer >= SDF_MS) {
          input.softDropTimer -= SDF_MS;
          if (!engine.softDrop()) break;
        }
      }
    }

    function updateHUD() {
      scoreEl.textContent = engine.score.toLocaleString();

      if (engine.mode === 'versus') {
        bestLabelEl.textContent = 'LINES SENT';
        bestEl.textContent = String(engine.linesSent || 0);
        linesEl.textContent = String(engine.lines);
        timeEl.textContent = formatTime(engine.elapsedMs);
      } else if (engine.mode === 'sprint') {
        bestLabelEl.textContent = 'BEST 40L';
        bestEl.textContent = store.bestSprintMs ? formatTime(store.bestSprintMs) : '--:--.--';
        linesEl.textContent = `${engine.lines} / 40`;
        timeEl.textContent = formatTime(engine.elapsedMs);
      } else if (engine.mode === 'ultra') {
        bestLabelEl.textContent = 'BEST 2M';
        bestEl.textContent = Math.max(engine.score, store.bestUltra || 0).toLocaleString();
        linesEl.textContent = String(engine.lines);
        timeEl.textContent = formatTime(Math.max(0, 120000 - engine.elapsedMs));
      } else {
        bestLabelEl.textContent = 'HIGH SCORE';
        bestEl.textContent = Math.max(engine.score, store.bestMarathon || 0).toLocaleString();
        linesEl.textContent = String(engine.lines);
        timeEl.textContent = formatTime(engine.elapsedMs);
      }

      levelEl.textContent = String(engine.level);

      const sec = engine.elapsedMs / 1000;
      const pps = sec > 0.5 ? (engine.piecesPlaced / sec).toFixed(2) : '0.00';
      ppsEl.textContent = pps;

      b2bBadge.classList.toggle('visible', engine.backToBack);
      if (engine.combo > 0) {
        comboBadge.textContent = `${engine.combo} COMBO`;
        comboBadge.classList.add('visible');
      } else {
        comboBadge.classList.remove('visible');
      }
    }

    // Main 60+ FPS Animation Loop
    let lastTime = performance.now();
    function frame(now) {
      const rawDt = now - lastTime;
      lastTime = now;
      const dtMs = Math.min(100, Math.max(0, rawDt));

      processHeldInput(dtMs);
      engine.update(dtMs);
      renderer.render(engine, dtMs / 1000);
      if (versus.inRoom) {
        if (versus.phase === 'playing') {
          broadcastBoardNow();
        }
        renderer.renderOpponentBoard(oppCanvas, versus.oppState);
      }
      updateHUD();

      requestAnimationFrame(frame);
    }

    restoreSeamlessState();
    if (sharedFromHash) {
      renderer.addCallout('SHARED THEME!', activeTheme.ui.accent, renderer.boardHeight * 0.28, 1.05);
    }

    // Auto-open Private Room Join flow if ?room=CODE is in the URL
    try {
      const roomParam = new URLSearchParams(window.location.search).get('room');
      if (roomParam && /^[A-Za-z2-9]{6}$/.test(roomParam.trim())) {
        roomCodeInput.value = roomParam.trim().toUpperCase();
        syncModeButtons('versus');
        openRoomModal();
      }
    } catch (_) {}

    updateHUD();
    requestAnimationFrame(frame);

    setInterval(checkForUpdates, 30000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    });
  });
})();
