import { api } from '../core/api.js';
import { esAdmin } from '../core/auth.js';
import { $, esc, enc, on, lista } from '../core/utils.js';
import { layoutPrivado } from '../components/layout.js';

import {
    encabezado,
    tabla,
    badge,
    campo,
    formularioModal,
    manejarError,
    toast
} from '../components/ui.js';

const transiciones = {
    REGISTRADA: ['EN_RUTA'],
    EN_RUTA: ['INCIDENCIA', 'ENTREGADA'],
    INCIDENCIA: ['EN_RUTA'],
    ENTREGADA: []
};

export function cambiarEstado(envio, recargar) {
    const estados = transiciones[envio.estado] || [];

    if (!estados.length) {
        toast('No hay cambios de estado disponibles.', true);
        return;
    }

    formularioModal(
        `Actualizar ${envio.codigo}`,

        campo(
            'estado',
            'Nuevo estado',
            estados[0],
            'text',
            true,
            estados.map(e => [e, e.replaceAll('_', ' ')])
        ),

        body => api(
            `/encomiendas/${enc(envio.codigo)}/estado`,
            'PATCH',
            body
        ),

        recargar
    );
}

export default async function encomiendasPage() {
    let rows = lista(await api('/encomiendas'));

    const admin = esAdmin();

    layoutPrivado(`
        ${encabezado(
            admin ? 'Encomiendas' : 'Mis encomiendas',

            admin
                ? 'Registro y control de los envíos.'
                : 'Consulta tus encomiendas registradas.',

            admin
                ? `<button id="nuevo-envio" class="btn btn-primary">
                       + Nueva encomienda
                   </button>`
                : ''
        )}

        <section class="card">

            <div class="search-row">
                <input id="filtro" placeholder="Código, origen o destino">

                <select id="filtro-estado">
                    <option value="">Todos los estados</option>
                    <option value="REGISTRADA">Registrada</option>
                    <option value="EN_RUTA">En ruta</option>
                    <option value="ENTREGADA">Entregada</option>
                    <option value="INCIDENCIA">Incidencia</option>
                </select>
            </div>

            <div id="registros" class="mt-20"></div>

        </section>
    `);

    function pintar() {
        const filtro = $('filtro').value.toLowerCase();
        const estado = $('filtro-estado').value;

        const data = rows.filter(e =>
            `${e.codigo} ${e.origen} ${e.destino}`
                .toLowerCase().includes(filtro) &&
            (!estado || e.estado === estado)
        );

        $('registros').innerHTML = tabla(
            ['Código', 'Origen', 'Destino', 'Peso', 'Estado', 'Acciones'],

            data.map(e => `
                <tr>
                    <td><strong>${esc(e.codigo)}</strong></td>
                    <td>${esc(e.origen)}</td>
                    <td>${esc(e.destino)}</td>
                    <td>${esc(e.peso_kg ?? '—')} kg</td>
                    <td>${badge(e.estado)}</td>

                    <td>
                        <div class="actions">

                            <a class="btn btn-outline btn-small"
                               href="/${admin ? 'qr' : 'rastrear'}?codigo=${enc(e.codigo)}">
                                QR
                            </a>

                            <a class="btn btn-outline btn-small"
                               href="/${admin ? 'monitoreo' : 'en-vivo'}?codigo=${enc(e.codigo)}">
                                GPS
                            </a>

                            ${admin && e.estado === 'REGISTRADA' ? `
                                <button data-edit="${esc(e.codigo)}"
                                        class="btn btn-outline btn-small">
                                    Editar
                                </button>
                            ` : ''}

                            ${admin && e.estado !== 'ENTREGADA' ? `
                                <button data-state="${esc(e.codigo)}"
                                        class="btn btn-primary btn-small">
                                    Estado
                                </button>
                            ` : ''}

                        </div>
                    </td>
                </tr>
            `)
        );
    }

    async function recargar() {
        rows = lista(await api('/encomiendas'));
        pintar();
    }

    async function editar(row = {}) {
        const [clientes, conductores, vehiculos] = await Promise.all([
            api('/clientes'),
            api('/conductores'),
            api('/vehiculos')
        ]);

        function opciones(data, label, selected, required = false) {
            return [
                ['', required ? 'Seleccionar' : 'Sin asignar'],

                ...lista(data)
                    .filter(x => x.activo || String(x.id) === String(selected))
                    .map(x => [x.id, label(x)])
            ];
        }

        const fields = [

            row.codigo
                ? `<div class="field field-full">
                       <strong>${esc(row.codigo)}</strong>
                   </div>`
                : campo('codigo', 'Código', '', 'text', true),

            campo('origen', 'Origen', row.origen, 'text', true),

            campo('destino', 'Destino', row.destino, 'text', true),

            campo('peso_kg', 'Peso en kg', row.peso_kg, 'number'),

            campo('descripcion', 'Descripción', row.descripcion, 'textarea'),

            campo('destinatario_nombre', 'Destinatario', row.destinatario_nombre),

            campo('destinatario_telefono', 'Teléfono destinatario',
                row.destinatario_telefono),

            campo(
                'cliente_id', 'Cliente', row.cliente_id, 'text', true,

                opciones(
                    clientes,
                    c => `${c.nombres} ${c.apellidos}`,
                    row.cliente_id,
                    true
                )
            ),

            campo(
                'conductor_id', 'Conductor', row.conductor_id, 'text', false,

                opciones(
                    conductores,
                    c => `${c.nombres} ${c.apellidos}`,
                    row.conductor_id
                )
            ),

            campo(
                'vehiculo_id', 'Vehículo', row.vehiculo_id, 'text', false,

                opciones(vehiculos, v => v.placa, row.vehiculo_id)
            )

        ].join('');

        formularioModal(
            row.codigo ? 'Editar encomienda' : 'Nueva encomienda',
            fields,

            body => api(
                row.codigo ? `/encomiendas/${enc(row.codigo)}` : '/encomiendas',
                row.codigo ? 'PUT' : 'POST',
                body
            ),

            recargar
        );
    }

    on('filtro', 'input', pintar);
    on('filtro-estado', 'change', pintar);

    on('nuevo-envio', 'click', () => editar().catch(manejarError));

    on('registros', 'click', event => {
        const edit = event.target.closest('[data-edit]');
        const state = event.target.closest('[data-state]');

        if (edit) {
            api(`/encomiendas/${enc(edit.dataset.edit)}`)
                .then(editar)
                .catch(manejarError);
        }

        if (state) {
            const row = rows.find(e => e.codigo === state.dataset.state);

            if (row) cambiarEstado(row, recargar);
        }
    });

    pintar();
}