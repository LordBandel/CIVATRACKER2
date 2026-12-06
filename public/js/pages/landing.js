import { $, on } from '../core/utils.js';
import { usuario, inicioUsuario } from '../core/auth.js';
import { layoutPublico } from '../components/layout.js';

export default function landing() {
    const destinos = [
        'Lima', 'Chiclayo', 'Trujillo',
        'Piura', 'Cusco', 'Arequipa'
    ];

    const servicios = [
        ['QR', 'Encomiendas', 'Identificación digital de paquetes.', 'purple'],
        ['01', 'Servicios corporativos', 'Gestión centralizada de envíos.', 'pink'],
        ['GPS', 'Cobertura nacional', 'Seguimiento de encomiendas.', 'green']
    ];

    const pasos = [
        ['01', 'Identifica tu código', 'Utiliza el código de tu encomienda.'],
        ['02', 'Inicia sesión', 'Accede a tu cuenta autorizada.'],
        ['03', 'Consulta tu envío', 'Visualiza el estado, QR y recorrido.']
    ];

    layoutPublico(`
        <section class="hero">
            <div class="container hero-grid">

                <div>
                    <span class="eyebrow">Transporte y logística</span>

                    <h1>
                        Tu encomienda,
                        <span>siempre conectada.</span>
                    </h1>

                    <p>
                        Consulta el estado de tus envíos y conoce
                        su ubicación mediante nuestro sistema
                        de seguimiento digital.
                    </p>

                    <div class="actions">
                        <a href="/rastrear" class="btn btn-primary">
                            Rastrear tu envío →
                        </a>

                        ${usuario?.id
    ? `
        <a href="${inicioUsuario()}"
           class="btn btn-outline">

            Ir a mi panel →

        </a>
    `
    : `
        <a href="/login"
           class="btn btn-outline">

            Iniciar sesión

        </a>
    `
}
                    </div>

                    <div class="actions mt-20">
                        <span class="badge ENTREGADA">Seguimiento digital</span>
                        <span class="badge">Identificación QR</span>
                        <span class="badge EN_RUTA">Acceso protegido</span>
                    </div>
                </div>

                <div>
                    <img id="hero-image"
                         src="/img/CIVA.png"
                         class="hero-image"
                         alt="Ilustración logística CIVA">

                    <div id="hero-fallback" class="hero-visual" hidden>
                        <h2>CIVA Tracker</h2>
                        <p>Transporte y seguimiento de encomiendas.</p>
                    </div>
                </div>

            </div>
        </section>

        <section class="section">
            <div class="container">

                <div class="section-heading">
                    <span class="eyebrow">Nuestros servicios</span>
                    <h2>Soluciones para cada envío</h2>
                </div>

                <div class="grid-3">
                    ${servicios.map(([icon, title, desc, color]) => `
                        <article class="card accent-${color}">
                            <span class="feature-icon icon-${color}">
                                ${icon}
                            </span>

                            <h3>${title}</h3>
                            <p class="muted">${desc}</p>
                        </article>
                    `).join('')}
                </div>

            </div>
        </section>

        <section class="section section-soft">
            <div class="container">

                <div class="section-heading">
                    <span class="eyebrow">Conectando el Perú</span>
                    <h2>Destinos populares</h2>
                    <p class="muted">Destinos referenciales del prototipo.</p>
                </div>

                <div class="grid-3">
                    ${destinos.map((ciudad, i) => `
                        <article class="card">
                            <span class="feature-icon icon-${[
                                'purple', 'pink', 'green',
                                'blue', 'yellow', 'purple'
                            ][i]}">PE</span>

                            <h3>${ciudad}</h3>
                            <p class="muted">Transporte de encomiendas</p>
                        </article>
                    `).join('')}
                </div>

            </div>
        </section>

        <section class="section">
            <div class="container">

                <div class="section-heading">
                    <h2>Rastrea tu envío en tres pasos</h2>
                </div>

                <div class="grid-3">
                    ${pasos.map(([n, title, desc], i) => `
                        <article class="card">
                            <span class="feature-icon icon-${[
                                'purple', 'pink', 'green'
                            ][i]}">${n}</span>

                            <h3>${title}</h3>
                            <p class="muted">${desc}</p>
                        </article>
                    `).join('')}
                </div>

            </div>
        </section>
    `);

    function fallback() {
        $('hero-image').hidden = true;
        $('hero-fallback').hidden = false;
    }

    on('hero-image', 'error', fallback);

    if ($('hero-image').complete && !$('hero-image').naturalWidth) {
        fallback();
    }
}