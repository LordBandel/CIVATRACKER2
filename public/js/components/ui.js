import { $, esc, on, formData } from '../core/utils.js';
import { usuario } from '../core/auth.js';

let toastTimer;

export function toast(mensaje, error = false) {
    const element = $('toast');

    if (!element) return;

    clearTimeout(toastTimer);

    element.textContent = mensaje;
    element.className = error ? 'toast error' : 'toast';
    element.hidden = false;

    toastTimer = setTimeout(() => {
        element.hidden = true;
    }, 4500);
}

export function manejarError(error) {
    console.error(error);

    if (error.status === 401 && usuario) {
        location.replace('/login');
        return;
    }

    toast(error.message || 'Error inesperado.', true);
}

export function badge(estado) {
    const value = String(estado || 'REGISTRADA');

    return `
        <span class="badge ${esc(value)}">
            ${esc(value.replaceAll('_', ' '))}
        </span>
    `;
}

export function empty(texto = 'No hay registros disponibles.') {
    return `<div class="empty">${esc(texto)}</div>`;
}

export function encabezado(title, desc, acciones = '') {
    return `
        <div class="page-heading">
            <div>
                <h1>${esc(title)}</h1>
                <p class="muted">${esc(desc)}</p>
            </div>

            <div class="actions">${acciones}</div>
        </div>
    `;
}

export function avisoGPS() {
    return `
        <div class="notice">
            <strong>GPS simulado — demostración académica.</strong>
            Las coordenadas, velocidades y tiempos son ficticios.
            No existe conexión con SegurSat.
        </div>
    `;
}

export function tabla(columnas, filas) {
    return `
        <div class="table-wrap">
            <table>
                <thead>
                    <tr>
                        ${columnas.map(c => `<th>${esc(c)}</th>`).join('')}
                    </tr>
                </thead>

                <tbody>
                    ${filas.length
                        ? filas.join('')
                        : `<tr>
                            <td colspan="${columnas.length}">
                                ${empty()}
                            </td>
                           </tr>`
                    }
                </tbody>
            </table>
        </div>
    `;
}

export function abrirModal(title, content) {
    const modal = $('modal');

    modal.innerHTML = `
        <div class="dialog-header">
            <h2>${esc(title)}</h2>

            <button id="cerrar-modal"
                    type="button"
                    class="btn btn-outline btn-small">
                Cerrar
            </button>
        </div>

        ${content}
    `;

    if (!modal.open) modal.showModal();

    on('cerrar-modal', 'click', () => modal.close());
}

export function campo(
    name,
    label,
    value = '',
    type = 'text',
    required = false,
    options = null
) {
    const attrs = `
        id="field-${esc(name)}"
        name="${esc(name)}"
        ${required ? 'required' : ''}
    `;

    let control;

    if (Array.isArray(options)) {
        control = `
            <select ${attrs}>
                ${options.map(([id, text]) => `
                    <option value="${esc(id)}"
                        ${String(value ?? '') === String(id)
                            ? 'selected' : ''}>
                        ${esc(text)}
                    </option>
                `).join('')}
            </select>
        `;
    } else if (type === 'textarea') {
        control = `
            <textarea ${attrs}>${esc(value)}</textarea>
        `;
    } else {
        control = `
            <input ${attrs}
                   type="${esc(type)}"
                   value="${type === 'password' ? '' : esc(value)}"
                   ${type === 'number' ? 'step="any"' : ''}
                   ${type === 'password'
                       ? 'autocomplete="new-password"' : ''}>
        `;
    }

    return `
        <div class="field ${type === 'textarea' ? 'field-full' : ''}">
            <label for="field-${esc(name)}">
                ${esc(label)}${required ? ' *' : ''}
            </label>

            ${control}
        </div>
    `;
}

export function formularioModal(title, fields, guardar, recargar) {
    abrirModal(title, `
        <form id="edit-form">

            <div class="form-grid">${fields}</div>

            <p id="form-error" class="notice mt-20"
               role="alert" hidden></p>

            <button id="guardar-form"
                    type="submit"
                    class="btn btn-primary mt-20">
                Guardar cambios
            </button>

        </form>
    `);

    on('edit-form', 'submit', async event => {
        event.preventDefault();

        const button = $('guardar-form');
        const errorBox = $('form-error');
        const cerrar = $('cerrar-modal');
        const modal = $('modal');
        const body = formData(event.currentTarget);

        button.disabled = true;
        button.textContent = 'Guardando...';
        cerrar.disabled = true;
        errorBox.hidden = true;

        const impedirCierre = e => e.preventDefault();

        modal.addEventListener('cancel', impedirCierre);

        try {
            await guardar(body);
        } catch (error) {
            errorBox.textContent = error.message;
            errorBox.hidden = false;
            return;
        } finally {
            button.disabled = false;
            button.textContent = 'Guardar cambios';
            cerrar.disabled = false;

            modal.removeEventListener('cancel', impedirCierre);
        }

        modal.close();

        toast('Registro guardado correctamente.');

        if (recargar) {
            try {
                await recargar();
            } catch (error) {
                manejarError(error);
            }
        }
    });
}