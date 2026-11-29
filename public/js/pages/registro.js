
import { api } from '../core/api.js';

import {
    usuario,
    inicioUsuario
} from '../core/auth.js';

import {
    $,
    on,
    params,
    formData
} from '../core/utils.js';

import { obtenerCodigo } from '../core/qr-utils.js';

export default function registroPage() {

    // ======================================
    // PARAMETROS DE RASTREO
    // ======================================

    const codigo = obtenerCodigo(
        params.get('codigo')
    );

    const desdeRastreo =
        params.get('rastreo') === '1' ||
        Boolean(codigo);

    const query = new URLSearchParams();

    if (desdeRastreo) {
        query.set('rastreo', '1');
    }

    if (codigo) {
        query.set('codigo', codigo);
    }

    const loginUrl = '/login' +
        (query.size ? `?${query.toString()}` : '');

    const rastreoUrl = '/rastrear' +
        (codigo
            ? `?codigo=${encodeURIComponent(codigo)}`
            : '');

    // ======================================
    // SESION ACTIVA
    // ======================================

    if (usuario?.id) {

        $('app').innerHTML = `
            <main class="container section">

                <div class="card">

                    <h2>Ya tienes una sesión activa</h2>

                    <p>
                        Cierra tu sesión actual antes
                        de crear otra cuenta.
                    </p>

                    <div class="actions mt-20">

                        <a href="${inicioUsuario()}"
                           class="btn btn-primary">

                            Ir a mi panel

                        </a>

                        <a href="${rastreoUrl}"
                           class="btn btn-outline">

                            Rastrea tu envío

                        </a>

                    </div>

                </div>

            </main>
        `;

        return;
    }

    // ======================================
    // INTERFAZ DE REGISTRO
    // ======================================

    document.title = 'Crear cuenta | CIVA Tracker';

    $('app').innerHTML = `
        <main class="login-layout register-layout">

            <section class="login-brand">

                <a href="/">

                    <img src="/img/logo.png"
                         class="logo"
                         alt="CIVA">

                </a>

                <div>

                    <span class="eyebrow auth-eyebrow">
                        Portal de clientes
                    </span>

                    <h1>
                        Conectamos
                        <span>tus destinos.</span>
                    </h1>

                    <p>
                        Crea tu cuenta y consulta el estado
                        de tus encomiendas desde cualquier lugar.
                    </p>

                    <div class="register-benefits">

                        <span>
                            ✓ Seguimiento de encomiendas
                        </span>

                        <span>
                            ✓ Identificación mediante QR
                        </span>

                        <span>
                            ✓ Consulta de ubicaciones GPS simuladas
                        </span>

                    </div>

                </div>

                <small>
                    CIVA Tracker · Proyecto académico
                </small>

            </section>

            <section class="login-form-area">

                <div class="login-form">

                    <a href="${loginUrl}">
                        ← Volver al inicio de sesión
                    </a>

                    <h2>Crea tu cuenta</h2>

                    <p class="muted">
                        Completa tus datos para registrarte
                        como cliente.
                    </p>

                    ${desdeRastreo ? `

                        <div class="notice notice-success">

                            <strong>
                                Continúa con tu rastreo
                            </strong>

                            <p>
                                Después de crear tu cuenta
                                e iniciar sesión, regresarás
                                automáticamente a la página
                                de rastreo de encomiendas.
                            </p>

                            ${codigo ? `

                                <p>
                                    Código de seguimiento:
                                    <strong>${codigo}</strong>
                                </p>

                            ` : ''}

                        </div>

                    ` : ''}

                    <div class="notice notice-info">

                        Prototipo académico: utiliza datos
                        ficticios para realizar las pruebas.

                    </div>

                    <form id="registro-form">

                        <div class="form-grid">

                            <div class="field">

                                <label for="nombres">
                                    Nombres *
                                </label>

                                <input id="nombres"
                                       name="nombres"
                                       maxlength="80"
                                       autocomplete="given-name"
                                       required>

                            </div>

                            <div class="field">

                                <label for="apellidos">
                                    Apellidos *
                                </label>

                                <input id="apellidos"
                                       name="apellidos"
                                       maxlength="80"
                                       autocomplete="family-name"
                                       required>

                            </div>

                            <div class="field">

                                <label for="dni">
                                    DNI *
                                </label>

                                <input id="dni"
                                       name="dni"
                                       inputmode="numeric"
                                       pattern="[0-9]{8}"
                                       maxlength="8"
                                       placeholder="8 dígitos"
                                       required>

                            </div>

                            <div class="field">

                                <label for="telefono">
                                    Teléfono *
                                </label>

                                <input id="telefono"
                                       name="telefono"
                                       type="tel"
                                       maxlength="15"
                                       autocomplete="tel"
                                       required>

                            </div>

                            <div class="field field-full">

                                <label for="email">
                                    Correo electrónico *
                                </label>

                                <input id="email"
                                       name="email"
                                       type="email"
                                       maxlength="120"
                                       autocomplete="email"
                                       required>

                            </div>

                            <div class="field field-full">

                                <label for="ruc">
                                    RUC (opcional)
                                </label>

                                <input id="ruc"
                                       name="ruc"
                                       inputmode="numeric"
                                       pattern="[0-9]{11}"
                                       maxlength="11"
                                       placeholder="Solo si corresponde">

                            </div>

                            <div class="field">

                                <label for="password">
                                    Contraseña *
                                </label>

                                <input id="password"
                                       name="password"
                                       type="password"
                                       minlength="8"
                                       maxlength="72"
                                       autocomplete="new-password"
                                       required>

                            </div>

                            <div class="field">

                                <label for="confirm-password">
                                    Confirmar contraseña *
                                </label>

                                <input id="confirm-password"
                                       name="confirm_password"
                                       type="password"
                                       minlength="8"
                                       maxlength="72"
                                       autocomplete="new-password"
                                       required>

                            </div>

                        </div>

                        <label class="checkbox-row">

                            <input id="ver-password"
                                   type="checkbox">

                            Mostrar contraseñas

                        </label>

                        <p id="registro-error"
                           class="notice notice-error"
                           role="alert"
                           hidden>
                        </p>

                        <button id="registro-btn"
                                type="submit"
                                class="btn btn-primary btn-block">

                            Crear mi cuenta

                        </button>

                    </form>

                    <div class="auth-bottom">

                        ¿Ya tienes una cuenta?

                        <a href="${loginUrl}">
                            Iniciar sesión
                        </a>

                    </div>

                    ${desdeRastreo ? `

                        <div class="auth-bottom">

                            <a href="${rastreoUrl}">
                                Volver al rastreo de encomiendas
                            </a>

                        </div>

                    ` : ''}

                </div>

            </section>

        </main>
    `;

    // ======================================
    // MOSTRAR U OCULTAR CONTRASENAS
    // ======================================

    on('ver-password', 'change', event => {

        const tipo = event.target.checked
            ? 'text'
            : 'password';

        $('password').type = tipo;

        $('confirm-password').type = tipo;

    });

    // ======================================
    // REGISTRAR CLIENTE
    // ======================================

    on('registro-form', 'submit', async event => {

        event.preventDefault();

        const body = formData(event.currentTarget);

        const btn = $('registro-btn');

        const errorBox = $('registro-error');

        if (btn.disabled) return;

        errorBox.hidden = true;

        errorBox.textContent = '';

        // ==================================
        // NORMALIZAR DATOS
        // ==================================

        body.nombres = String(body.nombres || '').trim();

        body.apellidos = String(body.apellidos || '').trim();

        body.dni = String(body.dni || '').trim();

        body.telefono = String(body.telefono || '').trim();

        body.email = String(body.email || '')
            .trim()
            .toLowerCase();

        body.ruc = String(body.ruc || '').trim();

        // ==================================
        // VALIDACIONES
        // ==================================

        function mostrarError(mensaje) {

            errorBox.textContent = mensaje;

            errorBox.hidden = false;

        }

        if (!body.nombres || !body.apellidos) {

            mostrarError(
                'Ingresa tus nombres y apellidos.'
            );

            return;
        }

        if (!/^[0-9]{8}$/.test(body.dni)) {

            mostrarError(
                'El DNI debe contener exactamente 8 dígitos.'
            );

            return;
        }

        if (
            body.ruc &&
            !/^[0-9]{11}$/.test(body.ruc)
        ) {

            mostrarError(
                'El RUC debe contener exactamente 11 dígitos.'
            );

            return;
        }

        if (!body.telefono || !body.email) {

            mostrarError(
                'Completa tu teléfono y correo electrónico.'
            );

            return;
        }

        if (
            !body.password ||
            body.password.length < 8
        ) {

            mostrarError(
                'La contraseña debe contener al menos 8 caracteres.'
            );

            return;
        }

        if (
            new TextEncoder().encode(body.password).length > 72
        ) {

            mostrarError(
                'La contraseña supera la longitud permitida.'
            );

            return;
        }

        if (body.password !== body.confirm_password) {

            mostrarError(
                'Las contraseñas no coinciden.'
            );

            return;
        }

        // ==================================
        // ENVIAR REGISTRO AL BACKEND
        // ==================================

        btn.disabled = true;

        btn.textContent = 'Creando cuenta...';

        try {

            await api('/registro', 'POST', body);

            // ==================================
            // REGISTRO EXITOSO
            // ==================================

            const queryLogin = new URLSearchParams({
                registrado: '1'
            });

            // Conservar el origen de la navegacion.

            if (desdeRastreo) {

                queryLogin.set('rastreo', '1');

            }

            // Conservar el codigo de la encomienda.

            if (codigo) {

                queryLogin.set('codigo', codigo);

            }

            // Redirigir al login.
            // El login se encargara de regresar al rastreo
            // o ingresar al panel correspondiente.

            location.replace(
                `/login?${queryLogin.toString()}`
            );

        } catch (error) {

            mostrarError(
                error.message ||
                'No se pudo completar el registro.'
            );

        } finally {

            btn.disabled = false;

            btn.textContent = 'Crear mi cuenta';

        }

    });

}
