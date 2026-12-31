// Rathor Dental Hospital — Frontend & Live Booking Engine

// Mobile Navigation Toggle
const menuToggle = document.querySelector('.menu-toggle');
const navLinks = document.querySelector('.nav-links');

if (menuToggle && navLinks) {
  menuToggle.addEventListener('click', () => {
    navLinks.classList.toggle('open');
  });
}

// =========================================================
// Real-Time Dental OPD State (SQLite API + localStorage fallback)
// =========================================================
const OPD_KEYS = ['opd1', 'opd2'];
const LIVE_STORAGE_KEY = 'rathor_live_state_v1';
const CLINIC_PHONE = '099071 33106';
const CLINIC_TEL = '+919907133106';
const liveChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rathor_live_channel') : null;

function nowShort() {
  return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function nowFull() {
  return new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
}

const defaultLiveState = {
  opd1: {
    name: 'General & Endodontic OPD (Chair 1)',
    doctor: 'Dr. Nishant Rathor (BDS)',
    status: 'open',
    statusText: 'Doctor Reached — In Clinic',
    arrivesAt: '10:00 AM',
    leavesAt: '4:00 PM',
    maxAppointments: 16,
    currentToken: 4,
    lastIssuedToken: 6,
    waitMins: 15,
    notice: 'Morning & afternoon OPD running on schedule. Please bring previous dental X-rays or prescriptions.',
    updatedAt: 'Just now'
  },
  opd2: {
    name: 'Implants, Braces & Cosmetic Suite (Chair 2)',
    doctor: 'Dental Specialist Desk (Implants & Orthodontics)',
    status: 'open',
    statusText: 'Doctor Reached — In Clinic',
    arrivesAt: '10:30 AM',
    leavesAt: '4:00 PM',
    maxAppointments: 10,
    currentToken: 2,
    lastIssuedToken: 4,
    waitMins: 15,
    notice: 'Implant consultations, clear aligners & smile design sessions active until 4:00 PM.',
    updatedAt: 'Just now'
  },
  bookings: [
    { id: 1, token: 3, branch: 'opd1', name: 'Rajesh Dewangan', phone: '9827101010', type: 'Clinic Consultation', treatment: 'Scaling & Polishing', notes: '', time: '10:45 AM', state: 'done', createdAt: 'Today' },
    { id: 2, token: 4, branch: 'opd1', name: 'Priya Sahu', phone: '9827101011', type: 'Clinic Consultation', treatment: 'Root Canal Treatment', notes: 'Mild sensitivity in lower molar', time: '11:15 AM', state: 'ongoing', createdAt: 'Today' },
    { id: 3, token: 5, branch: 'opd1', name: 'Amit Tiwari', phone: '9827101012', type: 'Dental Emergency', treatment: 'Wisdom Tooth Extraction', notes: '', time: '11:45 AM', state: 'next', createdAt: 'Today' },
    { id: 4, token: 6, branch: 'opd1', name: 'Sunita Verma', phone: '9827101013', type: 'Follow-Up Visit', treatment: 'Crowns & Bridges', notes: '', time: '12:15 PM', state: 'next', createdAt: 'Today' },
    { id: 5, token: 1, branch: 'opd2', name: 'Manish Agrawal', phone: '9827102010', type: 'Clinic Consultation', treatment: 'Dental Implants', notes: '', time: '11:00 AM', state: 'done', createdAt: 'Today' },
    { id: 6, token: 2, branch: 'opd2', name: 'Neha Sharma', phone: '9827102011', type: 'Follow-Up Visit', treatment: 'Braces & Clear Aligners', notes: '', time: '11:30 AM', state: 'ongoing', createdAt: 'Today' },
    { id: 7, token: 3, branch: 'opd2', name: 'Vivek Pandey', phone: '9827102012', type: 'Clinic Consultation', treatment: 'Teeth Whitening & Scaling', notes: '', time: '12:00 PM', state: 'next', createdAt: 'Today' },
    { id: 8, token: 4, branch: 'opd2', name: 'Anjali Gupta', phone: '9827102013', type: 'Clinic Consultation', treatment: 'Braces & Clear Aligners', notes: '', time: '12:45 PM', state: 'next', createdAt: 'Today' }
  ],
  logs: [
    { id: 1, actor: 'System', action: 'Demo Mode Ready', details: 'Local browser state loaded with 2 OPD chairs and 8 sample appointments.', createdAt: 'Today' }
  ]
};

let cachedState = JSON.parse(JSON.stringify(defaultLiveState));
let backendAvailable = window.location.protocol.startsWith('http');

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(defaultLiveState));
}

function getLiveState() {
  try {
    const raw = localStorage.getItem(LIVE_STORAGE_KEY);
    if (!raw) return cachedState;
    const parsed = JSON.parse(raw);
    return {
      opd1: parsed.opd1 || cachedState.opd1,
      opd2: parsed.opd2 || cachedState.opd2,
      bookings: Array.isArray(parsed.bookings) ? parsed.bookings : cachedState.bookings,
      logs: Array.isArray(parsed.logs) ? parsed.logs : cachedState.logs
    };
  } catch {
    return cachedState;
  }
}

function applyNewState(state, broadcast = true) {
  cachedState = state;
  try {
    localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
  if (broadcast && liveChannel) liveChannel.postMessage(state);
  renderLiveStrip();
  renderLiveDashboard();
  renderAdminPanel();
}

function pushLocalLog(state, actor, action, details) {
  const nextId = state.logs.length ? Math.max(...state.logs.map((l) => l.id || 0)) + 1 : 1;
  state.logs.unshift({ id: nextId, actor, action, details, createdAt: nowFull() });
  if (state.logs.length > 30) state.logs = state.logs.slice(0, 30);
}

function localFallbackAction(url, method, payload = {}) {
  const s = JSON.parse(JSON.stringify(getLiveState()));

  if (url === '/api/admin/unlock') {
    if (String(payload.pin || '').trim() === '1234') return { ok: true };
    throw { status: 403, data: { ok: false, error: 'Invalid PIN' } };
  }

  if (url === '/api/admin/doctor-status') {
    const doc = s[payload.branch];
    if (!doc) throw { status: 404, data: { error: 'OPD not found' } };
    doc.status = payload.status;
    doc.statusText = payload.statusText;
    if (payload.waitMins !== undefined && payload.waitMins !== null) doc.waitMins = Number(payload.waitMins);
    doc.updatedAt = nowShort();
    pushLocalLog(s, 'Admin', 'OPD Status Updated', `${doc.doctor}: ${doc.statusText}`);
    applyNewState(s);
    return s;
  }

  if (url === '/api/admin/doctor-schedule') {
    const doc = s[payload.branch];
    if (!doc) throw { status: 404, data: { error: 'OPD not found' } };
    if (payload.arrivesAt) doc.arrivesAt = payload.arrivesAt;
    if (payload.leavesAt) doc.leavesAt = payload.leavesAt;
    if (payload.maxAppointments && Number(payload.maxAppointments) > 0) doc.maxAppointments = Number(payload.maxAppointments);
    doc.updatedAt = nowShort();
    pushLocalLog(s, 'Admin', 'Schedule & Limit Saved', `${doc.name}: ${doc.arrivesAt} - ${doc.leavesAt}, Max ${doc.maxAppointments}`);
    applyNewState(s);
    return s;
  }

  if (url === '/api/admin/notice') {
    const doc = s[payload.branch];
    if (!doc || !payload.notice) throw { status: 400, data: { error: 'Notice required' } };
    doc.notice = payload.notice;
    doc.updatedAt = nowShort();
    pushLocalLog(s, 'Admin', 'Notice Broadcast', `${doc.name}: ${payload.notice}`);
    applyNewState(s);
    return s;
  }

  if (url === '/api/admin/advance-token') {
    const doc = s[payload.branch];
    if (!doc) throw { status: 404, data: { error: 'OPD not found' } };
    const ongoing = s.bookings.filter((b) => b.branch === payload.branch && b.state === 'ongoing').sort((a, b) => a.token - b.token)[0];
    if (ongoing) ongoing.state = 'done';
    const nxt = s.bookings.filter((b) => b.branch === payload.branch && b.state === 'next').sort((a, b) => a.token - b.token)[0];
    if (nxt) {
      nxt.state = 'ongoing';
      doc.currentToken = nxt.token;
      pushLocalLog(s, 'Admin', 'Queue Advanced', `${doc.name}: Token #${nxt.token} (${nxt.name}) is now Ongoing`);
    } else {
      pushLocalLog(s, 'Admin', 'Queue Completed', `${doc.name}: Current patient marked Done`);
    }
    doc.updatedAt = nowShort();
    applyNewState(s);
    return s;
  }

  if (url === '/api/bookings' && method === 'POST') {
    const doc = s[payload.branch];
    if (!doc) throw { status: 404, data: { error: 'OPD not found' } };
    const bookedCount = s.bookings.filter((b) => b.branch === payload.branch).length;
    if (!payload.adminOverride) {
      if (doc.status === 'closed') throw { status: 409, data: { error: 'DOCTOR_CLOSED', state: s } };
      if (bookedCount >= doc.maxAppointments) throw { status: 409, data: { error: 'SESSION_FULL', state: s } };
    }
    const newToken = (doc.lastIssuedToken || 0) + 1;
    const nextId = s.bookings.length ? Math.max(...s.bookings.map((b) => b.id || 0)) + 1 : 1;
    doc.lastIssuedToken = newToken;
    doc.updatedAt = nowShort();
    s.bookings.push({
      id: nextId,
      token: newToken,
      branch: payload.branch,
      name: payload.name,
      phone: payload.phone,
      type: payload.type || 'Clinic Consultation',
      treatment: payload.treatment || '',
      notes: payload.notes || '',
      time: payload.time || 'Morning (10:00 AM – 12:30 PM)',
      state: 'next',
      createdAt: nowFull()
    });
    pushLocalLog(s, payload.adminOverride ? 'Admin' : 'Patient Web', 'New Appointment', `Token #${newToken} — ${payload.name} (${payload.type || 'Clinic Consultation'}) at ${doc.name}`);
    applyNewState(s);
    return { token: newToken, state: s };
  }

  if (url.startsWith('/api/bookings/') && method === 'PATCH') {
    const id = Number(url.split('/').pop());
    const appt = s.bookings.find((b) => b.id === id);
    if (!appt) throw { status: 404, data: { error: 'Appointment not found' } };
    appt.state = payload.state;
    if (payload.state === 'ongoing' && s[appt.branch]) {
      s[appt.branch].currentToken = appt.token;
      s[appt.branch].updatedAt = nowShort();
    }
    pushLocalLog(s, 'Admin', 'Appointment Updated', `Token #${appt.token} (${appt.name}) -> ${payload.state}`);
    applyNewState(s);
    return s;
  }

  if (url.startsWith('/api/bookings/') && method === 'DELETE') {
    const id = Number(url.split('/').pop());
    const idx = s.bookings.findIndex((b) => b.id === id);
    if (idx !== -1) {
      const removed = s.bookings[idx];
      s.bookings.splice(idx, 1);
      pushLocalLog(s, 'Admin', 'Appointment Removed', `Removed Token #${removed.token} (${removed.name})`);
      applyNewState(s);
    }
    return s;
  }

  if (url === '/api/admin/reset') {
    const fresh = cloneDefaultState();
    applyNewState(fresh);
    return fresh;
  }

  throw { status: 404, data: { error: 'Not found' } };
}

async function syncFromBackend() {
  if (!window.location.protocol.startsWith('http')) {
    backendAvailable = false;
    renderLiveStrip();
    renderLiveDashboard();
    renderAdminPanel();
    return;
  }
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error('API unavailable');
    const data = await res.json();
    backendAvailable = true;
    applyNewState(data, false);
  } catch {
    backendAvailable = false;
    renderLiveStrip();
    renderLiveDashboard();
    renderAdminPanel();
  }
}

async function apiRequest(url, method, payload) {
  if (!backendAvailable) {
    return localFallbackAction(url, method, payload);
  }
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined
    });
    const data = await res.json();
    if (!res.ok) {
      if (data && data.state) applyNewState(data.state);
      throw { status: res.status, data };
    }
    const nextState = data.state || data;
    if (nextState && nextState.opd1) applyNewState(nextState);
    return data;
  } catch (err) {
    if (err && typeof err.status === 'number') throw err;
    backendAvailable = false;
    return localFallbackAction(url, method, payload);
  }
}

function getDotClass(status) {
  if (status === 'late') return 'live-dot live-dot--late';
  if (status === 'closed') return 'live-dot live-dot--closed';
  return 'live-dot';
}

function getBadgeClass(status) {
  if (status === 'late') return 'status-badge status-badge--late';
  if (status === 'closed') return 'status-badge status-badge--closed';
  return 'status-badge status-badge--open';
}

function getBookingPill(state) {
  if (state === 'ongoing') return '<span class="pill-ongoing">Ongoing</span>';
  if (state === 'done') return '<span class="pill-done">Completed</span>';
  return '<span class="pill-next">Next</span>';
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderLiveStrip() {
  const strip = document.getElementById('live-status-strip');
  if (!strip) return;
  const s = getLiveState();
  const c1 = s.opd1;
  const c2 = s.opd2;
  const c1Ongoing = s.bookings.filter((x) => x.branch === 'opd1' && x.state === 'ongoing').length;
  const c2Ongoing = s.bookings.filter((x) => x.branch === 'opd2' && x.state === 'ongoing').length;
  strip.innerHTML = `
    <div class="container live-strip-inner">
      <div class="live-strip-items">
        <span class="live-pill">
          <span class="${getDotClass(c1.status)}"></span>
          <span><strong>Chair 1 (Dr. Nishant Rathor):</strong> ${escapeHtml(c1.statusText)} (Token #${c1.currentToken} &bull; ${c1Ongoing} ongoing &bull; ${escapeHtml(c1.arrivesAt)}–${escapeHtml(c1.leavesAt)})</span>
        </span>
        <span class="live-pill">
          <span class="${getDotClass(c2.status)}"></span>
          <span><strong>Chair 2 (Implants &amp; Braces):</strong> ${escapeHtml(c2.statusText)} (Token #${c2.currentToken} &bull; ${c2Ongoing} ongoing)</span>
        </span>
      </div>
      <a href="live-status.html" class="live-strip-link">Live OPD Dashboard &rarr;</a>
    </div>
  `;
}

function renderLiveDashboard() {
  const dash = document.getElementById('live-dashboard');
  if (!dash) return;
  const s = getLiveState();

  let totalToday = 0;
  let totalOngoing = 0;
  let totalNext = 0;
  let totalDone = 0;
  let activeChairs = 0;

  OPD_KEYS.forEach((key) => {
    const b = s[key];
    if (!b) return;
    const docAppts = s.bookings.filter((item) => item.branch === key).sort((a, c) => a.token - c.token);
    const ongoing = docAppts.filter((item) => item.state === 'ongoing').length;
    const nextCount = docAppts.filter((item) => item.state === 'next').length;
    const doneCount = docAppts.filter((item) => item.state === 'done').length;

    totalToday += docAppts.length;
    totalOngoing += ongoing;
    totalNext += nextCount;
    totalDone += doneCount;
    if (b.status === 'open') activeChairs++;

    const maxAppt = b.maxAppointments || 10;
    const slotsLeft = Math.max(0, maxAppt - docAppts.length);
    const pct = Math.min(100, Math.round((docAppts.length / maxAppt) * 100));

    const badge = document.getElementById(`${key}-badge`);
    const tokenEl = document.getElementById(`${key}-token`);
    const ongoingEl = document.getElementById(`${key}-ongoing`);
    const nextCountEl = document.getElementById(`${key}-next-count`);
    const timingEl = document.getElementById(`${key}-timing`);
    const capEl = document.getElementById(`${key}-cap`);
    const barEl = document.getElementById(`${key}-bar`);
    const noticeEl = document.getElementById(`${key}-notice`);
    const updatedEl = document.getElementById(`${key}-updated`);
    const listEl = document.getElementById(`${key}-today-list`);

    if (badge) {
      badge.className = getBadgeClass(b.status);
      badge.innerHTML = `<span class="${getDotClass(b.status)}"></span> ${escapeHtml(b.statusText)}`;
    }
    if (tokenEl) tokenEl.textContent = `#${b.currentToken}`;
    if (ongoingEl) ongoingEl.textContent = `${ongoing}`;
    if (nextCountEl) nextCountEl.textContent = `${nextCount}`;
    if (timingEl) timingEl.textContent = `OPD: ${b.arrivesAt} – ${b.leavesAt}`;
    if (capEl) {
      capEl.innerHTML = slotsLeft > 0
        ? `Today's Capacity: <strong>${docAppts.length} / ${maxAppt}</strong> (${slotsLeft} slots left)`
        : `<span style="color:#b91c1c;font-weight:500;">Session Full (${docAppts.length} / ${maxAppt} max)</span>`;
    }
    if (barEl) {
      barEl.style.width = `${pct}%`;
      barEl.className = slotsLeft === 0 ? 'cap-bar-fill cap-bar-fill--full' : 'cap-bar-fill';
    }
    if (noticeEl) noticeEl.textContent = b.notice;
    if (updatedEl) updatedEl.textContent = `Last updated: ${b.updatedAt}`;
    if (listEl) {
      listEl.innerHTML = docAppts.length
        ? docAppts
            .map(
              (item) => `
          <li class="doc-today-item doc-today-item--${item.state || 'next'}">
            <span><strong>#${item.token}</strong> ${escapeHtml(item.name)} <span style="color:var(--text-muted);">(${escapeHtml(item.time)})</span></span>
            ${getBookingPill(item.state)}
          </li>`
            )
            .join('')
        : '<li class="doc-today-item"><span>No appointments booked today.</span></li>';
    }
  });

  const sumToday = document.getElementById('summary-today');
  const sumOngoing = document.getElementById('summary-ongoing');
  const sumNext = document.getElementById('summary-next');
  const sumDone = document.getElementById('summary-done');
  const sumReached = document.getElementById('summary-reached');
  if (sumToday) sumToday.textContent = totalToday;
  if (sumOngoing) sumOngoing.textContent = totalOngoing;
  if (sumNext) sumNext.textContent = totalNext;
  if (sumDone) sumDone.textContent = totalDone;
  if (sumReached) sumReached.textContent = `${activeChairs} / 2`;

  const queueBody = document.getElementById('live-queue-tbody');
  if (queueBody) {
    const activeFilter = document.querySelector('.queue-filter-btn.active')?.dataset.branch || 'all';
    const rows = [];
    OPD_KEYS.forEach((key) => {
      if (activeFilter !== 'all' && activeFilter !== key) return;
      const b = s[key];
      s.bookings
        .filter((item) => item.branch === key)
        .sort((a, c) => a.token - c.token)
        .forEach((item) => {
          rows.push(`
            <tr>
              <td><strong>#${item.token}</strong></td>
              <td>${escapeHtml(item.name)}</td>
              <td>${escapeHtml(b.doctor)}<br><span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(b.name)}</span></td>
              <td>${escapeHtml(item.type)}${item.treatment ? `<br><span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(item.treatment)}</span>` : ''}</td>
              <td>${escapeHtml(item.time)}</td>
              <td>${getBookingPill(item.state)}</td>
            </tr>
          `);
        });
    });
    queueBody.innerHTML = rows.length
      ? rows.join('')
      : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">No appointments for this filter.</td></tr>`;
  }
}

function renderAdminPanel() {
  const adminRoot = document.getElementById('admin-dashboard-root');
  if (!adminRoot) return;
  const s = getLiveState();

  OPD_KEYS.forEach((key) => {
    const b = s[key];
    if (!b) return;
    const badge = document.getElementById(`admin-${key}-badge`);
    if (badge) {
      badge.className = getBadgeClass(b.status);
      badge.innerHTML = `<span class="${getDotClass(b.status)}"></span> ${escapeHtml(b.statusText)}`;
    }
    const inArr = document.getElementById(`${key}-arrives-input`);
    const inDep = document.getElementById(`${key}-leaves-input`);
    const inMax = document.getElementById(`${key}-max-input`);
    if (inArr && document.activeElement !== inArr) inArr.value = b.arrivesAt || '';
    if (inDep && document.activeElement !== inDep) inDep.value = b.leavesAt || '';
    if (inMax && document.activeElement !== inMax) inMax.value = b.maxAppointments || 10;
  });

  const adminTbody = document.getElementById('admin-bookings-tbody');
  if (adminTbody) {
    const rows = [];
    OPD_KEYS.forEach((key) => {
      const b = s[key];
      s.bookings
        .filter((item) => item.branch === key)
        .sort((a, c) => a.token - c.token)
        .forEach((item) => {
          const rowId = item.id || item.token;
          rows.push(`
            <tr>
              <td><strong>#${item.token}</strong></td>
              <td>${escapeHtml(item.name)}<br><span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(item.phone)}</span></td>
              <td>${escapeHtml(b.name)}</td>
              <td>${escapeHtml(item.type)}<br><span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(item.time)}</span></td>
              <td>${getBookingPill(item.state)}</td>
              <td style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline btn-sm" onclick="setBookingState(${rowId},'ongoing')">Ongoing</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="setBookingState(${rowId},'done')">Done</button>
                <button type="button" class="btn btn-danger btn-sm" onclick="removeBooking(${rowId})">Remove</button>
              </td>
            </tr>
          `);
        });
    });
    adminTbody.innerHTML = rows.length
      ? rows.join('')
      : '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">No appointments recorded yet.</td></tr>';
  }

  const logsTbody = document.getElementById('admin-logs-tbody');
  if (logsTbody && Array.isArray(s.logs)) {
    logsTbody.innerHTML = s.logs.length
      ? s.logs
          .map(
            (lg) => `
          <tr>
            <td style="white-space:nowrap;font-size:0.8rem;">${escapeHtml(lg.createdAt)}</td>
            <td><strong>${escapeHtml(lg.actor)}</strong></td>
            <td>${escapeHtml(lg.action)}</td>
            <td>${escapeHtml(lg.details)}</td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">No recorded events yet.</td></tr>';
  }
}

document.querySelectorAll('.queue-filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.queue-filter-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    renderLiveDashboard();
  });
});

if (liveChannel) {
  liveChannel.onmessage = () => {
    renderLiveStrip();
    renderLiveDashboard();
    renderAdminPanel();
  };
}

window.addEventListener('storage', (e) => {
  if (e.key === LIVE_STORAGE_KEY) {
    renderLiveStrip();
    renderLiveDashboard();
    renderAdminPanel();
  }
});

// Initial backend sync + live 3s polling
syncFromBackend();
setInterval(() => {
  if (backendAvailable) syncFromBackend();
}, 3000);

// Admin Unlock & Controls (admin.html)
const staffUnlockForm = document.getElementById('staff-unlock-form');
const staffPanel = document.getElementById('staff-panel');
const staffPinError = document.getElementById('staff-pin-error');

if (staffUnlockForm && staffPanel) {
  staffUnlockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = document.getElementById('staff-pin').value.trim();
    try {
      await apiRequest('/api/admin/unlock', 'POST', { pin });
      staffUnlockForm.style.display = 'none';
      staffPanel.style.display = 'block';
      if (staffPinError) staffPinError.style.display = 'none';
      await syncFromBackend();
    } catch {
      if (staffPinError) staffPinError.style.display = 'block';
    }
  });
}

window.updateClinicStatus = async function (branchKey, status, statusText, waitMins) {
  await apiRequest('/api/admin/doctor-status', 'POST', { branch: branchKey, status, statusText, waitMins });
};

window.advanceToken = async function (branchKey) {
  await apiRequest('/api/admin/advance-token', 'POST', { branch: branchKey });
};

window.saveDoctorSchedule = async function (branchKey) {
  const arrivesAt = document.getElementById(`${branchKey}-arrives-input`)?.value.trim();
  const leavesAt = document.getElementById(`${branchKey}-leaves-input`)?.value.trim();
  const maxAppointments = parseInt(document.getElementById(`${branchKey}-max-input`)?.value, 10);
  await apiRequest('/api/admin/doctor-schedule', 'POST', { branch: branchKey, arrivesAt, leavesAt, maxAppointments });
};

window.setBookingState = async function (id, state) {
  await apiRequest(`/api/bookings/${id}`, 'PATCH', { state });
};

window.removeBooking = async function (id) {
  await apiRequest(`/api/bookings/${id}`, 'DELETE');
};

window.resetDemoData = async function () {
  await apiRequest('/api/admin/reset', 'POST', {});
};

const staffNoticeForm = document.getElementById('staff-notice-form');
if (staffNoticeForm) {
  staffNoticeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const branch = document.getElementById('staff-branch').value;
    const notice = document.getElementById('staff-notice-text').value.trim();
    if (!notice) return;
    await apiRequest('/api/admin/notice', 'POST', { branch, notice });
    document.getElementById('staff-notice-text').value = '';
  });
}

const adminAddForm = document.getElementById('admin-add-booking-form');
if (adminAddForm) {
  adminAddForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const branch = document.getElementById('admin-bk-branch').value;
    const name = document.getElementById('admin-bk-name').value.trim();
    const phone = document.getElementById('admin-bk-phone').value.trim();
    const type = document.getElementById('admin-bk-type').value;
    const time = document.getElementById('admin-bk-time').value.trim() || 'Walk-In Slot';
    await apiRequest('/api/bookings', 'POST', { branch, name, phone, type, time, adminOverride: true });
    adminAddForm.reset();
  });
}

// Gallery Filter & Lightbox (gallery.html)
const filterBtns = document.querySelectorAll('.filter-btn[data-filter]');
const galleryItems = document.querySelectorAll('.gallery-item[data-category]');

if (filterBtns.length && galleryItems.length) {
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const filter = btn.dataset.filter;
      galleryItems.forEach((item) => {
        if (filter === 'all' || item.dataset.category === filter) {
          item.style.display = 'block';
        } else {
          item.style.display = 'none';
        }
      });
    });
  });
}

const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCaption = document.getElementById('lightbox-caption');
const lightboxClose = document.getElementById('lightbox-close');

if (lightbox && galleryItems.length) {
  galleryItems.forEach((item) => {
    item.addEventListener('click', () => {
      const img = item.querySelector('img');
      const caption = item.querySelector('.gallery-caption');
      lightboxImg.src = img.src;
      lightboxImg.alt = img.alt;
      lightboxCaption.textContent = caption ? caption.innerText.replace(/\n/g, ' — ') : img.alt;
      lightbox.classList.add('open');
    });
  });

  const closeLightbox = () => lightbox.classList.remove('open');
  if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeLightbox();
  });
}

// FAQ Accordion (about.html)
document.querySelectorAll('.faq-question').forEach((btn) => {
  btn.addEventListener('click', () => {
    const item = btn.closest('.faq-item');
    item.classList.toggle('open');
  });
});

// Appointment Form Handler (contact.html)
const appointmentForm = document.getElementById('appointment-form');
const formStatus = document.getElementById('form-status');

if (appointmentForm && formStatus) {
  appointmentForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('patient-name').value.trim();
    const phoneInput = document.getElementById('patient-phone').value.trim();
    const visitType = document.getElementById('visit-type')?.value || 'Clinic Consultation';
    const branchKey = document.getElementById('branch').value === 'opd2' ? 'opd2' : 'opd1';
    const treatment = document.getElementById('concern')?.value || '';
    const prefTime = document.getElementById('preferred-time')?.value || 'Morning (10:00 AM – 12:30 PM)';
    const notes = document.getElementById('notes')?.value.trim() || '';

    formStatus.className = 'form-status';

    try {
      const res = await apiRequest('/api/bookings', 'POST', {
        branch: branchKey,
        name,
        phone: phoneInput,
        type: visitType,
        treatment,
        notes,
        time: prefTime
      });
      const opdState = res.state[branchKey];
      const ahead = res.state.bookings.filter((x) => x.branch === branchKey && x.token < res.token && x.state !== 'done').length;
      const savedMode = backendAvailable ? 'saved in our clinic database' : 'recorded in local browser queue (start server.py for SQLite sync)';
      formStatus.style.display = 'block';
      formStatus.innerHTML = `
        <strong>Appointment Confirmed, ${escapeHtml(name)}!</strong><br>
        Your <strong>${escapeHtml(visitType)}</strong> for <strong>${escapeHtml(treatment)}</strong> at <strong>${escapeHtml(opdState.name)}</strong> (${escapeHtml(prefTime)}) is ${savedMode} with <strong>Live Token #${res.token}</strong>.<br>
        Current Status: <strong>${escapeHtml(opdState.statusText)}</strong> (~${ahead * opdState.waitMins} min estimated wait).<br>
        <a href="live-status.html" style="text-decoration:underline;font-weight:500;color:var(--primary-dark);">Track Live Queue Dashboard &rarr;</a>
      `;
      appointmentForm.reset();
    } catch (err) {
      const s = getLiveState();
      const opdState = s[branchKey];
      formStatus.className = 'form-status form-status--error';
      formStatus.style.display = 'block';
      if (err && err.data && err.data.error === 'DOCTOR_CLOSED') {
        formStatus.innerHTML = `<strong>Clinic Notice for ${escapeHtml(name)}:</strong> <strong>${escapeHtml(opdState.name)}</strong> is currently marked <strong>"${escapeHtml(opdState.statusText)}"</strong>. Please call <a href="tel:${CLINIC_TEL}" style="text-decoration:underline;font-weight:500;">${CLINIC_PHONE}</a> to confirm the next available slot.`;
      } else if (err && err.data && err.data.error === 'SESSION_FULL') {
        formStatus.innerHTML = `<strong>Session Full for ${escapeHtml(name)}:</strong> <strong>${escapeHtml(opdState.name)}</strong> has reached its limit of <strong>${opdState.maxAppointments} appointments</strong> (${escapeHtml(opdState.arrivesAt)} – ${escapeHtml(opdState.leavesAt)}). Please call <a href="tel:${CLINIC_TEL}" style="text-decoration:underline;font-weight:500;">${CLINIC_PHONE}</a> for priority booking or tomorrow's slot.`;
      } else {
        formStatus.innerHTML = `Could not complete booking right now. Please call <a href="tel:${CLINIC_TEL}" style="text-decoration:underline;font-weight:500;">${CLINIC_PHONE}</a> directly.`;
      }
    }
  });
}

// Floating Scroll-to-Top & Scroll-to-Bottom Controls
(function initScrollControls() {
  const wrap = document.createElement('div');
  wrap.className = 'scroll-controls';
  wrap.innerHTML = `
    <button type="button" class="scroll-btn" id="scroll-top-btn" title="Scroll to Top" aria-label="Scroll to Top">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
    </button>
    <button type="button" class="scroll-btn" id="scroll-bottom-btn" title="Scroll to Bottom" aria-label="Scroll to Bottom">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
    </button>
  `;
  document.body.appendChild(wrap);

  document.getElementById('scroll-top-btn').addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.getElementById('scroll-bottom-btn').addEventListener('click', () => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
  });
})();

// Full-Bleed Hero Background Image Slider (index.html)
(function initHeroSlider() {
  const slider = document.getElementById('hero-slider');
  if (!slider) return;

  const slides = Array.from(slider.querySelectorAll('.hero-slide'));
  const dots = Array.from(slider.querySelectorAll('.hero-dot'));
  const labelEl = document.getElementById('hero-slide-label');
  const prevBtn = document.getElementById('hero-prev');
  const nextBtn = document.getElementById('hero-next');

  if (slides.length < 2) return;

  let current = 0;
  let timer = null;

  function showSlide(index) {
    current = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      slide.classList.toggle('active', i === current);
    });
    dots.forEach((dot, i) => {
      const isActive = i === current;
      dot.classList.toggle('active', isActive);
      if (isActive) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    if (labelEl) {
      const num = String(current + 1).padStart(2, '0');
      const total = String(slides.length).padStart(2, '0');
      const text = slides[current].dataset.label || '';
      labelEl.textContent = `${num} / ${total} — ${text}`;
    }
  }

  function startAuto() {
    stopAuto();
    timer = setInterval(() => showSlide(current + 1), 5500);
  }

  function stopAuto() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  dots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = Number(dot.dataset.slide);
      showSlide(idx);
      startAuto();
    });
  });

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      showSlide(current - 1);
      startAuto();
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      showSlide(current + 1);
      startAuto();
    });
  }

  slider.addEventListener('mouseenter', stopAuto);
  slider.addEventListener('mouseleave', startAuto);

  showSlide(0);
  startAuto();
})();
