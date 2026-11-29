import { api } from '../core/api.js';
import { esc, lista } from '../core/utils.js';
import { layoutPrivado } from '../components/layout.js';

import {
    encabezado,
    avisoGPS,
    tabla,
    badge
} from '../components/ui.js';

export default async function dashboard() {
    const envios = lista(await api('/encomiendas'));

    const estados = [
        ['REGISTRADA', 'Registradas', 'purple'],
        ['EN_RUTA', 'En ruta', 'blue'],
        ['ENTREGADA', 'Entregadas', 'green'],
        ['INCIDENCIA', 'Incidencias', 'yellow']
    ];

    layoutPrivado(`
        ${encabezado('Dashboard', 'Resumen de operaciones logísticas.')}

        ${avisoGPS()}

        <div class="grid-4">
            ${estados.map(([estado, title, color]) => `
                <article class="card metric accent-${color}">
                    <span>${title}</span>
                    <strong>
                        ${envios.filter(e => e.estado === estado).length}
                    </strong>
                </article>
            `).join('')}
        </div>

        <section class="card mt-30">

            <div class="page-heading">
                <h2>Encomiendas recientes</h2>

                <a href="/encomiendas" class="btn btn-outline">
                    Ver encomiendas
                </a>
            </div>

            ${tabla(
                ['Código', 'Origen', 'Destino', 'Estado'],

                envios.slice(0, 10).map(e => `
                    <tr>
                        <td><strong>${esc(e.codigo)}</strong></td>
                        <td>${esc(e.origen)}</td>
                        <td>${esc(e.destino)}</td>
                        <td>${badge(e.estado)}</td>
                    </tr>
                `)
            )}

        </section>

        <div class="grid-2 mt-30">

            <article class="card accent-green">
                <h3>Monitoreo GPS</h3>
                <p class="muted">Visualiza los recorridos simulados.</p>
                <a href="/monitoreo" class="btn btn-green">
                    Abrir mapa
                </a>
            </article>

            <article class="card accent-pink">
                <h3>Centro de códigos QR</h3>
                <p class="muted">Genera y escanea códigos válidos.</p>
                <a href="/qr" class="btn btn-pink">
                    Abrir centro QR
                </a>
            </article>

        </div>
    `);
}