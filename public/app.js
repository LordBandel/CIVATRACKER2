import {
    verificarSesion
} from './js/core/auth.js';

import {
    $,
    esc,
    pathname
} from './js/core/utils.js';

const rutas = {

    '/': () => import('./js/pages/landing.js'),

    '/servicios': () =>
        import('./js/pages/informacion.js'),

    '/servicios-corporativos': () =>
        import('./js/pages/informacion.js'),

    '/contacto': () =>
        import('./js/pages/informacion.js'),

    '/login': () =>
        import('./js/pages/login.js'),

    '/registro': () =>
        import('./js/pages/registro.js'),

    '/dashboard': () =>
        import('./js/pages/dashboard.js'),

    '/clientes': () =>
        import('./js/pages/catalogos.js'),

    '/conductores': () =>
        import('./js/pages/catalogos.js'),

    '/vehiculos': () =>
        import('./js/pages/catalogos.js'),

    '/encomiendas': () =>
        import('./js/pages/encomiendas.js'),

    '/mis-encomiendas': () =>
        import('./js/pages/mis-encomiendas.js'),

    '/en-vivo': () =>
        import('./js/pages/mis-encomiendas.js'),

    '/monitoreo': () =>
        import('./js/pages/monitoreo.js'),

    '/qr': () =>
        import('./js/pages/rastreo.js'),

    '/rastrear': () =>
        import('./js/pages/rastreo-publico.js')
};

const rutasAdmin = [
    '/dashboard',
    '/clientes',
    '/conductores',
    '/vehiculos',
    '/encomiendas',
    '/monitoreo',
    '/qr'
];

const rutasCliente = [
    '/mis-encomiendas',
    '/en-vivo'
];

function redirigir(destino) {
    if (pathname !== destino) {
        location.replace(destino);
    }
}

async function iniciar() {
    try {
        const user = await verificarSesion();

        console.log('[APP] Ruta:', pathname);
        console.log('[APP] Usuario:', user);

        if (pathname === '/panel' || pathname === '/cliente') {
            redirigir(
                user?.rol === 'ADMIN'
                    ? '/dashboard'
                    : user?.rol === 'CLIENTE'
                        ? '/en-vivo'
                        : '/login'
            );

            return;
        }

        if (rutasAdmin.includes(pathname)) {
            if (!user) {
                redirigir('/login');
                return;
            }

            if (user.rol !== 'ADMIN') {
                redirigir('/en-vivo');
                return;
            }
        }

        if (rutasCliente.includes(pathname)) {
            if (!user) {
                redirigir('/login');
                return;
            }

            if (user.rol !== 'CLIENTE') {
                redirigir('/dashboard');
                return;
            }
        }

        const cargar = rutas[pathname];

        if (!cargar) {
            redirigir('/');
            return;
        }

        const modulo = await cargar();

        await modulo.default();

    } catch (error) {
        console.error('[CIVA TRACKER]', error);

        $('app').innerHTML = `
            <main class="container section">
                <div class="card accent-pink">

                    <h2>No se pudo cargar el sistema</h2>

                    <p class="muted">
                        ${esc(error.message)}
                    </p>

                    <div class="actions">
                        <a href="/login" class="btn btn-primary">
                            Iniciar sesión
                        </a>

                        <a href="/" class="btn btn-outline">
                            Volver al inicio
                        </a>
                    </div>

                </div>
            </main>
        `;
    }
}

iniciar();