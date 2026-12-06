
import { api } from '../core/api.js';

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
    fecha
} from '../core/utils.js';

import { obtenerCodigo } from '../core/qr-utils.js';
import { crearLectorQR } from '../core/qr-camera.js';

// ======================================
// ESTADOS DE ENCOMIENDA
// ======================================

const estados = {
    REGISTRADA: 'Registrada',
    EN_RUTA: 'En tránsito',
    INCIDENCIA: 'Incidencia',
    ENTREGADA: 'Entregada'
};

// ======================================
// CAMPOS DE INFORMACION
// ======================================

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

// ======================================
// CARGAR CSS INDEPENDIENTE
// ======================================

function cargarEstilos() {

    if (document.getElementById('rastreo-css')) {
        return;
    }

    const link = document.createElement('link');

    link.id = 'rastreo-css';
    link.rel = 'stylesheet';
    link.type = 'text/css';
    link.href = '/css/rastreo.css?v=3';

    link.onload = () => {
        console.log('[RASTREO] CSS cargado correctamente.');
    };

    link.onerror = () => {
        console.error('[RASTREO] No se pudo cargar el CSS.');
    };

    document.head.appendChild(link);
}

// ======================================
// PAGINA INDEPENDIENTE DE RASTREO
// ======================================

export default function rastreoPublico() {

    cargarEstilos();

    document.title = 'Rastrea tu envío | CIVA Tracker';

    $('app').innerHTML = `
        <div class="rt-page">

            <!-- CABECERA -->

            <header class="rt-header">

                <div class="rt-container rt-nav">

                    <a href="/" class="rt-brand">

                        <img src="/img/logo.png"
                             alt="CIVA">

                    </a>

                    <nav class="rt-links">

                        <a href="/">
                            Inicio
                        </a>

                        <a href="/servicios">
                            Servicios
                        </a>

                        <a href="/servicios-corporativos">
                            Servicios corporativos
                        </a>

                        <a href="/contacto">
                            Contacto
                        </a>

                        <a href="/rastrear"
                           class="rt-active">

                            Rastrea tu envío

                        </a>

                    </nav>

                    <div class="rt-account">

    ${usuario?.id

        ? `
            <a href="${inicioUsuario()}"
               class="public-user-account"
               title="Ir a mi panel">

                <span class="public-user-avatar">

                    <svg width="22"
                         height="22"
                         viewBox="0 0 24 24"
                         fill="none"
                         stroke="currentColor"
                         stroke-width="1.8"
                         stroke-linecap="round"
                         stroke-linejoin="round">

                        <circle cx="12"
                                cy="8"
                                r="4"/>

                        <path d="M4 21v-2a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v2"/>

                    </svg>

                </span>

                <span class="public-user-info">

                    <strong>

                        Hola, ${esc(usuario.nombre || 'Usuario')}

                    </strong>

                    <small>

                        ${usuario.rol === 'ADMIN'
                            ? 'Administrador'
                            : 'Cliente'}

                    </small>

                </span>

                <svg class="public-user-arrow"
                     width="16"
                     height="16"
                     viewBox="0 0 24 24"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="2">

                    <path d="m9 18 6-6-6-6"/>

                </svg>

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

                <!-- BUSCADOR -->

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

                            Consulta el estado y la información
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
                                       placeholder="Ejemplo: K7M2X9"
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
                           role="status">
                        </p>

                    </div>

                </section>

                <div class="rt-container rt-content">

                    <!-- ESCANER QR -->

                    <section id="rt-camera"
                             class="rt-card rt-camera"
                             hidden>

                        <div class="rt-heading">

                            <div>

                                <h2>
                                    Escanear código QR
                                </h2>

                                <p>
                                    Coloca el código QR
                                    frente a la cámara.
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
                           role="status">
                        </p>

                    </section>

                    <!-- ESTADO INICIAL -->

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

                        <h2>
                            Consulta tu encomienda
                        </h2>

                        <p>

                            Ingresa el código de seguimiento
                            de tu boleta o escanea el código QR.

                        </p>

                    </section>

                    <!-- RESULTADO DEL RASTREO -->

                    <div id="rt-result" hidden>

                        <!-- RESUMEN DE ENCOMIENDA -->

                        <section class="rt-card">

                            <div id="rt-summary"></div>

                            <div id="rt-timeline"
                                 class="rt-timeline">
                            </div>

                            <div id="rt-incident"></div>

                        </section>

                        <!-- INFORMACION Y QR -->

                        <div class="rt-detail-grid">

                            <section class="rt-card">

                                <h2>
                                    Información del envío
                                </h2>

                                <div id="rt-data"
                                     class="rt-data-grid">
                                </div>

                            </section>

                            <section class="rt-card rt-qr-card">

                                <h2>
                                    Código QR
                                </h2>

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

                        <!-- TRAZABILIDAD LOGISTICA -->

                        <section class="rt-card">

                            <div class="rt-heading">

                                <div>

                                    <h2>
                                        Historial de seguimiento
                                    </h2>

                                    <p>

                                        Consulta los principales
                                        eventos de tu encomienda.

                                    </p>

                                </div>

                                <span id="rt-connection"
                                      class="rt-connection">

                                    Actualización periódica

                                </span>

                            </div>

                            <div id="rt-history"
                                 class="rt-history">
                            </div>

                            <div class="rt-demo-notice">

                                <strong>
                                    Información protegida
                                </strong>

                                <p>

                                    Por seguridad de nuestros clientes
                                    y operaciones, la ubicación GPS y
                                    los datos del transporte son de
                                    uso interno de la empresa.

                                </p>

                            </div>

                        </section>

                    </div>

                </div>

            </main>

            <!-- PIE DE PAGINA -->

            <footer class="rt-footer">

                <div class="rt-container">

                    <img src="/img/logo.png"
                         alt="CIVA">

                    <p>

                        CIVA Tracker · Proyecto académico 2026

                    </p>

                    <a href="/">
                        Volver al inicio
                    </a>

                </div>

            </footer>

            <!-- MODAL DE AUTENTICACION -->

            <dialog id="rt-auth-modal"
                    class="rt-dialog">

                <div class="rt-dialog-inner">

                    <button id="rt-modal-close"
                            class="rt-close"
                            aria-label="Cerrar">

                        ×

                    </button>

                    <div class="rt-lock-icon">

                        🔒

                    </div>

                    <h2>
                        Consulta protegida
                    </h2>

                    <p>

                        Inicia sesión para consultar la
                        información de tu encomienda.

                        Regresarás automáticamente
                        a esta misma página.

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

    // ==================================
    // MENSAJES
    // ==================================

    function mensaje(texto, error = false) {

        $('rt-message').textContent = texto;

        $('rt-message').className = error

            ? 'rt-message rt-error'

            : 'rt-message';

    }

    // ==================================
    // SOLICITAR AUTENTICACION
    // ==================================

    function solicitarSesion(codigo = '') {

        const query = new URLSearchParams({
            rastreo: '1'
        });

        if (codigo) {

            query.set('codigo', codigo);

        }

        $('rt-login-link').href =
            `/login?${query.toString()}`;

        $('rt-register-link').href =
            `/registro?${query.toString()}`;

        const modal = $('rt-auth-modal');

        if (!modal.open) {

            modal.showModal();

        }
    }

    $('rt-modal-close').onclick = () => {

        $('rt-auth-modal').close();

    };

    // ==================================
    // CERRAR SESION
    // ==================================

    $('rt-logout')?.addEventListener(
        'click',
        async () => {

            try {

                limpiarResultado();

                lector.detener();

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

        codigoActual = null;

        version++;

        cargando = false;

        clearTimeout(refreshTimer);

        $('rt-result').hidden = true;

        $('rt-empty').hidden = false;

        [
            'rt-summary',
            'rt-timeline',
            'rt-incident',
            'rt-data',
            'rt-history'
        ].forEach(id => {

            $(id).replaceChildren();

        });

        $('rt-qr-image').removeAttribute('src');

        $('rt-download').removeAttribute('href');

        $('rt-qr-code').textContent = '';

    }

    // ==================================
    // RESUMEN Y ESTADO LOGISTICO
    // ==================================

    function pintarEstado(envio) {

        $('rt-summary').innerHTML = `
            <div class="rt-summary">

                <div>

                    <span class="rt-eyebrow">

                        CÓDIGO DE SEGUIMIENTO

                    </span>

                    <h2>

                        ${esc(envio.codigo)}

                    </h2>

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

        const entregada =
            envio.estado === 'ENTREGADA';

        const incidencia =
            envio.estado === 'INCIDENCIA';

        const avance = entregada

            ? 2

            : ['EN_RUTA', 'INCIDENCIA'].includes(envio.estado)

                ? 1

                : 0;

        const pasos = [

            [
                'Registrada',
                'Encomienda admitida'
            ],

            incidencia

                ? [
                    'Incidencia',
                    'Envío temporalmente pausado'
                ]

                : [
                    'En tránsito',
                    'Traslado al destino'
                ],

            [
                'Entregada',
                'Recepción confirmada'
            ]
        ];

        $('rt-timeline').innerHTML =
            pasos.map(([titulo, descripcion], i) => {

                const completado =
                    entregada || i < avance;

                const actual =
                    !entregada && i === avance;

                return `
                    <div class="rt-step ${
                        completado
                            ? 'rt-complete'
                            : actual
                                ? 'rt-current'
                                : ''
                    }">

                        <span class="rt-step-number">

                            ${completado ? '✓' : i + 1}

                        </span>

                        <strong>

                            ${titulo}

                        </strong>

                        <small>

                            ${descripcion}

                        </small>

                    </div>
                `;

            }).join('');

        $('rt-incident').innerHTML = incidencia

            ? `
                <div class="rt-demo-notice">

                    La encomienda presenta una incidencia.
                    Comunícate con atención al cliente
                    para obtener más información.

                </div>
            `

            : '';
    }

    // ==================================
    // DATOS DE LA ENCOMIENDA
    // ==================================

    function pintarDatos(envio) {

        $('rt-data').innerHTML = [

            campo(
                'Cliente remitente',
                envio.cliente_nombre
            ),

            campo(
                'Destinatario',
                envio.destinatario_nombre
            ),

            campo(
                'Origen',
                envio.origen
            ),

            campo(
                'Destino',
                envio.destino
            ),

            campo(
                'Descripción',
                envio.descripcion
            ),

            campo(
                'Peso',
                envio.peso_kg != null
                    ? `${envio.peso_kg} kg`
                    : null
            ),

            campo(
                'Fecha de admisión',
                fecha(envio.fecha_admision)
            ),

            campo(
                'Fecha de entrega',
                envio.fecha_entrega
                    ? fecha(envio.fecha_entrega)
                    : 'Pendiente'
            )

        ].join('');
    }

    // ==================================
    // CODIGO QR
    // ==================================

    function pintarQR(envio) {

        const url =
            `/api/encomiendas/${enc(envio.codigo)}/qr`;

        const imagen = $('rt-qr-image');

        if (imagen.getAttribute('src') !== url) {

            imagen.src = url;

        }

        $('rt-qr-code').textContent =
            envio.codigo;

        $('rt-download').href = url;

        $('rt-download').download =
            `${envio.codigo}.png`;

    }

    $('rt-qr-image').addEventListener('error', () => {

        if (!$('rt-result').hidden) {

            mensaje(
                'No se pudo cargar el código QR.',
                true
            );

        }
    });

    // ==================================
    // HISTORIAL LOGISTICO SIN GPS
    // ==================================

    function pintarHistorial(envio) {

        const eventos = [];

        if (envio.fecha_admision) {

            eventos.push({

                titulo: 'Encomienda registrada',

                detalle:
                    `Admitida en ${envio.origen}`,

                fecha: envio.fecha_admision

            });

        }

        if (
            envio.estado === 'EN_RUTA' ||
            envio.estado === 'INCIDENCIA'
        ) {

            eventos.push({

                titulo:
                    estados[envio.estado],

                detalle:
                    envio.estado === 'INCIDENCIA'

                        ? 'La encomienda presenta una incidencia.'

                        : 'La encomienda se encuentra en tránsito hacia su destino.',

                fecha: null

            });

        }

        if (envio.fecha_entrega) {

            eventos.push({

                titulo: 'Entrega confirmada',

                detalle:
                    `Entregada en ${envio.destino}`,

                fecha: envio.fecha_entrega

            });

        }

        $('rt-history').innerHTML = eventos.length

            ? eventos.map(evento => `

                <article class="rt-history-item">

                    <span class="rt-history-dot"></span>

                    <div>

                        <strong>

                            ${esc(evento.titulo)}

                        </strong>

                        <p>

                            ${esc(evento.detalle)}

                        </p>

                        <small>

                            ${evento.fecha

                                ? esc(fecha(evento.fecha))

                                : 'Estado actual de la encomienda'}

                        </small>

                    </div>

                </article>

            `).join('')

            : '<p>No existen registros disponibles.</p>';

    }

    // ==================================
    // CONSULTAR ENCOMIENDA
    // ==================================

    async function actualizar(contenidoQR = null) {

        if (
            cerrado ||
            !codigoActual ||
            cargando
        ) {
            return;
        }

        const actual = version;

        const codigo = codigoActual;

        cargando = true;

        try {

            // No se realiza ninguna consulta GPS.
            // Solo se consulta el detalle de la encomienda.

            const envio = contenidoQR

                ? await api('/qr/escanear', 'POST', {
                    contenido: contenidoQR
                })

                : await api(
                    `/encomiendas/${enc(codigo)}`
                );

            if (
                cerrado ||
                actual !== version
            ) {
                return;
            }

            $('rt-result').hidden = false;

            $('rt-empty').hidden = true;

            pintarEstado(envio);

            pintarDatos(envio);

            pintarQR(envio);

            pintarHistorial(envio);

            mensaje(
                'Encomienda localizada correctamente.'
            );

        } catch (error) {

            if (
                cerrado ||
                actual !== version
            ) {
                return;
            }

            if (
                [401, 403, 404].includes(error.status)
            ) {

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

    // ==================================
    // BUSCAR CODIGO O QR
    // ==================================

    async function consultar(value, desdeQR = false) {

        const codigo = obtenerCodigo(value);

        limpiarResultado();

        lector.detener();

        if (!codigo) {

            mensaje(
                'Ingresa un código de seguimiento válido.',
                true
            );

            return;

        }

        $('rt-code').value = codigo;

        history.replaceState(
            null,
            '',
            `/rastrear?codigo=${enc(codigo)}`
        );

        if (!usuario?.id) {

            solicitarSesion(codigo);

            return;

        }

        codigoActual = codigo;

        mensaje('Consultando encomienda...');

        await actualizar(
            desdeQR ? value : null
        );

    }

    // ==================================
    // ESCANER DE CODIGOS QR
    // ==================================

    const lector = crearLectorQR({

        video: $('rt-video'),

        onResult: contenido => {

            consultar(contenido, true);

        },

        onError: texto => {

            $('rt-camera-message').textContent =
                String(texto);

            mensaje(String(texto), true);

        },

        onClose: () => {

            $('rt-camera').hidden = true;

            $('rt-scan-btn').disabled = false;

        }
    });

    $('rt-scan-btn').onclick = async () => {

        $('rt-camera-message').textContent =
            'Solicitando acceso a la cámara...';

        try {

            // iniciar() limpia primero la camara anterior.
            // Por eso mostramos el contenedor despues
            // de llamar al metodo.

            const promesa = lector.iniciar();

            $('rt-camera').hidden = false;

            $('rt-scan-btn').disabled = true;

            await promesa;

            if ($('rt-video').srcObject) {

                $('rt-camera-message').textContent =
                    'Coloca el código QR frente a la cámara.';

            } else {

                $('rt-camera').hidden = true;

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

        consultar(
            $('rt-code').value
        );

    };

    // ==================================
    // ACTUALIZACION DE ESTADOS EN VIVO
    // ==================================

    function programar(data) {

        if (
            !codigoActual ||
            data?.codigo !== codigoActual
        ) {
            return;
        }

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
                    '● Estados actualizados en vivo';

                actualizar();

            });

            socket.on('disconnect', () => {

                $('rt-connection').textContent =
                    'Actualización periódica';

            });

            // Unicamente cambios de estado y datos.
            // No se escucha el evento posicion:nueva.

            socket.on(
                'encomienda:actualizada',
                programar
            );
        }

        polling = setInterval(
            actualizar,
            15000
        );
    }

    // ==================================
    // LIMPIEZA AL SALIR
    // ==================================

    window.addEventListener('pagehide', () => {

        cerrado = true;

        version++;

        clearInterval(polling);

        clearTimeout(refreshTimer);

        socket?.disconnect();

        lector.detener();

    }, { once: true });

    window.addEventListener('pageshow', event => {

        if (event.persisted) {

            location.reload();

        }
    });

    // ==================================
    // CONSULTA AUTOMATICA DESDE URL
    // ==================================

    const inicial = obtenerCodigo(
        params.get('codigo')
    );

    if (inicial) {

        consultar(inicial);

    }
}
