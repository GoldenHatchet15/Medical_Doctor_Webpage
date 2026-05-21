document.getElementById('appt-form').addEventListener('submit', async function (e) {
  e.preventDefault();

  const note = document.getElementById('form-note');

  const nombre   = document.getElementById('appt-nombre').value.trim();
  const apellido = document.getElementById('appt-apellido').value.trim();
  const telefono = document.getElementById('appt-telefono').value.trim();
  const email    = document.getElementById('appt-email').value.trim();
  const fecha    = document.getElementById('appt-fecha').value;
  const tipo     = document.getElementById('appt-tipo').value;
  const motivo   = document.getElementById('appt-motivo').value.trim();

  if (!nombre || !apellido || !telefono || !email || !fecha || !tipo) {
    note.textContent = 'Por favor completa todos los campos requeridos.';
    note.style.color = '#f4a65a';
    return;
  }

  const appointment = {
    id: Date.now(),
    submittedAt: new Date().toISOString(),
    nombre,
    apellido,
    telefono,
    email,
    fechaPreferida: fecha,
    tipoConsulta: tipo,
    motivoConsulta: motivo || null,
    status: 'pendiente'
  };

  try {
    const res = await fetch('/appointment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(appointment),
    });

    const data = await res.json();

    if (!res.ok || !data.ok) throw new Error(data.error || 'Error del servidor');

    this.reset();
    note.textContent = '¡Solicitud enviada! Nos comunicaremos contigo en menos de 24 horas para confirmar tu cita.';
    note.style.color = '#a8d5b5';
  } catch (err) {
    note.textContent = 'Ocurrió un error al enviar tu solicitud. Por favor intenta de nuevo.';
    note.style.color = '#f4a65a';
    console.error(err);
  }
});
