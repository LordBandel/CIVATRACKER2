import { api } from '../core/api.js';
import { esAdmin } from '../core/auth.js';

import {
    $, on, esc, enc, lista, params,
    fecha, etaText, puntoGPS
} from '../core/utils.js';

import { layoutPrivado } from '../components/layout.js';

import {
    encabezado, avisoGPS, badge,
    empty, manejarError
} from '../components/ui.js';

export default async function monitoreo() {
    layoutPrivado(`
        ${encabezado(
            esAdmin() ? 'Monitoreo GPS' : 'Encomiendas en vivo',
            'Consulta las posiciones y recorridos de tus envíos.',
            '<span id="conexion" class="connection">Conectando...</span>'
        )}

        ${avisoGPS()}

        <div class="map-layout">

            <section class="card">
                <h3>Encomiendas</h3>
                <p class="muted">Selecciona un envío.</p>
                <div id="lista-gps" class="shipment-list"></div>
            </section>

            <section class="card map-card">
                <div id="map"></div>
                <div id="map-details" class="map-details"></div>
            </section>

        </div>
    `);

    let mapa = null;
    let ruta = null;
    let socket = null;
    let rows = [];
    let seleccionado = params.get('codigo');
    let version = 0;
    let cargando = false;
    let pendiente = false;
    let cerrado = false;

    const markers = new Map();

    if (window.L) {
        try {
            mapa = window.L.map('map').setView([-6.7714, -79.84], 7);

            window.L.tileLayer(
                'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
                {
                    maxZoom: 16,
                    attribution: 'Tiles &copy; Esri'
                }
            ).addTo(mapa);

        } catch (error) {
            console.error(error);
            mapa = null;
        }
    }

    if (!mapa) {
        $('map').innerHTML = empty('No se pudo cargar Leaflet.');
    }

    function conexion(text, online = false) {
        $('conexion').textContent = text;
        $('conexion').className =
            online ? 'connection online' : 'connection';
    }

    function pintarLista() {
        $('lista-gps').innerHTML = rows.length

            ? rows.map(e => `
                <button data-codigo="${esc(e.codigo)}"
                        class="shipment-item ${e.codigo === seleccionado ? 'active' : ''}">

                    <strong>${esc(e.codigo)}</strong>
                    <small>${esc(e.origen)} → ${esc(e.destino)}</small>

                    ${badge(e.estado)}

                    <small>${esc(fecha(e.fecha_gps))}</small>
                </button>
            `).join('')

            : empty('No tienes encomiendas disponibles.');
    }

    function pintarMarcadores() {
        if (!mapa) return;

        const visibles = new Set();

        for (const e of rows) {
            const punto = puntoGPS(e);

            if (!punto) continue;

            visibles.add(e.codigo);

            const popup = document.createElement('div');
            popup.textContent = `${e.codigo} · ${e.estado} · GPS simulado`;

            if (markers.has(e.codigo)) {
                markers.get(e.codigo)
                    .setLatLng(punto)
                    .setPopupContent(popup);
            } else {
                const marker = window.L.marker(punto)
                    .addTo(mapa)
                    .bindPopup(popup);

                marker.on('click', () => seleccionar(e.codigo, false));

                markers.set(e.codigo, marker);
            }
        }

        for (const [codigo, marker] of markers) {
            if (!visibles.has(codigo)) {
                mapa.removeLayer(marker);
                markers.delete(codigo);
            }
        }
    }

    async function detalle(centrar = false) {
        const actual = ++version;

        const e = rows.find(x => x.codigo === seleccionado);

        if (!e) {
            $('map-details').innerHTML = empty('Selecciona una encomienda.');

            if (ruta && mapa) {
                mapa.removeLayer(ruta);
                ruta = null;
            }

            return;
        }

        $('map-details').innerHTML = `
            <div class="page-heading">
                <div>
                    <h2>${esc(e.codigo)}</h2>
                    <p>${esc(e.origen)} → ${esc(e.destino)}</p>
                </div>
                ${badge(e.estado)}
            </div>

            <div class="grid-3">

                <article class="card accent-green">
                    <small>Velocidad simulada</small>
                    <h3>${esc(e.velocidad ?? '—')} km/h</h3>
                </article>

                <article class="card accent-blue">
                    <small>Última actualización</small>
                    <h3>${esc(fecha(e.fecha_gps))}</h3>
                </article>

                <article class="card accent-yellow">
                    <small>Llegada estimada</small>
                    <h3>${esc(etaText(e))}</h3>
                </article>

            </div>

            <p class="muted mt-20">
                Vehículo: ${esc(e.placa || 'Sin asignar')}
                · GPS simulado
            </p>

            <a class="btn btn-outline"
               href="/${esAdmin() ? 'qr' : 'rastrear'}?codigo=${enc(e.codigo)}">
                Ver código QR
            </a>
        `;

        if (!mapa) return;

        if (centrar && markers.has(e.codigo)) {
            const marker = markers.get(e.codigo);

            mapa.flyTo(marker.getLatLng(), 9);
            marker.openPopup();
        }

        const historial = lista(await api(
            `/encomiendas/${enc(e.codigo)}/historial`
        ));

        if (cerrado || actual !== version || seleccionado !== e.codigo) {
            return;
        }

        if (ruta) {
            mapa.removeLayer(ruta);
            ruta = null;
        }

        const puntos = historial.map(puntoGPS).filter(Boolean);

        if (puntos.length) {
            ruta = window.L.polyline(puntos, {
                color: '#0f6b5c',
                weight: 4
            }).addTo(mapa);
        }
    }

    function seleccionar(codigo, centrar = true) {
        seleccionado = codigo;
        pintarLista();

        if (ruta && mapa) {
            mapa.removeLayer(ruta);
            ruta = null;
        }

        detalle(centrar).catch(manejarError);
    }

    async function actualizar(centrar = false) {
        if (cerrado) return;

        if (cargando) {
            pendiente = true;
            return;
        }

        cargando = true;

        try {
            const data = lista(await api('/encomiendas'));

            if (cerrado) return;

            rows = data;

            if (
    seleccionado &&
    !rows.some(e => e.codigo === seleccionado)
) {
    manejarError(
        new Error(
            'La encomienda solicitada no está disponible para tu cuenta.'
        )
    );

    seleccionado = null;
}

if (!seleccionado && !params.get('codigo')) {
    seleccionado = rows[0]?.codigo || null;
}

            pintarLista();
            pintarMarcadores();

            await detalle(centrar);

        } catch (error) {
            manejarError(error);

        } finally {
            cargando = false;

            if (pendiente && !cerrado) {
                pendiente = false;
                actualizar();
            }
        }
    }

    on('lista-gps', 'click', event => {
        const btn = event.target.closest('[data-codigo]');

        if (btn) seleccionar(btn.dataset.codigo);
    });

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

        socket.on('posicion:nueva', () => actualizar());
        socket.on('encomienda:actualizada', () => actualizar());

    } else {
        conexion('Actualización periódica');
    }

    // Respaldo si Socket.io pierde la conexión.
    const polling = setInterval(() => {
        if (!socket?.connected) actualizar();
    }, 15000);

    window.addEventListener('pagehide', () => {
        cerrado = true;
        clearInterval(polling);
        socket?.disconnect();
        mapa?.remove();
    }, { once: true });
}