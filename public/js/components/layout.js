import { $, esc, on, pathname } from '../core/utils.js';

import {
    usuario,
    esAdmin,
    inicioUsuario,
    logout
} from '../core/auth.js';

import { manejarError } from './ui.js';

const publicMenu = [
    ['Inicio', '/'],
    ['Servicios', '/servicios'],
    ['Servicios corporativos', '/servicios-corporativos'],
    ['Contacto', '/contacto'],
    ['Rastrea tu envío', '/rastrear']
];

const adminMenu = [
    ['Dashboard', '/dashboard', 'D'],
    ['Encomiendas', '/encomiendas', 'E'],
    ['Monitoreo GPS', '/monitoreo', 'GPS'],
    ['Códigos QR', '/qr', 'QR'],
    ['Clientes', '/clientes', 'CL'],
    ['Conductores', '/conductores', 'CO'],
    ['Vehículos', '/vehiculos', 'V']
];

const clientMenu = [
    ['Encomiendas en vivo', '/en-vivo', 'GPS'],
    ['Mis encomiendas', '/mis-encomiendas', 'E'],
    ['Rastrear envío', '/rastrear', 'QR']
];

export function layoutPublico(content) {
    $('app').innerHTML = `
        <header class="navbar">
            <div class="container navbar-inner">

                <a href="/">
                    <img class="logo" src="/img/logo.png" alt="CIVA">
                </a>

                <nav class="nav-links">
                    ${publicMenu.map(([title, url]) => `
                        <a href="${url}"
                           class="${pathname === url ? 'active' : ''}">
                            ${title}
                        </a>
                    `).join('')}

                    <a href="/login" class="btn btn-primary">
    Iniciar sesión
</a>
                </nav>

            </div>
        </header>

        <main class="public-main">
            ${content}
        </main>

        <footer class="footer">
            <div class="container grid-3">

                <div>
                    <h3>CIVA Tracker</h3>
                    <p>Gestión logística y seguimiento de encomiendas.</p>
                </div>

                <div>
                    <h3>Enlaces</h3>
                    <p><a href="/servicios">Servicios</a></p>
                    <p><a href="/rastrear">Rastrea tu envío</a></p>
                </div>

                <div>
                    <h3>Proyecto académico</h3>
                    <p>Integrador I · Perú 2026</p>
                    <p>Prototipo no oficial. GPS simulado.</p>
                </div>

            </div>
        </footer>
    `;
}

export function layoutPrivado(content) {
    const menu = esAdmin() ? adminMenu : clientMenu;

    $('app').innerHTML = `
        <div class="shell">

            <aside id="sidebar" class="sidebar">

                <div class="sidebar-brand">
                    <a href="/">
                        <img src="/img/logo.png"
                             class="logo" alt="CIVA">
                    </a>

                    <small>
                        ${esAdmin() ? 'ADMINISTRACIÓN' : 'PORTAL CLIENTE'}
                    </small>
                </div>

                <nav class="side-nav">

                    <a href="/">
                        <span class="nav-symbol">⌂</span>
                        Sitio público
                    </a>

                    ${menu.map(([title, url, icon]) => `
                        <a href="${url}"
                           class="${pathname === url ? 'active' : ''}">

                            <span class="nav-symbol">${icon}</span>
                            ${title}
                        </a>
                    `).join('')}

                </nav>

                <div class="sidebar-user">
                    <strong>${esc(usuario.nombre)}</strong>

                    <small>
                        ${esAdmin() ? 'Administrador' : 'Cliente'}
                    </small>

                    <button id="logout"
                            class="btn btn-outline btn-block">
                        Cerrar sesión
                    </button>
                </div>

            </aside>

            <div class="workspace">

                <header class="topbar">
                    <button id="menu-toggle"
                            class="btn btn-outline menu-toggle"
                            aria-label="Abrir menú">
                        ☰
                    </button>

                    <span class="muted">
                        CIVA Tracker / ${esAdmin() ? 'Administración' : 'Cliente'}
                    </span>

                    <span class="badge">${esc(usuario.rol)}</span>
                </header>

                <main class="page">${content}</main>

            </div>

        </div>
    `;

    on('logout', 'click', () => logout().catch(manejarError));

    on('menu-toggle', 'click', () => {
        $('sidebar')?.classList.toggle('open');
    });
}