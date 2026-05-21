const tabs       = document.querySelectorAll('.tab-btn');
const loginForm  = document.getElementById('login-form');
const regForm    = document.getElementById('register-form');
const loginErr   = document.getElementById('login-error');
const regErr     = document.getElementById('register-error');

function showError(el, msg) {
  el.textContent = msg;
  el.classList.add('visible');
}
function clearError(el) {
  el.textContent = '';
  el.classList.remove('visible');
}

function switchTab(tab) {
  tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  loginForm.classList.toggle('hidden', tab !== 'login');
  regForm.classList.toggle('hidden', tab !== 'register');
  clearError(loginErr);
  clearError(regErr);
}

tabs.forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));
document.getElementById('go-register').addEventListener('click', e => { e.preventDefault(); switchTab('register'); });
document.getElementById('go-login').addEventListener('click',    e => { e.preventDefault(); switchTab('login'); });

// ── Login ─────────────────────────────────────────────────────────────────────
loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  clearError(loginErr);

  const btn      = document.getElementById('login-btn');
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  btn.disabled = true;
  btn.textContent = 'Verificando...';

  try {
    const res  = await fetch('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();

    if (!data.ok) { showError(loginErr, data.error); return; }

    localStorage.setItem('token', data.token);
    localStorage.setItem('user',  JSON.stringify(data.user));
    window.location.href = '/dashboard';
  } catch {
    showError(loginErr, 'Error de conexión. Intenta de nuevo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Iniciar sesión';
  }
});

// ── Register ──────────────────────────────────────────────────────────────────
regForm.addEventListener('submit', async e => {
  e.preventDefault();
  clearError(regErr);

  const btn      = document.getElementById('register-btn');
  const name     = document.getElementById('reg-name').value.trim();
  const email    = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const confirm  = document.getElementById('reg-confirm').value;

  if (password.length < 6)    { showError(regErr, 'La contraseña debe tener al menos 6 caracteres.'); return; }
  if (password !== confirm)   { showError(regErr, 'Las contraseñas no coinciden.'); return; }

  btn.disabled = true;
  btn.textContent = 'Creando cuenta...';

  try {
    const res  = await fetch('/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });
    const data = await res.json();

    if (!data.ok) { showError(regErr, data.error); return; }

    localStorage.setItem('token', data.token);
    localStorage.setItem('user',  JSON.stringify(data.user));
    window.location.href = '/dashboard';
  } catch {
    showError(regErr, 'Error de conexión. Intenta de nuevo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Crear cuenta';
  }
});
