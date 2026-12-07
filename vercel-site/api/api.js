const store = require('./_store');
const { API_SECRET, SLOT_MAP, encryptResponse, hmacHex, safeEqualHex } = require('./_crypto');

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  try {
    if (req.method !== 'POST') {
      return res.status(404).end(JSON.stringify({ e: 1 }));
    }

    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (_) { body = null; }
    }
    if (!body || typeof body !== 'object') {
      return res.status(400).end(JSON.stringify({ e: 2 }));
    }

    const ts        = String(body.ts || '');
    const nonce     = String(body.nonce || '');
    const sig       = String(body.sig || '');
    const device_id = String(body.device_id || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'unknown';
    const model     = String(body.model || 'Unknown').slice(0, 64);
    const android   = String(body.android || '?').slice(0, 32);
    const arch      = String(body.arch || 'arm64-v8a').slice(0, 32);
    const version   = String(body.version || '2.0').slice(0, 16);

    if (!ts || !nonce || !sig) {
      return res.status(403).end(JSON.stringify({ e: 3 }));
    }

    const expectedSig = hmacHex(`${ts}|${nonce}|${device_id}`, API_SECRET);
    if (!safeEqualHex(expectedSig, sig)) {
      return res.status(403).end(JSON.stringify({ e: 4 }));
    }

    const fwd = req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '';
    const ip = (typeof fwd === 'string' && fwd) ? fwd.split(',')[0].trim() : (req.socket?.remoteAddress || '0.0.0.0');

    const settings = await store.getSettings();
    const devices  = await store.getDevices();
    const nowStr   = new Date().toISOString().replace('T', ' ').slice(0, 19);

    if (!devices[device_id]) {
      devices[device_id] = {
        device_id, model, android, arch, version, ip,
        runs: 1, first_seen: nowStr, last_seen: nowStr, banned: false
      };
    } else {
      devices[device_id].model     = model;
      devices[device_id].android   = android;
      devices[device_id].version   = version;
      devices[device_id].ip        = ip;
      devices[device_id].runs      = (devices[device_id].runs || 0) + 1;
      devices[device_id].last_seen = nowStr;
    }
    await store.saveDevices(devices);

    settings.total_runs = (settings.total_runs || 0) + 1;
    await store.saveSettings(settings);

    const isBanned = Boolean(devices[device_id].banned);
    const isKilled = Boolean(settings.kill_switch);
    let isExpired  = Boolean(settings.expiry_enabled);
    if (!isExpired && settings.expiry_date) {
      const expMs = Date.parse(settings.expiry_date);
      if (!Number.isNaN(expMs) && Date.now() >= expMs) {
        isExpired = true;
      }
    }

    let payload;
    if (isKilled) {
      payload = { status: 'KILLED', message: 'NEXO MODS is currently disabled by administrator.' };
    } else if (isBanned) {
      payload = { status: 'BANNED', message: `Device (${device_id}) banned.` };
    } else if (isExpired) {
      payload = {
        status: 'EXPIRED',
        telegram: settings.telegram_url || 'https://t.me/NEXOxMODS',
        message: 'Build expired! Redirecting to Telegram...'
      };
    } else {
      const offsetsRaw = await store.getOffsets();
      const slots = {};
      for (const [name, hexVal] of Object.entries(offsetsRaw)) {
        if (SLOT_MAP[name] !== undefined) {
          slots[String(SLOT_MAP[name])] = hexVal;
        }
      }
      payload = {
        status: 'OK',
        notice: settings.notice || '',
        slots
      };
    }

    const enc = encryptResponse(JSON.stringify(payload), API_SECRET, nonce);
    return res.status(200).end(JSON.stringify({ d: enc }));
  } catch (err) {
    return res.status(500).end(JSON.stringify({ e: 5, msg: String(err && err.message ? err.message : err) }));
  }
};
