# Tetris — Guideline Arcade Edition

A zero-dependency HTML5 Canvas + JavaScript + Web Audio API Tetris implementation built to official **Tetris Guideline** standards. Runs directly in any browser (offline `file://` or any local web server) at 60+ FPS with HiDPI rendering.

## Features

- **Authentic Guideline Mechanics**:
  - **7-Bag Randomizer** for balanced piece distribution
  - **Super Rotation System (SRS)** with full `JLSTZ`, `I`, and `180°` wall-kick tables
  - **3-Corner T-Spin Detection** (Full & Mini T-Spins, Back-to-Back `1.5x` multiplier, Combos, and Perfect Clears)
  - **500ms Lock Delay** with 15-move extended placement cap
  - **Ghost Piece**, **Hold Piece**, and **5-Piece Next Queue**
  - **Pro-grade DAS/ARR Input** (`130ms` DAS / `28ms` ARR) free of OS key-repeat stutter
- **3 Game Modes**:
  - **Marathon**: Classic endless progression; speed increases every 10 lines
  - **40L Sprint**: Clear 40 lines as fast as possible
  - **2m Ultra**: Score as many points as you can in 2 minutes
- **Procedural Web Audio**: Zero external audio files — synthesized arcade SFX + optional Korobeiniki-inspired chiptune BGM.

## How to Play

1. Open `index.html` directly in your browser (double-click), or serve the folder with any static server.
2. Run unit tests with Node.js:
   ```powershell
   node test/engine.test.js
   ```

## Controls

| Action | Keys |
| :--- | :--- |
| Move Left / Right | `←` / `→` |
| Soft Drop | `↓` |
| Hard Drop | `Space` |
| Rotate Clockwise | `↑` or `X` |
| Rotate Counter-Clockwise | `Z` or `Ctrl` |
| Rotate 180° | `A` |
| Hold Piece | `C` or `Shift` |
| Pause / Resume | `P` or `Esc` |
| Quick Restart | `R` |
