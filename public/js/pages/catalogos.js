import { api } from '../core/api.js';
import { $, esc, enc, on, lista, pathname } from '../core/utils.js';
import { layoutPrivado } from '../components/layout.js';

import {
    encabezado,
    tabla,
    badge,
    campo,
    formularioModal,
    manejarError
} from '../components/ui.js';

const catalogos = {
    clientes: {
        title: 'Clientes',
        fields: [
            ['nombres', 'Nombres', true],
            ['apellidos', 'Apellidos', true],
            ['dni', 'DNI', true],
            ['email', 'Correo', true, 'email'],
            ['telefono', 'Teléfono', true],
            ['ruc', 'RUC', false]
        ]
    },

    vehiculos: {
        title: 'Vehículos',
        fields: [
            ['placa', 'Placa', true],
            ['marca', 'Marca', false],
            ['modelo', 'Modelo', false],
            ['segursat_id', 'ID SegurSat (opcional)', false]
        ]
    },

    conductores: {
        title: 'Conductores',
        fields: [
            ['nombres', 'Nombres', true],
            ['apellidos', 'Apellidos', true],
            ['dni', 'DNI', true],
            ['telefono', 'Teléfono', false],
            ['licencia', 'Licencia', true],
            ['categoria_licencia', 'Categoría', false],
            ['licencia_vence', 'Vencimiento', false, 'date'],
            ['vehiculo_id', 'Vehículo asignado', false]
        ]
    }
};

export default async function catalogosPage() {
    const tipo = pathname.slice(1);
    const config = catalogos[tipo];

    if (!config) throw new Error('Catálogo no encontrado.');

    let rows = lista(await api(`/${tipo}`));

    layoutPrivado(`
        ${encabezado(
            config.title,
            'Gestiona los registros de la operación logística.',
            `<button id="nuevo" class="btn btn-primary">
                + Nuevo registro
             </button>`
        )}

        <section class="card">
            <input id="filtro" placeholder="Buscar registro...">
            <div id="registros" class="mt-20"></div>
        </section>
    `);

    function pintar() {
        const search = $('filtro').value.toLowerCase();

        const columnas = config.fields.slice(0, 5);

        const filtrados = rows.filter(row =>
            config.fields.some(([key]) =>
                String(row[key] ?? '').toLowerCase().includes(search)
            )
        );

        $('registros').innerHTML = tabla(
            [...columnas.map(c => c[1]), 'Estado', 'Acciones'],

            filtrados.map(row => `
                <tr>
                    ${columnas.map(([key]) => `
                        <td>${esc(row[key] ?? '—')}</td>
                    `).join('')}

                    <td>${badge(row.activo ? 'ACTIVO' : 'INACTIVO')}</td>

                    <td>
                        <button data-edit="${esc(row.id)}"
                                class="btn btn-outline btn-small">
                            Editar
                        </button>
                    </td>
                </tr>
            `)
        );
    }

    async function recargar() {
        rows = lista(await api(`/${tipo}`));
        pintar();
    }

    async function editar(row = {}) {
        let vehiculos = null;

        if (tipo === 'conductores') {
            const data = lista(await api('/vehiculos'));

            vehiculos = [
                ['', 'Sin vehículo'],

                ...data.filter(v =>
                    v.activo || String(v.id) === String(row.vehiculo_id)
                ).map(v => [v.id, v.placa])
            ];
        }

        let fields = config.fields.map(
            ([key, label, required, type = 'text']) => campo(
                key,
                label,
                type === 'date'
                    ? String(row[key] || '').slice(0, 10)
                    : row[key] ?? '',
                type,
                required,
                key === 'vehiculo_id' ? vehiculos : null
            )
        ).join('');

        if (tipo === 'clientes') {
            fields += campo(
                'password',
                row.id ? 'Nueva contraseña (opcional)' : 'Contraseña',
                '',
                'password',
                !row.id
            );
        }

        fields += campo(
            'activo',
            'Estado',
            String(row.activo ?? true),
            'text',
            true,
            [['true', 'Activo'], ['false', 'Inactivo']]
        );

        formularioModal(
            row.id ? 'Editar registro' : 'Nuevo registro',
            fields,

            body => api(
                row.id ? `/${tipo}/${enc(row.id)}` : `/${tipo}`,
                row.id ? 'PUT' : 'POST',
                body
            ),

            recargar
        );
    }

    on('filtro', 'input', pintar);

    on('nuevo', 'click', () => editar().catch(manejarError));

    on('registros', 'click', event => {
        const btn = event.target.closest('[data-edit]');

        if (!btn) return;

        const row = rows.find(r =>
            String(r.id) === btn.dataset.edit
        );

        if (row) editar(row).catch(manejarError);
    });

    pintar();
}