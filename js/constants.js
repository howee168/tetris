(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TetrisConstants = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLS = 10;
  const VISIBLE_ROWS = 20;
  const HIDDEN_ROWS = 4;
  const TOTAL_ROWS = VISIBLE_ROWS + HIDDEN_ROWS;

  const PIECE_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

  // Vibrant arcade neon palette with highlight, base, and shadow tones
  const PIECE_COLORS = {
    I: { main: '#00f0f0', light: '#7affff', dark: '#0099aa', glow: 'rgba(0, 240, 240, 0.45)' },
    O: { main: '#f0d800', light: '#fff37a', dark: '#a89200', glow: 'rgba(240, 216, 0, 0.45)' },
    T: { main: '#b833ff', light: '#df94ff', dark: '#7312b3', glow: 'rgba(184, 51, 255, 0.45)' },
    S: { main: '#00e65b', light: '#7dffaa', dark: '#009438', glow: 'rgba(0, 230, 91, 0.45)' },
    Z: { main: '#ff2e4c', light: '#ff8c9d', dark: '#ad0d24', glow: 'rgba(255, 46, 76, 0.45)' },
    J: { main: '#2962ff', light: '#82a6ff', dark: '#0d36a8', glow: 'rgba(41, 98, 255, 0.45)' },
    L: { main: '#ff8800', light: '#ffc070', dark: '#b35900', glow: 'rgba(255, 136, 0, 0.45)' },
    G: { main: '#64748b', light: '#94a3b8', dark: '#334155', glow: 'rgba(100, 116, 139, 0.25)' }
  };

  // Standard SRS rotation states: 0 = Spawn, 1 = CW (R), 2 = 180 (2), 3 = CCW (L)
  const SHAPES = {
    I: [
      [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ],
      [
        [0, 0, 1, 0],
        [0, 0, 1, 0],
        [0, 0, 1, 0],
        [0, 0, 1, 0]
      ],
      [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0]
      ],
      [
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0]
      ]
    ],
    O: [
      [
        [0, 1, 1, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ],
      [
        [0, 1, 1, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ],
      [
        [0, 1, 1, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ],
      [
        [0, 1, 1, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ]
    ],
    T: [
      [
        [0, 1, 0],
        [1, 1, 1],
        [0, 0, 0]
      ],
      [
        [0, 1, 0],
        [0, 1, 1],
        [0, 1, 0]
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [0, 1, 0]
      ],
      [
        [0, 1, 0],
        [1, 1, 0],
        [0, 1, 0]
      ]
    ],
    S: [
      [
        [0, 1, 1],
        [1, 1, 0],
        [0, 0, 0]
      ],
      [
        [0, 1, 0],
        [0, 1, 1],
        [0, 0, 1]
      ],
      [
        [0, 0, 0],
        [0, 1, 1],
        [1, 1, 0]
      ],
      [
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0]
      ]
    ],
    Z: [
      [
        [1, 1, 0],
        [0, 1, 1],
        [0, 0, 0]
      ],
      [
        [0, 0, 1],
        [0, 1, 1],
        [0, 1, 0]
      ],
      [
        [0, 0, 0],
        [1, 1, 0],
        [0, 1, 1]
      ],
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 0, 0]
      ]
    ],
    J: [
      [
        [1, 0, 0],
        [1, 1, 1],
        [0, 0, 0]
      ],
      [
        [0, 1, 1],
        [0, 1, 0],
        [0, 1, 0]
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [0, 0, 1]
      ],
      [
        [0, 1, 0],
        [0, 1, 0],
        [1, 1, 0]
      ]
    ],
    L: [
      [
        [0, 0, 1],
        [1, 1, 1],
        [0, 0, 0]
      ],
      [
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 1]
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [1, 0, 0]
      ],
      [
        [1, 1, 0],
        [0, 1, 0],
        [0, 1, 0]
      ]
    ]
  };

  // Convert SRS wiki (x_right, y_up) coordinates into board (dx_right, dy_down)
  function toBoardKicks(table) {
    const out = {};
    for (const key of Object.keys(table)) {
      out[key] = table[key].map(([kx, kyUp]) => [kx, -kyUp]);
    }
    return out;
  }

  const JLSTZ_KICKS = toBoardKicks({
    '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '0>2': [[0, 0], [0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0]],
    '2>0': [[0, 0], [0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0]],
    '1>3': [[0, 0], [1, 0], [1, 2], [1, 1], [0, 2], [0, 1]],
    '3>1': [[0, 0], [-1, 0], [-1, 2], [-1, 1], [0, 2], [0, 1]]
  });

  const I_KICKS = toBoardKicks({
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    '0>2': [[0, 0], [0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0]],
    '2>0': [[0, 0], [0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0]],
    '1>3': [[0, 0], [1, 0], [1, 2], [1, 1], [0, 2], [0, 1]],
    '3>1': [[0, 0], [-1, 0], [-1, 2], [-1, 1], [0, 2], [0, 1]]
  });

  const O_KICKS = {
    '0>1': [[0, 0]], '1>0': [[0, 0]],
    '1>2': [[0, 0]], '2>1': [[0, 0]],
    '2>3': [[0, 0]], '3>2': [[0, 0]],
    '3>0': [[0, 0]], '0>3': [[0, 0]],
    '0>2': [[0, 0]], '2>0': [[0, 0]],
    '1>3': [[0, 0]], '3>1': [[0, 0]]
  };

  // Front corners of T's 3x3 box for each rotation state [colOffset, rowOffset]
  const T_FRONT_CORNERS = {
    0: [[0, 0], [2, 0]],
    1: [[2, 0], [2, 2]],
    2: [[2, 2], [0, 2]],
    3: [[0, 2], [0, 0]]
  };

  // Official Guideline gravity formula: (0.8 - ((level - 1) * 0.007))^(level - 1) seconds per row
  function getGravityMs(level) {
    const clamped = Math.max(1, Math.min(level, 20));
    const sec = Math.pow(0.8 - (clamped - 1) * 0.007, clamped - 1);
    return Math.max(12, sec * 1000);
  }

  const LOCK_DELAY_MS = 500;
  const MAX_LOCK_MOVES = 15;
  const NEXT_QUEUE_SIZE = 5;
  const SCORE_MULTIPLIER = 2;
  const APP_VERSION = '1.3.3';
  const MAX_GARBAGE_PER_RISE = 8;
  const VERSUS_COMBO_TABLE = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5];

  const VERSUS_RULESETS = {
    guideline: {
      id: 'guideline',
      name: 'Guideline Versus',
      description: 'T-Spin, B2B, Combo attacks + Garbage Cancellation'
    },
    classic: {
      id: 'classic',
      name: 'Classic Simple',
      description: 'Double=1, Triple=2, Tetris=4 (no cancellation)'
    },
    race: {
      id: 'race',
      name: 'No Garbage (Race)',
      description: 'Side-by-side survival & score duel with shared pieces'
    }
  };

  const MODES = {
    marathon: {
      id: 'marathon',
      name: 'Marathon',
      description: 'Endless classic progression. Speed increases every 10 lines.'
    },
    sprint: {
      id: 'sprint',
      name: '40L Sprint',
      description: 'Clear 40 lines as fast as possible!'
    },
    ultra: {
      id: 'ultra',
      name: '2m Ultra',
      description: 'Score as many points as you can in 2 minutes!'
    },
    versus: {
      id: 'versus',
      name: '1v1 Room',
      description: 'Private room head-to-head battle!'
    }
  };

  return {
    COLS,
    VISIBLE_ROWS,
    HIDDEN_ROWS,
    TOTAL_ROWS,
    PIECE_TYPES,
    PIECE_COLORS,
    SHAPES,
    JLSTZ_KICKS,
    I_KICKS,
    O_KICKS,
    T_FRONT_CORNERS,
    LOCK_DELAY_MS,
    MAX_LOCK_MOVES,
    NEXT_QUEUE_SIZE,
    SCORE_MULTIPLIER,
    APP_VERSION,
    MAX_GARBAGE_PER_RISE,
    VERSUS_COMBO_TABLE,
    VERSUS_RULESETS,
    MODES,
    getGravityMs
  };
});
