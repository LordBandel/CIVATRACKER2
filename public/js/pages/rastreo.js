
import { api } from '../core/api.js';
import { usuario, esAdmin } from '../core/auth.js';

import {
    $,
    esc,
    enc,
    on,
    params,
    pathname,
    fecha,
    etaText
} from '../core/utils.js';

import { obtenerCodigo } from '../core/qr-utils.js';
import { crearLectorQR } from '../core/qr-camera.js';

import {
    layoutPublico,
    layoutPrivado
} from '../components/layout.js';

import {
    encabezado,
    badge,
    empty,
    abrirModal
} from '../components/ui.js';

import { cambiarEstado } from './encomiendas.js';

export default function rastreo() {
    const content = `
        <section class="tracking-banner">

            <span class="eyebrow">
                Seguimiento de encomiendas
            </span>

            <h1>
                ${pathname === '/qr'
                    ? 'Centro de códigos QR'
                    : 'Rastrea tu envío'}
            </h1>

            <p>
                Ingresa tu código de seguimiento
                o escanea el QR de tu encomienda.
            </p>

            <form id="track-form" class="search-row">

                <input id="track-code"
                       aria-label="Código de seguimiento"
                       placeholder="Ejemplo: CIVA-0003"
                       maxlength="20"
                       required>

                <button type="submit"
                        class="btn btn-pink">
                    Consultar envío
                </button>

            </form>

        </section>

        <div class="qr-layout mt-30">

            <section class="card accent-pink">

                <span class="feature-icon icon-pink">
                    QR
                </span>

                <h2>Escanear código QR</h2>

                <p class="muted">
                    Utiliza la cámara de tu dispositivo
                    para identificar una encomienda.
                </p>

                <button id="abrir-camara"
                        class="btn btn-outline btn-block">
                    Escanear con cámara
                </button>

                <div id="lector" hidden>

                    <video id="video"
                           autoplay
                           muted
                           playsinline></video>

                    <button id="cerrar-camara"
                            class="btn btn-outline btn-block mt-20">
                        Cerrar cámara
                    </button>

                </div>

                <p id="qr-mensaje"
                   class="muted mt-20"
                   role="status"></p>

            </section>

            <section id="resultado"
                     class="card accent-green qr-result">

                ${empty(
                    'Consulta un código para visualizar tu encomienda.'
                )}

            </section>

        </div>

        <div class="notice notice-info mt-30">
            Solo puedes consultar las encomiendas autorizadas
            para tu cuenta. El GPS es simulado.
        </div>
    `;

    if (usuario?.id) {
        layoutPrivado(`
            ${encabezado(
                'Seguimiento',
                'Consulta e identificación de encomiendas.'
            )}

            ${content}
        `);

    } else {
        layoutPublico(`
            <section class="section">
                <div class="container">
                    ${content}
                </div>
            </section>
        `);
    }

    let version = 0;

    function mensaje(texto) {
        $('qr-mensaje').textContent = texto;
    }

    // ==================================
    // MODAL DE AUTENTICACION
    // ==================================

    function solicitarSesion(value = '') {
        const codigo = obtenerCodigo(value);

        const query = codigo
            ? `?codigo=${enc(codigo)}`
            : '';

        abrirModal('Acceso de clientes', `
            <div class="auth-modal">

                <div class="auth-modal-icon">

                    <svg width="34"
                         height="34"
                         viewBox="0 0 24 24"
                         fill="none"
                         stroke="currentColor"
                         stroke-width="1.7">

                        <rect x="4" y="10"
                              width="16"
                              height="11"
                              rx="3"/>

                        <path d="M8 10V7a4 4 0 0 1 8 0v3"/>

                        <circle cx="12" cy="15" r="1"/>

                        <path d="M12 16v2"/>

                    </svg>

                </div>

                <h2>Rastrea tu encomienda</h2>

                <p class="muted">
                    Para consultar el estado y ubicación
                    de tus envíos, necesitas iniciar sesión.
                </p>

                ${codigo ? `
                    <div class="notice notice-info">
                        Código: <strong>${esc(codigo)}</strong>
                    </div>
                ` : ''}

                <a href="/login${query}"
                   class="btn btn-primary btn-block">
                    Iniciar sesión
                </a>

                <div class="auth-divider">
                    <span>¿Todavía no eres cliente?</span>
                </div>

                <a href="/registro${query}"
                   class="btn btn-register btn-block">
                    Crear una cuenta
                </a>

                <p class="muted mt-20 auth-modal-footer">
                    Consulta protegida de encomiendas.
                </p>

            </div>
        `);
    }

    // ==================================
    // VISUALIZAR QR E INFORMACION
    // ==================================

    function mostrar(envio) {
        if (!envio?.codigo) {
            throw new Error(
                'El servidor no devolvió una encomienda válida.'
            );
        }

        const urlQR =
            `/api/encomiendas/${enc(envio.codigo)}/qr?v=${Date.now()}`;

        const campos = [
            ['Descripción', envio.descripcion],
            ['Origen', envio.origen],
            ['Destino', envio.destino],

            [
                'Peso',
                envio.peso_kg != null
                    ? `${envio.peso_kg} kg`
                    : null
            ],

            ['Conductor', envio.conductor],
            ['Vehículo', envio.placa],

            [
                'Fecha de admisión',
                fecha(envio.fecha_admision)
            ],

            [
                'Última posición GPS',
                fecha(envio.fecha_gps)
            ],

            [
                'Llegada estimada (demo)',
                etaText(envio)
            ]
        ];

        $('resultado').innerHTML = `
            <span class="eyebrow">
                Identificación digital
            </span>

            <h2>${esc(envio.codigo)}</h2>

            ${badge(envio.estado)}

            <div class="qr-label">

                <img src="/img/logo.png"
                     class="qr-label-logo"
                     alt="CIVA">

                <img id="qr-image"
                     src="${urlQR}"
                     class="qr-image"
                     alt="Código QR de ${esc(envio.codigo)}">

                <strong>${esc(envio.codigo)}</strong>

                <small class="muted">
                    Escanea para consultar tu encomienda.
                </small>

            </div>

            <a href="${urlQR}"
               download="${esc(envio.codigo)}.png"
               class="btn btn-pink btn-block">
                Descargar código QR
            </a>

            <dl>
                ${campos.map(([label, value]) => `
                    <dt>${esc(label)}</dt>

                    <dd>
                        ${esc(value ?? 'Sin información')}
                    </dd>
                `).join('')}
            </dl>

            <a class="btn btn-green btn-block"
               href="/${esAdmin()
                   ? 'monitoreo'
                   : 'en-vivo'}?codigo=${enc(envio.codigo)}">
                Ver seguimiento GPS
            </a>

            ${esAdmin() && envio.estado !== 'ENTREGADA'
                ? `
                    <button id="qr-estado"
                            class="btn btn-primary btn-block mt-20">
                        Actualizar estado
                    </button>
                `
                : ''}

        `;

        const qrImage = $('qr-image');

        qrImage.addEventListener('error', () => {
            mensaje('No se pudo cargar el código QR.');
        });

        if (qrImage.complete && !qrImage.naturalWidth) {
            mensaje('No se pudo cargar el código QR.');
        } else {
            mensaje('Encomienda localizada correctamente.');
        }

        on('qr-estado', 'click', () => {
            cambiarEstado(
                envio,
                () => consultar(envio.codigo)
            );
        });

        $('track-code').value = envio.codigo;
    }

    // ==================================
    // CONSULTAR CODIGO O QR
    // ==================================

    async function consultar(value, qr = false) {
        const actual = ++version;

        const contenido = String(value || '').trim();

        const codigo = obtenerCodigo(contenido);

        if (!codigo) {
            $('resultado').innerHTML = empty(
                'El código de seguimiento no es válido.'
            );

            mensaje('Código inválido.');

            return;
        }

        lector.detener();

        if (!usuario?.id) {
            solicitarSesion(codigo);
            return;
        }

        $('resultado').innerHTML = empty(
            'Consultando encomienda...'
        );

        mensaje('Consultando información...');

        try {
            const envio = qr

                ? await api(
                    '/qr/escanear',
                    'POST',
                    { contenido }
                )

                : await api(
                    `/encomiendas/${enc(codigo)}`
                );

            if (actual !== version) return;

            mostrar(envio);

        } catch (error) {
            if (actual !== version) return;

            $('resultado').innerHTML = empty(
                error.message
            );

            mensaje(error.message);

            if (error.status === 401) {
                solicitarSesion(codigo);
            }
        }
    }

    // ==================================
    // CAMARA QR
    // ==================================

    const lector = crearLectorQR({

        video: $('video'),

        onResult: contenido => {

            const codigo = obtenerCodigo(contenido);

            if (!codigo) {

                mensaje(
                    'El QR no pertenece a una encomienda válida.'
                );

                return;
            }

            $('track-code').value = codigo;

            mensaje(`Código detectado: ${codigo}`);

            consultar(codigo);
        },

        onError: mensaje,

        onClose: () => {

            $('lector').hidden = true;

            $('abrir-camara').disabled = false;
        }
    });

    // ==========================================
    // ABRIR CAMARA
    // ==========================================

    on('abrir-camara', 'click', async () => {

        mensaje(
            'Solicitando acceso a la cámara...'
        );

        const promesa = lector.iniciar();

        $('lector').hidden = false;

        $('abrir-camara').disabled = true;

        await promesa;

        if (!$('video').srcObject) {

            $('lector').hidden = true;

            $('abrir-camara').disabled = false;

        } else {

            mensaje(
                'Coloca el código QR delante de la cámara.'
            );
        }
    });

    // ==========================================
    // CERRAR CAMARA
    // ==========================================

    on(
        'cerrar-camara',
        'click',
        lector.detener
    );

    // ==========================================
    // CONSULTA MANUAL
    // ==========================================

    on('track-form', 'submit', event => {

        event.preventDefault();

        consultar($('track-code').value);
    });

    window.addEventListener(
        'pagehide',
        lector.detener,
        { once: true }
    );

    // ==========================================
// CARGA INICIAL
// ==========================================

    const codigoInicial = obtenerCodigo(
        params.get('codigo')
    );

    if (codigoInicial) {

        $('track-code').value = codigoInicial;

        consultar(codigoInicial);
    }
}
