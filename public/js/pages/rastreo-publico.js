
import { api } from '../core/api.js';
import { crearAnimador } from '../core/gps-animacion.js';
import {
    usuario,
    inicioUsuario,
    logout
} from '../core/auth.js';

import {
    $,
    esc,
    enc,
    params,
    fecha,
    puntoGPS
} from '../core/utils.js';

import { obtenerCodigo } from '../core/qr-utils.js';
import { crearLectorQR } from '../core/qr-camera.js';

const estados = {
    REGISTRADA: 'Registrada',
    EN_RUTA: 'En tránsito',
    INCIDENCIA: 'Incidencia',
    ENTREGADA: 'Entregada'
};

function campo(titulo, valor) {
    return `
        <div class="rt-data-item">
            <span>${esc(titulo)}</span>
            <strong>
                ${esc(valor ?? 'Sin información')}
            </strong>
        </div>
    `;
}

function km(metros) {
    if (
        metros == null ||
        !Number.isFinite(Number(metros))
    ) return '—';

    return (Number(metros) / 1000)
        .toFixed(1) + ' km';
}

function llegada(envio, ruta) {
    if (envio.estado === 'ENTREGADA') {
        return fecha(envio.fecha_entrega);
    }

    if (envio.estado === 'REGISTRADA') {
        return 'Pendiente de despacho';
    }

    if (envio.estado === 'INCIDENCIA') {
        return 'Recorrido pausado';
    }

    const segundos =
        ruta?.eta_demo_segundos ??
        envio.eta_demo_segundos;

    if (
        segundos == null ||
        !Number.isFinite(Number(segundos))
    ) return 'Pendiente';

    if (Number(segundos) <= 0) {
        return 'Llegada simulada';
    }

    return fecha(
        new Date(
            Date.now() + Number(segundos) * 1000
        )
    );
}

function cargarEstilos() {
    if (document.getElementById('rastreo-css')) {
        return;
    }

    const link = document.createElement('link');

    link.id = 'rastreo-css';
    link.rel = 'stylesheet';
    link.type = 'text/css';
    link.href = '/css/rastreo.css?v=2';

    link.onload = () => {
        console.log('[RASTREO] CSS cargado correctamente.');
    };

    link.onerror = () => {
        console.error(
            '[RASTREO] No se pudo cargar /css/rastreo.css'
        );
    };

    document.head.appendChild(link);
}

// ======================================
// PAGINA INDEPENDIENTE
// ======================================

export default function rastreoPublico() {
    cargarEstilos();

    document.title =
        'Rastrea tu envío | CIVA Tracker';

    $('app').innerHTML = `
        <div class="rt-page">

            <header class="rt-header">
                <div class="rt-container rt-nav">

                    <a href="/" class="rt-brand">
                        <img src="/img/logo.png"
                             alt="CIVA">
                    </a>

                    <nav class="rt-links">
                        <a href="/">Inicio</a>
                        <a href="/servicios">Servicios</a>
                        <a href="/servicios-corporativos">
                            Servicios corporativos
                        </a>
                        <a href="/contacto">Contacto</a>
                        <a href="/rastrear"
                           class="rt-active">
                            Rastrea tu envío
                        </a>
                    </nav>

                    <div class="rt-account">
                        ${usuario?.id
                            ? `
                                <a class="rt-btn rt-primary"
                                   href="${inicioUsuario()}">
                                    Ir a mi panel
                                </a>

                                <button id="rt-logout"
                                        class="rt-btn rt-outline">
                                    Cerrar sesión
                                </button>
                            `
                            : `
                                <a class="rt-btn rt-primary"
                                   href="/login?rastreo=1">
                                    Iniciar sesión
                                </a>
                            `}
                    </div>

                </div>
            </header>

            <main class="rt-main">

                <section class="rt-hero">
                    <div class="rt-container">

                        <span class="rt-eyebrow">
                            SEGUIMIENTO DE ENCOMIENDAS
                        </span>

                        <h1>
                            ¿Dónde está
                            <span>tu envío?</span>
                        </h1>

                        <p>
                            Consulta el estado y ubicación
                            de tu encomienda en un solo lugar.
                        </p>

                        <form id="rt-form"
                              class="rt-search">

                            <div class="rt-search-field">
                                <label for="rt-code">
                                    Código de seguimiento
                                </label>

                                <input id="rt-code"
                                       maxlength="20"
                                       autocomplete="off"
                                       placeholder="Ejemplo: CIVA-0005"
                                       required>
                            </div>

                            <button class="rt-btn rt-pink"
                                    id="rt-search-btn"
                                    type="submit">
                                Rastrear envío
                            </button>

                            <button class="rt-btn rt-outline"
                                    id="rt-scan-btn"
                                    type="button">
                                Escanear QR
                            </button>

                        </form>

                        <p id="rt-message"
                           class="rt-message"
                           role="status"></p>

                    </div>
                </section>

                <div class="rt-container rt-content">

                    <section id="rt-camera"
                             class="rt-card rt-camera"
                             hidden>

                        <div class="rt-heading">
                            <div>
                                <h2>Escanear código QR</h2>
                                <p>
                                    Coloca el QR frente a la cámara.
                                </p>
                            </div>

                            <button id="rt-camera-close"
                                    class="rt-btn rt-outline">
                                Cerrar
                            </button>
                        </div>

                        <video id="rt-video"
                               autoplay
                               muted
                               playsinline>
                        </video>

                        <p id="rt-camera-message"
                           role="status"></p>

                    </section>

                    <section id="rt-empty"
                             class="rt-card rt-empty">

                        <div class="rt-empty-icon">
                            <svg viewBox="0 0 24 24"
                                 fill="none"
                                 stroke="currentColor"
                                 stroke-width="1.6">

                                <path d="M3 7l9-5 9 5v10l-9 5-9-5z"/>
                                <path d="M3 7l9 5 9-5M12 12v10"/>

                            </svg>
                        </div>

                        <h2>Consulta tu encomienda</h2>

                        <p>
                            Ingresa tu código de seguimiento
                            o escanea el código QR.
                        </p>

                    </section>

                    <div id="rt-result" hidden>

                        <section class="rt-card">

                            <div id="rt-summary"></div>

                            <div id="rt-timeline"
                                 class="rt-timeline"></div>

                            <div id="rt-incident"></div>

                        </section>

                        <div class="rt-detail-grid">

                            <section class="rt-card">

                                <h2>Información del envío</h2>

                                <div id="rt-data"
                                     class="rt-data-grid">
                                </div>

                            </section>

                            <section class="rt-card rt-qr-card">

                                <h2>Código QR</h2>

                                <img id="rt-qr-image"
                                     alt="Código QR de la encomienda">

                                <strong id="rt-qr-code"></strong>

                                <p>
                                    Identificación digital
                                    de la encomienda.
                                </p>

                                <a id="rt-download"
                                   class="rt-btn rt-primary">
                                    Descargar QR
                                </a>

                            </section>

                        </div>

                        <section class="rt-card rt-map-card">

                            <div class="rt-heading">

                                <div>
                                    <h2>Ubicación de tu envío</h2>

                                    <p id="rt-map-message">
                                        Preparando recorrido...
                                    </p>
                                </div>

                                <span id="rt-connection"
                                      class="rt-connection">
                                    Actualización periódica
                                </span>

                            </div>

                            <div class="rt-map-legend">
                                <span>
                                    <i class="rt-planned"></i>
                                    Ruta planificada
                                </span>

                                <span>
                                    <i class="rt-traveled"></i>
                                    Recorrido simulado
                                </span>
                            </div>

                            <div id="rt-map"></div>

                            <div id="rt-progress"
                                 class="rt-progress-area">
                            </div>

                            <div id="rt-gps"
                                 class="rt-metrics">
                            </div>

                            <div class="rt-demo-notice">
                                GPS simulado para fines académicos.
                                No existe conexión activa con SegurSat.
                            </div>

                        </section>

                        <section class="rt-card">
                            <h2>Historial de seguimiento</h2>

                            <p class="rt-muted">
                                Registro de admisión,
                                posiciones disponibles y entrega.
                            </p>

                            <div id="rt-history"
                                 class="rt-history">
                            </div>
                        </section>

                    </div>

                </div>

            </main>

            <footer class="rt-footer">
                <div class="rt-container">

                    <img src="/img/logo.png" alt="CIVA">

                    <p>
                        CIVA Tracker · Proyecto académico 2026
                    </p>

                    <a href="/">Volver al inicio</a>

                </div>
            </footer>

            <dialog id="rt-auth-modal"
                    class="rt-dialog">

                <div class="rt-dialog-inner">

                    <button id="rt-modal-close"
                            class="rt-close"
                            aria-label="Cerrar">
                        ×
                    </button>

                    <div class="rt-lock-icon">🔒</div>

                    <h2>Consulta protegida</h2>

                    <p>
                        Inicia sesión para consultar
                        la información de tu encomienda.
                        Volverás a esta misma página.
                    </p>

                    <a id="rt-login-link"
                       class="rt-btn rt-primary">
                        Iniciar sesión
                    </a>

                    <a id="rt-register-link"
                       class="rt-btn rt-outline">
                        Crear una cuenta
                    </a>

                </div>

            </dialog>

        </div>
    `;

    // ==================================
    // ESTADO DE LA PAGINA
    // ==================================

    let codigoActual = null;
    let version = 0;
    let cargando = false;
    let cerrado = false;

    let socket = null;
    let polling = null;
    let refreshTimer = null;

    let mapa = null;
    let capaRuta = null;
    let capaRecorrido = null;
    let vehiculo = null;
    let origen = null;
    let destino = null;
    let rutaDibujada = null;
    let centrado = false;

    const L = window.L;
    const animador = L ? crearAnimador(L) : null;

    function mensaje(texto, error = false) {
        $('rt-message').textContent = texto;

        $('rt-message').className = error
            ? 'rt-message rt-error'
            : 'rt-message';
    }

    // ==================================
    // MODAL DE AUTENTICACION
    // ==================================

    function solicitarSesion(codigo = '') {
        const query = new URLSearchParams({
            rastreo: '1'
        });

        if (codigo) {
            query.set('codigo', codigo);
        }

        $('rt-login-link').href = `/login?${query}`;
        $('rt-register-link').href = `/registro?${query}`;

        const modal = $('rt-auth-modal');

        if (!modal.open) modal.showModal();
    }

    $('rt-modal-close').onclick = () => {
        $('rt-auth-modal').close();
    };

    $('rt-logout')?.addEventListener(
        'click',
        async () => {
            try {
                limpiarResultado();
                await logout();
            } catch (error) {
                mensaje(error.message, true);
            }
        }
    );

    // ==================================
    // LIMPIAR RESULTADOS
    // ==================================

    function limpiarResultado() {
        animador?.detener();
        codigoActual = null;
        version++;
        cargando = false;

        $('rt-result').hidden = true;
        $('rt-empty').hidden = false;

        [
            'rt-summary',
            'rt-timeline',
            'rt-incident',
            'rt-data',
            'rt-progress',
            'rt-gps',
            'rt-history'
        ].forEach(id => {
            $(id).replaceChildren();
        });

        $('rt-qr-image').removeAttribute('src');
        $('rt-download').removeAttribute('href');

        $('rt-qr-code').textContent = '';

        if (mapa) {
            mapa.remove();
            mapa = null;
        }

        capaRuta = null;
        capaRecorrido = null;
        vehiculo = null;
        origen = null;
        destino = null;
        rutaDibujada = null;
        centrado = false;

        clearTimeout(refreshTimer);
    }

    // ==================================
    // RESUMEN Y ESTADOS
    // ==================================

    function pintarEstado(envio) {
        $('rt-summary').innerHTML = `
            <div class="rt-summary">

                <div>
                    <span class="rt-eyebrow">
                        CÓDIGO DE SEGUIMIENTO
                    </span>

                    <h2>${esc(envio.codigo)}</h2>

                    <p>
                        ${esc(envio.origen)}
                        →
                        ${esc(envio.destino)}
                    </p>
                </div>

                <span class="rt-badge rt-${esc(envio.estado)}">
                    ${esc(estados[envio.estado] || envio.estado)}
                </span>

            </div>
        `;

        // Flujo visual, no historial auditado.
        const avance =
            envio.estado === 'ENTREGADA'
                ? 2
                : envio.estado === 'EN_RUTA'
                    ? 1
                    : 0;

        const pasos = [
            ['Registrada', 'Encomienda admitida'],
            ['En tránsito', 'Traslado al destino'],
            ['Entregada', 'Recepción confirmada']
        ];

        $('rt-timeline').innerHTML =
            pasos.map(([titulo, descripcion], i) => `
                <div class="rt-step ${
                    i < avance
                        ? 'rt-complete'
                        : i === avance
                            ? 'rt-current'
                            : ''
                }">

                    <span class="rt-step-number">
                        ${i < avance ||
                          (i === 2 && avance === 2)
                            ? '✓'
                            : i + 1}
                    </span>

                    <strong>${titulo}</strong>

                    <small>${descripcion}</small>

                </div>
            `).join('');

        $('rt-incident').innerHTML =
            envio.estado === 'INCIDENCIA'
                ? `
                    <div class="rt-demo-notice">
                        La encomienda presenta una incidencia.
                        Su seguimiento está temporalmente pausado.
                    </div>
                `
                : '';
    }

    // ==================================
    // DATOS DE LA ENCOMIENDA
    // ==================================

    function pintarDatos(envio) {
        $('rt-data').innerHTML = [
            campo('Cliente remitente', envio.cliente_nombre),

            campo('Destinatario', envio.destinatario_nombre),

            campo('Origen', envio.origen),

            campo('Destino', envio.destino),

            campo('Descripción', envio.descripcion),

            campo(
                'Peso',
                envio.peso_kg != null
                    ? `${envio.peso_kg} kg`
                    : null
            ),

            campo('Conductor', envio.conductor),

            campo('Vehículo', envio.placa),

            campo('Fecha de admisión', fecha(envio.fecha_admision)),

            campo(
                'Fecha de entrega',
                envio.fecha_entrega
                    ? fecha(envio.fecha_entrega)
                    : 'Pendiente'
            )
        ].join('');
    }

    // ==================================
    // CODIGO QR REAL
    // ==================================

    function pintarQR(envio) {
        const url =
            `/api/encomiendas/${enc(envio.codigo)}/qr`;

        const imagen = $('rt-qr-image');

        if (imagen.getAttribute('src') !== url) {
            imagen.src = url;
        }

        $('rt-qr-code').textContent = envio.codigo;

        $('rt-download').href = url;

        $('rt-download').download =
            `${envio.codigo}.png`;
    }

    // ==================================
    // MAPA GPS
    // ==================================

    function iniciarMapa() {
        if (!L || mapa) return;

        mapa = L.map('rt-map').setView(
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
    }

    function pintarMapa(envio, ruta, historial) {
        if (envio.estado !== 'EN_RUTA') {
            animador?.detener();
        }
        if (!L) {
            $('rt-map-message').textContent =
                'No se pudo cargar Leaflet.';
            return;
        }

        iniciarMapa();

        const puntos = (ruta.puntos || [])
            .map(puntoGPS)
            .filter(Boolean);

        const recorrido = (
            Array.isArray(ruta.recorrido)
                ? ruta.recorrido
                : historial
        ).map(puntoGPS).filter(Boolean);

        const firma = JSON.stringify(puntos);

        if (firma !== rutaDibujada) {
            [capaRuta, origen, destino]
                .filter(Boolean)
                .forEach(capa => mapa.removeLayer(capa));

            capaRuta = null;
            origen = null;
            destino = null;

            if (puntos.length > 1) {
                capaRuta = L.polyline(puntos, {
                    color: '#8d76b5',
                    weight: 5,
                    dashArray: '9 8'
                }).addTo(mapa);

                origen = L.circleMarker(puntos[0], {
                    radius: 8,
                    color: '#ffffff',
                    weight: 3,
                    fillColor: '#5b2c83',
                    fillOpacity: 1
                }).addTo(mapa).bindTooltip('Origen');

                destino = L.circleMarker(puntos.at(-1), {
                    radius: 8,
                    color: '#ffffff',
                    weight: 3,
                    fillColor: '#e7267a',
                    fillOpacity: 1
                }).addTo(mapa).bindTooltip('Destino');

                mapa.fitBounds(capaRuta.getBounds(), {
                    padding: [30, 30],
                    maxZoom: 13
                });

                centrado = true;
            }

            rutaDibujada = firma;
        }

        if (recorrido.length > 1) {
            if (capaRecorrido) {
                capaRecorrido.setLatLngs(recorrido);
            } else {
                capaRecorrido = L.polyline(recorrido, {
                    color: '#0f6b5c',
                    weight: 5
                }).addTo(mapa);
            }
        } else if (capaRecorrido) {
            mapa.removeLayer(capaRecorrido);
            capaRecorrido = null;
        }

        const punto =
            envio.estado === 'REGISTRADA'
                ? null
                : puntoGPS(envio);

        if (punto) {
            if (!vehiculo) {
                const icono = L.divIcon({
                    className: 'rt-vehicle-icon',

                    html: `
                        <div class="rt-vehicle">
                            <svg viewBox="0 0 24 24"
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

                    iconSize: [40, 40],
                    iconAnchor: [20, 20]
                });

                vehiculo = L.marker(punto, {
                    icon: icono
                }).addTo(mapa);

                vehiculo.bindTooltip(
                    'Última posición registrada'
                );

            } else if (!animador?.activo()) {
                vehiculo.setLatLng(punto);
            }

            if (!centrado) {
                mapa.setView(punto, 11);
                centrado = true;
            }

        } else if (vehiculo) {
            animador?.detener();
            mapa.removeLayer(vehiculo);
            vehiculo = null;
        }

        $('rt-map-message').textContent =
            ruta.estado_ruta === 'NO_DISPONIBLE'
                ? 'Ruta no disponible. Verifica las direcciones.'
                : envio.estado === 'REGISTRADA'
                    ? 'Recorrido planificado. Pendiente de despacho.'
                    : punto
                        ? 'Última ubicación GPS registrada.'
                        : 'Esperando posición GPS.';

        requestAnimationFrame(() => {
            mapa?.invalidateSize();
        });
    }

    // ==================================
    // INDICADORES GPS
    // ==================================

    function pintarGPS(envio, ruta) {
        const n = Number(ruta.progreso);

        const porcentaje =
            ruta.progreso != null &&
            Number.isFinite(n)

                ? Math.max(0, Math.min(100, n))
                : null;

        $('rt-progress').innerHTML = `
            <div class="rt-progress-title">

                <strong>Progreso del recorrido</strong>

                <strong>
                    ${porcentaje == null
                        ? '—'
                        : porcentaje.toFixed(1) + '%'}
                </strong>

            </div>

            <progress max="100"
                      value="${porcentaje ?? 0}">
            </progress>

            <div class="rt-distance">
                ${campo('Distancia total', km(ruta.distancia))}
                ${campo('Recorrida', km(ruta.distancia_recorrida))}
                ${campo('Restante', km(ruta.distancia_restante))}
            </div>
        `;

        const velocidad =
            envio.estado === 'REGISTRADA'
                ? 'Pendiente de despacho'

                : ['ENTREGADA', 'INCIDENCIA'].includes(envio.estado)
                    ? '0 km/h'

                    : envio.velocidad != null
                        ? `${envio.velocidad} km/h`
                        : 'Pendiente';

        $('rt-gps').innerHTML = `

            <article class="rt-metric rt-green">
                ${campo('Velocidad simulada', velocidad)}
            </article>

            <article class="rt-metric rt-blue">
                ${campo(
                    'Última actualización GPS',
                    fecha(envio.fecha_gps)
                )}
            </article>

            <article class="rt-metric rt-yellow">
                ${campo(
                    'Llegada estimada (demo)',
                    llegada(envio, ruta)
                )}
            </article>
        `;
    }

    // ==================================
    // HISTORIAL DE SEGUIMIENTO
    // ==================================

    function pintarHistorial(envio, historial) {
        const eventos = [];

        if (envio.fecha_admision) {
            eventos.push({
                titulo: 'Encomienda registrada',
                detalle: envio.origen,
                fecha: envio.fecha_admision
            });
        }

        // Mostrar las últimas cinco posiciones
        // que realmente existen en PostgreSQL.

        historial.slice(-5).forEach(p => {
            eventos.push({
                titulo: 'Posición GPS registrada',

                detalle: p.velocidad == null
                    ? 'Actualización de ubicación'
                    : `${p.velocidad} km/h`,

                fecha: p.fecha_gps
            });
        });

        if (envio.fecha_entrega) {
            eventos.push({
                titulo: 'Entrega confirmada',
                detalle: envio.destino,
                fecha: envio.fecha_entrega
            });
        }

        eventos.sort(
            (a, b) => new Date(b.fecha) - new Date(a.fecha)
        );

        $('rt-history').innerHTML = eventos.length

            ? eventos.map(e => `
                <article class="rt-history-item">

                    <span class="rt-history-dot"></span>

                    <div>
                        <strong>${esc(e.titulo)}</strong>
                        <p>${esc(e.detalle)}</p>
                        <small>${esc(fecha(e.fecha))}</small>
                    </div>

                </article>
            `).join('')

            : '<p>No existen registros de seguimiento.</p>';
    }

    // ==================================
    // CONSULTAR Y ACTUALIZAR ENVIO
    // ==================================

    async function actualizar() {
        if (
            cerrado ||
            !codigoActual ||
            cargando
        ) return;

        const actual = version;
        const codigo = codigoActual;

        cargando = true;

        try {
            const base =
                `/encomiendas/${enc(codigo)}`;

            const envio = await api(base);

            const adicionales = await Promise.allSettled([
                api(`${base}/ruta-demo`),
                api(`${base}/historial`)
            ]);

            if (cerrado || actual !== version) return;

            // No conservar datos visibles si se pierde
            // la autorizacion durante una consulta.

            for (const resultado of adicionales) {
                if (
                    resultado.status === 'rejected' &&
                    [401, 403, 404].includes(
                        resultado.reason?.status
                    )
                ) {
                    throw resultado.reason;
                }
            }

            const ruta =
                adicionales[0].status === 'fulfilled'
                    ? adicionales[0].value || {}
                    : {};

            const historial =
                adicionales[1].status === 'fulfilled' &&
                Array.isArray(adicionales[1].value)
                    ? adicionales[1].value
                    : [];

            $('rt-result').hidden = false;
            $('rt-empty').hidden = true;

            pintarEstado(envio);
            pintarDatos(envio);
            pintarQR(envio);
            pintarGPS(envio, ruta);
            pintarHistorial(envio, historial);

            try {
                pintarMapa(envio, ruta, historial);
            } catch (error) {
                console.error('[RASTREO MAPA]', error);

                $('rt-map-message').textContent =
                    'Mapa temporalmente no disponible.';
            }

            mensaje(
                adicionales.some(r => r.status === 'rejected')
                    ? 'Encomienda localizada. Algunos datos de seguimiento no están disponibles.'
                    : 'Encomienda localizada correctamente.'
            );

        } catch (error) {
            if (actual !== version || cerrado) return;

            if ([401, 403, 404].includes(error.status)) {
                limpiarResultado();

                if (error.status === 401) {
                    solicitarSesion(codigo);
                }
            }

            mensaje(error.message, true);

        } finally {
            if (actual === version) {
                cargando = false;
            }
        }
    }

    async function consultar(value, desdeQR = false) {
        const codigo = obtenerCodigo(value);

        limpiarResultado();

        if (!codigo) {
            mensaje(
                'Ingresa un código de seguimiento válido.',
                true
            );
            return;
        }

        $('rt-code').value = codigo;

        const url = `/rastrear?codigo=${enc(codigo)}`;

        history.replaceState(null, '', url);

        lector.detener();

        if (!usuario?.id) {
            solicitarSesion(codigo);
            return;
        }

        const actual = version;

        if (desdeQR) {
            try {
                // Validar el contenido original del QR
                // mediante el endpoint del servidor.

                await api('/qr/escanear', 'POST', {
                    contenido: value
                });

            } catch (error) {
                if (actual !== version) return;

                mensaje(error.message, true);

                if (error.status === 401) {
                    solicitarSesion(codigo);
                }

                return;
            }
        }

        if (actual !== version || cerrado) return;

        codigoActual = codigo;

        mensaje('Consultando encomienda...');

        await actualizar();
    }

    // ==================================
    // ESCANER QR
    // ==================================

    const lector = crearLectorQR({
        video: $('rt-video'),

        onResult: contenido => {
            consultar(contenido, true);
        },

        onError: texto => {
            $('rt-camera-message').textContent =
                String(texto);
        },

        onClose: () => {
            $('rt-camera').hidden = true;
            $('rt-scan-btn').disabled = false;
        }
    });

    $('rt-scan-btn').onclick = async () => {
        $('rt-camera').hidden = false;
        $('rt-scan-btn').disabled = true;

        try {
            await lector.iniciar();

            if (!$('rt-video').srcObject) {
                lector.detener();
                $('rt-scan-btn').disabled = false;
            }
        } catch (error) {
            lector.detener();
            mensaje(error.message, true);
        }
    };

    $('rt-camera-close').onclick = () => {
        lector.detener();
    };

    $('rt-form').onsubmit = event => {
        event.preventDefault();

        consultar($('rt-code').value);
    };

    // ==================================
    // TIEMPO REAL
    // ==================================

    function programar(data) {
        if (
            !codigoActual ||
            data?.codigo !== codigoActual
        ) return;

        clearTimeout(refreshTimer);

        refreshTimer = setTimeout(
            actualizar,
            300
        );
    }

    if (usuario?.id) {
        if (typeof window.io === 'function') {
            socket = window.io();

            socket.on('connect', () => {
                $('rt-connection').textContent =
                    '● Conectado en vivo';

                actualizar();
            });

            socket.on('disconnect', () => {

                animador?.detener();

                $('rt-connection').textContent =
                    'Actualización periódica';
            });

            socket.on('posicion:nueva', data => {

                if (
                    codigoActual &&
                    data?.codigo === codigoActual &&
                    vehiculo &&
                    Array.isArray(data.trayecto) &&
                    data.trayecto.length > 0
                ) {
                    animador?.mover(
                        vehiculo,
                        data.trayecto,
                        data.animacion_ms || 4500
                    );
                }

                programar(data);
            });

            socket.on(
                'encomienda:actualizada',
                programar
            );
        }

        polling = setInterval(actualizar, 5000);
    }

    // ==================================
    // LIMPIEZA Y CARGA INICIAL
    // ==================================

    window.addEventListener('pagehide', () => {

        cerrado = true;
        version++;

        animador?.detener();

        clearInterval(polling);
        clearTimeout(refreshTimer);

        socket?.disconnect();

        lector.detener();

        mapa?.remove();

    }, { once: true });

    window.addEventListener('pageshow', event => {
        if (event.persisted) location.reload();
    });

    const inicial = obtenerCodigo(params.get('codigo'));

    if (inicial) {
        consultar(inicial);
    }
}
