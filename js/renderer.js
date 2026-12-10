(function (root) {
  'use strict';

  const C = root.TetrisConstants;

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
      const palette = C.PIECE_COLORS[ev.piece] || C.PIECE_COLORS.I;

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
            const colors = ['#00f0f0', '#fff37a', '#df94ff', '#7dffaa', '#ff8c9d'];
            this.particles.push({
              x: Math.random() * this.boardWidth,
              y: (visRow + 0.5) * cs,
              vx: (Math.random() - 0.5) * 220,
              vy: (Math.random() - 0.7) * 180,
              size: 2.5 + Math.random() * 3.5,
              color: colors[i % colors.length],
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
      if (ev.perfectClear) badges.push({ text: 'PERFECT CLEAR!', color: '#fff37a', scale: 1.25 });
      if (ev.b2b) badges.push({ text: 'BACK-TO-BACK x1.5', color: '#7affff', scale: 0.9 });
      badges.push({
        text: `${ev.label} +${ev.points}`,
        color: ev.tspin ? '#df94ff' : ev.count === 4 ? '#00f0f0' : '#f8fafc',
        scale: ev.count === 4 || ev.tspin ? 1.15 : 0.95
      });
      if (ev.combo > 0) {
        badges.push({ text: `${ev.combo} COMBO!`, color: '#7dffaa', scale: 0.92 });
      }

      let baseY = this.boardHeight * 0.42;
      badges.forEach((b, idx) => {
        this.addCallout(b.text, b.color, baseY + idx * 28, b.scale);
      });
    }

    addCallout(text, color, y, scale) {
      this.callouts.push({
        text,
        color: color || '#ffffff',
        x: this.boardWidth / 2,
        y: y || this.boardHeight * 0.4,
        scale: scale || 1,
        life: 1.0
      });
    }

    updateFX(dtSec) {
      // Spring-damper board recoil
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
      const palette = C.PIECE_COLORS[type] || C.PIECE_COLORS.G;
      const pad = 1;
      const x = px + pad;
      const y = py + pad;
      const s = size - pad * 2;
      const bevel = Math.max(2.5, s * 0.14);

      ctx.save();
      ctx.globalAlpha = alpha !== undefined ? alpha : 1;

      // Base block
      ctx.fillStyle = palette.main;
      ctx.fillRect(x, y, s, s);

      // Top & left highlight bevel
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

      // Bottom & right shadow bevel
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

      // Subtle glossy inner core
      const innerGrad = ctx.createLinearGradient(x + bevel, y + bevel, x + s - bevel, y + s - bevel);
      innerGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      innerGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.03)');
      innerGrad.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
      ctx.fillStyle = innerGrad;
      ctx.fillRect(x + bevel, y + bevel, s - bevel * 2, s - bevel * 2);

      // Lock delay warning darken/pulse
      if (lockRatio && lockRatio > 0.05) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.28 * Math.sin(lockRatio * Math.PI)})`;
        ctx.fillRect(x, y, s, s);
      }

      ctx.restore();
    }

    drawGhostMino(ctx, px, py, size, type) {
      const palette = C.PIECE_COLORS[type] || C.PIECE_COLORS.I;
      const pad = 2;
      const x = px + pad;
      const y = py + pad;
      const s = size - pad * 2;

      ctx.save();
      ctx.fillStyle = palette.glow;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(x, y, s, s);

      ctx.globalAlpha = 0.82;
      ctx.strokeStyle = palette.light;
      ctx.lineWidth = 1.75;
      ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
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

      // Apply subtle FX recoil inside canvas
      if (this.enableFX && (this.shakeX !== 0 || this.shakeY !== 0)) {
        ctx.translate(this.shakeX, this.shakeY);
      }

      // Deep arcade background
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, '#090d1a');
      bgGrad.addColorStop(1, '#0d1326');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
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

      // Active piece + Ghost piece
      if (engine.active && engine.state !== 'paused') {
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
        ctx.strokeStyle = 'rgba(6, 10, 22, 0.9)';
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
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
