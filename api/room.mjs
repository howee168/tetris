import { getCache, metric } from '@vercel/functions';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_SEC = 2 * 60 * 60; // 2 hours
const ROOM_TTL_MS = ROOM_TTL_SEC * 1000;
const MAX_ICE_ITEMS = 60;
const MAX_RELAY_EVENTS = 80;

// In-process fallback for local dev or environments without Runtime Cache
const memoryFallback = new Map();

function getRoomCache() {
  try {
    return getCache({ namespace: 'tetris-rooms' });
  } catch (_) {
    return null;
  }
}

async function readRoomKey(key) {
  const cache = getRoomCache();
  if (cache) {
    try {
      const val = await cache.get(key);
      if (val !== null && val !== undefined) {
        return typeof val === 'string' ? JSON.parse(val) : val;
      }
    } catch (err) {
      console.error('[api/room] cache.get error:', err);
    }
  }
  const mem = memoryFallback.get(key);
  if (!mem) return null;
  if (Date.now() > mem.expiresAt) {
    memoryFallback.delete(key);
    return null;
  }
  return mem.data;
}

async function writeRoomKey(key, data) {
  memoryFallback.set(key, { data, expiresAt: Date.now() + ROOM_TTL_MS });
  const cache = getRoomCache();
  if (cache) {
    await cache.set(key, data, { ttl: ROOM_TTL_SEC, name: 'tetris-room-state' });
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate'
    }
  });
}

function sanitizeCode(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toUpperCase();
  return /^[A-Z2-9]{6}$/.test(clean) ? clean : null;
}

function sanitizeId(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim();
  return /^[A-Za-z0-9_-]{6,48}$/.test(clean) ? clean : null;
}

function sanitizeNickname(raw, fallback = 'Player') {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.replace(/[\r\n\t<>]/g, '').trim().slice(0, 18);
  return clean || fallback;
}

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const ruleset = ['guideline', 'classic', 'race'].includes(src.ruleset) ? src.ruleset : 'guideline';
  const bestOf = [1, 3, 5].includes(Number(src.bestOf)) ? Number(src.bestOf) : 3;
  const startLevel = Math.max(1, Math.min(15, Math.floor(Number(src.startLevel) || 1)));
  return { ruleset, bestOf, startLevel };
}

function generateRoomCode() {
  let code = '';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function metaKey(code) {
  return `room:${code}:meta`;
}

function mailboxKey(code, role) {
  return `room:${code}:from-${role}`;
}

function emptyMailbox(now) {
  return {
    updatedAt: now,
    sdp: null,
    ice: [],
    events: [],
    latestBoard: null
  };
}

function isExpired(meta, now) {
  return !meta || now - (meta.updatedAt || meta.createdAt || 0) > ROOM_TTL_MS;
}

export async function GET(request) {
  const startedAt = performance.now();
  try {
    const url = new URL(request.url);
    const code = sanitizeCode(url.searchParams.get('code'));
    const playerId = sanitizeId(url.searchParams.get('playerId'));
    const sinceIce = Math.max(0, parseInt(url.searchParams.get('sinceIce') || '0', 10) || 0);
    const sinceEvent = Math.max(0, parseInt(url.searchParams.get('sinceEvent') || '0', 10) || 0);
    const lastBoardSeq = Math.max(0, parseInt(url.searchParams.get('lastBoardSeq') || '0', 10) || 0);

    if (!code || !playerId) {
      return jsonResponse({ ok: false, error: 'Invalid room code or playerId' }, 400);
    }

    const meta = await readRoomKey(metaKey(code));
    const now = Date.now();
    if (!meta || isExpired(meta, now)) {
      return jsonResponse({ ok: false, error: 'Room not found or expired' }, 404);
    }

    let role = null;
    if (meta.host && meta.host.id === playerId) role = 'host';
    else if (meta.guest && meta.guest.id === playerId) role = 'guest';

    if (!role) {
      return jsonResponse({ ok: false, error: 'Not a member of this room' }, 403);
    }

    const peerRole = role === 'host' ? 'guest' : 'host';
    const peerBox = (await readRoomKey(mailboxKey(code, peerRole))) || emptyMailbox(now);

    const newIce = Array.isArray(peerBox.ice) ? peerBox.ice.slice(sinceIce) : [];
    const newEvents = Array.isArray(peerBox.events)
      ? peerBox.events.filter((ev) => ev && ev.seq > sinceEvent)
      : [];
    const latestBoard =
      peerBox.latestBoard && peerBox.latestBoard.seq > lastBoardSeq ? peerBox.latestBoard : null;

    metric('tetris.room.poll', 1, { outcome: 'success' });
    return jsonResponse({
      ok: true,
      role,
      room: {
        code: meta.code,
        host: meta.host ? { id: meta.host.id, nickname: meta.host.nickname } : null,
        guest: meta.guest ? { id: meta.guest.id, nickname: meta.guest.nickname } : null,
        settings: meta.settings,
        hostLeft: Boolean(meta.hostLeft),
        guestLeft: Boolean(meta.guestLeft),
        updatedAt: meta.updatedAt
      },
      peer: {
        sdp: peerBox.sdp || null,
        iceTotal: Array.isArray(peerBox.ice) ? peerBox.ice.length : 0,
        ice: newIce,
        events: newEvents,
        latestBoard
      }
    });
  } catch (err) {
    console.error('[api/room GET] error:', err);
    metric('tetris.room.poll', 1, { outcome: 'error' });
    return jsonResponse({ ok: false, error: 'Server error reading room' }, 500);
  } finally {
    metric('tetris.room.latency_ms', performance.now() - startedAt, { method: 'GET' });
  }
}

export async function POST(request) {
  const startedAt = performance.now();
  let action = 'unknown';
  try {
    const body = await request.json();
    action = typeof body?.action === 'string' ? body.action : 'unknown';
    const playerId = sanitizeId(body?.playerId);
    if (!playerId) {
      return jsonResponse({ ok: false, error: 'Invalid playerId' }, 400);
    }

    const now = Date.now();

    if (action === 'create') {
      const nickname = sanitizeNickname(body?.nickname, 'Host');
      const settings = sanitizeSettings(body?.settings);
      const code = generateRoomCode();

      const meta = {
        code,
        createdAt: now,
        updatedAt: now,
        host: { id: playerId, nickname },
        guest: null,
        settings,
        hostLeft: false,
        guestLeft: false
      };

      await Promise.all([
        writeRoomKey(metaKey(code), meta),
        writeRoomKey(mailboxKey(code, 'host'), emptyMailbox(now))
      ]);

      metric('tetris.room.action', 1, { action: 'create', outcome: 'success' });
      return jsonResponse({ ok: true, code, role: 'host', room: meta }, 201);
    }

    const code = sanitizeCode(body?.code);
    if (!code) {
      return jsonResponse({ ok: false, error: 'Invalid 6-character room code' }, 400);
    }

    const meta = await readRoomKey(metaKey(code));
    if (!meta || isExpired(meta, now)) {
      return jsonResponse({ ok: false, error: 'Room not found or expired' }, 404);
    }

    if (action === 'join') {
      const nickname = sanitizeNickname(body?.nickname, 'Guest');
      let role = null;

      if (meta.host && meta.host.id === playerId) {
        role = 'host';
        meta.host.nickname = nickname;
        meta.hostLeft = false;
      } else if (!meta.guest || meta.guest.id === playerId || meta.guestLeft) {
        role = 'guest';
        meta.guest = { id: playerId, nickname };
        meta.guestLeft = false;
      } else {
        return jsonResponse({ ok: false, error: 'Room is already full (2/2 players)' }, 409);
      }

      meta.updatedAt = now;
      await Promise.all([
        writeRoomKey(metaKey(code), meta),
        role === 'guest' ? writeRoomKey(mailboxKey(code, 'guest'), emptyMailbox(now)) : Promise.resolve()
      ]);

      metric('tetris.room.action', 1, { action: 'join', outcome: 'success' });
      return jsonResponse({ ok: true, code, role, room: meta });
    }

    let role = null;
    if (meta.host && meta.host.id === playerId) role = 'host';
    else if (meta.guest && meta.guest.id === playerId) role = 'guest';
    if (!role) {
      return jsonResponse({ ok: false, error: 'Not a member of this room' }, 403);
    }

    if (action === 'settings') {
      if (role !== 'host') {
        return jsonResponse({ ok: false, error: 'Only host can change settings' }, 403);
      }
      meta.settings = sanitizeSettings(body?.settings);
      meta.updatedAt = now;
      await writeRoomKey(metaKey(code), meta);
      metric('tetris.room.action', 1, { action: 'settings', outcome: 'success' });
      return jsonResponse({ ok: true, settings: meta.settings });
    }

    if (action === 'leave') {
      if (role === 'host') meta.hostLeft = true;
      else meta.guestLeft = true;
      meta.updatedAt = now;
      await writeRoomKey(metaKey(code), meta);
      metric('tetris.room.action', 1, { action: 'leave', outcome: 'success' });
      return jsonResponse({ ok: true });
    }

    if (action === 'signal' || action === 'relay') {
      const boxPath = mailboxKey(code, role);
      const box = (await readRoomKey(boxPath)) || emptyMailbox(now);

      if (body?.sdp && typeof body.sdp === 'object' && typeof body.sdp.type === 'string' && typeof body.sdp.sdp === 'string') {
        box.sdp = {
          type: body.sdp.type.slice(0, 16),
          sdp: body.sdp.sdp.slice(0, 16384),
          ts: now
        };
      }

      if (Array.isArray(body?.ice) && body.ice.length > 0) {
        if (!Array.isArray(box.ice)) box.ice = [];
        for (const cand of body.ice.slice(0, 20)) {
          if (cand && typeof cand === 'object' && typeof cand.candidate === 'string') {
            box.ice.push(cand);
          }
        }
        if (box.ice.length > MAX_ICE_ITEMS) {
          box.ice = box.ice.slice(-MAX_ICE_ITEMS);
        }
      }

      if (Array.isArray(body?.events) && body.events.length > 0) {
        if (!Array.isArray(box.events)) box.events = [];
        for (const ev of body.events.slice(0, 20)) {
          if (ev && typeof ev === 'object' && typeof ev.type === 'string') {
            box.events.push({
              seq: Number(ev.seq) || now,
              type: ev.type.slice(0, 24),
              data: ev.data !== undefined ? ev.data : null,
              ts: now
            });
          }
        }
        if (box.events.length > MAX_RELAY_EVENTS) {
          box.events = box.events.slice(-MAX_RELAY_EVENTS);
        }
      }

      if (body?.latestBoard && typeof body.latestBoard === 'object') {
        box.latestBoard = {
          seq: Number(body.latestBoard.seq) || now,
          grid: typeof body.latestBoard.grid === 'string' ? body.latestBoard.grid.slice(0, 200) : '',
          score: Number(body.latestBoard.score) || 0,
          lines: Number(body.latestBoard.lines) || 0,
          level: Number(body.latestBoard.level) || 1,
          pendingGarbage: Number(body.latestBoard.pendingGarbage) || 0,
          linesSent: Number(body.latestBoard.linesSent) || 0,
          pps: Number(body.latestBoard.pps) || 0,
          state: typeof body.latestBoard.state === 'string' ? body.latestBoard.state.slice(0, 16) : 'playing'
        };
      }

      box.updatedAt = now;
      await writeRoomKey(boxPath, box);

      metric('tetris.room.action', 1, { action, outcome: 'success' });
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error('[api/room POST] error:', err);
    metric('tetris.room.action', 1, { action, outcome: 'error' });
    return jsonResponse({ ok: false, error: 'Server error handling room request' }, 500);
  } finally {
    metric('tetris.room.latency_ms', performance.now() - startedAt, { method: 'POST', action });
  }
}
