const fs = require('fs');
const TMP_FILE = '/tmp/nexo_store.json';

function getRedisCreds() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  return (url && token) ? { url: url.replace(/\/$/, ''), token } : null;
}

function defaultSettings() {
  return {
    expiry_enabled: false,
    expiry_date: '',
    telegram_url: 'https://t.me/NEXOxMODS',
    kill_switch: false,
    notice: 'Welcome to NEXO MODS Cloud!',
    total_runs: 0,
    updated_at: new Date().toISOString()
  };
}

function normalizeObj(val, fallback) {
  if (typeof val === 'string') {
    try { val = JSON.parse(val); } catch (_) { return fallback; }
  }
  if (typeof val === 'string') {
    try { val = JSON.parse(val); } catch (_) { return fallback; }
  }
  return (val && typeof val === 'object' && !Array.isArray(val)) ? val : fallback;
}

async function redisGet(key, fallback) {
  const creds = getRedisCreds();
  if (!creds) {
    try {
      if (fs.existsSync(TMP_FILE)) {
        const all = JSON.parse(fs.readFileSync(TMP_FILE, 'utf8'));
        return all[key] !== undefined ? normalizeObj(all[key], fallback) : fallback;
      }
    } catch (_) {}
    return fallback;
  }
  try {
    const res = await fetch(`${creds.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${creds.token}` }
    });
    const data = await res.json();
    if (data && data.result !== null && data.result !== undefined) {
      return normalizeObj(data.result, fallback);
    }
  } catch (_) {}
  return fallback;
}

async function redisSet(key, val) {
  const creds = getRedisCreds();
  if (!creds) {
    let all = {};
    try {
      if (fs.existsSync(TMP_FILE)) all = JSON.parse(fs.readFileSync(TMP_FILE, 'utf8'));
    } catch (_) {}
    all[key] = val;
    fs.writeFileSync(TMP_FILE, JSON.stringify(all));
    return true;
  }
  const res = await fetch(creds.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(['SET', key, JSON.stringify(val)])
  });
  return res.ok;
}

module.exports = {
  hasPersistentDb: () => Boolean(getRedisCreds()),
  getSettings: () => redisGet('nexo:settings', defaultSettings()),
  saveSettings: (s) => redisSet('nexo:settings', s),
  getOffsets: () => redisGet('nexo:offsets', {}),
  saveOffsets: (o) => redisSet('nexo:offsets', o),
  getDevices: () => redisGet('nexo:devices', {}),
  saveDevices: (d) => redisSet('nexo:devices', d)
};
