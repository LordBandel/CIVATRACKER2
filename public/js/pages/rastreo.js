
import { api } from '../core/api.js';
import { usuario, esAdmin } from '../core/auth.js';
import { obtenerCodigo } from '../core/qr-utils.js';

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
                       placeholder="Ejemplo: CIVA-0001"
                       maxlength="25"
                       required>

                <button type="submit" class="btn btn-pink">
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
                    Identifica tu encomienda utilizando
                    la cámara de tu dispositivo.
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
            Solo puedes consultar las encomiendas
            autorizadas para tu cuenta.
            Las posiciones GPS son simuladas.
        </div>
    `;

    if (usuario?.id) {
        layoutPrivado(`
            ${encabezado(
                'Seguimiento',
                'Identificación y consulta de encomiendas.'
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

    function mensaje(text) {
        $('qr-mensaje').textContent = text;
    }

    function obtenerCodigo(value) {
        const codigo = String(value || '')
            .trim()
            .replace(/^CIVA:/i, '')
            .toUpperCase();

        return /^[A-Z0-9-]{1,20}$/.test(codigo)
            ? codigo
            : '';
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
                              width="16" height="11"
                              rx="3"></rect>

                        <path d="M8 10V7a4 4 0 0 1 8 0v3"></path>

                        <circle cx="12" cy="15" r="1"></circle>

                        <path d="M12 16v2"></path>

                    </svg>

                </div>

                <h2>Rastrea tu encomienda</h2>

                <p class="muted">
                    Para consultar el estado y ubicación
                    de tus envíos, necesitas iniciar sesión.
                </p>

                ${codigo ? `
                    <div class="notice notice-info">

                        Código de seguimiento:
                        <strong>${esc(codigo)}</strong>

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
    // MOSTRAR INFORMACION Y QR
    // ==================================

    function mostrar(e) {

        if (!e?.codigo) {
            throw new Error(
                'El servidor no devolvió una encomienda válida.'
            );
        }

        const url =
            `/api/encomiendas/${enc(e.codigo)}/qr`;

        const campos = [
            ['Descripción', e.descripcion],
            ['Origen', e.origen],
            ['Destino', e.destino],

            [
                'Peso',
                e.peso_kg != null
                    ? `${e.peso_kg} kg`
                    : null
            ],

            ['Conductor', e.conductor],
            ['Vehículo', e.placa],

            [
                'Fecha de admisión',
                fecha(e.fecha_admision)
            ],

            [
                'Última posición GPS',
                fecha(e.fecha_gps)
            ],

            [
                'Llegada estimada simulada',
                etaText(e)
            ]
        ];

        $('resultado').innerHTML = `
            <span class="eyebrow">
                Encomienda localizada
            </span>

            <h2>${esc(e.codigo)}</h2>

            ${badge(e.estado)}

            <img id="qr-image"
                 src="${url}"
                 class="qr-image"
                 alt="Código QR de ${esc(e.codigo)}">

            <a href="${url}"
               download="${esc(e.codigo)}.png"
               class="btn btn-outline">

                Descargar código QR

            </a>

            <dl>
                ${campos.map(([label, value]) => `
                    <dt>${esc(label)}</dt>
                    <dd>${esc(value ?? 'Sin información')}</dd>
                `).join('')}
            </dl>

            <a href="/${esAdmin() ? 'monitoreo' : 'en-vivo'}?codigo=${enc(e.codigo)}"
               class="btn btn-green btn-block">

                Ver seguimiento GPS

            </a>

            ${esAdmin() && e.estado !== 'ENTREGADA' ? `

                <button id="qr-estado"
                        class="btn btn-primary btn-block mt-20">

                    Actualizar estado

                </button>

            ` : ''}
        `;

        on('qr-image', 'error', () => {
            mensaje('No se pudo cargar el código QR.');
        });

        on('qr-estado', 'click', () => {
            cambiarEstado(e, () => consultar(e.codigo));
        });

        $('track-code').value = e.codigo;

        mensaje('Encomienda localizada correctamente.');
    }

    // ==================================
    // CONSULTAR ENCOMIENDA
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

            ? await api('/qr/escanear', 'POST', {
                contenido
            })

            : await api(
                `/encomiendas/${enc(codigo)}`
            );

        if (actual !== version) return;

        mostrar(envio);

    } catch (error) {

        if (actual !== version) return;

        $('resultado').innerHTML = empty(error.message);

        mensaje(error.message);

        if (error.status === 401) {
            solicitarSesion(codigo);
        }
    }
}

    // ==================================
    // LECTOR QR
    // ==================================

    const lector = crearLectorQR({
        video: $('video'),

        onResult: codigo => consultar(codigo, true),

        onError: mensaje,

        onClose: () => {
            $('lector').hidden = true;
            $('abrir-camara').disabled = false;
        }
    });

    on('abrir-camara', 'click', async () => {

        if (!usuario?.id) {
            solicitarSesion($('track-code').value);
            return;
        }

        mensaje('Solicitando acceso a la cámara...');

        const promesa = lector.iniciar();

        $('lector').hidden = false;
        $('abrir-camara').disabled = true;

        await promesa;

        if (!$('video').srcObject) {
            $('lector').hidden = true;
            $('abrir-camara').disabled = false;
        } else {
            mensaje('Coloca el código QR delante de la cámara.');
        }
    });

    on('cerrar-camara', 'click', lector.detener);

    on('track-form', 'submit', event => {

        event.preventDefault();

        consultar($('track-code').value);
    });

    window.addEventListener(
        'pagehide',
        lector.detener,
        { once: true }
    );

    // ==================================
    // CARGA INICIAL
    // ==================================

    const codigoInicial = obtenerCodigo(
        params.get('codigo')
    );

    if (codigoInicial) {
        $('track-code').value = codigoInicial;
    }

    if (!usuario?.id) {
        solicitarSesion(codigoInicial);
        return;
    }

    if (codigoInicial) {
        consultar(codigoInicial);
    }
}
