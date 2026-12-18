/* Smart Security System – dashboard client. Every number shown comes from the Flask API / browser camera. */
const ICONS = {
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 camera:'<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>',
 scan:'<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="10" r="2.5"/><path d="M7.5 17c.8-2 2.4-3 4.5-3s3.7 1 4.5 3"/>',
 users:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.5.7 4 2.5 4 6"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7"/>',
 ban:'<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
 bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
 key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 sliders:'<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>', plus:'<path d="M12 5v14M5 12h14"/>',
 check:'<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
 alert:'<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
 shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
 trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
 download:'<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
 chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', activity:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
 'chevron-left':'<path d="M15 6l-6 6 6 6"/>', eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const paintIcons = (root = document) => $$('i[data-i]', root).forEach(el => { el.outerHTML = ic(el.dataset.i); });
const S = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('ss_' + k)); return v ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ss_' + k, JSON.stringify(v)); } catch {} } };
async function api(url, opt) {
  const r = await fetch(url, opt); const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status, data: j });
  return j;
}
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); };
const fmtD = ts => new Date(ts).toLocaleDateString('en-GB'), fmtT = ts => new Date(ts).toLocaleTimeString('en-GB');
const ago = ts => { const s = (Date.now() - new Date(ts)) / 1000; if (s < 45) return 'Just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' hr ago'; return Math.round(s / 86400) + ' d ago'; };
const emit = n => document.dispatchEvent(new CustomEvent(n));
const A = { cam: false, engine: null, stats: null, hasCam: false };
const empty = (icon, t, sub = '') => `<div class="empty">${ic(icon)}<b>${t}</b><span>${sub}</span></div>`;
function openModal(src) {
  let m = $('#modal'); if (!m) { m = document.createElement('div'); m.id = 'modal'; m.className = 'modal'; m.innerHTML = '<div class="box"><button class="x" aria-label="Close">×</button><div class="slot"></div></div>'; document.body.appendChild(m); m.onclick = e => { if (e.target === m || e.target.classList.contains('x')) m.classList.remove('show'); }; }
  $('.slot', m).innerHTML = `<img src="${esc(src)}" alt="Captured image">`; m.classList.add('show');
}
document.addEventListener('click', e => { const t = e.target.closest('[data-view]'); if (t) openModal(t.dataset.view); });

/* ---------- header, stats, status ---------- */
function clockTick() { const d = new Date(); $('#htime').textContent = d.toLocaleTimeString('en-GB'); $('#hdate').textContent = d.toLocaleDateString('en-GB', { weekday:'short', day:'2-digit', month:'short', year:'numeric' }); const ct = $('#camTime'); if (ct) ct.textContent = d.toLocaleDateString('en-GB') + '  ' + d.toLocaleTimeString('en-GB'); }
function countTo(el, to) { const from = +el.dataset.v || 0; el.dataset.v = to; el.classList.remove('skel'); const t0 = performance.now(); const step = t => { const p = Math.min(1, (t - t0) / 700); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
function paintStats() {
  const s = A.stats; if (!s) return;
  $$('[data-stat]').forEach(el => { const k = el.dataset.stat; const v = k === 'cameras' ? (A.cam ? 1 : 0) : s[k]; if (v !== undefined && +el.dataset.v !== v) countTo(el, v); });
  const n = $('#bellN'); n.textContent = s.unread; n.hidden = !s.unread;
  const sys = $('#sys'), dot = $('.dot', sys), tx = $('span', sys);
  if (A.hasCam && !A.cam) { dot.className = 'dot warn'; tx.textContent = 'Camera offline'; } else { dot.className = 'dot ok'; tx.textContent = 'All systems operational'; }
  const et = $('#engineTag'); if (et) { et.textContent = s.engine ? 'Recognition engine: active' : 'Recognition engine: not installed'; et.className = 'badge ' + (s.engine ? 'b-ok' : 'b-warn'); }
  const eng = $('#eng'); if (eng) { eng.textContent = s.engine ? 'Active (face_recognition)' : 'Not installed'; $('#engHelp').hidden = s.engine; }
  const oc = $('#otpChannel'); if (oc) oc.textContent = 'Codes are sent via: ' + s.otp_channel + '.';
  const dE = $('#dEng'); if (dE) { dE.textContent = s.engine ? 'Active' : 'Not installed'; dE.className = s.engine ? 'ok' : ''; $('#dApi').textContent = 'Online'; $('#dOtp').textContent = s.otp_channel; }
}
let lastSig = '';
async function pollStats(announce) {
  try {
    A.stats = await api('/api/stats'); A.engine = A.stats.engine; paintStats();
    const sig = [A.stats.authorized, A.stats.unauthorized, A.stats.alerts, A.stats.users].join();
    if (announce && lastSig && sig !== lastSig) emit('soc:refresh'); lastSig = sig;
  } catch { const sys = $('#sys'); $('.dot', sys).className = 'dot bad'; $('span', sys).textContent = 'API offline'; }
}
document.addEventListener('soc:cam', paintStats);

/* ---------- camera ---------- */
const Cam = { stream: null, video: null, cv: null, busy: false, boxes: [], clearT: null, loop: null, det: null };
function setOnline(v) {
  A.cam = v; $('#liveTag').classList.toggle('off', !v); $('#camStatus').textContent = v ? 'Camera online' : 'Camera offline';
  if (!v) { $('#faceStatus').textContent = 'No face detected'; $('#confVal').textContent = '—'; Cam.boxes = []; draw(); } emit('soc:cam');
}
function camFail(msg, report) {
  setOnline(false); $('#camMsgText').textContent = msg; $('#camMsg').classList.add('show');
  if (report) api('/api/alerts', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ type:'camera', message:'Camera disconnected' }) }).then(() => { emit('soc:refresh'); pollStats(); }).catch(() => {});
}
async function startCam() {
  $('#camMsg').classList.remove('show');
  if (!navigator.mediaDevices?.getUserMedia) return camFail('Camera API unavailable. Open this page via http://localhost or HTTPS.');
  const dev = S.get('device', '');
  try {
    try { Cam.stream = await navigator.mediaDevices.getUserMedia({ video: dev ? { deviceId:{ exact:dev } } : true, audio:false }); }
    catch (e) { if (e.name === 'OverconstrainedError') Cam.stream = await navigator.mediaDevices.getUserMedia({ video:true, audio:false }); else throw e; }
  } catch (e) {
    return camFail(e.name === 'NotAllowedError' ? 'Camera permission is blocked. Allow camera access in the browser’s site settings, then retry.' : 'No working camera was found (' + e.name + '). Connect a camera and retry.', e.name !== 'NotAllowedError');
  }
  Cam.video.srcObject = Cam.stream; await Cam.video.play().catch(() => {});
  Cam.stream.getVideoTracks()[0].addEventListener('ended', () => camFail('Camera disconnected. Reconnect the device and retry.', true));
  setOnline(true); startLoops();
}
function layoutCanvas() { const c = Cam.cv, r = c.getBoundingClientRect(), d = devicePixelRatio || 1; c.width = r.width * d; c.height = r.height * d; return d; }
function draw() {
  const c = Cam.cv; if (!c) return; const d = layoutCanvas(), x = c.getContext('2d'), v = Cam.video; x.clearRect(0, 0, c.width, c.height);
  if (!v.videoWidth || !Cam.boxes.length) return;
  const W = c.width, H = c.height, sc = Math.max(W / v.videoWidth, H / v.videoHeight), dw = v.videoWidth * sc, dh = v.videoHeight * sc, ox = (W - dw) / 2, oy = (H - dh) / 2;
  Cam.boxes.forEach(b => { const [bx, by, bw, bh] = b.box, px = ox + (1 - bx - bw) * dw, py = oy + by * dh, pw = bw * dw, ph = bh * dh, L = Math.min(pw, ph) * .22;
    x.strokeStyle = b.color; x.lineWidth = 2.5 * d; x.shadowColor = b.color; x.shadowBlur = 12 * d; x.beginPath();
    [[px, py, 1, 1], [px + pw, py, -1, 1], [px, py + ph, 1, -1], [px + pw, py + ph, -1, -1]].forEach(([cx, cy, sx, sy]) => { x.moveTo(cx, cy + sy * L); x.lineTo(cx, cy); x.lineTo(cx + sx * L, cy); }); x.stroke();
    if (b.label) { x.shadowBlur = 0; x.font = `600 ${13 * d}px sans-serif`; const tw = x.measureText(b.label).width + 14 * d; x.fillStyle = b.color; x.fillRect(px, py - 24 * d, tw, 22 * d); x.fillStyle = '#04101f'; x.fillText(b.label, px + 7 * d, py - 8 * d); } });
}
const COL = { authorized:'#22c55e', unauthorized:'#f43f5e', detected:'#22d3ee' };
function startLoops() {
  clearInterval(Cam.loop); clearInterval(Cam.det);
  const iv = Math.max(1, +S.get('interval', 3)) * 1000; scanOnce(); Cam.loop = setInterval(scanOnce, iv);
  if ('FaceDetector' in window) { try { const fd = new FaceDetector({ fastMode:true, maxDetectedFaces:4 }); Cam.det = setInterval(async () => {
    if (A.engine || !A.cam || document.hidden || !Cam.video.videoWidth) return;
    const f = await fd.detect(Cam.video).catch(() => []), v = Cam.video;
    Cam.boxes = f.map(r => ({ box:[r.boundingBox.x / v.videoWidth, r.boundingBox.y / v.videoHeight, r.boundingBox.width / v.videoWidth, r.boundingBox.height / v.videoHeight], color:COL.detected, label:'Face' }));
    $('#faceStatus').textContent = f.length ? f.length + ' face' + (f.length > 1 ? 's' : '') + ' detected' : 'No face detected'; draw(); }, 600); } catch {} }
  else if (!A.engine) $('#faceStatus').textContent = 'Detection unavailable';
}
async function scanOnce() {
  if (Cam.busy || !A.cam || document.hidden || !Cam.video.videoWidth) return; Cam.busy = true;
  try {
    const v = Cam.video, c = document.createElement('canvas'); c.width = Math.min(640, v.videoWidth); c.height = Math.round(c.width * v.videoHeight / v.videoWidth); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    const fd = new FormData(); fd.append('frame', await new Promise(r => c.toBlob(r, 'image/jpeg', .8)), 'f.jpg'); fd.append('tolerance', S.get('tol', 0.5)); fd.append('camera', Cam.stream?.getVideoTracks()[0]?.label || '');
    const j = await api('/api/recognize', { method:'POST', body: fd }); A.engine = j.engine;
    if (j.engine) {
      Cam.boxes = j.faces.map(f => ({ box:f.box, color:COL[f.status], label:f.name })); draw(); clearTimeout(Cam.clearT); Cam.clearT = setTimeout(() => { Cam.boxes = []; draw(); $('#faceStatus').textContent = 'No face detected'; $('#confVal').textContent = '—'; }, 4500);
      $('#faceStatus').textContent = j.faces.length ? j.faces.length + ' face' + (j.faces.length > 1 ? 's' : '') + ' detected' : 'No face detected';
      const best = j.faces[0]; $('#confVal').textContent = best ? best.confidence + '%' : '—';
      const logged = j.faces.filter(f => f.logged); if (logged.length) { logged.forEach(showResult); emit('soc:refresh'); pollStats(); }
    } else { paintStats(); }
  } catch {} finally { Cam.busy = false; }
}
function initCam() {
  const box = $('#cam'); if (!box) return; A.hasCam = true; Cam.video = $('video', box); Cam.cv = $('canvas', box);
  $('#camRetry').onclick = startCam; addEventListener('resize', draw);
  $('#shot').onclick = async () => {
    const v = Cam.video; if (!A.cam || !v.videoWidth) return toast('Camera is not ready');
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const x = c.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(v, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')); const fd = new FormData(); fd.append('file', blob, 's.png'); fd.append('kind', 'image'); fd.append('label', 'Camera snapshot');
    try { await api('/api/captures', { method:'POST', body: fd }); toast('Snapshot saved'); emit('soc:snaps'); } catch { toast('Could not save snapshot'); }
  };
  if (S.get('auto', true)) startCam(); else camFail('Camera is off. Start it when you are ready.');
}
addEventListener('beforeunload', () => Cam.stream?.getTracks().forEach(t => t.stop()));

/* ---------- recognition results ---------- */
function showResult(r) {
  const ok = r.status === 'authorized', p = ok ? '#resAuth' : '#resBad'; if (!$(p)) return;
  const box = $(p); box.classList.remove('idle'); $(p + 'Dot').className = 'dot ' + (ok ? 'ok' : 'bad');
  $(p + 'Face').innerHTML = r.image ? `<img src="${esc(r.image)}" alt="">` : ic(ok ? 'user' : 'ban');
  $(p + 'Name').textContent = ok ? r.name : 'Unknown person';
  $(p + 'Res').textContent = (ok ? 'Match' : 'No match') + (r.confidence != null ? ` (${r.confidence}%)` : '');
  $(p + 'Ts').textContent = fmtD(r.ts) + ' ' + fmtT(r.ts);
  $(p + 'Msg').textContent = ok ? `ACCESS GRANTED — welcome, ${r.name}` : 'ACCESS DENIED — security alert raised';
  if (!ok) { const EM = { queued:'Security alert · Gmail alert sending', cooldown:'Security alert · email on cooldown', not_configured:'Security alert · email not configured', no_recipient:'Security alert · no admin email set', error:'Security alert · email error' };
    $('#resBadAlert').textContent = EM[r.email] || 'Security alert'; $('#resBadAlert').hidden = false; box.classList.add('pulse'); setTimeout(() => box.classList.remove('pulse'), 5000); }
}
async function loadLatestResults() {
  if (!$('#resAuth')) return;
  for (const s of ['authorized', 'unauthorized']) { try { const r = (await api(`/api/access?status=${s}&limit=1`))[0]; if (r) showResult(r); } catch {} }
}

/* ---------- activity table ---------- */
let actRows = [];
const rowHtml = r => { const ok = r.status === 'authorized';
  return `<tr><td>${r.image ? `<img class="thumb" src="${esc(r.image)}" data-view="${esc(r.image)}" alt="Captured face">` : `<div class="thumb">${ic('user')}</div>`}</td><td><b>${esc(r.name)}</b></td><td>${fmtD(r.ts)}</td><td>${fmtT(r.ts)}</td>
  <td><span class="badge ${ok ? 'b-ok' : 'b-bad'}">${ok ? 'Recognized' : 'Unknown face'}${r.confidence != null ? ' · ' + r.confidence + '%' : ''}</span></td><td><span class="badge ${ok ? 'b-ok' : 'b-bad'}">${ok ? 'Access granted' : 'Access denied'}</span></td>
  <td>${r.image ? `<button class="btn ghost sm" data-view="${esc(r.image)}">View</button> ` : ''}${ok ? '' : `<a class="btn sm" href="/users?enroll=${r.id}">Enroll</a>`}</td></tr>`; };
async function loadActivity() {
  const tb = $('#actbody'); if (!tb) return; const q = $('#hq')?.value || '', st = $('#hs')?.value || '';
  try { actRows = await api(`/api/access?limit=${tb.dataset.limit}&status=${st}&q=${encodeURIComponent(q)}`); } catch { return; }
  tb.innerHTML = actRows.length ? actRows.map(rowHtml).join('') : `<tr><td colspan="7">${empty('clock', 'No activity yet', 'Face detections and access decisions will appear here.')}</td></tr>`;
}
function initHistory() { if (!$('#hq')) return; let t; $('#hq').oninput = () => { clearTimeout(t); t = setTimeout(loadActivity, 250); }; $('#hs').onchange = loadActivity;
  $('#csv').onclick = () => { const l = [['Name', 'Date', 'Time', 'Status', 'Confidence']].concat(actRows.map(r => [r.name, fmtD(r.ts), fmtT(r.ts), r.status, r.confidence ?? ''])); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([l.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type:'text/csv' })); a.download = 'access-history.csv'; a.click(); }; }

/* ---------- alerts ---------- */
const AT = { unauthorized:['ban', 'var(--red)'], new_face:['user', 'var(--violet)'], otp:['key', 'var(--amber)'], camera:['camera', 'var(--red)'], email:['mail', 'var(--cyan)'], warning:['alert', 'var(--amber)'] };
async function loadAlerts() {
  const el = $('#alertlist'); if (!el) return; let list; try { list = await api(`/api/alerts?limit=${el.dataset.limit}&type=${$('#atype')?.value || ''}`); } catch { return; }
  el.innerHTML = list.length ? list.map(a => { const [i, c] = AT[a.type] || ['bell', 'var(--cyan)']; return `<div class="al ${a.read ? '' : 'unread'}" data-aid="${a.id}" style="--c:${c}"><span class="ai">${ic(i)}</span><div><b>${esc(a.message)}</b><small>${ago(a.ts)} · ${fmtD(a.ts)} ${fmtT(a.ts)}</small></div></div>`; }).join('') : empty('shield', 'No alerts', 'Your system is quiet.');
}
function initAlerts() { const el = $('#alertlist'); if (!el) return;
  el.onclick = async e => { const a = e.target.closest('[data-aid]'); if (!a || !a.classList.contains('unread')) return; await api(`/api/alerts/${a.dataset.aid}/read`, { method:'POST' }); loadAlerts(); pollStats(); };
  $('#atype')?.addEventListener('change', loadAlerts); $('#readAll')?.addEventListener('click', async () => { await api('/api/alerts/all/read', { method:'POST' }); loadAlerts(); pollStats(); }); }

/* ---------- OTP ---------- */
function initOtp() {
  const card = $('#otpcard'); if (!card) return; const ins = $$('#otpbox input'), st = $('#otpStatus'), cd = $('#otpCd'), send = $('#otpSend');
  const setSt = (cls, t) => st.innerHTML = `<span class="badge ${cls}">${esc(t)}</span>`; let tick, rtick;
  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const run = () => { clearInterval(tick); const go = () => { const left = Math.max(0, Math.round((S.get('otpExp', 0) - Date.now()) / 1000)); cd.textContent = left ? mmss(left) : '--:--'; if (!left) clearInterval(tick); }; go(); tick = setInterval(go, 1000); };
  const resend = n => { clearInterval(rtick); send.disabled = true; const go = () => { send.textContent = n > 0 ? `Resend OTP (${n}s)` : 'Resend OTP'; send.disabled = n > 0; if (n-- <= 0) clearInterval(rtick); }; go(); rtick = setInterval(go, 1000); };
  ins.forEach((el, i) => { el.oninput = () => { el.value = el.value.replace(/\D/g, '').slice(-1); if (el.value && ins[i + 1]) ins[i + 1].focus(); };
    el.onkeydown = e => { if (e.key === 'Backspace' && !el.value && ins[i - 1]) ins[i - 1].focus(); if (e.key === 'Enter') $('#otpVerify').click(); };
    el.onpaste = e => { const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (!d) return; e.preventDefault(); [...d].forEach((c, k) => ins[k].value = c); ins[Math.min(d.length, 5)].focus(); }; });
  send.onclick = async () => { send.disabled = true; try { const j = await api('/api/otp/send', { method:'POST' }); S.set('otpExp', Date.now() + j.expires_in * 1000); run(); resend(j.resend_in); setSt('b-info', 'Code sent via ' + j.channel); ins[0].focus(); emit('soc:refresh'); pollStats(); }
    catch (e) { setSt('b-warn', e.message); if (e.data?.resend_in) resend(e.data.resend_in); else send.disabled = false; } };
  $('#otpVerify').onclick = async () => { const code = ins.map(i => i.value).join(''); if (code.length < 6) return setSt('b-warn', 'Enter all 6 digits');
    try { const j = await api('/api/otp/verify', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ code }) }); ins.forEach(i => i.value = ''); S.set('otpExp', 0); run(); setSt('b-ok', 'Verified — admin session active'); toast('OTP verified'); emit('soc:otp'); }
    catch (e) { $('#otpbox').classList.add('bad'); setTimeout(() => $('#otpbox').classList.remove('bad'), 500); setSt('b-bad', e.message + (e.data?.remaining != null ? ` (${e.data.remaining} tries left)` : '')); } };
  run(); api('/api/otp/status').then(j => { if (j.verified) setSt('b-ok', `Verified — ${Math.ceil(j.verified_for / 60)} min of admin session left`); });
}

/* ---------- charts (SVG, no libraries) ---------- */
const CC = { green:'#22c55e', red:'#f43f5e', cyan:'#22d3ee', amber:'#f59e0b' }; let chartData = null;
function frame(el, labels, max, every = 1) { const W = Math.max(280, el.clientWidth), H = 210, p = { l:30, r:8, t:10, b:24 }; let g = '';
  for (let i = 0; i <= 4; i++) { const y = p.t + (H - p.t - p.b) * i / 4; g += `<line x1="${p.l}" x2="${W - p.r}" y1="${y}" y2="${y}" stroke="rgba(120,160,230,.12)"/><text x="${p.l - 6}" y="${y + 4}" fill="#8392b5" font-size="10" text-anchor="end">${Math.round(max * (4 - i) / 4)}</text>`; }
  const n = labels.length, step = (W - p.l - p.r) / n; labels.forEach((l, i) => { if (i % every === 0) g += `<text x="${p.l + step * (i + .5)}" y="${H - 6}" fill="#8392b5" font-size="10" text-anchor="middle">${l}</text>`; });
  return { W, H, p, step, g, n }; }
function lines(el, labels, series, every = 1) {
  const max = Math.max(4, ...series.flatMap(s => s.v)), f = frame(el, labels, max, every), { W, H, p, step } = f; let out = f.g;
  series.forEach((s, k) => { const pts = s.v.map((v, i) => [p.l + step * (i + .5), p.t + (H - p.t - p.b) * (1 - v / max)]), d = pts.map((q, i) => (i ? 'L' : 'M') + q[0] + ' ' + q[1]).join('');
    out += `<defs><linearGradient id="g${el.id}${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.c}" stop-opacity=".35"/><stop offset="1" stop-color="${s.c}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${pts.at(-1)[0]} ${H - p.b}L${pts[0][0]} ${H - p.b}Z" fill="url(#g${el.id}${k})"/><path d="${d}" fill="none" stroke="${s.c}" stroke-width="2.2" stroke-linejoin="round" style="filter:drop-shadow(0 0 4px ${s.c})"/>`; });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">${out}</svg>`; }
function bars(el, labels, series) {
  const max = Math.max(4, ...series.flatMap(s => s.v)), f = frame(el, labels, max), { W, H, p, step } = f, bw = Math.min(22, step / 3); let out = f.g;
  series.forEach((s, k) => s.v.forEach((v, i) => { const h = (H - p.t - p.b) * v / max, x = p.l + step * (i + .5) + (k - .5) * (bw + 3) - bw / 2; out += `<rect x="${x}" y="${H - p.b - h}" width="${bw}" height="${h}" rx="4" fill="${s.c}" opacity=".9"><title>${s.v[i]}</title></rect>`; }));
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">${out}</svg>`; }
function donut(el, a, b) {
  const t = a + b; if (!t) return el.innerHTML = empty('chart', 'No access data yet', 'The chart fills as faces are recognized.');
  const R = 62, C = 2 * Math.PI * R, la = C * a / t;
  el.innerHTML = `<svg viewBox="0 0 170 170" width="170" height="170"><circle cx="85" cy="85" r="${R}" fill="none" stroke="${CC.red}" stroke-width="18"/><circle cx="85" cy="85" r="${R}" fill="none" stroke="${CC.green}" stroke-width="18" stroke-dasharray="${la} ${C}" transform="rotate(-90 85 85)" stroke-linecap="butt" style="filter:drop-shadow(0 0 6px ${CC.green})"/><text x="85" y="84" text-anchor="middle" fill="#e6ecfa" font-size="26" font-weight="700">${t}</text><text x="85" y="104" text-anchor="middle" fill="#8392b5" font-size="11">events</text></svg>
  <div class="legend" style="flex-direction:column;gap:10px;font-size:14px"><span><i style="background:${CC.green}"></i>Authorized <b style="color:#e6ecfa">${a}</b> (${Math.round(100 * a / t)}%)</span><span><i style="background:${CC.red}"></i>Unauthorized <b style="color:#e6ecfa">${b}</b> (${Math.round(100 * b / t)}%)</span></div>`; }
function drawCharts() { const d = chartData; if (!d) return;
  donut($('#chDonut'), d.totals.authorized, d.totals.unauthorized);
  lines($('#chDaily'), [...Array(24).keys()].map(h => String(h).padStart(2, '0')), [{ v:d.hourly.authorized, c:CC.green }, { v:d.hourly.unauthorized, c:CC.red }], 3);
  bars($('#chWeek'), d.week.labels, [{ v:d.week.authorized, c:CC.green }, { v:d.week.unauthorized, c:CC.red }]);
  lines($('#chAlerts'), d.alerts.labels, [{ v:d.alerts.values, c:CC.amber }]); }
async function loadCharts() { if (!$('#chDonut')) return; try { chartData = await api('/api/analytics'); drawCharts(); } catch {} }

/* ---------- users / unauthorized / snapshots ---------- */
async function loadUsers() { const el = $('#userlist'); if (!el) return; const u = await api('/api/users');
  el.innerHTML = u.length ? u.map(x => `<div class="ucard"><img src="${esc(x.photo)}" alt="${esc(x.name)}"><div class="info"><span><b>${esc(x.name)}</b><small>${esc(x.role || '')} · ${x.enrolled ? 'face enrolled' : 'no encoding'}</small></span><button class="btn ghost sm snap-del" data-udel="${x.id}" aria-label="Delete ${esc(x.name)}">${ic('trash')}</button></div></div>`).join('') : empty('users', 'No registered users', 'Enroll a face to grant access.');
  el.onclick = async e => { const b = e.target.closest('[data-udel]'); if (b && confirm('Remove this user?')) { await api('/api/users/' + b.dataset.udel, { method:'DELETE' }); toast('User removed'); loadUsers(); pollStats(); } }; }
async function grabFrame() { const s = await navigator.mediaDevices.getUserMedia({ video:true }); const v = document.createElement('video'); v.srcObject = s; v.muted = true; await v.play(); await new Promise(r => setTimeout(r, 800)); const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); s.getTracks().forEach(t => t.stop()); return new Promise(r => c.toBlob(r, 'image/jpeg', .92)); }
async function initEnroll() { const f = $('#enroll'); if (!f) return; let blob = null, fromLog = new URLSearchParams(location.search).get('enroll');
  const pv = $('#epv'), show = u => { pv.src = u; pv.hidden = false; };
  if (fromLog) { try { const r = (await api('/api/access?limit=500')).find(x => String(x.id) === fromLog); if (r?.image) show(r.image); else fromLog = null; } catch { fromLog = null; } }
  $('#ef').onchange = e => { blob = e.target.files[0]; fromLog = null; if (blob) show(URL.createObjectURL(blob)); };
  $('#egrab').onclick = async () => { try { blob = await grabFrame(); fromLog = null; show(URL.createObjectURL(blob)); toast('Photo captured'); } catch { toast('Webcam unavailable'); } };
  f.onsubmit = async e => { e.preventDefault(); const fd = new FormData(f); if (blob) fd.append('photo', blob, 'p.jpg'); else if (fromLog) fd.append('from_log', fromLog); else return toast('Add a face photo first');
    try { const j = await api('/api/users', { method:'POST', body: fd }); toast(j.engine ? 'User registered' : 'User saved — install the recognition engine to enable matching'); f.reset(); pv.hidden = true; blob = null; fromLog = null; history.replaceState(null, '', '/users'); loadUsers(); pollStats(); } catch (er) { toast(er.message); } }; }
async function loadUnauth() { const el = $('#unauth'); if (!el) return; const r = await api('/api/access?status=unauthorized&limit=100');
  el.innerHTML = r.length ? r.map(x => `<div class="ucard"><img src="${esc(x.image || '')}" alt="Unknown face" data-view="${esc(x.image || '')}" style="cursor:pointer"><div class="info"><span><b>${fmtT(x.ts)}</b><small>${fmtD(x.ts)}${x.confidence ? ' · best match ' + x.confidence + '%' : ''}</small></span><a class="btn sm" href="/users?enroll=${x.id}">Enroll</a></div></div>`).join('') : empty('shield', 'No unauthorized detections', 'Unknown faces seen by the camera are listed here.'); }
async function loadSnaps() { const el = $('#snaps'); if (!el) return; const r = (await api('/api/captures')).filter(c => c.kind === 'image');
  el.innerHTML = r.length ? r.map(c => `<div class="ucard"><img src="${esc(c.url)}" data-view="${esc(c.url)}" alt="Snapshot" style="cursor:pointer"><div class="info"><span><b>${esc(c.label)}</b><small>${ago(c.ts + (/Z|\+/.test(c.ts) ? '' : 'Z'))}</small></span><button class="btn ghost sm snap-del" data-sdel="${c.id}" aria-label="Delete">${ic('trash')}</button></div></div>`).join('') : empty('camera', 'No snapshots yet', 'Press the camera button on the live feed.');
  el.onclick = async e => { const b = e.target.closest('[data-sdel]'); if (b) { await api('/api/captures/' + b.dataset.sdel, { method:'DELETE' }); loadSnaps(); } }; }

/* ---------- camera settings & admin ---------- */
async function initCamSettings() { if (!$('#cdev')) return; const sel = $('#cdev'), I = $('#cint'), T = $('#ctol'), au = $('#cauto');
  I.value = S.get('interval', 3); T.value = S.get('tol', 0.5); au.classList.toggle('on', S.get('auto', true));
  const sync = () => { $('#cintv').textContent = I.value; $('#ctolv').textContent = (+T.value).toFixed(2); }; sync(); I.oninput = T.oninput = sync; au.onclick = () => au.classList.toggle('on');
  $('#ccap').textContent = navigator.mediaDevices?.getUserMedia ? 'Supported' : 'Unavailable'; $('#cfd').textContent = 'FaceDetector' in window ? 'Available (Chromium)' : 'Not available — server engine is used';
  const list = async () => { const d = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'videoinput'); $('#ccount').textContent = d.length;
    sel.innerHTML = '<option value="">Default camera</option>' + d.map((x, i) => `<option value="${esc(x.deviceId)}">${esc(x.label || 'Camera ' + (i + 1))}</option>`).join(''); sel.value = S.get('device', ''); };
  try { await list(); } catch {}
  $('#ctest').onclick = async () => { try { (await navigator.mediaDevices.getUserMedia({ video:true })).getTracks().forEach(t => t.stop()); toast('Camera access granted'); await list(); } catch { toast('Camera access blocked or no camera found'); } };
  $('#csave').onclick = () => { S.set('device', sel.value); S.set('interval', +I.value); S.set('tol', +T.value); S.set('auto', au.classList.contains('on')); toast('Camera settings saved'); }; }
async function initAdmin() { const f = $('#aform'); if (!f) return;
  const s = await api('/api/settings'); f.admin_name.value = s.admin_name; f.otp_email.placeholder = s.otp_email || 'admin@example.com'; f.alert_cooldown.value = s.alert_cooldown; $('#dCam').textContent = 'Open Live Camera to test';
  const lock = () => api('/api/otp/status').then(j => { $('#lockBanner').hidden = j.verified; }); lock(); document.addEventListener('soc:otp', lock);
  const mail = async () => { try { const m = await api('/api/email/status'); $('#mSmtp').innerHTML = m.configured ? `<span class="ok">Configured (${esc(m.host)})</span>` : '<span class="bad">Not configured — set SMTP_USER / SMTP_PASS</span>';
    $('#mTo').textContent = m.recipient || 'Not set'; $('#mCd').textContent = m.cooldown + ' s';
    $('#mLast').innerHTML = m.last ? `<span class="${m.last.status === 'sent' ? 'ok' : m.last.status === 'failed' ? 'bad' : ''}">${esc(m.last.kind)} · ${esc(m.last.status)} · ${fmtT(m.last.ts)}</span>${m.last.error ? `<br><small style="color:var(--muted)">${esc(m.last.error)}</small>` : ''}` : 'No emails yet'; } catch {} };
  mail(); document.addEventListener('soc:refresh', mail);
  const denied = er => toast(er.data?.error === 'otp_required' ? 'Verify an OTP first' : er.message);
  f.onsubmit = async e => { e.preventDefault(); const body = { admin_name: f.admin_name.value, alert_cooldown: f.alert_cooldown.value }; if (f.otp_email.value) body.otp_email = f.otp_email.value;
    try { await api('/api/settings', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify(body) }); toast('Settings saved'); $('#adminName').textContent = f.admin_name.value; f.otp_email.value = ''; mail(); } catch (er) { denied(er); lock(); } };
  $('#mTest').onclick = async () => { const b = $('#mTest'); b.disabled = true; try { await api('/api/email/test', { method:'POST' }); toast('Test email sent — check the inbox'); } catch (er) { toast(er.data?.error === 'otp_required' ? 'Verify an OTP first' : 'Test failed: ' + er.message); } b.disabled = false; mail(); };
  $('#clearLog').onclick = async () => { if (!confirm('Delete the entire access history?')) return; try { await api('/api/access', { method:'DELETE' }); toast('Access history cleared'); emit('soc:refresh'); pollStats(); } catch (er) { denied(er); } }; }

/* ---------- boot ---------- */
document.addEventListener('DOMContentLoaded', () => {
  paintIcons(); clockTick(); setInterval(clockTick, 1000);
  $('#collapse').onclick = () => { const m = document.documentElement.classList.toggle('mini'); S.set('mini', m); localStorage.setItem('ss_mini', m ? '1' : '0'); };
  $('#burger').onclick = () => document.body.classList.toggle('open'); $('#scrim').onclick = () => document.body.classList.remove('open');
  api('/api/settings').then(s => { $('#adminName').textContent = s.admin_name; }).catch(() => {});
  initCam(); initAlerts(); initOtp(); initHistory(); initEnroll(); initCamSettings(); initAdmin();
  const reload = () => { loadActivity(); loadAlerts(); loadCharts(); loadUsers(); loadUnauth(); };
  reload(); loadLatestResults(); loadSnaps(); document.addEventListener('soc:refresh', reload); document.addEventListener('soc:snaps', loadSnaps);
  addEventListener('resize', () => { clearTimeout(drawCharts.t); drawCharts.t = setTimeout(drawCharts, 200); });
  pollStats(false); setInterval(() => pollStats(true), 5000);
  paintIcons();
});
