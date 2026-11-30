
import { api } from '../core/api.js';
import { esAdmin } from '../core/auth.js';
import { descargarBoleta } from '../core/boleta.js';

import {
    $,
    esc,
    enc,
    on,
    lista,
    fecha
} from '../core/utils.js';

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

import {
    activarDirecciones,
    normalizarDirecciones
} from '../core/direcciones.js';

// ======================================
// TRANSICIONES PERMITIDAS
// ======================================

const transiciones = {
    REGISTRADA: ['EN_RUTA'],
    EN_RUTA: ['INCIDENCIA', 'ENTREGADA'],
    INCIDENCIA: ['EN_RUTA'],
    ENTREGADA: []
};

const etiquetas = {
    REGISTRADA: 'Registrada',
    EN_RUTA: 'En ruta',
    ENTREGADA: 'Entregada',
    INCIDENCIA: 'Incidencia'
};

// ======================================
// CAMBIAR ESTADO
// ======================================

export function cambiarEstado(envio, recargar) {
    const estados = transiciones[envio.estado] || [];

    if (!estados.length) {
        toast(
            'No hay cambios de estado disponibles.',
            true
        );

        return;
    }

    const fields = `
        <div class="field field-full">

            <div class="notice notice-info">

                Estado actual:

                <strong>
                    ${esc(etiquetas[envio.estado] || envio.estado)}
                </strong>

                <p>
                    ${envio.estado === 'REGISTRADA'
                        ? 'Al despachar la encomienda comenzará el monitoreo GPS interno.'
                        : 'Selecciona el nuevo estado de la encomienda.'}
                </p>

            </div>

        </div>

        ${campo(
            'estado',
            'Nuevo estado',
            estados[0],
            'text',
            true,
            estados.map(estado => [
                estado,
                etiquetas[estado]
            ])
        )}
    `;

    formularioModal(
        `Actualizar ${envio.codigo}`,

        fields,

        body => api(
            `/encomiendas/${enc(envio.codigo)}/estado`,
            'PATCH',
            body
        ),

        recargar
    );
}

// ======================================
// PAGINA DE ENCOMIENDAS
// ======================================

export default async function encomiendasPage() {

    let rows = lista(
        await api('/encomiendas')
    );

    const admin = esAdmin();

    layoutPrivado(`
        ${encabezado(
            admin
                ? 'Encomiendas'
                : 'Mis encomiendas',

            admin
                ? 'Registra, asigna y controla las operaciones de envío.'
                : 'Consulta el estado de tus encomiendas.',

            admin
                ? `
                    <button id="nuevo-envio"
                            class="btn btn-primary">

                        + Nueva encomienda

                    </button>
                `
                : ''
        )}

        <div id="resumen-envios"
             class="grid-4">
        </div>

        <section class="card mt-30">

            <div class="page-heading">

                <h2>Listado de encomiendas</h2>

                <span id="cantidad-envios"
                      class="badge">
                </span>

            </div>

            <div class="search-row">

                <input id="filtro"
                       placeholder="Código, origen o destino...">

                <select id="filtro-estado">

                    <option value="">
                        Todos los estados
                    </option>

                    <option value="REGISTRADA">
                        Registrada
                    </option>

                    <option value="EN_RUTA">
                        En ruta
                    </option>

                    <option value="ENTREGADA">
                        Entregada
                    </option>

                    <option value="INCIDENCIA">
                        Incidencia
                    </option>

                </select>

            </div>

            <div id="registros"
                 class="mt-20">
            </div>

        </section>
    `);

    // ==================================
    // INDICADORES
    // ==================================

    function pintarResumen() {

        const indicadores = [
            ['REGISTRADA', 'Registradas', 'purple'],
            ['EN_RUTA', 'En ruta', 'blue'],
            ['ENTREGADA', 'Entregadas', 'green'],
            ['INCIDENCIA', 'Incidencias', 'yellow']
        ];

        $('resumen-envios').innerHTML =
            indicadores.map(([estado, label, color]) => `

                <article class="card metric accent-${color}">

                    <span>${label}</span>

                    <strong>
                        ${rows.filter(
                            e => e.estado === estado
                        ).length}
                    </strong>

                </article>

            `).join('');
    }

    // ==================================
    // TABLA DE ENCOMIENDAS
    // ==================================

    function pintar() {

        const filtro = $('filtro')
            .value
            .trim()
            .toLowerCase();

        const estado = $('filtro-estado').value;

        const data = rows.filter(e =>
            `${e.codigo} ${e.origen} ${e.destino}`
                .toLowerCase()
                .includes(filtro) &&

            (!estado || e.estado === estado)
        );

        $('cantidad-envios').textContent =
            `${data.length} registros`;

        $('registros').innerHTML = tabla(

            [
                'Código',
                'Recorrido',
                'Peso',
                'Estado',
                'Fecha de registro',
                'Acciones'
            ],

            data.map(e => `
                <tr>

                    <td>
                        <strong>${esc(e.codigo)}</strong>
                    </td>

                    <td>

                        <div class="shipment-route">

                            <strong>
                                ${esc(e.origen)}
                            </strong>

                            <small>
                                → ${esc(e.destino)}
                            </small>

                        </div>

                    </td>

                    <td>

                        ${e.peso_kg != null
                            ? `${esc(e.peso_kg)} kg`
                            : '—'}

                    </td>

                    <td>
                        ${badge(e.estado)}
                    </td>

                    <td>
                        ${esc(fecha(e.fecha_admision))}
                    </td>

                    <td>

                        <div class="actions">

                            <a class="btn btn-pink btn-small"
                               href="/${admin
                                   ? 'qr'
                                   : 'rastrear'}?codigo=${enc(e.codigo)}">

                                ${admin ? 'QR' : 'Ver envío'}

                            </a>

                            ${admin ? `

                                <a class="btn btn-green btn-small"
                                   href="/monitoreo?codigo=${enc(e.codigo)}">

                                    GPS

                                </a>

                            ` : ''}

                            ${admin && e.estado === 'REGISTRADA'
                                ? `
                                    <button
                                        data-edit="${esc(e.codigo)}"
                                        class="btn btn-outline btn-small">

                                        Editar

                                    </button>
                                `
                                : ''}

                            ${admin && e.estado !== 'ENTREGADA'
                                ? `
                                    <button
                                        data-state="${esc(e.codigo)}"
                                        class="btn btn-primary btn-small">

                                        Estado

                                    </button>
                                `
                                : ''}

                        </div>

                    </td>

                </tr>
            `)
        );
    }

    // ==================================
    // RECARGAR INFORMACION
    // ==================================

    async function recargar() {

        rows = lista(
            await api('/encomiendas')
        );

        pintarResumen();
        pintar();
    }

    // ==================================
    // OPCIONES DE SELECTORES
    // ==================================

    function opciones(
        data,
        label,
        selected,
        required = false
    ) {
        return [

            [
                '',
                required
                    ? 'Seleccionar'
                    : 'Sin asignar'
            ],

            ...lista(data)
                .filter(x =>
                    x.activo ||
                    String(x.id) === String(selected)
                )
                .map(x => [
                    x.id,
                    label(x)
                ])
        ];
    }

    // ==================================
    // REGISTRAR Y EDITAR ENCOMIENDA
    // ==================================

    async function editar(row = {}) {

        if (!admin) return;

        const [
            clientes,
            conductores,
            vehiculos
        ] = await Promise.all([
            api('/clientes'),
            api('/conductores'),
            api('/vehiculos')
        ]);

        const fields = [

            // ==================================
            // CODIGO AUTOMATICO
            // ==================================

            row.codigo

                ? `
                    <div class="field field-full">

                        <div class="notice notice-info">

                            Código de seguimiento:

                            <strong>
                                ${esc(row.codigo)}
                            </strong>

                        </div>

                    </div>
                `

                : `
                    <div class="field field-full">

                        <div class="notice notice-info">

                            <strong>
                                Código de seguimiento automático
                            </strong>

                            <p>
                                El sistema generará un código
                                único de 6 caracteres al registrar
                                la encomienda.
                            </p>

                            <p>
                                La constancia de envío en PDF
                                se descargará automáticamente.
                            </p>

                        </div>

                    </div>
                `,

            // ==================================
            // INFORMACION DEL RECORRIDO
            // ==================================

            `
                <div class="field field-full">

                    <div class="notice notice-info">

                        <strong>
                            Información del recorrido
                        </strong>

                        <p>
                            Escribe ciudades o direcciones públicas
                            de referencia en Perú para calcular la
                            ruta mediante openrouteservice.
                        </p>

                    </div>

                </div>
            `,

            campo(
                'origen',
                'Origen',
                row.origen || '',
                'text',
                true
            ),

            campo(
                'destino',
                'Destino',
                row.destino || '',
                'text',
                true
            ),

            campo(
                'peso_kg',
                'Peso en kg',
                row.peso_kg ?? '',
                'number',
                true
            ),

            campo(
                'descripcion',
                'Descripción',
                row.descripcion || '',
                'textarea'
            ),

            campo(
                'destinatario_nombre',
                'Nombre del destinatario',
                row.destinatario_nombre || '',
                'text',
                true
            ),

            campo(
                'destinatario_telefono',
                'Teléfono del destinatario',
                row.destinatario_telefono || '',
                'tel',
                true
            ),

            campo(
                'cliente_id',
                'Cliente',
                row.cliente_id || '',
                'text',
                true,

                opciones(
                    clientes,
                    c => `${c.nombres} ${c.apellidos}`,
                    row.cliente_id,
                    true
                )
            ),

            campo(
                'conductor_id',
                'Conductor',
                row.conductor_id || '',
                'text',
                false,

                opciones(
                    conductores,
                    c => `${c.nombres} ${c.apellidos}`,
                    row.conductor_id
                )
            ),

            campo(
                'vehiculo_id',
                'Vehículo',
                row.vehiculo_id || '',
                'text',
                false,

                opciones(
                    vehiculos,
                    v => `${v.placa} - ${v.marca || ''}`,
                    row.vehiculo_id
                )
            )

        ].join('');

        let nuevoCodigo = null;
        let errorDescarga = null;
        let guardando = false;

        formularioModal(

            row.codigo
                ? 'Editar encomienda'
                : 'Registrar encomienda',

            fields,

            async body => {

                if (guardando) {
                    throw new Error(
                        'El registro ya se está procesando.'
                    );
                }

                guardando = true;

                try {

                    // ==================================
                    // VALIDAR DIRECCIONES
                    // ==================================

                    normalizarDirecciones(body);

                    if (!body.origen || !body.destino) {
                        throw new Error(
                            'Completa el origen y destino.'
                        );
                    }

                    if (
                        body.origen.length > 80 ||
                        body.destino.length > 80
                    ) {
                        throw new Error(
                            'Origen y destino no deben superar los 80 caracteres.'
                        );
                    }

                    if (
                        body.origen.toLowerCase() ===
                        body.destino.toLowerCase()
                    ) {
                        throw new Error(
                            'El origen y destino deben ser diferentes.'
                        );
                    }

                    // ==================================
                    // VALIDAR PESO
                    // ==================================

                    const peso = Number(body.peso_kg);

                    if (
                        !Number.isFinite(peso) ||
                        peso <= 0 ||
                        peso > 999999.99
                    ) {
                        throw new Error(
                            'Ingresa un peso válido.'
                        );
                    }

                    // El codigo no se envia manualmente.

                    delete body.codigo;

                    // ==================================
                    // EDITAR ENCOMIENDA EXISTENTE
                    // ==================================

                    if (row.codigo) {

                        return await api(
                            `/encomiendas/${enc(row.codigo)}`,
                            'PUT',
                            body
                        );

                    }

                    // ==================================
                    // REGISTRAR NUEVA ENCOMIENDA
                    // ==================================

                    const resultado = await api(
                        '/encomiendas',
                        'POST',
                        body
                    );

                    nuevoCodigo = resultado.codigo;

                    // ==================================
                    // DESCARGAR BOLETA PDF
                    // ==================================

                    try {

                        descargarBoleta(resultado);

                    } catch (error) {

                        console.error(
                            '[BOLETA PDF]',
                            error.message
                        );

                        errorDescarga =
                            'La encomienda fue registrada correctamente, ' +
                            'pero no se pudo descargar la boleta. Código: ' +
                            nuevoCodigo;

                        // No lanzar nuevamente el error,
                        // porque la encomienda ya existe.

                    }

                    return resultado;

                } finally {

                    guardando = false;

                }
            },

            // ==================================
            // DESPUES DE GUARDAR
            // ==================================

            async () => {

                await recargar();

                if (nuevoCodigo) {

                    if (errorDescarga) {

                        toast(errorDescarga, true);

                    } else {

                        toast(
                            `Encomienda registrada: ${nuevoCodigo}. Descarga de boleta iniciada.`
                        );

                    }
                }
            }
        );

        // ==================================
        // ACTIVAR AUTOCOMPLETADO
        // ==================================

        activarDirecciones();

        const origen = $('field-origen');
        const destino = $('field-destino');
        const peso = $('field-peso_kg');

        if (origen) {
            origen.maxLength = 80;
            origen.placeholder =
                'Chiclayo, Lambayeque, Perú';
        }

        if (destino) {
            destino.maxLength = 80;
            destino.placeholder =
                'Trujillo, La Libertad, Perú';
        }

        if (peso) {
            peso.min = '0.01';
            peso.max = '999999.99';
            peso.step = '0.01';
        }

        // ==================================
        // VEHICULO SEGUN CONDUCTOR
        // ==================================

        on('field-conductor_id', 'change', event => {

            const conductor = conductores.find(c =>
                String(c.id) === event.target.value
            );

            const selector = $('field-vehiculo_id');

            if (!selector) return;

            const id = conductor?.vehiculo_id;

            const disponible = vehiculos.some(v =>
                v.activo &&
                String(v.id) === String(id)
            );

            selector.value = disponible
                ? String(id)
                : '';

        });
    }

    // ==================================
    // EVENTOS
    // ==================================

    on('filtro', 'input', pintar);

    on('filtro-estado', 'change', pintar);

    if (admin) {

        on('nuevo-envio', 'click', () => {

            editar().catch(manejarError);

        });

    }

    on('registros', 'click', event => {

        if (!admin) return;

        const edit = event.target.closest('[data-edit]');

        const state = event.target.closest('[data-state]');

        if (edit) {

            api(`/encomiendas/${enc(edit.dataset.edit)}`)
                .then(editar)
                .catch(manejarError);

        }

        if (state) {

            const row = rows.find(
                e => e.codigo === state.dataset.state
            );

            if (row) {

                cambiarEstado(row, recargar);

            }
        }
    });

    pintarResumen();
    pintar();
}
