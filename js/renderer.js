(function (root) {
  'use strict';

  const C = root.TetrisConstants;
  const T = root.TetrisThemes;

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  class TetrisRenderer {
    constructor(boardCanvas, holdCanvas, nextCanvas) {
      this.boardCanvas = boardCanvas;
      this.holdCanvas = holdCanvas;
      this.nextCanvas = nextCanvas;

      this.bCtx = boardCanvas.getContext('2d');
      this.hCtx = holdCanvas.getContext('2d');
      this.nCtx = nextCanvas.getContext('2d');

      this.cellSize = 30;
      this.showGhost = true;
      this.enableFX = true;
      this.previewWhilePaused = false;

      this.theme = T
        ? T.resolveRenderTheme(T.getDefaultTheme())
        : {
            skin: 'bevel',
            pieces: C.PIECE_COLORS,
            boardBg: '#090d1a',
            boardBgBottom: '#0d1326',
            gridStroke: 'rgba(148, 163, 184, 0.08)',
            accent: '#00f0f0',
            textMain: '#f8fafc',
            calloutStroke: 'rgba(6, 10, 22, 0.9)',
            lightBoard: false
          };

      this.particles = [];
      this.beams = [];
      this.rowFlashes = [];
      this.callouts = [];

      this.shakeX = 0;
      this.shakeY = 0;
      this.shakeVelX = 0;
      this.shakeVelY = 0;

      this.resize(30);
    }

    setTheme(theme) {
      if (T) {
        this.theme = T.resolveRenderTheme(theme);
      }
    }

    getPiecePalette(type) {
      return (this.theme && this.theme.pieces && this.theme.pieces[type]) ||
        (this.theme && this.theme.pieces && this.theme.pieces.G) ||
        C.PIECE_COLORS[type] ||
        C.PIECE_COLORS.G;
    }

    resize(cellSize) {
      this.cellSize = cellSize || 30;
      const dpr = window.devicePixelRatio || 1;

      const bw = C.COLS * this.cellSize;
      const bh = C.VISIBLE_ROWS * this.cellSize;
      this.setupHiDPI(this.boardCanvas, this.bCtx, bw, bh, dpr);

      const sideW = Math.round(this.cellSize * 4.2);
      const holdH = Math.round(this.cellSize * 3.2);
      const nextH = Math.round(this.cellSize * 13.5);

      this.setupHiDPI(this.holdCanvas, this.hCtx, sideW, holdH, dpr);
      this.setupHiDPI(this.nextCanvas, this.nCtx, sideW, nextH, dpr);

      this.boardWidth = bw;
      this.boardHeight = bh;
      this.sideWidth = sideW;
      this.holdHeight = holdH;
      this.nextHeight = nextH;
    }

    setupHiDPI(canvas, ctx, width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    triggerHardDropFX(ev) {
      if (!this.enableFX) return;
      const cs = this.cellSize;
      const palette = this.getPiecePalette(ev.piece);

      // Vertical light beam
      if (ev.cells > 1 && ev.lockedCells && ev.lockedCells.length) {
        let minX = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const cell of ev.lockedCells) {
          minX = Math.min(minX, cell.x);
          maxX = Math.max(maxX, cell.x);
          maxY = Math.max(maxY, cell.y - C.HIDDEN_ROWS);
        }
        const topVisY = Math.max(0, ev.fromY - C.HIDDEN_ROWS);
        this.beams.push({
          x: minX * cs,
          y: topVisY * cs,
          w: (maxX - minX + 1) * cs,
          h: Math.max(cs, (maxY - topVisY + 1) * cs),
          color: palette.main,
          life: 1.0
        });
      }

      // Impact sparks
      if (ev.lockedCells) {
        for (const cell of ev.lockedCells) {
          const vy = cell.y - C.HIDDEN_ROWS;
          if (vy < 0) continue;
          for (let i = 0; i < 3; i++) {
            this.particles.push({
              x: (cell.x + Math.random()) * cs,
              y: (vy + 1) * cs,
              vx: (Math.random() - 0.5) * 90,
              vy: -30 - Math.random() * 80,
              size: 2 + Math.random() * 2.5,
              color: palette.light,
              life: 1.0,
              decay: 2.8 + Math.random()
            });
          }
        }
      }

      // Gentle downward bounce
      this.shakeVelY += Math.min(140, 45 + ev.cells * 4);
    }

    triggerLineClearFX(ev) {
      const cs = this.cellSize;
      const sparkPalette = [
        this.getPiecePalette('I').main,
        this.getPiecePalette('O').light,
        this.getPiecePalette('T').light,
        this.getPiecePalette('S').light,
        this.getPiecePalette('Z').light
      ];

      if (this.enableFX) {
        for (const row of ev.rows) {
          const visRow = row - C.HIDDEN_ROWS;
          if (visRow < 0) continue;
          this.rowFlashes.push({
            y: visRow * cs,
            h: cs,
            life: 1.0
          });

          const sparkCount = ev.count === 4 || ev.tspin ? 26 : 14;
          for (let i = 0; i < sparkCount; i++) {
            this.particles.push({
              x: Math.random() * this.boardWidth,
              y: (visRow + 0.5) * cs,
              vx: (Math.random() - 0.5) * 220,
              vy: (Math.random() - 0.7) * 180,
              size: 2.5 + Math.random() * 3.5,
              color: sparkPalette[i % sparkPalette.length],
              life: 1.0,
              decay: 1.6 + Math.random() * 0.9
            });
          }
        }

        if (ev.count === 4 || ev.tspin || ev.perfectClear) {
          this.shakeVelX += (Math.random() > 0.5 ? 1 : -1) * 120;
          this.shakeVelY -= 90;
        }
      }

      const badges = [];
      if (ev.perfectClear) {
        badges.push({ text: 'PERFECT CLEAR!', color: this.getPiecePalette('O').main, scale: 1.25 });
      }
      if (ev.b2b) {
        badges.push({ text: 'BACK-TO-BACK x1.5', color: this.theme.accent, scale: 0.9 });
      }
      badges.push({
        text: `${ev.label} +${ev.points}`,
        color: ev.tspin
          ? this.getPiecePalette('T').main
          : ev.count === 4
            ? this.theme.accent
            : this.theme.textMain,
        scale: ev.count === 4 || ev.tspin ? 1.15 : 0.95
      });
      if (ev.combo > 0) {
        badges.push({ text: `${ev.combo} COMBO!`, color: this.getPiecePalette('S').main, scale: 0.92 });
      }

      const baseY = this.boardHeight * 0.42;
      badges.forEach((b, idx) => {
        this.addCallout(b.text, b.color, baseY + idx * 28, b.scale);
      });
    }

    addCallout(text, color, y, scale) {
      this.callouts.push({
        text,
        color: color || this.theme.textMain || '#ffffff',
        x: this.boardWidth / 2,
        y: y || this.boardHeight * 0.4,
        scale: scale || 1,
        life: 1.0
      });
    }

    updateFX(dtSec) {
      const stiffness = 180;
      const damping = 18;
      this.shakeVelX += (-stiffness * this.shakeX - damping * this.shakeVelX) * dtSec;
      this.shakeVelY += (-stiffness * this.shakeY - damping * this.shakeVelY) * dtSec;
      this.shakeX += this.shakeVelX * dtSec;
      this.shakeY += this.shakeVelY * dtSec;
      if (Math.abs(this.shakeX) < 0.05 && Math.abs(this.shakeVelX) < 0.5) {
        this.shakeX = 0;
        this.shakeVelX = 0;
      }
      if (Math.abs(this.shakeY) < 0.05 && Math.abs(this.shakeVelY) < 0.5) {
        this.shakeY = 0;
        this.shakeVelY = 0;
      }

      for (let i = this.beams.length - 1; i >= 0; i--) {
        this.beams[i].life -= dtSec * 4.5;
        if (this.beams[i].life <= 0) this.beams.splice(i, 1);
      }

      for (let i = this.rowFlashes.length - 1; i >= 0; i--) {
        this.rowFlashes[i].life -= dtSec * 4.0;
        if (this.rowFlashes[i].life <= 0) this.rowFlashes.splice(i, 1);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.vy += 320 * dtSec;
        p.life -= p.decay * dtSec;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.callouts.length - 1; i >= 0; i--) {
        const c = this.callouts[i];
        c.y -= 26 * dtSec;
        c.life -= 0.85 * dtSec;
        if (c.life <= 0) this.callouts.splice(i, 1);
      }
    }

    drawMino(ctx, px, py, size, type, alpha, lockRatio) {
      const palette = this.getPiecePalette(type);
      const skin = (this.theme && this.theme.skin) || 'bevel';

      ctx.save();
      ctx.globalAlpha = alpha !== undefined ? alpha : 1;

      switch (skin) {
        case 'neon':
          this.drawMinoNeon(ctx, px, py, size, palette);
          break;
        case 'candy':
          this.drawMinoCandy(ctx, px, py, size, palette);
          break;
        case 'flat':
          this.drawMinoFlat(ctx, px, py, size, palette);
          break;
        case 'pixel':
          this.drawMinoPixel(ctx, px, py, size, palette);
          break;
        case 'bevel':
        default:
          this.drawMinoBevel(ctx, px, py, size, palette);
          break;
      }

      if (lockRatio && lockRatio > 0.05) {
        const pad = 1;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.28 * Math.sin(lockRatio * Math.PI)})`;
        ctx.fillRect(px + pad, py + pad, size - pad * 2, size - pad * 2);
      }

      ctx.restore();
    }

    drawMinoBevel(ctx, px, py, size, palette) {
      const pad = 1;
      const x = px + pad;
      const y = py + pad;
      const s = size - pad * 2;
      const bevel = Math.max(2.5, s * 0.14);

      ctx.fillStyle = palette.main;
      ctx.fillRect(x, y, s, s);

      ctx.fillStyle = palette.light;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + s, y);
      ctx.lineTo(x + s - bevel, y + bevel);
      ctx.lineTo(x + bevel, y + bevel);
      ctx.lineTo(x + bevel, y + s - bevel);
      ctx.lineTo(x, y + s);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = palette.dark;
      ctx.beginPath();
      ctx.moveTo(x + s, y + s);
      ctx.lineTo(x, y + s);
      ctx.lineTo(x + bevel, y + s - bevel);
      ctx.lineTo(x + s - bevel, y + s - bevel);
      ctx.lineTo(x + s - bevel, y + bevel);
      ctx.lineTo(x + s, y);
      ctx.closePath();
      ctx.fill();

      const innerGrad = ctx.createLinearGradient(x + bevel, y + bevel, x + s - bevel, y + s - bevel);
      innerGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      innerGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.03)');
      innerGrad.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
      ctx.fillStyle = innerGrad;
      ctx.fillRect(x + bevel, y + bevel, s - bevel * 2, s - bevel * 2);
    }

    drawMinoNeon(ctx, px, py, size, palette) {
      const pad = 1.5;
      const x = px + pad;
      const y = py + pad;
      const s = size - pad * 2;
      const rad = Math.max(2.5, s * 0.14);

      // Tinted translucent core
      drawRoundedRectPath(ctx, x, y, s, s, rad);
      ctx.fillStyle = this.theme.lightBoard ? 'rgba(15, 23, 42, 0.08)' : 'rgba(6, 10, 22, 0.72)';
      ctx.fill();

      drawRoundedRectPath(ctx, x, y, s, s, rad);
      ctx.fillStyle = palette.glow;
      ctx.fill();

      // Glowing outer neon border
      ctx.save();
      ctx.shadowColor = palette.main;
      ctx.shadowBlur = Math.max(5, s * 0.3);
      ctx.strokeStyle = palette.main;
      ctx.lineWidth = Math.max(1.8, s * 0.085);
      drawRoundedRectPath(ctx, x + 1, y + 1, s - 2, s - 2, rad);
      ctx.stroke();
      ctx.restore();

      // Crisp bright inner core line
      ctx.strokeStyle = palette.light;
      ctx.lineWidth = 1;
      drawRoundedRectPath(ctx, x + 3, y + 3, s - 6, s - 6, Math.max(1, rad - 1.5));
      ctx.stroke();
    }

    drawMinoCandy(ctx, px, py, size, palette) {
      const pad = 1.5;
      const x = px + pad;
      const y = py + pad;
      const s = size - pad * 2;
      const rad = Math.max(4, s * 0.28);

      const grad = ctx.createLinearGradient(x, y, x, y + s);
      grad.addColorStop(0, palette.light);
      grad.addColorStop(0.35, palette.main);
      grad.addColorStop(1, palette.dark);

      drawRoundedRectPath(ctx, x, y, s, s, rad);
      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle glossy rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1;
      drawRoundedRectPath(ctx, x + 0.5, y + 0.5, s - 1, s - 1, rad);
      ctx.stroke();

      // Top glossy capsule highlight
      const hlW = s * 0.56;
      const hlH = Math.max(2.5, s * 0.19);
      drawRoundedRectPath(ctx, x + s * 0.16, y + s * 0.13, hlW, hlH, hlH / 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.fill();
    }

    drawMinoFlat(ctx, px, py, size, palette) {
      const pad = 1.5;
      const x = px + pad;
      const y = py + pad;
      const s = size - pad * 2;
      const rad = 2;

      drawRoundedRectPath(ctx, x, y, s, s, rad);
      ctx.fillStyle = palette.main;
      ctx.fill();

      // Clean subtle bottom shadow bar + top crisp edge
      ctx.fillStyle = palette.dark;
      ctx.fillRect(x, y + s - Math.max(2, s * 0.1), s, Math.max(2, s * 0.1));

      ctx.strokeStyle = palette.light;
      ctx.globalAlpha *= 0.45;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
    }

    drawMinoPixel(ctx, px, py, size, palette) {
      const x = Math.round(px) + 1;
      const y = Math.round(py) + 1;
      const s = Math.round(size) - 2;
      const u = Math.max(2, Math.floor(s / 6));

      // Dark outer 8-bit border
      ctx.fillStyle = palette.dark;
      ctx.fillRect(x, y, s, s);

      // Main pixel body
      ctx.fillStyle = palette.main;
      ctx.fillRect(x + u, y + u, s - u * 2, s - u * 2);

      // Top & left bright pixel edges
      ctx.fillStyle = palette.light;
      ctx.fillRect(x, y, s - u, u);
      ctx.fillRect(x, y, u, s - u);

      // Inner retro 8-bit specular pixel notch
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha *= 0.65;
      ctx.fillRect(x + u, y + u, u, u);
      ctx.fillRect(x + u * 2, y + u, u, Math.max(1, Math.floor(u * 0.7)));
    }

    drawGhostMino(ctx, px, py, size, type) {
      const palette = this.getPiecePalette(type);
      const pad = 2;
      const x = px + pad;
      const y = py + pad;
      const s = size - pad * 2;
      const skin = (this.theme && this.theme.skin) || 'bevel';

      ctx.save();
      if (skin === 'candy') {
        const rad = Math.max(4, s * 0.26);
        drawRoundedRectPath(ctx, x, y, s, s, rad);
        ctx.fillStyle = palette.glow;
        ctx.globalAlpha = 0.26;
        ctx.fill();
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = palette.main;
        ctx.lineWidth = 1.75;
        ctx.stroke();
      } else {
        ctx.fillStyle = palette.glow;
        ctx.globalAlpha = 0.25;
        ctx.fillRect(x, y, s, s);

        ctx.globalAlpha = 0.82;
        ctx.strokeStyle = this.theme.lightBoard ? palette.dark : palette.light;
        ctx.lineWidth = 1.75;
        ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
      }
      ctx.restore();
    }

    render(engine, dtSec) {
      this.updateFX(dtSec || 0.016);
      this.renderBoard(engine);
      this.renderHold(engine);
      this.renderNext(engine);
    }

    renderBoard(engine) {
      const ctx = this.bCtx;
      const cs = this.cellSize;
      const w = this.boardWidth;
      const h = this.boardHeight;

      ctx.save();
      ctx.clearRect(0, 0, w, h);

      if (this.enableFX && (this.shakeX !== 0 || this.shakeY !== 0)) {
        ctx.translate(this.shakeX, this.shakeY);
      }

      // Themed playfield background
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, this.theme.boardBg);
      bgGrad.addColorStop(1, this.theme.boardBgBottom);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Themed grid lines
      ctx.strokeStyle = this.theme.gridStroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 1; c < C.COLS; c++) {
        const x = c * cs + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let r = 1; r < C.VISIBLE_ROWS; r++) {
        const y = r * cs + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Danger zone warning if stack reaches top 4 visible rows
      let highStack = false;
      for (let r = C.HIDDEN_ROWS; r < C.HIDDEN_ROWS + 4; r++) {
        for (let c = 0; c < C.COLS; c++) {
          if (engine.board[r][c] !== null) {
            highStack = true;
            break;
          }
        }
        if (highStack) break;
      }
      if (highStack && engine.state === 'playing') {
        const pulse = 0.08 + 0.06 * Math.sin(performance.now() * 0.008);
        const dangerGrad = ctx.createLinearGradient(0, 0, 0, cs * 4);
        dangerGrad.addColorStop(0, `rgba(255, 46, 76, ${pulse * 2})`);
        dangerGrad.addColorStop(1, 'rgba(255, 46, 76, 0)');
        ctx.fillStyle = dangerGrad;
        ctx.fillRect(0, 0, w, cs * 4);
      }

      // Hard drop beams
      for (const b of this.beams) {
        const grad = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(1, b.color);
        ctx.save();
        ctx.globalAlpha = Math.max(0, b.life * 0.32);
        ctx.fillStyle = grad;
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.restore();
      }

      // Locked board cells
      for (let r = C.HIDDEN_ROWS; r < C.TOTAL_ROWS; r++) {
        const visRow = r - C.HIDDEN_ROWS;
        for (let c = 0; c < C.COLS; c++) {
          const cell = engine.board[r][c];
          if (cell) {
            this.drawMino(ctx, c * cs, visRow * cs, cs, cell, 1, 0);
          }
        }
      }

      // Active piece + Ghost piece (kept visible during live Theme Drawer preview)
      if (engine.active && (engine.state !== 'paused' || this.previewWhilePaused)) {
        const ghostY = engine.getGhostY();

        if (this.showGhost && ghostY > engine.active.y) {
          const ghostCells = engine.getActiveCells(ghostY);
          for (const cell of ghostCells) {
            const visY = cell.y - C.HIDDEN_ROWS;
            if (visY >= 0) {
              this.drawGhostMino(ctx, cell.x * cs, visY * cs, cs, engine.active.type);
            }
          }
        }

        const lockRatio = engine.isGrounded()
          ? Math.min(1, engine.lockTimer / C.LOCK_DELAY_MS)
          : 0;
        const activeCells = engine.getActiveCells();
        for (const cell of activeCells) {
          const visY = cell.y - C.HIDDEN_ROWS;
          if (visY >= 0) {
            this.drawMino(ctx, cell.x * cs, visY * cs, cs, engine.active.type, 1, lockRatio);
          }
        }
      }

      // Row clear flashes
      for (const f of this.rowFlashes) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, f.life * 0.85);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, f.y, w, f.h);
        ctx.restore();
      }

      // Sparks & particles
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
        ctx.restore();
      }

      // Floating callouts
      for (const c of this.callouts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, c.life * 1.4));
        const fontSize = Math.round(15 * c.scale);
        ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = this.theme.calloutStroke;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      // Incoming Garbage Warning Bar (left edge in 1v1 Versus mode)
      if (engine.mode === 'versus' && typeof engine.getPendingGarbageCount === 'function') {
        const pending = engine.getPendingGarbageCount();
        if (pending > 0) {
          this.drawGarbageMeter(ctx, h, cs, pending);
        }
      }

      ctx.restore();
    }

    drawGarbageMeter(ctx, boardH, cs, pendingLines) {
      const barW = 5;
      const clamped = Math.min(C.VISIBLE_ROWS, pendingLines);
      const barH = clamped * cs;
      const y = boardH - barH;
      const pulse = pendingLines >= 4 ? 0.78 + 0.22 * Math.sin(performance.now() * 0.014) : 0.92;

      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(0, 0, barW, boardH);

      const grad = ctx.createLinearGradient(0, y, 0, boardH);
      grad.addColorStop(0, '#ff8800');
      grad.addColorStop(0.5, '#ff2e4c');
      grad.addColorStop(1, '#dc2626');
      ctx.globalAlpha = pulse;
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, barW, barH);
      ctx.restore();
    }

    renderOpponentBoard(canvas, opponentState) {
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const cs = Math.max(11, Math.round(this.cellSize * 0.56));
      const w = C.COLS * cs;
      const h = C.VISIBLE_ROWS * cs;

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Background
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, this.theme.boardBg);
      bgGrad.addColorStop(1, this.theme.boardBgBottom);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle grid
      ctx.strokeStyle = this.theme.gridStroke;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      for (let c = 1; c < C.COLS; c++) {
        ctx.moveTo(c * cs + 0.5, 0);
        ctx.lineTo(c * cs + 0.5, h);
      }
      for (let r = 1; r < C.VISIBLE_ROWS; r++) {
        ctx.moveTo(0, r * cs + 0.5);
        ctx.lineTo(w, r * cs + 0.5);
      }
      ctx.stroke();

      const grid = opponentState && typeof opponentState.grid === 'string' ? opponentState.grid : '';
      if (grid.length === C.COLS * C.VISIBLE_ROWS) {
        for (let r = 0; r < C.VISIBLE_ROWS; r++) {
          for (let c = 0; c < C.COLS; c++) {
            const ch = grid[r * C.COLS + c];
            if (ch && ch !== '.') {
              this.drawMino(ctx, c * cs, r * cs, cs, ch, 1, 0);
            }
          }
        }
      }

      if (opponentState && opponentState.pendingGarbage > 0) {
        this.drawGarbageMeter(ctx, h, cs, opponentState.pendingGarbage);
      }

      if (opponentState && opponentState.state === 'gameover') {
        ctx.save();
        ctx.fillStyle = 'rgba(6, 9, 19, 0.65)';
        ctx.fillRect(0, 0, w, h);
        ctx.font = '900 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ff2e4c';
        ctx.fillText('K.O.', w / 2, h / 2);
        ctx.restore();
      }
    }

    drawCenteredMiniPiece(ctx, type, boxX, boxY, boxW, boxH, miniSize, dimmed) {
      if (!type) return;
      const matrix = C.SHAPES[type][0];
      let minR = Infinity, maxR = -Infinity, minC = Infinity, maxC = -Infinity;
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (matrix[r][c]) {
            minR = Math.min(minR, r);
            maxR = Math.max(maxR, r);
            minC = Math.min(minC, c);
            maxC = Math.max(maxC, c);
          }
        }
      }
      const pw = (maxC - minC + 1) * miniSize;
      const ph = (maxR - minR + 1) * miniSize;
      const startX = boxX + (boxW - pw) / 2;
      const startY = boxY + (boxH - ph) / 2;

      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          if (matrix[r][c]) {
            this.drawMino(
              ctx,
              startX + (c - minC) * miniSize,
              startY + (r - minR) * miniSize,
              miniSize,
              dimmed ? 'G' : type,
              dimmed ? 0.55 : 1,
              0
            );
          }
        }
      }
    }

    renderHold(engine) {
      const ctx = this.hCtx;
      ctx.clearRect(0, 0, this.sideWidth, this.holdHeight);
      if (!engine.holdPiece) return;
      const mini = Math.round(this.cellSize * 0.72);
      this.drawCenteredMiniPiece(
        ctx,
        engine.holdPiece,
        0,
        0,
        this.sideWidth,
        this.holdHeight,
        mini,
        engine.holdUsed
      );
    }

    renderNext(engine) {
      const ctx = this.nCtx;
      ctx.clearRect(0, 0, this.sideWidth, this.nextHeight);
      const count = C.NEXT_QUEUE_SIZE;
      const slotH = this.nextHeight / count;

      for (let i = 0; i < count; i++) {
        const type = engine.nextQueue[i];
        if (!type) continue;
        const mini = Math.round(this.cellSize * (i === 0 ? 0.74 : 0.64));
        this.drawCenteredMiniPiece(ctx, type, 0, i * slotH, this.sideWidth, slotH, mini, false);
      }
    }
  }

  root.TetrisRenderer = TetrisRenderer;
})(typeof self !== 'undefined' ? self : this);
