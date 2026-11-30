import { api } from '../core/api.js';
import { $, esc, enc, fecha } from '../core/utils.js';
import { layoutPrivado } from '../components/layout.js';
import { badge } from '../components/ui.js';

export default async function misEncomiendas() {
    layoutPrivado(`
        <section class="card">
            <h2>Mis encomiendas</h2>
            <p class="muted">Consulta el estado de tus envíos y sus códigos QR.</p>
            <p class="muted">La ubicación GPS es de uso interno de la empresa.</p>
            <div class="actions mt-20">
                <a href="/rastrear" class="btn btn-primary">Rastrear envío</a>
                <button id="mis-envios-actualizar" class="btn btn-outline">Actualizar</button>
            </div>
            <p id="mis-envios-mensaje" role="status"></p>
            <div id="mis-envios-lista" class="mt-20"></div>
        </section>
    `);

    let cargando = false;
    let cerrado = false;
    let socket = null;
    async function actualizar() {
        if (cargando || cerrado) return;
        cargando = true;
        try {
            const datos = await api('/encomiendas');
            if (cerrado) return;
            if (!Array.isArray(datos)) throw new Error('Respuesta inválida.');
            $('mis-envios-lista').innerHTML = datos.length ? datos.map(e => `
                <article class="card mt-20">
                    <div class="actions">
                        <h3>${esc(e.codigo)}</h3>
                        ${badge(e.estado)}
                    </div>
                    <p>${esc(e.origen)} → ${esc(e.destino)}</p>
                    <p class="muted">Admisión: ${esc(fecha(e.fecha_admision))}</p>
                    <div class="actions mt-20">
                        <a class="btn btn-primary" href="/rastrear?codigo=${enc(e.codigo)}">Ver seguimiento y QR</a>
                    </div>
                </article>
            `).join('') : '<p>No tienes encomiendas registradas.</p>';
            $('mis-envios-mensaje').textContent = '';
        } catch (error) {
            if (!cerrado) {
                $('mis-envios-lista').replaceChildren();
                $('mis-envios-mensaje').textContent = error.message;
            }
        } finally {
            cargando = false;
        }
    }
    $('mis-envios-actualizar').addEventListener('click', actualizar);
    if (typeof window.io === 'function') {
        socket = window.io();
        socket.on('connect', actualizar);
        socket.on('encomienda:actualizada', actualizar);
    }
    const timer = setInterval(actualizar, 15000);
    window.addEventListener('pagehide', () => {
        cerrado = true;
        clearInterval(timer);
        socket?.disconnect();
    }, { once: true });
    window.addEventListener('pageshow', event => {
        if (event.persisted) location.reload();
    });
    await actualizar();
}
