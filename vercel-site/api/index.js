const querystring = require('querystring');
const store = require('./_store');
const { API_SECRET, ADMIN_PASSWORD, hmacHex, safeEqualHex } = require('./_crypto');

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function getAuthToken() {
  return hmacHex('nexo-admin-session', API_SECRET + '|' + ADMIN_PASSWORD);
}

function isAuthed(req) {
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/nexo_sess=([a-f0-9]+)/);
  return m ? safeEqualHex(m[1], getAuthToken()) : false;
}

function readRawBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    if (typeof req.body === 'string') return resolve(querystring.parse(req.body));
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(querystring.parse(data)));
  });
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');

  if (req.url && req.url.includes('logout=1')) {
    res.setHeader('Set-Cookie', 'nexo_sess=; Path=/; HttpOnly; Max-Age=0');
    res.writeHead(302, { Location: '/' });
    return res.end();
  }

  let flash = '';
  let loginError = '';
  let form = {};

  if (req.method === 'POST') {
    form = await readRawBody(req);
    if (form.login_pass !== undefined) {
      if (String(form.login_pass) === ADMIN_PASSWORD) {
        res.setHeader('Set-Cookie', `nexo_sess=${getAuthToken()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);
        res.writeHead(302, { Location: '/' });
        return res.end();
      } else {
        loginError = 'Invalid password!';
      }
    }
  }

  const authed = isAuthed(req);

  if (authed && req.method === 'POST') {
    const action = form.action || '';
    if (action === 'save_settings') {
      const settings = await store.getSettings();
      settings.expiry_enabled = Boolean(form.expiry_enabled);
      settings.kill_switch    = Boolean(form.kill_switch);
      settings.expiry_date    = String(form.expiry_date || '').trim();
      settings.telegram_url   = String(form.telegram_url || 'https://t.me/NEXOxMODS').trim();
      settings.notice         = String(form.notice || '').trim();
      settings.updated_at     = new Date().toISOString();
      await store.saveSettings(settings);
      flash = 'Settings saved successfully!';
    } else if (action === 'save_offsets') {
      const hppText = String(form.offsets_hpp || '');
      const parsed = {};
      for (const line of hppText.split(/\r?\n/)) {
        let m = line.match(/constexpr\s+uintptr_t\s+([A-Za-z0-9_]+)\s*=\s*(0x[0-9A-Fa-f]+|[0-9]+)\s*;/);
        if (m) {
          parsed[m[1]] = m[2];
        } else {
          m = line.match(/constexpr\s+uintptr_t\s+([A-Za-z0-9_]+)\s*=\s*([A-Za-z0-9_]+)\s*;/);
          if (m && parsed[m[2]]) parsed[m[1]] = parsed[m[2]];
        }
      }
      const cnt = Object.keys(parsed).length;
      if (cnt > 0) {
        await store.saveOffsets(parsed);
        flash = `Parsed & encrypted ${cnt} offsets!`;
      } else {
        flash = 'No valid constexpr uintptr_t offsets found!';
      }
    } else if (action === 'toggle_ban') {
      const did = String(form.device_id || '');
      const devices = await store.getDevices();
      if (devices[did]) {
        devices[did].banned = !devices[did].banned;
        await store.saveDevices(devices);
        flash = `Updated ban status for ${did}`;
      }
    } else if (action === 'clear_devices') {
      await store.saveDevices({});
      flash = 'Device telemetry cleared.';
    }
  }

  const settings = await store.getSettings();
  const offsets  = await store.getOffsets();
  const devices  = await store.getDevices();
  const devList  = Object.values(devices).reverse();
  const hasDb    = store.hasPersistentDb();

  const statusText = settings.kill_switch ? 'KILLED' : (settings.expiry_enabled ? 'EXPIRED' : 'ACTIVE');
  const statusCol  = (settings.kill_switch || settings.expiry_enabled) ? 'var(--danger)' : 'var(--ok)';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>NEXO MODS — Vercel Cloud Panel</title>
<style>
  :root { --bg:#0b0e17; --card:#121726; --border:rgba(0,217,255,0.22); --accent:#00d9ff; --accent2:#7b42ff; --text:#eaf0ff; --muted:#8b9bb4; --danger:#ff3b5c; --ok:#23f091; }
  * { box-sizing:border-box; font-family:'Segoe UI',system-ui,sans-serif; }
  body { margin:0; background:radial-gradient(circle at top right,#161d36,var(--bg) 60%); color:var(--text); min-height:100vh; }
  .container { max-width:1180px; margin:0 auto; padding:24px; }
  .topbar { display:flex; justify-content:space-between; align-items:center; padding:16px 22px; background:var(--card); border:1px solid var(--border); border-radius:16px; margin-bottom:22px; }
  .brand { font-size:22px; font-weight:800; letter-spacing:1px; background:linear-gradient(90deg,var(--accent),var(--accent2)); -webkit-background-clip:text; -webkit-text-fill-color:transparent; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:16px; margin-bottom:22px; }
  .stat { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:18px; }
  .stat .lbl { color:var(--muted); font-size:13px; text-transform:uppercase; }
  .stat .val { font-size:28px; font-weight:700; margin-top:6px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:16px; padding:22px; margin-bottom:22px; }
  h2 { margin:0 0 16px 0; font-size:18px; color:var(--accent); }
  label { display:block; font-size:13px; color:var(--muted); margin-bottom:6px; margin-top:12px; }
  input[type=text],input[type=password],textarea { width:100%; padding:11px 14px; border-radius:10px; border:1px solid rgba(255,255,255,0.12); background:#0b0e17; color:var(--text); font-size:14px; outline:none; }
  textarea { font-family:Consolas,monospace; min-height:190px; resize:vertical; }
  .btn { padding:10px 18px; border:none; border-radius:10px; font-weight:600; cursor:pointer; background:linear-gradient(90deg,var(--accent),var(--accent2)); color:#fff; font-size:14px; }
  .btn-danger { background:var(--danger); }
  .btn-sm { padding:6px 12px; font-size:12px; }
  .switch-row { display:flex; align-items:center; gap:10px; margin-top:12px; }
  .flash { background:rgba(35,240,145,0.14); border:1px solid var(--ok); color:var(--ok); padding:12px 16px; border-radius:12px; margin-bottom:18px; }
  .warn { background:rgba(255,180,0,0.12); border:1px solid #ffb400; color:#ffd060; padding:12px 16px; border-radius:12px; margin-bottom:18px; font-size:13px; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th,td { text-align:left; padding:10px 12px; border-bottom:1px solid rgba(255,255,255,0.07); }
  th { color:var(--muted); font-weight:600; }
  .badge { padding:3px 9px; border-radius:20px; font-size:11px; font-weight:700; }
  .b-ok { background:rgba(35,240,145,0.18); color:var(--ok); }
  .b-bad { background:rgba(255,59,92,0.18); color:var(--danger); }
  .two-col { display:grid; grid-template-columns:1fr 1fr; gap:20px; }
  @media(max-width:820px){ .two-col { grid-template-columns:1fr; } }
</style>
</head>
<body>
<div class="container">
${!authed ? `
  <div class="card" style="max-width:420px;margin:80px auto;">
    <div class="brand" style="margin-bottom:14px;">NEXO MODS CLOUD</div>
    <p style="color:var(--muted);font-size:14px;">Sign in to manage offsets, expiry, and device telemetry.</p>
    ${loginError ? `<p style="color:var(--danger);">${esc(loginError)}</p>` : ''}
    <form method="post">
      <label>Admin Password</label>
      <input type="password" name="login_pass" required placeholder="Enter admin password">
      <br><br>
      <button class="btn" style="width:100%;">Unlock Panel</button>
    </form>
  </div>
` : `
  <div class="topbar">
    <div class="brand">NEXO MODS • VERCEL CLOUD</div>
    <a href="/?logout=1" class="btn btn-danger btn-sm" style="text-decoration:none;">Logout</a>
  </div>
  ${!hasDb ? `<div class="warn"><b>Note:</b> Running in temporary <code>/tmp</code> mode. For permanent storage across restarts, add <b>Upstash Redis</b> (free) in Vercel Dashboard → Storage → Connect Store.</div>` : ''}
  ${flash ? `<div class="flash">${esc(flash)}</div>` : ''}
  <div class="grid">
    <div class="stat"><div class="lbl">Total Launches</div><div class="val">${Number(settings.total_runs || 0)}</div></div>
    <div class="stat"><div class="lbl">Unique Devices</div><div class="val">${devList.length}</div></div>
    <div class="stat"><div class="lbl">Loaded Offsets</div><div class="val">${Object.keys(offsets).length}</div></div>
    <div class="stat"><div class="lbl">Build Status</div><div class="val" style="color:${statusCol};">${statusText}</div></div>
  </div>
  <div class="two-col">
    <div class="card">
      <h2>Expiry &amp; Telegram Redirect</h2>
      <form method="post">
        <input type="hidden" name="action" value="save_settings">
        <div class="switch-row">
          <input type="checkbox" id="exp" name="expiry_enabled" ${settings.expiry_enabled ? 'checked' : ''}>
          <label for="exp" style="margin:0;color:var(--text);"><b>Force Expiry ON</b> (Redirects NEXO.sh to Telegram &amp; exits)</label>
        </div>
        <div class="switch-row">
          <input type="checkbox" id="kill" name="kill_switch" ${settings.kill_switch ? 'checked' : ''}>
          <label for="kill" style="margin:0;color:var(--danger);"><b>Global Kill Switch</b> (Blocks all runs immediately)</label>
        </div>
        <label>Telegram Channel Link</label>
        <input type="text" name="telegram_url" value="${esc(settings.telegram_url)}">
        <label>Auto-Expiry Date/Time (Optional, ISO e.g. 2026-12-31T23:59:59Z)</label>
        <input type="text" name="expiry_date" value="${esc(settings.expiry_date)}">
        <label>Cloud Notice</label>
        <input type="text" name="notice" value="${esc(settings.notice)}">
        <br><br>
        <button class="btn">Save Cloud Settings</button>
      </form>
    </div>
    <div class="card">
      <h2>Paste Offsets.hpp</h2>
      <form method="post">
        <input type="hidden" name="action" value="save_offsets">
        <label>Paste Offsets.hpp Content</label>
        <textarea name="offsets_hpp" placeholder="constexpr uintptr_t GameFacade = 0xAD68E18;&#10;..."></textarea>
        <br><br>
        <button class="btn">Parse &amp; Encrypt Offsets</button>
      </form>
    </div>
  </div>
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <h2 style="margin:0;">Device Telemetry &amp; IP Logs (${devList.length})</h2>
      <form method="post" onsubmit="return confirm('Clear all device logs?');">
        <input type="hidden" name="action" value="clear_devices">
        <button class="btn btn-danger btn-sm">Clear Logs</button>
      </form>
    </div>
    <div style="overflow-x:auto;">
      <table>
        <thead><tr><th>Device ID</th><th>Model</th><th>Android</th><th>Public IP</th><th>Runs</th><th>Last Seen</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${devList.length === 0 ? `<tr><td colspan="8" style="color:var(--muted);">No devices connected yet.</td></tr>` : devList.map(d => `
            <tr>
              <td><code>${esc(d.device_id)}</code></td>
              <td>${esc(d.model)}</td>
              <td>${esc(d.android)}</td>
              <td>${esc(d.ip)}</td>
              <td>${Number(d.runs || 0)}</td>
              <td>${esc(d.last_seen)}</td>
              <td>${d.banned ? '<span class="badge b-bad">BANNED</span>' : '<span class="badge b-ok">ACTIVE</span>'}</td>
              <td>
                <form method="post" style="margin:0;">
                  <input type="hidden" name="action" value="toggle_ban">
                  <input type="hidden" name="device_id" value="${esc(d.device_id)}">
                  <button class="btn btn-sm ${d.banned ? '' : 'btn-danger'}">${d.banned ? 'Unban' : 'Ban'}</button>
                </form>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  </div>
`}
</div>
</body>
</html>`;
  res.status(200).send(html);
};

