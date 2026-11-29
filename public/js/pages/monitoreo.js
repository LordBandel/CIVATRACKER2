
import { api } from '../core/api.js';
import { esAdmin } from '../core/auth.js';

import {
    $,
    on,
    esc,
    enc,
    lista,
    params,
    fecha,
    etaText,
    puntoGPS
} from '../core/utils.js';

import { layoutPrivado } from '../components/layout.js';

import {
    encabezado,
    avisoGPS,
    badge,
    empty,
    manejarError
} from '../components/ui.js';

export default async function monitoreo() {
    layoutPrivado(`
        ${encabezado(
            esAdmin()
                ? 'Monitoreo GPS'
                : 'Encomiendas en vivo',

            'Consulta la ubicación y recorrido de tus envíos.',

            '<span id="conexion" class="connection">Conectando...</span>'
        )}

        ${avisoGPS()}

        <div class="map-layout">

            <section class="card">

                <h3>Encomiendas</h3>

                <p class="muted">
                    Selecciona un envío para conocer su recorrido.
                </p>

                <input id="buscar-gps"
                       placeholder="Buscar código o destino...">

                <div id="lista-gps"
                     class="shipment-list mt-20"></div>

            </section>

            <section class="card map-card">

                <div class="map-legend">

                    <span>
                        <i class="legend-planned"></i>
                        Ruta planificada
                    </span>

                    <span>
                        <i class="legend-traveled"></i>
                        Recorrido registrado
                    </span>

                </div>

                <div id="map"></div>

                <div id="map-details"
                     class="map-details"></div>

            </section>

        </div>
    `);

    if (!window.L) {
        throw new Error('No se pudo cargar Leaflet.');
    }

    const L = window.L;

    const mapa = L.map('map').setView(
        [-6.7714, -79.84],
        7
    );

    L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
            maxZoom: 16,
            attribution:
                'Tiles &copy; Esri | Rutas &copy; openrouteservice.org | &copy; OpenStreetMap contributors'
        }
    ).addTo(mapa);

    // ==================================
    // ICONO PERSONALIZADO
    // ==================================

    const iconoVehiculo = L.divIcon({
        className: 'gps-vehicle-icon',

        html: `
            <div class="gps-vehicle">
                <svg viewBox="0 0 24 24"
                     width="23"
                     height="23"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="1.8">

                    <rect x="2" y="5"
                          width="13" height="12"
                          rx="2"/>

                    <path d="M15 9h4l3 4v4h-7"/>

                    <circle cx="6" cy="18" r="2"/>
                    <circle cx="18" cy="18" r="2"/>

                </svg>
            </div>
        `,

        iconSize: [42, 42],
        iconAnchor: [21, 21]
    });

    // ==================================
    // ESTADO DEL MONITOREO
    // ==================================

    const markers = new Map();

    let rows = [];

    let seleccionado = params.get('codigo') || null;

    let rutaPlanificada = null;
    let rutaRealizada = null;

    let origenMarker = null;
    let destinoMarker = null;

    let rutaCargada = null;

    let socket = null;

    let version = 0;
    let cargando = false;
    let pendiente = false;
    let cerrado = false;
    let codigoNoDisponible = false;

    function conexion(texto, online = false) {
        $('conexion').textContent = texto;

        $('conexion').className = online
            ? 'connection online'
            : 'connection';
    }

    // ==================================
    // LIMPIAR MAPA
    // ==================================

    function limpiarRutas() {
        [
            rutaPlanificada,
            rutaRealizada,
            origenMarker,
            destinoMarker
        ]
            .filter(Boolean)
            .forEach(layer => mapa.removeLayer(layer));

        rutaPlanificada = null;
        rutaRealizada = null;

        origenMarker = null;
        destinoMarker = null;

        rutaCargada = null;
    }

    // ==================================
    // LISTADO
    // ==================================

    function pintarLista() {
        const search = $('buscar-gps')
            .value
            .trim()
            .toLowerCase();

        const filtrados = rows.filter(e =>
            `${e.codigo} ${e.origen} ${e.destino}`
                .toLowerCase()
                .includes(search)
        );

        $('lista-gps').innerHTML = filtrados.length

            ? filtrados.map(e => `
                <button
                    data-codigo="${esc(e.codigo)}"

                    class="shipment-item ${
                        e.codigo === seleccionado
                            ? 'active'
                            : ''
                    }"
                >

                    <strong>${esc(e.codigo)}</strong>

                    <small>
                        ${esc(e.origen)} → ${esc(e.destino)}
                    </small>

                    ${badge(e.estado)}

                    <small>
                        ${e.fecha_gps
                            ? esc(fecha(e.fecha_gps))
                            : 'Pendiente de posición GPS'}
                    </small>

                </button>
            `).join('')

            : empty('No hay encomiendas disponibles.');
    }

    // ==================================
    // ACTUALIZAR MARCADORES
    // ==================================

    function pintarMarcadores() {
        const visibles = new Set();

        for (const envio of rows) {
            const punto = puntoGPS(envio);

            if (!punto) continue;

            visibles.add(envio.codigo);

            const popup = document.createElement('div');

            popup.textContent =
                `${envio.codigo} · ${envio.estado}`;

            if (markers.has(envio.codigo)) {
                markers.get(envio.codigo)
                    .setLatLng(punto)
                    .setPopupContent(popup);

            } else {
                const marker = L.marker(punto, {
                    icon: iconoVehiculo
                })
                    .addTo(mapa)
                    .bindPopup(popup);

                marker.on('click', () => {
                    seleccionar(envio.codigo, false);
                });

                markers.set(envio.codigo, marker);
            }
        }

        for (const [codigo, marker] of markers) {
            if (!visibles.has(codigo)) {
                mapa.removeLayer(marker);

                markers.delete(codigo);
            }
        }
    }

    // ==================================
    // RUTA PLANIFICADA
    // ==================================

    async function cargarPlanificada(envio, actual, centrar) {
        const key = JSON.stringify([
            envio.codigo,
            envio.origen,
            envio.destino
        ]);

        if (rutaCargada === key && rutaPlanificada) {
            if (centrar) {
                mapa.fitBounds(
                    rutaPlanificada.getBounds(),
                    { padding: [35, 35] }
                );
            }

            return;
        }

        if (rutaCargada && rutaCargada !== key) {
            limpiarRutas();
        }

        const data = await api(
            `/encomiendas/${enc(envio.codigo)}/ruta-demo`
        );

        if (cerrado || actual !== version) return;

        const puntos = (data.puntos || [])
            .map(puntoGPS)
            .filter(Boolean);

        if (puntos.length < 2) {
            return;
        }

        if (rutaPlanificada) {
            mapa.removeLayer(rutaPlanificada);
        }

        if (origenMarker) {
            mapa.removeLayer(origenMarker);
        }

        if (destinoMarker) {
            mapa.removeLayer(destinoMarker);
        }

        rutaPlanificada = L.polyline(
            puntos,
            {
                color: '#8d76b5',
                weight: 5,
                opacity: 0.75,
                dashArray: '9 9'
            }
        ).addTo(mapa);

        rutaPlanificada.bringToBack();

        origenMarker = L.circleMarker(
            puntos[0],
            {
                radius: 8,
                color: '#ffffff',
                weight: 2,
                fillColor: '#5b2c83',
                fillOpacity: 1
            }
        )
            .addTo(mapa)
            .bindTooltip('Origen');

        destinoMarker = L.circleMarker(
            puntos[puntos.length - 1],
            {
                radius: 8,
                color: '#ffffff',
                weight: 2,
                fillColor: '#e7267a',
                fillOpacity: 1
            }
        )
            .addTo(mapa)
            .bindTooltip('Destino');

        rutaCargada = key;

        mapa.fitBounds(
            rutaPlanificada.getBounds(),
            { padding: [35, 35] }
        );
    }

    // ==================================
    // HISTORIAL DE POSICIONES
    // ==================================

    async function cargarHistorial(envio, actual) {
        const data = await api(
            `/encomiendas/${enc(envio.codigo)}/historial`
        );

        if (cerrado || actual !== version) return;

        const puntos = lista(data)
            .map(puntoGPS)
            .filter(Boolean);

        if (rutaRealizada) {
            mapa.removeLayer(rutaRealizada);
            rutaRealizada = null;
        }

        if (puntos.length > 1) {
            rutaRealizada = L.polyline(
                puntos,
                {
                    color: '#0f6b5c',
                    weight: 5,
                    opacity: 0.9
                }
            ).addTo(mapa);
        }
    }

    // ==================================
    // INFORMACION DE ENCOMIENDA
    // ==================================

    async function detalle(centrar = false) {
        const actual = ++version;

        const envio = rows.find(
            e => e.codigo === seleccionado
        );

        if (!envio) {
            limpiarRutas();

            $('map-details').innerHTML = empty(
                codigoNoDisponible
                    ? 'La encomienda solicitada no está disponible para tu cuenta.'
                    : 'Selecciona una encomienda.'
            );

            return;
        }

        $('map-details').innerHTML = `
            <div class="page-heading">

                <div>
                    <h2>${esc(envio.codigo)}</h2>

                    <p>
                        ${esc(envio.origen)}
                        →
                        ${esc(envio.destino)}
                    </p>
                </div>

                ${badge(envio.estado)}

            </div>

            <div class="grid-3">

                <article class="card accent-green">

                    <small class="muted">
                        Velocidad
                    </small>

                    <h3>
                        ${envio.velocidad != null
                            ? `${esc(envio.velocidad)} km/h`
                            : 'Sin datos'}
                    </h3>

                </article>

                <article class="card accent-blue">

                    <small class="muted">
                        Última actualización
                    </small>

                    <h3>
                        ${esc(fecha(envio.fecha_gps))}
                    </h3>

                </article>

                <article class="card accent-yellow">

                    <small class="muted">
                        Llegada estimada (demo)
                    </small>

                    <h3>
                        ${esc(etaText(envio))}
                    </h3>

                </article>

            </div>

            <div class="gps-info mt-20">

                <div>
                    <small class="muted">Conductor</small>
                    <strong>
                        ${esc(envio.conductor || 'Sin asignar')}
                    </strong>
                </div>

                <div>
                    <small class="muted">Vehículo</small>
                    <strong>
                        ${esc(envio.placa || 'Sin asignar')}
                    </strong>
                </div>

                <div>
                    <small class="muted">Fuente</small>
                    <strong>
                        ${envio.fuente === 'SEGURSAT'
                            ? 'SegurSat'
                            : 'Simulación / manual'}
                    </strong>
                </div>

            </div>

            <p id="ruta-info"
               class="muted mt-20"></p>

            <div class="actions">

                <a class="btn btn-outline"
                   href="/${esAdmin()
                       ? 'qr'
                       : 'rastrear'}?codigo=${enc(envio.codigo)}">
                    Ver código QR
                </a>

                <button id="centrar-mapa"
                        class="btn btn-green">
                    Centrar mapa
                </button>

            </div>
        `;

        on('centrar-mapa', 'click', () => {
            if (rutaPlanificada) {
                mapa.fitBounds(
                    rutaPlanificada.getBounds(),
                    { padding: [35, 35] }
                );

            } else if (markers.has(envio.codigo)) {
                mapa.flyTo(
                    markers.get(envio.codigo).getLatLng(),
                    12
                );
            }
        });

        if (
            centrar &&
            !rutaPlanificada &&
            markers.has(envio.codigo)
        ) {
            mapa.flyTo(
                markers.get(envio.codigo).getLatLng(),
                10
            );
        }

        await cargarPlanificada(
            envio,
            actual,
            centrar
        );

        if (cerrado || actual !== version) return;

        $('ruta-info').textContent = rutaPlanificada

            ? 'Ruta vial de referencia calculada mediante openrouteservice.'

            : envio.estado === 'REGISTRADA'

                ? 'El seguimiento comenzará cuando la encomienda sea despachada.'

                : 'Ruta planificada pendiente o no disponible.';

        await cargarHistorial(envio, actual);
    }

    // ==================================
    // SELECCIONAR ENCOMIENDA
    // ==================================

    function seleccionar(codigo, centrar = true) {
        codigoNoDisponible = false;

        seleccionado = codigo;

        limpiarRutas();

        pintarLista();

        detalle(centrar).catch(manejarError);
    }

    // ==================================
    // ACTUALIZIZACION AUTOMATICA
    // ==================================

    async function actualizar(centrar = false) {
        if (cerrado) return;

        if (cargando) {
            pendiente = true;
            return;
        }

        cargando = true;

        try {
            const data = lista(
                await api('/encomiendas')
            );

            if (cerrado) return;

            rows = data;

            if (
                seleccionado &&
                !rows.some(e => e.codigo === seleccionado)
            ) {
                seleccionado = null;
                codigoNoDisponible = true;
            }

            if (!seleccionado && !codigoNoDisponible) {
                seleccionado = rows[0]?.codigo || null;
            }

            pintarLista();
            pintarMarcadores();

            await detalle(centrar);

        } catch (error) {
            if (!cerrado) manejarError(error);

        } finally {
            cargando = false;

            if (pendiente && !cerrado) {
                pendiente = false;

                actualizar();
            }
        }
    }

    // ==================================
    // EVENTOS DE INTERFAZ
    // ==================================

    on('buscar-gps', 'input', pintarLista);

    on('lista-gps', 'click', event => {
        const btn = event.target.closest('[data-codigo]');

        if (btn) {
            seleccionar(btn.dataset.codigo);
        }
    });

    // ==================================
    // SOCKET.IO
    // ==================================

    await actualizar(true);

    if (typeof window.io === 'function') {
        socket = window.io();

        socket.on('connect', () => {
            conexion('Conectado en vivo', true);
            actualizar();
        });

        socket.on('disconnect', () => {
            conexion('Desconectado');
        });

        socket.on('connect_error', () => {
            conexion('Reconectando...');
        });

        socket.on('posicion:nueva', () => {
            actualizar();
        });

        socket.on('encomienda:actualizada', () => {
            actualizar();
        });

    } else {
        conexion('Actualización periódica');
    }

    // Respaldo de actualización.

    const polling = setInterval(() => {
        if (!cerrado) actualizar();
    }, 15000);

    window.addEventListener('pagehide', () => {
        cerrado = true;

        clearInterval(polling);

        socket?.disconnect();

        mapa.remove();

    }, { once: true });
}
