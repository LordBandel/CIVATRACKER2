
import { api } from '../core/api.js';
import { usuario } from '../core/auth.js';

import {
    $,
    on,
    enc,
    params,
    formData
} from '../core/utils.js';

export default function registroPage() {
    const valor = String(params.get('codigo') || '')
        .trim()
        .toUpperCase();

    const codigo = /^[A-Z0-9-]{1,20}$/.test(valor)
        ? valor
        : '';

    const loginUrl = codigo
        ? `/login?codigo=${enc(codigo)}`
        : '/login';

    if (usuario?.id) {
        $('app').innerHTML = `
            <main class="container section">
                <div class="card">
                    <h2>Ya tienes una sesión activa</h2>

                    <p>
                        Cierra tu sesión actual antes
                        de crear otra cuenta.
                    </p>

                    <a href="${loginUrl}" class="btn btn-primary">
                        Ir al inicio de sesión
                    </a>
                </div>
            </main>
        `;

        return;
    }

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
                        <span>✓ Seguimiento de encomiendas</span>
                        <span>✓ Identificación mediante QR</span>
                        <span>✓ Consulta de ubicaciones GPS simuladas</span>
                    </div>
                </div>

                <small>CIVA Tracker · Proyecto académico</small>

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

                    <div class="notice notice-info">
                        Prototipo académico: utiliza datos
                        ficticios para realizar las pruebas.
                    </div>

                    <form id="registro-form">

                        <div class="form-grid">

                            <div class="field">
                                <label for="nombres">Nombres *</label>
                                <input id="nombres"
                                       name="nombres"
                                       maxlength="80"
                                       autocomplete="given-name"
                                       required>
                            </div>

                            <div class="field">
                                <label for="apellidos">Apellidos *</label>
                                <input id="apellidos"
                                       name="apellidos"
                                       maxlength="80"
                                       autocomplete="family-name"
                                       required>
                            </div>

                            <div class="field">
                                <label for="dni">DNI *</label>
                                <input id="dni"
                                       name="dni"
                                       inputmode="numeric"
                                       pattern="[0-9]{8}"
                                       maxlength="8"
                                       placeholder="8 dígitos"
                                       required>
                            </div>

                            <div class="field">
                                <label for="telefono">Teléfono *</label>
                                <input id="telefono"
                                       name="telefono"
                                       type="tel"
                                       maxlength="15"
                                       autocomplete="tel"
                                       required>
                            </div>

                            <div class="field field-full">
                                <label for="email">Correo electrónico *</label>
                                <input id="email"
                                       name="email"
                                       type="email"
                                       maxlength="120"
                                       autocomplete="email"
                                       required>
                            </div>

                            <div class="field field-full">
                                <label for="ruc">RUC (opcional)</label>
                                <input id="ruc"
                                       name="ruc"
                                       inputmode="numeric"
                                       pattern="[0-9]{11}"
                                       maxlength="11"
                                       placeholder="Solo si corresponde">
                            </div>

                            <div class="field">
                                <label for="password">Contraseña *</label>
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
                            <input id="ver-password" type="checkbox">
                            Mostrar contraseñas
                        </label>

                        <p id="registro-error"
                           class="notice notice-error"
                           role="alert"
                           hidden></p>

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

                </div>

            </section>

        </main>
    `;

    on('ver-password', 'change', event => {
        const tipo = event.target.checked
            ? 'text'
            : 'password';

        $('password').type = tipo;
        $('confirm-password').type = tipo;
    });

    on('registro-form', 'submit', async event => {
        event.preventDefault();

        const body = formData(event.currentTarget);

        const btn = $('registro-btn');
        const errorBox = $('registro-error');

        errorBox.hidden = true;

        if (body.password !== body.confirm_password) {
            errorBox.textContent = 'Las contraseñas no coinciden.';
            errorBox.hidden = false;
            return;
        }

        btn.disabled = true;
        btn.textContent = 'Creando cuenta...';

        try {
            await api('/registro', 'POST', body);

            const query = new URLSearchParams({
                registro: 'ok'
            });

            if (codigo) {
                query.set('codigo', codigo);
            }

            location.replace(`/login?${query.toString()}`);

        } catch (error) {
            errorBox.textContent = error.message;
            errorBox.hidden = false;

        } finally {
            btn.disabled = false;
            btn.textContent = 'Crear mi cuenta';
        }
    });
}
