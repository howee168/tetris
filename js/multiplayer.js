(function (root) {
  'use strict';

  const STUN_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  const PLAYER_ID_SESSION_KEY = 'neon_tetris_session_pid_v1';

  function getOrCreatePlayerId() {
    try {
      let id = sessionStorage.getItem(PLAYER_ID_SESSION_KEY);
      if (id && /^[A-Za-z0-9_-]{6,48}$/.test(id)) return id;
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      id = 'p_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem(PLAYER_ID_SESSION_KEY, id);
      return id;
    } catch (_) {
      return 'p_' + Math.random().toString(36).slice(2, 14);
    }
  }

  class TetrisMultiplayer {
    constructor(callbacks) {
      const cb = callbacks || {};
      this.onRoomUpdate = cb.onRoomUpdate || function () {};
      this.onConnectionChange = cb.onConnectionChange || function () {};
      this.onEvent = cb.onEvent || function () {};
      this.onOpponentBoard = cb.onOpponentBoard || function () {};
      this.onError = cb.onError || function () {};

      this.playerId = getOrCreatePlayerId();
      this.code = null;
      this.role = null; // 'host' | 'guest'
      this.room = null;
      this.active = false;

      this.transport = 'idle'; // 'idle' | 'signaling' | 'p2p' | 'relay'
      this.pingMs = null;

      this.pc = null;
      this.dc = null;
      this.remoteSdpApplied = false;
      this.offerStarted = false;
      this.peerLeftNotified = false;

      this.sinceIce = 0;
      this.sinceEvent = 0;
      this.lastBoardSeq = 0;
      this.localEventSeq = 0;
      this.localBoardSeq = 0;

      this.outboundIce = [];
      this.iceFlushTimer = null;
      this.pendingRelayEvents = [];
      this.pendingRelayBoard = null;
      this.relayFlushInFlight = false;

      this.pollTimer = null;
      this.pollInFlight = false;
      this.p2pFallbackTimer = null;
      this.pingTimer = null;
      this.lastBoardSentAt = 0;
    }

    isHosted() {
      return window.location.protocol !== 'file:';
    }

    async apiPost(payload, keepalive) {
      const res = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
        keepalive: Boolean(keepalive)
      });
      const data = await res.json().catch(() => ({ ok: false, error: 'Invalid server response' }));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return data;
    }

    async apiPoll() {
      const params = new URLSearchParams({
        code: this.code,
        playerId: this.playerId,
        sinceIce: String(this.sinceIce),
        sinceEvent: String(this.sinceEvent),
        lastBoardSeq: String(this.lastBoardSeq)
      });
      const res = await fetch(`/api/room?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({ ok: false, error: 'Invalid server response' }));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return data;
    }

    resetSessionState() {
      this.clearTimers();
      if (this.dc) {
        try { this.dc.close(); } catch (_) {}
        this.dc = null;
      }
      if (this.pc) {
        try { this.pc.close(); } catch (_) {}
        this.pc = null;
      }
      this.remoteSdpApplied = false;
      this.offerStarted = false;
      this.peerLeftNotified = false;
      this.sinceIce = 0;
      this.sinceEvent = 0;
      this.lastBoardSeq = 0;
      this.outboundIce = [];
      this.pendingRelayEvents = [];
      this.pendingRelayBoard = null;
      this.pingMs = null;
      this.transport = 'idle';
    }

    clearTimers() {
      if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; }
      if (this.iceFlushTimer) { clearTimeout(this.iceFlushTimer); this.iceFlushTimer = null; }
      if (this.p2pFallbackTimer) { clearTimeout(this.p2pFallbackTimer); this.p2pFallbackTimer = null; }
      if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    }

    async createRoom(nickname, settings) {
      if (!this.isHosted()) {
        throw new Error('Online rooms require opening the hosted Vercel URL.');
      }
      this.resetSessionState();
      const data = await this.apiPost({
        action: 'create',
        playerId: this.playerId,
        nickname,
        settings
      });
      this.code = data.code;
      this.role = 'host';
      this.room = data.room;
      this.active = true;
      this.transport = 'signaling';
      this.onRoomUpdate(this.room, this.role);
      this.onConnectionChange({ transport: 'signaling', status: 'waiting', pingMs: null });
      this.startPolling(750);
      return data;
    }

    async joinRoom(code, nickname) {
      if (!this.isHosted()) {
        throw new Error('Online rooms require opening the hosted Vercel URL.');
      }
      this.resetSessionState();
      const cleanCode = String(code || '').trim().toUpperCase();
      const data = await this.apiPost({
        action: 'join',
        code: cleanCode,
        playerId: this.playerId,
        nickname
      });
      this.code = data.code;
      this.role = data.role;
      this.room = data.room;
      this.active = true;
      this.transport = 'signaling';
      this.onRoomUpdate(this.room, this.role);
      this.onConnectionChange({ transport: 'signaling', status: 'connecting', pingMs: null });
      this.startP2PFallbackTimer();
      this.startPolling(650);
      return data;
    }

    async updateSettings(settings) {
      if (!this.active || this.role !== 'host' || !this.code) return;
      if (this.room) {
        this.room.settings = settings;
      }
      this.sendEvent('settings', settings);
      try {
        await this.apiPost({
          action: 'settings',
          code: this.code,
          playerId: this.playerId,
          settings
        });
      } catch (_) {}
    }

    leaveRoom() {
      if (!this.active || !this.code) {
        this.resetSessionState();
        this.active = false;
        this.code = null;
        this.role = null;
        this.room = null;
        return;
      }
      const code = this.code;
      try {
        if (this.dc && this.dc.readyState === 'open') {
          this.dc.send(JSON.stringify({ kind: 'event', seq: ++this.localEventSeq, type: 'leave', data: null }));
        }
      } catch (_) {}
      this.apiPost({ action: 'leave', code, playerId: this.playerId }, true).catch(() => {});
      this.resetSessionState();
      this.active = false;
      this.code = null;
      this.role = null;
      this.room = null;
      this.onConnectionChange({ transport: 'idle', status: 'disconnected', pingMs: null });
    }

    startPolling(intervalMs) {
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.pollOnce();
      this.pollTimer = setInterval(() => this.pollOnce(), intervalMs);
    }

    async pollOnce() {
      if (!this.active || !this.code || this.pollInFlight) return;
      this.pollInFlight = true;
      try {
        const res = await this.apiPoll();
        const prevGuestId = this.room && this.room.guest ? this.room.guest.id : null;
        this.room = res.room;
        this.onRoomUpdate(this.room, this.role);

        // Check peer departure (emit once per disconnect)
        const peerLeft = this.role === 'host' ? this.room.guestLeft : this.room.hostLeft;
        if (peerLeft && !this.peerLeftNotified) {
          this.peerLeftNotified = true;
          this.onEvent({ type: 'peerLeft', data: null });
        } else if (!peerLeft) {
          this.peerLeftNotified = false;
        }

        // Host initiates WebRTC Offer as soon as a guest joins
        const hasGuest = Boolean(this.room.guest && !this.room.guestLeft);
        if (this.role === 'host' && hasGuest && (!this.offerStarted || (prevGuestId && prevGuestId !== this.room.guest.id))) {
          this.offerStarted = true;
          this.onConnectionChange({ transport: 'signaling', status: 'connecting', pingMs: null });
          this.startP2PFallbackTimer();
          this.startHostWebRTC();
        }

        const peer = res.peer || {};

        // Process WebRTC SDP
        if (peer.sdp && !this.remoteSdpApplied && this.transport !== 'p2p') {
          if (this.role === 'guest' && peer.sdp.type === 'offer') {
            this.remoteSdpApplied = true;
            await this.handleGuestOffer(peer.sdp);
          } else if (this.role === 'host' && peer.sdp.type === 'answer' && this.pc) {
            this.remoteSdpApplied = true;
            await this.pc.setRemoteDescription(new RTCSessionDescription(peer.sdp));
          }
        }

        // Process WebRTC ICE candidates
        if (Array.isArray(peer.ice) && peer.ice.length > 0) {
          this.sinceIce = peer.iceTotal || (this.sinceIce + peer.ice.length);
          if (this.pc) {
            for (const cand of peer.ice) {
              try {
                await this.pc.addIceCandidate(new RTCIceCandidate(cand));
              } catch (_) {}
            }
          }
        }

        // Process Relay events (always process unseen events so handshake/ready never stalls)
        if (Array.isArray(peer.events) && peer.events.length > 0) {
          for (const ev of peer.events) {
            if (ev.seq > this.sinceEvent) {
              this.sinceEvent = ev.seq;
              this.onEvent({ type: ev.type, data: ev.data });
            }
          }
        }

        // Process Relay board snapshot
        if (peer.latestBoard && peer.latestBoard.seq > this.lastBoardSeq) {
          this.lastBoardSeq = peer.latestBoard.seq;
          this.onOpponentBoard(peer.latestBoard);
        }

        // If in relay mode and we have outbound queued data, flush it
        if (this.transport === 'relay' && (this.pendingRelayEvents.length > 0 || this.pendingRelayBoard)) {
          this.flushRelayOutbound();
        }
      } catch (err) {
        if (this.active) {
          this.onError(err.message || 'Connection poll error');
        }
      } finally {
        this.pollInFlight = false;
      }
    }

    setupPeerConnection() {
      if (this.pc) {
        try { this.pc.close(); } catch (_) {}
      }
      if (typeof RTCPeerConnection === 'undefined') {
        this.activateRelayFallback();
        return null;
      }

      const pc = new RTCPeerConnection(STUN_CONFIG);
      this.pc = pc;

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          this.outboundIce.push(e.candidate.toJSON ? e.candidate.toJSON() : e.candidate);
          if (!this.iceFlushTimer) {
            this.iceFlushTimer = setTimeout(() => {
              this.iceFlushTimer = null;
              this.flushIceCandidates();
            }, 140);
          }
        }
      };

      pc.onconnectionstatechange = () => {
        if (!this.active) return;
        const st = pc.connectionState;
        if (st === 'failed' || st === 'disconnected') {
          if (this.transport !== 'relay') {
            this.activateRelayFallback();
          }
        }
      };

      return pc;
    }

    async flushIceCandidates() {
      if (!this.active || !this.code || this.outboundIce.length === 0) return;
      const batch = this.outboundIce.splice(0, 20);
      try {
        await this.apiPost({
          action: 'signal',
          code: this.code,
          playerId: this.playerId,
          ice: batch
        });
      } catch (_) {}
    }

    attachDataChannel(dc) {
      this.dc = dc;
      dc.onopen = () => {
        if (!this.active) return;
        if (this.p2pFallbackTimer) {
          clearTimeout(this.p2pFallbackTimer);
          this.p2pFallbackTimer = null;
        }
        this.transport = 'p2p';
        // Stop fast signaling poll; keep light 8s room metadata check only
        this.startPolling(8000);
        this.onConnectionChange({ transport: 'p2p', status: 'connected', pingMs: this.pingMs });

        // Flush any queued events immediately over P2P
        if (this.pendingRelayEvents.length > 0) {
          const toSend = this.pendingRelayEvents.splice(0);
          for (const ev of toSend) {
            try {
              dc.send(JSON.stringify({ kind: 'event', seq: ev.seq, type: ev.type, data: ev.data }));
            } catch (_) {}
          }
        }

        // Start ping loop for latency display
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (this.dc && this.dc.readyState === 'open') {
            try {
              this.dc.send(JSON.stringify({ kind: 'ping', t: Date.now() }));
            } catch (_) {}
          }
        }, 2500);
      };

      dc.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (!msg || typeof msg !== 'object') return;
          if (msg.kind === 'ping') {
            dc.send(JSON.stringify({ kind: 'pong', t: msg.t }));
          } else if (msg.kind === 'pong') {
            const rtt = Math.max(1, Date.now() - Number(msg.t || Date.now()));
            this.pingMs = rtt;
            this.onConnectionChange({ transport: 'p2p', status: 'connected', pingMs: rtt });
          } else if (msg.kind === 'board') {
            this.onOpponentBoard(msg.payload);
          } else if (msg.kind === 'event') {
            if (msg.seq && msg.seq > this.sinceEvent) {
              this.sinceEvent = msg.seq;
            }
            if (msg.type === 'leave') {
              this.onEvent({ type: 'peerLeft', data: null });
            } else {
              this.onEvent({ type: msg.type, data: msg.data });
            }
          }
        } catch (_) {}
      };

      dc.onclose = () => {
        if (this.active && this.transport === 'p2p') {
          this.activateRelayFallback();
        }
      };
    }

    async startHostWebRTC() {
      const pc = this.setupPeerConnection();
      if (!pc) return;
      const dc = pc.createDataChannel('tetris', { ordered: true });
      this.attachDataChannel(dc);

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await this.apiPost({
          action: 'signal',
          code: this.code,
          playerId: this.playerId,
          sdp: { type: offer.type, sdp: offer.sdp }
        });
      } catch (_) {
        this.activateRelayFallback();
      }
    }

    async handleGuestOffer(offerSdp) {
      const pc = this.setupPeerConnection();
      if (!pc) return;
      pc.ondatachannel = (e) => {
        this.attachDataChannel(e.channel);
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offerSdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await this.apiPost({
          action: 'signal',
          code: this.code,
          playerId: this.playerId,
          sdp: { type: answer.type, sdp: answer.sdp }
        });
      } catch (_) {
        this.activateRelayFallback();
      }
    }

    startP2PFallbackTimer() {
      if (this.p2pFallbackTimer) clearTimeout(this.p2pFallbackTimer);
      this.p2pFallbackTimer = setTimeout(() => {
        if (this.active && this.transport !== 'p2p') {
          this.activateRelayFallback();
        }
      }, 6000);
    }

    activateRelayFallback() {
      if (!this.active || this.transport === 'relay') return;
      this.transport = 'relay';
      if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
      this.pingMs = null;
      this.onConnectionChange({ transport: 'relay', status: 'connected', pingMs: null });
      this.startPolling(320);
      this.flushRelayOutbound();
    }

    sendEvent(type, data) {
      if (!this.active) return;
      const seq = ++this.localEventSeq;
      if (this.transport === 'p2p' && this.dc && this.dc.readyState === 'open') {
        try {
          this.dc.send(JSON.stringify({ kind: 'event', seq, type, data }));
          return;
        } catch (_) {}
      }
      this.pendingRelayEvents.push({ seq, type, data });
      this.flushRelayOutbound();
    }

    sendBoard(payload) {
      if (!this.active) return;
      const now = performance.now();
      const minInterval = this.transport === 'p2p' ? 75 : 280;
      if (now - this.lastBoardSentAt < minInterval) return;
      this.lastBoardSentAt = now;

      const enriched = { ...payload, seq: ++this.localBoardSeq };
      if (this.transport === 'p2p' && this.dc && this.dc.readyState === 'open') {
        try {
          this.dc.send(JSON.stringify({ kind: 'board', payload: enriched }));
          return;
        } catch (_) {}
      }
      this.pendingRelayBoard = enriched;
    }

    async flushRelayOutbound() {
      if (!this.active || !this.code || this.relayFlushInFlight) return;
      if (this.pendingRelayEvents.length === 0 && !this.pendingRelayBoard) return;
      this.relayFlushInFlight = true;
      const events = this.pendingRelayEvents.splice(0, 20);
      const latestBoard = this.pendingRelayBoard;
      this.pendingRelayBoard = null;
      try {
        await this.apiPost({
          action: 'relay',
          code: this.code,
          playerId: this.playerId,
          events: events.length ? events : undefined,
          latestBoard: latestBoard || undefined
        });
      } catch (_) {
        // Re-queue reliable events on transient error
        if (events.length) {
          this.pendingRelayEvents = events.concat(this.pendingRelayEvents).slice(-40);
        }
      } finally {
        this.relayFlushInFlight = false;
      }
    }
  }

  root.TetrisMultiplayer = TetrisMultiplayer;
})(typeof self !== 'undefined' ? self : this);
