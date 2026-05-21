const http   = require('http');
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');

const PORT = 3000;

const FILES = {
  html:         path.join(__dirname, 'dr_mitchell_landing_page.html'),
  login:        path.join(__dirname, 'login.html'),
  dashboard:    path.join(__dirname, 'dashboard.html'),
  formJs:       path.join(__dirname, 'form.js'),
  loginJs:      path.join(__dirname, 'login.js'),
  dashboardJs:  path.join(__dirname, 'dashboard.js'),
  appointments: path.join(__dirname, 'appointments.json'),
  users:        path.join(__dirname, 'users.json'),
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
};

// Init data files
for (const key of ['appointments', 'users']) {
  if (!fs.existsSync(FILES[key])) fs.writeFileSync(FILES[key], '[]');
}

// In-memory sessions: token → { userId, expiresAt }
const sessions = new Map();

// ── Helpers ───────────────────────────────────────────────────────────────────

function readJSON(file)       { return JSON.parse(fs.readFileSync(file, 'utf-8')); }
function writeJSON(file, data){ fs.writeFileSync(file, JSON.stringify(data, null, 2)); }

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function uid(prefix = '') {
  return prefix + Date.now() + '_' + crypto.randomBytes(4).toString('hex');
}

function getToken(req) {
  const auth = req.headers['authorization'] || '';
  return auth.startsWith('Bearer ') ? auth.slice(7) : '';
}

function getSession(req) {
  const token = getToken(req);
  if (!token) return null;
  const s = sessions.get(token);
  if (!s) return null;
  if (Date.now() > s.expiresAt) { sessions.delete(token); return null; }
  return s;
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch(e) { reject(e); } });
    req.on('error', reject);
  });
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(500); res.end('Server error'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'text/plain' });
    res.end(data);
  });
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

// ── Server ────────────────────────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const url    = req.url.split('?')[0];
  const method = req.method;

  try {
    // ── Static files ────────────────────────────────────────────────────────
    if (method === 'GET') {
      if (url === '/' || url === '/dr_mitchell_landing_page.html') return serveFile(res, FILES.html);
      if (url === '/login')        return serveFile(res, FILES.login);
      if (url === '/dashboard')    return serveFile(res, FILES.dashboard);
      if (url === '/form.js')      return serveFile(res, FILES.formJs);
      if (url === '/login.js')     return serveFile(res, FILES.loginJs);
      if (url === '/dashboard.js') return serveFile(res, FILES.dashboardJs);
    }

    // ── Auth ─────────────────────────────────────────────────────────────────
    if (method === 'POST' && url === '/auth/register') {
      const { name, email, password } = await parseBody(req);
      if (!name || !email || !password)
        return json(res, 400, { ok: false, error: 'Nombre, correo y contraseña son requeridos.' });

      const users = readJSON(FILES.users);
      if (users.find(u => u.email.toLowerCase() === email.toLowerCase()))
        return json(res, 409, { ok: false, error: 'Ya existe una cuenta con este correo.' });

      const salt = crypto.randomBytes(16).toString('hex');
      const user = {
        id:           uid('usr_'),
        name:         name.trim(),
        email:        email.toLowerCase().trim(),
        passwordHash: hashPassword(password, salt),
        salt,
        createdAt:    new Date().toISOString(),
      };
      users.push(user);
      writeJSON(FILES.users, users);

      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, { userId: user.id, expiresAt: Date.now() + 24 * 3600 * 1000 });

      console.log(`[REGISTER] ${user.email} (${user.id})`);
      return json(res, 201, { ok: true, token, user: { id: user.id, name: user.name, email: user.email } });
    }

    if (method === 'POST' && url === '/auth/login') {
      const { email, password } = await parseBody(req);
      if (!email || !password)
        return json(res, 400, { ok: false, error: 'Correo y contraseña son requeridos.' });

      const users = readJSON(FILES.users);
      const user  = users.find(u => u.email.toLowerCase() === email.toLowerCase().trim());
      if (!user || hashPassword(password, user.salt) !== user.passwordHash)
        return json(res, 401, { ok: false, error: 'Credenciales incorrectas.' });

      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, { userId: user.id, expiresAt: Date.now() + 24 * 3600 * 1000 });

      console.log(`[LOGIN] ${user.email}`);
      return json(res, 200, { ok: true, token, user: { id: user.id, name: user.name, email: user.email } });
    }

    if (method === 'POST' && url === '/auth/logout') {
      sessions.delete(getToken(req));
      return json(res, 200, { ok: true });
    }

    // ── Protected API ────────────────────────────────────────────────────────
    if (url.startsWith('/api/')) {
      const session = getSession(req);
      if (!session) return json(res, 401, { ok: false, error: 'No autorizado. Por favor inicia sesión.' });

      const users = readJSON(FILES.users);
      const user  = users.find(u => u.id === session.userId);
      if (!user) return json(res, 401, { ok: false, error: 'Usuario no encontrado.' });

      if (method === 'GET' && url === '/api/me')
        return json(res, 200, { ok: true, user: { id: user.id, name: user.name, email: user.email } });

      if (method === 'GET' && url === '/api/appointments') {
        const all = readJSON(FILES.appointments);
        return json(res, 200, { ok: true, appointments: all.filter(a => a.userId === user.id) });
      }

      if (method === 'POST' && url === '/api/appointment') {
        const { fechaPreferida, tipoConsulta, motivoConsulta } = await parseBody(req);
        if (!fechaPreferida || !tipoConsulta)
          return json(res, 400, { ok: false, error: 'Fecha y tipo de consulta son requeridos.' });

        const apt = {
          id:             uid('apt_'),
          userId:         user.id,
          nombre:         user.name,
          submittedAt:    new Date().toISOString(),
          fechaPreferida,
          tipoConsulta,
          motivoConsulta: motivoConsulta || null,
          status:         'pendiente',
        };
        const all = readJSON(FILES.appointments);
        all.push(apt);
        writeJSON(FILES.appointments, all);
        console.log(`[APPOINTMENT CREATED] ${apt.id} for user ${user.id} (${user.name})`);
        return json(res, 201, { ok: true, appointment: apt });
      }

      const aptMatch = url.match(/^\/api\/appointment\/([^/]+)$/);

      if (method === 'PUT' && aptMatch) {
        const aptId = aptMatch[1];
        const body  = await parseBody(req);
        const all   = readJSON(FILES.appointments);
        const idx   = all.findIndex(a => a.id === aptId && a.userId === user.id);
        if (idx === -1) return json(res, 404, { ok: false, error: 'Cita no encontrada.' });
        if (all[idx].status === 'cancelada')
          return json(res, 400, { ok: false, error: 'No se puede editar una cita cancelada.' });

        if (body.fechaPreferida)          all[idx].fechaPreferida = body.fechaPreferida;
        if (body.tipoConsulta)            all[idx].tipoConsulta   = body.tipoConsulta;
        if (body.motivoConsulta !== undefined) all[idx].motivoConsulta = body.motivoConsulta;
        all[idx].updatedAt = new Date().toISOString();
        writeJSON(FILES.appointments, all);
        console.log(`[APPOINTMENT UPDATED] ${aptId}`);
        return json(res, 200, { ok: true, appointment: all[idx] });
      }

      if (method === 'DELETE' && aptMatch) {
        const aptId = aptMatch[1];
        const all   = readJSON(FILES.appointments);
        const idx   = all.findIndex(a => a.id === aptId && a.userId === user.id);
        if (idx === -1) return json(res, 404, { ok: false, error: 'Cita no encontrada.' });

        all[idx].status      = 'cancelada';
        all[idx].cancelledAt = new Date().toISOString();
        writeJSON(FILES.appointments, all);
        console.log(`[APPOINTMENT CANCELLED] ${aptId}`);
        return json(res, 200, { ok: true });
      }

      return json(res, 404, { ok: false, error: 'Ruta no encontrada.' });
    }

    // ── Legacy landing page form (no auth required) ──────────────────────────
    if (method === 'POST' && url === '/appointment') {
      const apt = await parseBody(req);
      const all = readJSON(FILES.appointments);
      all.push({ ...apt, id: apt.id || uid('apt_') });
      writeJSON(FILES.appointments, all);
      console.log(`[APPOINTMENT LEGACY] id: ${apt.id}`);
      return json(res, 200, { ok: true });
    }

    res.writeHead(404); res.end('Not found');

  } catch (err) {
    console.error('[ERROR]', err.message);
    json(res, 500, { ok: false, error: 'Error interno del servidor.' });
  }
});

server.listen(PORT, () => {
  console.log(`\n  Dra. Mitchell – Server at http://localhost:${PORT}`);
  console.log(`  Main page  →  http://localhost:${PORT}/`);
  console.log(`  Login      →  http://localhost:${PORT}/login`);
  console.log(`  Dashboard  →  http://localhost:${PORT}/dashboard\n`);
});
