// One independently reconnecting socket per channel. Never log token-bearing URLs.
export function createRealtimeSocket({ orgId, channel, onEvent, onStatus = () => {},
  getToken = () => localStorage.getItem('access_token'),
  baseUrl = import.meta.env?.VITE_WS_BASE_URL || 'ws://127.0.0.1:8000',
  WebSocketImpl = globalThis.WebSocket, schedule = setTimeout, cancel = clearTimeout,
}) {
  if (!['live-map', 'alerts'].includes(channel)) throw new Error('Invalid realtime channel');
  let socket, timer, stopped = false, attempt = 0;
  const expected = channel === 'alerts' ? 'safety_alert' : 'live_map_update';
  const retry = () => {
    if (stopped || timer != null) return;
    onStatus('reconnecting');
    timer = schedule(() => { timer = null; connect(); }, Math.min(30000, 1000 * 2 ** Math.min(attempt++, 5)));
  };
  function connect() {
    if (stopped) return;
    const token = getToken();
    if (!token || !orgId) { onStatus('disconnected'); return; }
    try {
      const url = new URL(`${baseUrl.replace(/\/+$/, '')}/ws/org/${encodeURIComponent(orgId)}/${channel}/`);
      if (!['ws:', 'wss:'].includes(url.protocol)) throw new Error('Invalid WS protocol');
      url.searchParams.set('token', token);
      onStatus('connecting');
      const current = new WebSocketImpl(url.href);
      socket = current;
      current.onopen = () => { if (!stopped && socket === current) { attempt = 0; onStatus('connected'); } };
      current.onmessage = ({ data }) => {
        if (stopped || socket !== current) return;
        let msg;
        try { msg = JSON.parse(data); } catch { return; }
        if (msg?.event === expected && msg.data && typeof msg.data === 'object' && !Array.isArray(msg.data)) onEvent(msg.data);
      };
      current.onerror = () => { if (!stopped && socket === current) onStatus('reconnecting'); };
      current.onclose = () => { if (!stopped && socket === current) { socket = null; retry(); } };
    } catch { retry(); }
  }
  connect();
  return () => {
    stopped = true;
    if (timer != null) cancel(timer);
    timer = null;
    if (socket) {
      const current = socket; socket = null;
      current.onopen = current.onmessage = current.onerror = current.onclose = null;
      current.close();
    }
  };
}

export function createSiren() {
  let context, oscillator;
  function stop() { if (oscillator) { try { oscillator.stop(); } catch {} oscillator = null; } }
  return {
    async enable() {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) return false;
      try { if (!context || context.state === 'closed') context = new Audio(); await context.resume(); return context.state === 'running'; }
      catch { return false; }
    },
    play() {
      if (context?.state !== 'running') return false;
      stop();
      const now = context.currentTime;
      const osc = context.createOscillator(); const gain = context.createGain();
      osc.type = 'triangle'; gain.gain.setValueAtTime(0.09, now);
      for (let i = 0; i < 6; i++) osc.frequency.setValueAtTime(i % 2 ? 620 : 940, now + i * 0.3);
      gain.gain.linearRampToValueAtTime(0, now + 1.8);
      osc.connect(gain); gain.connect(context.destination); oscillator = osc;
      osc.onended = () => { osc.disconnect(); gain.disconnect(); if (oscillator === osc) oscillator = null; };
      osc.start(now); osc.stop(now + 1.85); return true;
    },
    stop,
    dispose() { stop(); if (context && context.state !== 'closed') context.close().catch(() => {}); context = null; },
  };
}
