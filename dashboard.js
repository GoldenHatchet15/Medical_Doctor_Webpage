// ── Auth guard ────────────────────────────────────────────────────────────────
const token = localStorage.getItem('token');
const user  = JSON.parse(localStorage.getItem('user') || 'null');
if (!token || !user) { window.location.href = '/login'; }

document.getElementById('user-name').textContent = user?.name?.split(' ')[0] || 'Paciente';

// ── State ─────────────────────────────────────────────────────────────────────
let appointments  = [];
let calYear       = new Date().getFullYear();
let calMonth      = new Date().getMonth();  // 0-based
let selectedDate  = null;  // 'YYYY-MM-DD' or null
let activeFilter  = 'all';
let editingId     = null;

const MONTH_NAMES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                     'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const SHORT_MONTHS = ['Ene','Feb','Mar','Abr','May','Jun',
                      'Jul','Ago','Sep','Oct','Nov','Dic'];

// ── API helpers ───────────────────────────────────────────────────────────────
async function api(method, url, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
  };
  if (body) opts.body = JSON.stringify(body);
  const res  = await fetch(url, opts);
  const data = await res.json();
  if (res.status === 401) { localStorage.clear(); window.location.href = '/login'; }
  return data;
}

// ── Load appointments ─────────────────────────────────────────────────────────
async function loadAppointments() {
  const data = await api('GET', '/api/appointments');
  if (data.ok) {
    appointments = data.appointments.sort((a, b) =>
      new Date(a.fechaPreferida) - new Date(b.fechaPreferida));
    renderCalendar();
    renderList();
  }
}

// ── Calendar ──────────────────────────────────────────────────────────────────
function aptDatesForMonth(year, month) {
  return new Set(
    appointments
      .filter(a => a.status !== 'cancelada')
      .map(a => a.fechaPreferida)
      .filter(d => {
        const [y, m] = d.split('-').map(Number);
        return y === year && m - 1 === month;
      })
      .map(d => Number(d.split('-')[2]))
  );
}

function renderCalendar() {
  document.getElementById('cal-month-label').textContent =
    `${MONTH_NAMES[calMonth]} ${calYear}`;

  const daysEl   = document.getElementById('cal-days');
  const today    = new Date();
  const aptDays  = aptDatesForMonth(calYear, calMonth);

  // First weekday of the month (Monday = 0 ... Sunday = 6)
  const firstDay = (new Date(calYear, calMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

  let html = '';

  // Empty cells before first day
  for (let i = 0; i < firstDay; i++) {
    html += `<div class="cal-day empty"></div>`;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const isToday    = d === today.getDate() && calMonth === today.getMonth() && calYear === today.getFullYear();
    const dateStr    = `${calYear}-${String(calMonth + 1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isSelected = dateStr === selectedDate;
    const hasApt     = aptDays.has(d);

    let cls = 'cal-day';
    if (isToday)    cls += ' today';
    if (isSelected) cls += ' selected';
    if (hasApt)     cls += ' has-apt';

    html += `<div class="${cls}" data-date="${dateStr}">
      ${d}
      ${hasApt ? '<span class="dot"></span>' : ''}
    </div>`;
  }

  daysEl.innerHTML = html;

  daysEl.querySelectorAll('.cal-day:not(.empty)').forEach(el => {
    el.addEventListener('click', () => {
      const date = el.dataset.date;
      selectedDate = selectedDate === date ? null : date;
      renderCalendar();
      renderList();
    });
  });
}

document.getElementById('cal-prev').addEventListener('click', () => {
  calMonth--;
  if (calMonth < 0) { calMonth = 11; calYear--; }
  selectedDate = null;
  renderCalendar(); renderList();
});
document.getElementById('cal-next').addEventListener('click', () => {
  calMonth++;
  if (calMonth > 11) { calMonth = 0; calYear++; }
  selectedDate = null;
  renderCalendar(); renderList();
});

// ── Appointment List ──────────────────────────────────────────────────────────
function renderList() {
  const listEl = document.getElementById('apt-list');
  const titleEl = document.getElementById('apt-list-title');

  let filtered = appointments;

  if (selectedDate) {
    filtered = filtered.filter(a => a.fechaPreferida === selectedDate);
    titleEl.textContent = `Citas para ${formatDateLong(selectedDate)}`;
  } else {
    titleEl.textContent = 'Todas las citas';
  }

  if (activeFilter === 'active')   filtered = filtered.filter(a => a.status !== 'cancelada');
  if (activeFilter === 'cancelada') filtered = filtered.filter(a => a.status === 'cancelada');

  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="icon">📅</div>
        <p>${selectedDate
          ? 'No tienes citas para este día.'
          : 'No tienes citas registradas aún.'}<br>
          <a href="#" id="empty-new-link">Solicita tu primera cita aquí.</a>
        </p>
      </div>`;
    listEl.querySelector('#empty-new-link')?.addEventListener('click', e => {
      e.preventDefault(); openModal(null);
    });
    return;
  }

  listEl.innerHTML = filtered.map(apt => {
    const [y, m, d] = apt.fechaPreferida.split('-');
    const isCancelled = apt.status === 'cancelada';
    return `
      <div class="apt-card ${isCancelled ? 'cancelada' : ''}" data-id="${apt.id}">
        <div class="apt-date-badge">
          <div class="apt-date-day">${d}</div>
          <div class="apt-date-mon">${SHORT_MONTHS[Number(m) - 1]} ${y}</div>
        </div>
        <div class="apt-info">
          <div class="apt-type">${apt.tipoConsulta}</div>
          <div class="apt-meta">
            <span class="status-pill ${apt.status}">${apt.status}</span>
            ${apt.motivoConsulta ? `· ${apt.motivoConsulta}` : ''}
          </div>
          ${apt.updatedAt ? `<div class="apt-meta" style="margin-top:2px;font-size:0.72rem;">Actualizada ${formatRelative(apt.updatedAt)}</div>` : ''}
        </div>
        ${!isCancelled ? `
        <div class="apt-actions">
          <button class="btn-edit" data-id="${apt.id}">Editar</button>
          <button class="btn-cancel" data-id="${apt.id}">Cancelar</button>
        </div>` : ''}
      </div>`;
  }).join('');

  listEl.querySelectorAll('.btn-edit').forEach(btn => {
    btn.addEventListener('click', () => openModal(btn.dataset.id));
  });
  listEl.querySelectorAll('.btn-cancel').forEach(btn => {
    btn.addEventListener('click', () => cancelAppointment(btn.dataset.id));
  });
}

// ── Filters ───────────────────────────────────────────────────────────────────
document.querySelectorAll('.filter-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    activeFilter = tab.dataset.filter;
    document.querySelectorAll('.filter-tab').forEach(t => t.classList.toggle('active', t === tab));
    selectedDate = null;
    renderCalendar();
    renderList();
  });
});

// ── Modal ─────────────────────────────────────────────────────────────────────
const backdrop   = document.getElementById('modal-backdrop');
const modalTitle = document.getElementById('modal-title');
const saveBtn    = document.getElementById('modal-save-btn');
const modalErr   = document.getElementById('modal-error');
const modalForm  = document.getElementById('modal-form');

function openModal(id) {
  editingId = id || null;
  modalErr.classList.remove('visible');

  if (editingId) {
    const apt = appointments.find(a => a.id === editingId);
    modalTitle.textContent = 'Reprogramar cita';
    saveBtn.textContent    = 'Guardar cambios';
    document.getElementById('m-fecha').value  = apt.fechaPreferida;
    document.getElementById('m-tipo').value   = apt.tipoConsulta;
    document.getElementById('m-motivo').value = apt.motivoConsulta || '';
  } else {
    modalTitle.textContent = 'Nueva cita';
    saveBtn.textContent    = 'Guardar cita';
    modalForm.reset();
    if (selectedDate) document.getElementById('m-fecha').value = selectedDate;
  }

  backdrop.classList.add('open');
  document.getElementById('m-fecha').focus();
}

function closeModal() {
  backdrop.classList.remove('open');
  editingId = null;
}

document.getElementById('new-apt-btn').addEventListener('click', () => openModal(null));
document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('modal-cancel-btn').addEventListener('click', closeModal);
backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

// ── Save (create or update) ───────────────────────────────────────────────────
modalForm.addEventListener('submit', async e => {
  e.preventDefault();
  modalErr.classList.remove('visible');

  const fecha  = document.getElementById('m-fecha').value;
  const tipo   = document.getElementById('m-tipo').value;
  const motivo = document.getElementById('m-motivo').value.trim();

  if (!fecha || !tipo) {
    modalErr.textContent = 'La fecha y el tipo de consulta son requeridos.';
    modalErr.classList.add('visible');
    return;
  }

  saveBtn.disabled    = true;
  saveBtn.textContent = 'Guardando...';

  try {
    let data;
    if (editingId) {
      data = await api('PUT', `/api/appointment/${editingId}`,
        { fechaPreferida: fecha, tipoConsulta: tipo, motivoConsulta: motivo || null });
    } else {
      data = await api('POST', '/api/appointment',
        { fechaPreferida: fecha, tipoConsulta: tipo, motivoConsulta: motivo || null });
    }

    if (!data.ok) {
      modalErr.textContent = data.error;
      modalErr.classList.add('visible');
      return;
    }

    closeModal();
    await loadAppointments();
  } catch {
    modalErr.textContent = 'Error de conexión. Intenta de nuevo.';
    modalErr.classList.add('visible');
  } finally {
    saveBtn.disabled    = false;
    saveBtn.textContent = editingId ? 'Guardar cambios' : 'Guardar cita';
  }
});

// ── Cancel appointment ────────────────────────────────────────────────────────
async function cancelAppointment(id) {
  const apt = appointments.find(a => a.id === id);
  if (!apt) return;
  if (!confirm(`¿Cancelar la cita del ${formatDateLong(apt.fechaPreferida)} (${apt.tipoConsulta})?`)) return;

  const data = await api('DELETE', `/api/appointment/${id}`);
  if (data.ok) {
    await loadAppointments();
  } else {
    alert(data.error || 'No se pudo cancelar la cita.');
  }
}

// ── Logout ────────────────────────────────────────────────────────────────────
document.getElementById('logout-btn').addEventListener('click', async () => {
  await api('POST', '/auth/logout');
  localStorage.clear();
  window.location.href = '/login';
});

// ── Date formatting helpers ───────────────────────────────────────────────────
function formatDateLong(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d} de ${MONTH_NAMES[m - 1]} de ${y}`;
}

function formatRelative(isoStr) {
  const diff = Date.now() - new Date(isoStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)   return 'justo ahora';
  if (mins < 60)  return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)   return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return `hace ${days} día${days > 1 ? 's' : ''}`;
}

// ── Init ──────────────────────────────────────────────────────────────────────
loadAppointments();
