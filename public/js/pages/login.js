
import {
    $,
    on,
    formData,
    params,
    enc
} from '../core/utils.js';

import {
    usuario,
    login,
    inicioUsuario
} from '../core/auth.js';

import { obtenerCodigo } from '../core/qr-utils.js';

export default function loginPage() {

    const codigo = obtenerCodigo(
        params.get('codigo')
    );

    const desdeRastreo =
        params.get('rastreo') === '1' ||
        Boolean(codigo);

    const registrado =
        params.get('registrado') === '1';

    const query = new URLSearchParams();

    if (desdeRastreo) {
        query.set('rastreo', '1');
    }

    if (codigo) {
        query.set('codigo', codigo);
    }

    const registroURL =
        '/registro' +
        (query.size ? `?${query}` : '');

    // ==================================
    // DESTINO DESPUES DEL LOGIN
    // ==================================

    function destino() {
        if (desdeRastreo) {
            return codigo
                ? `/rastrear?codigo=${enc(codigo)}`
                : '/rastrear';
        }

        return inicioUsuario();
    }

    if (usuario?.id) {
        location.replace(destino());
        return;
    }

    // ==================================
    // INTERFAZ
    // ==================================

    $('app').innerHTML = `
        <main class="login-layout">

            <section class="login-brand">

                <a href="/">
                    <img src="/img/logo.png"
                         class="logo"
                         alt="CIVA">
                </a>

                <div>

                    <h1>
                        Conectamos
                        <span>cada envío.</span>
                    </h1>

                    <p>
                        Gestiona tus encomiendas,
                        consulta su estado y conoce su ubicación.
                    </p>

                </div>

                <small>
                    CIVA Tracker · Proyecto académico
                </small>

            </section>

            <section class="login-form-area">

                <div class="login-form">

                    <a href="${desdeRastreo
                        ? '/rastrear'
                        : '/'}">

                        ← Volver al ${desdeRastreo
                            ? 'rastreo'
                            : 'inicio'}

                    </a>

                    <h2>Iniciar sesión</h2>

                    <p class="muted">
                        Ingresa tus credenciales para continuar.
                    </p>

                    ${registrado
                        ? `
                            <div class="notice notice-success">
                                ¡Tu cuenta ha sido creada
                                correctamente! Ahora puedes
                                iniciar sesión.
                            </div>
                        `
                        : ''}

                    ${desdeRastreo
                        ? `
                            <div class="notice notice-info">
                                Después de iniciar sesión volverás
                                a la página de rastreo de encomiendas.
                            </div>
                        `
                        : ''}

                    <form id="login-form">

                        <div class="field">

                            <label for="email">
                                Correo electrónico
                            </label>

                            <input id="email"
                                   name="email"
                                   type="email"
                                   autocomplete="username"
                                   required>

                        </div>

                        <div class="field">

                            <label for="password">
                                Contraseña
                            </label>

                            <input id="password"
                                   name="password"
                                   type="password"
                                   autocomplete="current-password"
                                   required>

                        </div>

                        <label>

                            <input id="ver-password"
                                   type="checkbox">

                            Mostrar contraseña

                        </label>

                        <p id="login-error"
                           class="notice"
                           role="alert"
                           hidden>
                        </p>

                        <button id="login-btn"
                                type="submit"
                                class="btn btn-primary btn-block">

                            Iniciar sesión

                        </button>

                    </form>

                    <div class="auth-divider mt-20">
                        <span>
                            ¿Todavía no tienes una cuenta?
                        </span>
                    </div>

                    <a href="${registroURL}"
                       class="btn btn-outline btn-block">

                        Crear una cuenta

                    </a>

                </div>

            </section>

        </main>
    `;

    // ==================================
    // MOSTRAR CONTRASENA
    // ==================================

    on('ver-password', 'change', event => {

        $('password').type =
            event.target.checked
                ? 'text'
                : 'password';

    });

    // ==================================
    // AUTENTICACION
    // ==================================

    on('login-form', 'submit', async event => {

        event.preventDefault();

        const { email, password } =
            formData(event.currentTarget);

        const btn = $('login-btn');
        const errorBox = $('login-error');

        btn.disabled = true;
        btn.textContent = 'Ingresando...';

        errorBox.hidden = true;

        try {

            await login(email.trim(), password);

            location.replace(destino());

        } catch (error) {

            errorBox.textContent = error.message;
            errorBox.hidden = false;

        } finally {

            btn.disabled = false;
            btn.textContent = 'Iniciar sesión';

        }
    });
}
