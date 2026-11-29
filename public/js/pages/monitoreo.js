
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
    puntoGPS
} from '../core/utils.js';

import { crearAnimador } from '../core/gps-animacion.js';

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

        <div class="map-layout gps-pro-layout">

            <section class="card gps-sidebar">

                <h3>Encomiendas</h3>

                <p class="muted">
                    Selecciona un envío para consultar su ruta.
                </p>

                <input id="buscar-gps"
                       placeholder="Código, origen o destino">

                <select id="filtro-gps">
                    <option value="">Todos los estados</option>
                    <option value="REGISTRADA">Registradas</option>
                    <option value="EN_RUTA">En ruta</option>
                    <option value="INCIDENCIA">Incidencias</option>
                    <option value="ENTREGADA">Entregadas</option>
                </select>

                <div id="lista-gps"
                     class="shipment-list mt-20"></div>

            </section>

            <section class="card map-card gps-main-card">

                <div class="gps-toolbar">

                    <div>
                        <span class="eyebrow">
                            Seguimiento logístico
                        </span>

                        <h3 id="map-title">
                            Mapa de recorrido
                        </h3>
                    </div>

                    <button id="centrar-mapa"
                            class="btn btn-outline btn-small">
                        Centrar mapa
                    </button>

                </div>

                <div class="map-legend">
                    <span>
                        <i class="legend-planned"></i>
                        Ruta planificada
                    </span>

                    <span>
                        <i class="legend-traveled"></i>
                        Recorrido simulado
                    </span>
                </div>

                <div id="map"></div>

                <div id="map-details"
                     class="map-details"></div>

            </section>

        </div>
    `);

    if (!window.L) {
        throw new Error('Leaflet no está disponible.');
    }

    const L = window.L;

    const mapa = L.map('map').setView(
        [-9.19, -75.02],
        6
    );

    L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
            maxZoom: 16,

            attribution:
                'Tiles &copy; Esri | Rutas &copy; openrouteservice.org | &copy; OpenStreetMap contributors'
        }
    ).addTo(mapa);

    const animador = crearAnimador(L);

    const iconoVehiculo = L.divIcon({
        className: 'gps-vehicle-icon',

        html: `
            <div class="gps-vehicle">

                <svg width="23"
                     height="23"
                     viewBox="0 0 24 24"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="1.8">

                    <rect x="2" y="5"
                          width="13"
                          height="12"
                          rx="2"/>

                    <path d="M15 9h4l3 4v4h-7"/>

                    <circle cx="6" cy="18" r="2"/>
                    <circle cx="18" cy="18" r="2"/>

                </svg>

            </div>
        `,

        iconSize: [44, 44],
        iconAnchor: [22, 22]
    });

    let rows = [];

    let seleccionado = params.get('codigo') || null;

    let codigoNoDisponible = false;

    let rutaPlanificada = null;
    let rutaRealizada = null;

    let origenMarker = null;
    let destinoMarker = null;
    let vehiculoMarker = null;

    let rutaKey = null;
    let centrarPendiente = true;

    let version = 0;
    let socket = null;

    let cargando = false;
    let pendiente = false;
    let cerrado = false;
    let refreshTimer = null;

    // ==================================
    // FUNCIONES DE FORMATO
    // ==================================

    function km(metros) {
        if (
            metros == null ||
            !Number.isFinite(Number(metros))
        ) {
            return '—';
        }

        return (
            Number(metros) / 1000
        ).toLocaleString('es-PE', {
            maximumFractionDigits: 1
        }) + ' km';
    }

    function duracion(segundos) {
        if (segundos == null) return 'No disponible';

        const n = Math.max(0, Math.ceil(Number(segundos)));

        if (!Number.isFinite(n)) {
            return 'No disponible';
        }

        const horas = Math.floor(n / 3600);

        const minutos = Math.floor(
            (n % 3600) / 60
        );

        const secs = n % 60;

        return horas
            ? `${horas} h ${minutos} min`
            : `${minutos} min ${secs} s`;
    }

    function llegada(envio, ruta) {
        if (envio.estado === 'ENTREGADA') {
            return 'Entregada';
        }

        if (envio.estado === 'INCIDENCIA') {
            return 'Seguimiento pausado';
        }

        const segundos = ruta?.eta_demo_segundos;

        if (segundos == null) {
            return 'Pendiente de cálculo';
        }

        if (envio.estado === 'REGISTRADA') {
            return `${duracion(segundos)} de viaje demo`;
        }

        if (!envio.vehiculo_id) {
            return 'Sin vehículo asignado';
        }

        if (envio.lat == null || envio.lng == null) {
            return 'Esperando inicio GPS';
        }

        if (segundos <= 0) {
            return 'Llegada simulada';
        }

        return new Date(
            Date.now() + segundos * 1000
        ).toLocaleString('es-PE');
    }

    function conexion(texto, online = false) {
        $('conexion').textContent = texto;

        $('conexion').className = online
            ? 'connection online'
            : 'connection';
    }

    // ==================================
    // LIMPIAR MAPA Y SELECCION
    // ==================================

    function limpiarMapa() {
        animador.detener();

        [
            rutaPlanificada,
            rutaRealizada,
            origenMarker,
            destinoMarker,
            vehiculoMarker
        ]
            .filter(Boolean)
            .forEach(layer => mapa.removeLayer(layer));

        rutaPlanificada = null;
        rutaRealizada = null;

        origenMarker = null;
        destinoMarker = null;
        vehiculoMarker = null;

        rutaKey = null;
    }

    function centrarMapa() {
        if (rutaPlanificada) {
            mapa.fitBounds(
                rutaPlanificada.getBounds(),
                {
                    padding: [35, 35],
                    maxZoom: 13
                }
            );

        } else if (vehiculoMarker) {
            mapa.setView(
                vehiculoMarker.getLatLng(),
                12
            );
        }
    }

    // ==================================
    // LISTADO DE ENCOMIENDAS
    // ==================================

    function pintarLista() {
        const texto = $('buscar-gps')
            .value.trim().toLowerCase();

        const estado = $('filtro-gps').value;

        const filtrados = rows.filter(e =>
            `${e.codigo} ${e.origen} ${e.destino}`
                .toLowerCase()
                .includes(texto) &&

            (!estado || e.estado === estado)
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
                        ${esc(e.origen)}
                        →
                        ${esc(e.destino)}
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
    // MOSTRAR RUTA Y MARCADOR
    // ==================================

    function pintarMapa(envio, ruta) {
        const key = JSON.stringify([
            envio.codigo,
            envio.origen,
            envio.destino
        ]);

        if (rutaKey && rutaKey !== key) {
            limpiarMapa();
        }

        const puntos = (ruta.puntos || [])
            .map(puntoGPS)
            .filter(Boolean);

        if (puntos.length > 1 && !rutaPlanificada) {

            rutaPlanificada = L.polyline(
                puntos,
                {
                    color: '#8d76b5',
                    weight: 5,
                    opacity: 0.85,
                    dashArray: '10 8'
                }
            ).addTo(mapa);

            origenMarker = L.circleMarker(
                puntos[0],
                {
                    radius: 9,
                    color: '#ffffff',
                    weight: 3,
                    fillColor: '#5b2c83',
                    fillOpacity: 1
                }
            )
                .addTo(mapa)
                .bindTooltip('Origen');

            destinoMarker = L.circleMarker(
                puntos.at(-1),
                {
                    radius: 9,
                    color: '#ffffff',
                    weight: 3,
                    fillColor: '#e7267a',
                    fillOpacity: 1
                }
            )
                .addTo(mapa)
                .bindTooltip('Destino');

            rutaKey = key;

            centrarPendiente = true;
        }

        const recorrido = (ruta.recorrido || [])
            .map(puntoGPS)
            .filter(Boolean);

        if (recorrido.length > 1) {

            if (rutaRealizada) {
                rutaRealizada.setLatLngs(recorrido);

            } else {
                rutaRealizada = L.polyline(
                    recorrido,
                    {
                        color: '#0f6b5c',
                        weight: 6,
                        opacity: 0.95
                    }
                ).addTo(mapa);
            }

        } else if (rutaRealizada) {
            mapa.removeLayer(rutaRealizada);
            rutaRealizada = null;
        }

        // Si aun no se despacho, el origen es
        // solamente una referencia planificada.
        const punto = envio.estado === 'REGISTRADA'
            ? puntos[0]
            : puntoGPS(envio);

        if (punto) {

            if (!vehiculoMarker) {

                vehiculoMarker = L.marker(
                    punto,
                    {
                        icon: iconoVehiculo
                    }
                ).addTo(mapa);

            } else if (!animador.activo()) {
                vehiculoMarker.setLatLng(punto);
            }

            const popup = document.createElement('div');

            popup.textContent =
                `${envio.codigo} · ${
                    envio.estado === 'REGISTRADA'
                        ? 'Origen planificado'
                        : 'GPS simulado'
                }`;

            vehiculoMarker.bindPopup(popup);

        } else if (vehiculoMarker) {
            animador.detener();

            mapa.removeLayer(vehiculoMarker);

            vehiculoMarker = null;
        }

        if (
            centrarPendiente &&
            (rutaPlanificada || vehiculoMarker)
        ) {
            centrarMapa();
            centrarPendiente = false;
        }
    }

    // ==================================
    // ESTADISTICAS DEL RECORRIDO
    // ==================================

    function pintarDetalle(envio, ruta) {
        const porcentaje =
            ruta.progreso == null
                ? null
                : Math.max(
                    0,
                    Math.min(100, Number(ruta.progreso))
                );

        const progreso = Number.isFinite(porcentaje)
            ? porcentaje
            : null;

        const mensajes = {
            CALCULANDO:
                'Calculando la ruta por carretera...',

            NO_DISPONIBLE:
                'No se pudo calcular la ruta. Revisa las direcciones y la API de HeiGIT.',

            POSICION_INCOMPATIBLE:
                'La posición anterior no coincide con la ruta planificada.',

            DISPONIBLE:
                'Ruta vial de referencia calculada mediante openrouteservice.',

            ERROR:
                'No se pudo consultar la ruta planificada.'
        };

        const mensaje =
            mensajes[ruta.estado_ruta] ||
            'Ruta pendiente de preparación.';

        const velocidad = envio.estado === 'REGISTRADA' ||
            envio.estado === 'ENTREGADA' ||
            envio.estado === 'INCIDENCIA'

            ? '0 km/h'

            : envio.velocidad == null

                ? 'Pendiente'

                : `${Number(envio.velocidad).toFixed(1)} km/h`;

        $('map-title').textContent = envio.codigo;

        $('map-details').innerHTML = `
            <div class="gps-detail-heading">

                <div>
                    <span class="eyebrow">
                        Información de seguimiento
                    </span>

                    <h2>${esc(envio.codigo)}</h2>

                    <p class="muted">
                        ${esc(envio.origen)}
                        →
                        ${esc(envio.destino)}
                    </p>
                </div>

                ${badge(envio.estado)}

            </div>

            <div class="gps-progress-card">

                <div class="gps-progress-header">
                    <strong>Progreso del recorrido</strong>

                    <strong class="gps-percentage">
                        ${progreso === null
                            ? '—'
                            : progreso.toFixed(1) + '%'}
                    </strong>
                </div>

                <progress
                    class="gps-progress"
                    max="100"
                    value="${progreso ?? 0}">
                </progress>

                <div class="gps-distance-grid">

                    <div>
                        <small>Distancia total</small>
                        <strong>${esc(km(ruta.distancia))}</strong>
                    </div>

                    <div>
                        <small>Recorrido simulado</small>
                        <strong>${esc(km(ruta.distancia_recorrida))}</strong>
                    </div>

                    <div>
                        <small>Distancia pendiente</small>
                        <strong>${esc(km(ruta.distancia_restante))}</strong>
                    </div>

                </div>

            </div>

            <div class="grid-3 gps-metrics">

                <article class="card accent-green">
                    <small class="muted">
                        Velocidad simulada
                    </small>

                    <h3>${esc(velocidad)}</h3>
                </article>

                <article class="card accent-blue">
                    <small class="muted">
                        Última actualización GPS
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
                        ${esc(llegada(envio, ruta))}
                    </h3>
                </article>

            </div>

            <div class="gps-info">

                <div>
                    <small>Conductor</small>

                    <strong>
                        ${esc(envio.conductor || 'Sin asignar')}
                    </strong>
                </div>

                <div>
                    <small>Vehículo</small>

                    <strong>
                        ${esc(envio.placa || 'Sin asignar')}
                    </strong>
                </div>

                <div>
                    <small>Fuente</small>

                    <strong>Simulación académica</strong>
                </div>

            </div>

            <div class="notice notice-info mt-20">
                ${esc(mensaje)}
            </div>

            ${envio.estado === 'REGISTRADA'
                ? `
                    <p class="muted mt-20">
                        El vehículo comenzará a moverse
                        cuando la encomienda sea despachada.
                    </p>
                `
                : ''}

            <div class="actions mt-20">

                <a class="btn btn-outline"
                   href="/${esAdmin()
                       ? 'qr'
                       : 'rastrear'}?codigo=${enc(envio.codigo)}">

                    Ver código QR

                </a>

            </div>
        `;
    }

    // ==================================
    // CONSULTAR DETALLE
    // ==================================

    async function detalle() {
        const actual = ++version;

        const envio = rows.find(e =>
            e.codigo === seleccionado
        );

        if (!envio) {
            limpiarMapa();

            $('map-details').innerHTML = empty(
                codigoNoDisponible
                    ? 'La encomienda no está disponible para tu cuenta.'
                    : 'Selecciona una encomienda.'
            );

            return;
        }

        let ruta;

        try {
            ruta = await api(
                `/encomiendas/${enc(envio.codigo)}/ruta-demo`
            );

        } catch (error) {
            ruta = {
                puntos: [],
                recorrido: [],
                estado_ruta: 'ERROR'
            };

            console.error(
                '[RUTA DEMO]',
                error.message
            );
        }

        if (
            cerrado ||
            actual !== version ||
            seleccionado !== envio.codigo
        ) {
            return;
        }

        pintarMapa(envio, ruta);
        pintarDetalle(envio, ruta);
    }

    function seleccionar(codigo) {
        seleccionado = codigo;

        codigoNoDisponible = false;

        centrarPendiente = true;

        version++;

        limpiarMapa();

        pintarLista();

        detalle().catch(manejarError);
    }

    // ==================================
    // ACTUALIZAR DATOS
    // ==================================

    async function actualizar() {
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

            await detalle();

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

    function programarActualizacion() {
        clearTimeout(refreshTimer);

        refreshTimer = setTimeout(
            actualizar,
            350
        );
    }

    // ==================================
    // EVENTOS DE INTERFAZ
    // ==================================

    on('buscar-gps', 'input', pintarLista);

    on('filtro-gps', 'change', pintarLista);

    on('centrar-mapa', 'click', centrarMapa);

    on('lista-gps', 'click', event => {
        const boton =
            event.target.closest('[data-codigo]');

        if (boton) {
            seleccionar(boton.dataset.codigo);
        }
    });

    await actualizar();

    // ==================================
    // SOCKET.IO Y ANIMACION
    // ==================================

    if (typeof window.io === 'function') {

        socket = window.io();

        socket.on('connect', () => {
            conexion('Conectado en vivo', true);
            programarActualizacion();
        });

        socket.on('disconnect', () => {
            animador.detener();
            conexion('Desconectado');
        });

        socket.on('connect_error', () => {
            conexion('Reconectando...');
        });

        socket.on('posicion:nueva', data => {

            // Animar exclusivamente el envio consultado.
            if (
                data.codigo === seleccionado &&
                vehiculoMarker &&
                Array.isArray(data.trayecto)
            ) {
                animador.mover(
                    vehiculoMarker,
                    data.trayecto,
                    data.animacion_ms
                );
            }

            programarActualizacion();
        });

        socket.on('encomienda:actualizada', data => {
            if (data?.codigo === seleccionado) {
                animador.detener();
            }

            programarActualizacion();
        });

    } else {
        conexion('Actualización periódica');
    }

    const polling = setInterval(
        actualizar,
        5000
    );

    const observer = new ResizeObserver(() => {
        if (!cerrado) mapa.invalidateSize();
    });

    observer.observe($('map'));

    window.addEventListener('pagehide', () => {
        cerrado = true;

        clearInterval(polling);
        clearTimeout(refreshTimer);

        observer.disconnect();

        animador.detener();

        socket?.disconnect();

        mapa.remove();

    }, { once: true });
}
