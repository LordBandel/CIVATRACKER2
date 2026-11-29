
import {
    $,
    on,
    formData,
    params,
    enc,
    esc
} from '../core/utils.js';

import {
    usuario,
    login,
    logout,
    inicioUsuario
} from '../core/auth.js';

export default function loginPage() {

    const valor = String(params.get('codigo') || '')
        .trim()
        .toUpperCase();

    const codigo = /^[A-Z0-9-]{1,20}$/.test(valor)
        ? valor
        : '';

    const registrado = params.get('registro') === 'ok';

    const registroUrl = codigo
        ? `/registro?codigo=${enc(codigo)}`
        : '/registro';

    $('app').innerHTML = `
        <main class="login-layout">

            <section class="login-brand">

                <a href="/">
                    <img src="/img/logo.png"
                         class="logo"
                         alt="CIVA">
                </a>

                <div>
                    <span class="eyebrow auth-eyebrow">
                        Bienvenido a CIVA
                    </span>

                    <h1>
                        Conectamos
                        <span>cada envío.</span>
                    </h1>

                    <p>
                        Gestiona tus encomiendas,
                        consulta su estado y conoce
                        su ubicación.
                    </p>

                    <div class="register-benefits">
                        <span>✓ Seguimiento GPS simulado</span>
                        <span>✓ Códigos QR</span>
                        <span>✓ Acceso protegido</span>
                    </div>
                </div>

                <small>CIVA Tracker · Proyecto académico</small>

            </section>

            <section class="login-form-area">

                <div class="login-form">

                    <a href="/">← Volver al inicio</a>

                    <h2>Iniciar sesión</h2>

                    <p class="muted">
                        Ingresa tus credenciales para continuar.
                    </p>

                    ${registrado ? `
                        <div class="notice notice-success">
                            ¡Tu cuenta ha sido creada correctamente!
                            Ahora puedes iniciar sesión.
                        </div>
                    ` : ''}

                    ${codigo ? `
                        <div class="notice notice-info">
                            Encomienda: <strong>${esc(codigo)}</strong>.
                            Después de iniciar sesión podrás
                            consultar tus envíos.
                        </div>
                    ` : ''}

                    <div id="sesion-activa"
                         class="notice notice-success"
                         hidden>

                        <h3>Ya tienes una sesión activa</h3>

                        <p>Continúa con tu cuenta actual.</p>

                        <div class="actions">

                            <button id="continuar-panel"
                                    class="btn btn-primary">
                                Continuar al panel
                            </button>

                            <button id="cerrar-sesion"
                                    class="btn btn-outline">
                                Cerrar sesión
                            </button>

                        </div>

                    </div>

                    <form id="login-form">

                        <div class="field">
                            <label for="email">
                                Correo electrónico
                            </label>

                            <input id="email"
                                   name="email"
                                   type="email"
                                   placeholder="correo@ejemplo.com"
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
                                   placeholder="Ingresa tu contraseña"
                                   autocomplete="current-password"
                                   required>
                        </div>

                        <label class="checkbox-row">
                            <input id="ver-password" type="checkbox">
                            Mostrar contraseña
                        </label>

                        <p id="login-error"
                           class="notice notice-error"
                           role="alert"
                           hidden></p>

                        <button id="login-btn"
                                type="submit"
                                class="btn btn-primary btn-block">
                            Iniciar sesión
                        </button>

                        <div class="auth-divider">
                            <span>¿Eres nuevo cliente?</span>
                        </div>

                        <a href="${registroUrl}"
                           class="btn btn-register btn-block">
                            Crear una cuenta
                        </a>

                    </form>

                </div>

            </section>

        </main>
    `;

    function obtenerDestino(user) {

        if (user?.rol === 'ADMIN') {
            return '/dashboard';
        }

        if (user?.rol === 'CLIENTE') {
            return codigo
                ? `/en-vivo?codigo=${enc(codigo)}`
                : '/en-vivo';
        }

        return inicioUsuario();
    }

    // Evita cualquier redireccion automatica al cargar.
    if (usuario?.id && usuario?.rol) {
        $('sesion-activa').hidden = false;
        $('login-form').hidden = true;
    }

    on('continuar-panel', 'click', () => {
        location.assign(obtenerDestino(usuario));
    });

    on('cerrar-sesion', 'click', async () => {
        try {
            await logout();
        } catch (error) {
            alert(error.message);
        }
    });

    on('ver-password', 'change', event => {
        $('password').type = event.target.checked
            ? 'text'
            : 'password';
    });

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
            const user = await login(
                email.trim(),
                password
            );

            if (!user?.id) {
                throw new Error('No se pudo validar la sesión.');
            }

            location.replace(obtenerDestino(user));

        } catch (error) {
            errorBox.textContent = error.message;
            errorBox.hidden = false;

        } finally {
            btn.disabled = false;
            btn.textContent = 'Iniciar sesión';
        }
    });
}
