import { pathname } from '../core/utils.js';
import { layoutPublico } from '../components/layout.js';

const paginas = {
    '/servicios': {
        title: 'Nuestros servicios',
        description: 'Soluciones para el transporte de encomiendas.',
        cards: [
            ['Encomiendas', 'Registro e identificación digital de paquetes.'],
            ['Seguimiento GPS', 'Visualización de posiciones de demostración.'],
            ['Códigos QR', 'Consulta rápida mediante códigos escaneables.']
        ]
    },

    '/servicios-corporativos': {
        title: 'Servicios corporativos',
        description: 'Propuesta académica de soluciones logísticas.',
        cards: [
            ['Gestión de envíos', 'Control centralizado de encomiendas.'],
            ['Flota vehicular', 'Asignación de conductores y vehículos.'],
            ['Seguimiento digital', 'Consulta del estado de los envíos.']
        ]
    },

    '/contacto': {
        title: 'Centro de información',
        description: 'Conoce el funcionamiento del prototipo.',
        cards: [
            ['¿Cómo rastrear?', 'Inicia sesión y consulta tu código.'],
            ['¿Dónde encuentro mi QR?', 'En el detalle de tu encomienda.'],
            ['¿El GPS es real?', 'Las coordenadas son simuladas.']
        ]
    }
};

export default function informacion() {
    const page = paginas[pathname];

    if (!page) throw new Error('Página no encontrada.');

    layoutPublico(`
        <section class="section section-soft">
            <div class="container">

                <div class="section-heading">
                    <span class="eyebrow">CIVA Tracker</span>
                    <h1>${page.title}</h1>
                    <p class="muted">${page.description}</p>
                </div>

                <div class="grid-3">
                    ${page.cards.map(([title, desc], i) => `
                        <article class="card accent-${[
                            'purple', 'pink', 'green'
                        ][i]}">

                            <span class="feature-icon icon-${[
                                'purple', 'pink', 'green'
                            ][i]}">0${i + 1}</span>

                            <h3>${title}</h3>
                            <p class="muted">${desc}</p>

                        </article>
                    `).join('')}
                </div>

                <div class="notice notice-info mt-30">
                    Página informativa de un prototipo académico.
                    No realiza operaciones comerciales reales.
                </div>

            </div>
        </section>
    `);
}