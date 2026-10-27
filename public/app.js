(() => {
  fetch('/api/me').then((r) => r.json()).then((me) => {
    if (me.rol !== 'ADMIN') document.querySelectorAll('.solo-admin').forEach((el) => el.remove());
  });
  
  const mapa = L.map('mapa').setView([-6.7714, -79.84], 7); // Chiclayo
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 16,
  attribution: 'Tiles &copy; Esri'
}).addTo(mapa);

  const marcadores = {}; // codigo -> L.marker
  const datos = {};      // codigo -> datos de la encomienda
  let ruta = null;       // polyline del recorrido seleccionado
  let seleccionada = null;

  const $ = (id) => document.getElementById(id);
  const fmtFecha = (f) => (f ? new Date(f).toLocaleString('es-PE') : 'Sin posición');

  function popup(d) {
  return `<strong>${d.codigo}</strong><br>${d.descripcion || ''}<br>` +
         `${d.origen} → ${d.destino}<br>` +
         `Conductor: ${d.conductor || 'Sin asignar'} · Placa: ${d.placa || '-'}<br>` +
         `${d.velocidad ?? 0} km/h · ${fmtFecha(d.fecha_gps)}`;
}

  function pintarMarcador(d) {
    if (d.lat == null) return;
    const pos = [d.lat, d.lng];
    if (marcadores[d.codigo]) marcadores[d.codigo].setLatLng(pos).setPopupContent(popup(d));
    else marcadores[d.codigo] = L.marker(pos).addTo(mapa).bindPopup(popup(d));
  }

  function pintarLista() {
    const ul = $('lista');
    ul.innerHTML = '';
    Object.values(datos).forEach((d) => {
      const li = document.createElement('li');
      li.tabIndex = 0;
      if (d.codigo === seleccionada) li.className = 'activa';
      li.innerHTML = `<strong>${d.codigo}</strong><small>${d.origen} → ${d.destino} · ${d.estado}</small>`;
      const abrir = () => seleccionar(d.codigo);
      li.addEventListener('click', abrir);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter') abrir(); });
      ul.appendChild(li);
    });
  }

  async function seleccionar(codigo) {
    seleccionada = codigo;
    $('codigo').value = codigo;
    pintarLista();
    const d = datos[codigo];
    if (d && d.lat != null) {
      mapa.flyTo([d.lat, d.lng], 11);
      if (marcadores[codigo]) marcadores[codigo].openPopup();
    }
    await dibujarRuta(codigo);
  }

  async function dibujarRuta(codigo) {
    const r = await fetch(`/api/encomiendas/${encodeURIComponent(codigo)}/historial`);
    const puntos = (await r.json()).map((p) => [p.lat, p.lng]);
    if (ruta) mapa.removeLayer(ruta);
    ruta = L.polyline(puntos, { color: '#0f6b5c', weight: 4 }).addTo(mapa);
  }

  async function cargar() {
    const r = await fetch('/api/encomiendas');
    (await r.json()).forEach((d) => { datos[d.codigo] = d; pintarMarcador(d); });
    $('codigo').innerHTML = Object.keys(datos).map((c) => `<option>${c}</option>`).join('');
    pintarLista();
  }

  // Clic en el mapa para rellenar coordenadas
  mapa.on('click', (e) => {
    $('lat').value = e.latlng.lat.toFixed(6);
    $('lng').value = e.latlng.lng.toFixed(6);
  });

  // Envío de posición, aunque lo del token es de momento
  $('enviar').addEventListener('click', async () => {
    const msg = $('mensaje');
    msg.className = '';
    msg.textContent = 'Enviando…';
    const res = await fetch('/api/posiciones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${$('token').value}` },
      body: JSON.stringify({
        codigo: $('codigo').value, lat: $('lat').value, lng: $('lng').value,
        velocidad: $('velocidad').value, rumbo: $('rumbo').value
      })
    });
    const json = await res.json();
    msg.className = res.ok ? 'ok' : 'error';
    msg.textContent = res.ok ? 'Posición registrada' : json.error;
  });

  // Tiempo real por WebSocket
  const socket = io();
  socket.on('connect', () => { $('estado-conexion').textContent = 'En vivo'; $('estado-conexion').className = 'conexion on'; });
  socket.on('disconnect', () => { $('estado-conexion').textContent = 'Desconectado'; $('estado-conexion').className = 'conexion off'; });
  socket.on('posicion:nueva', (p) => {
    datos[p.codigo] = { ...datos[p.codigo], ...p };
    pintarMarcador(datos[p.codigo]);
    if (p.codigo === seleccionada) dibujarRuta(p.codigo);
  });

  cargar();
})();
