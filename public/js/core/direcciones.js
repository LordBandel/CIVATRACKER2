
import { api } from './api.js';
import { enc } from './utils.js';

const departamentos = [
    'Amazonas',
    'Áncash',
    'Apurímac',
    'Arequipa',
    'Ayacucho',
    'Cajamarca',
    'Callao',
    'Cusco',
    'Huancavelica',
    'Huánuco',
    'Ica',
    'Junín',
    'La Libertad',
    'Lambayeque',
    'Lima',
    'Loreto',
    'Madre de Dios',
    'Moquegua',
    'Pasco',
    'Piura',
    'Puno',
    'San Martín',
    'Tacna',
    'Tumbes',
    'Ucayali'
];

function normalizar(texto) {
    return String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function buscarCampo(nombre) {
    return document.getElementById(`field-${nombre}`)
        || document.querySelector(`dialog input[name="${nombre}"]`);
}

export function activarDireccion(nombre) {
    const input = buscarCampo(nombre);

    if (!input) return;

    // Evitar inicializaciones duplicadas.
    if (input.dataset.geoActivo === 'true') return;

    input.dataset.geoActivo = 'true';

    input.maxLength = 80;
    input.autocomplete = 'off';
    input.placeholder = 'Escribe una ciudad o dirección pública';

    const panel = document.createElement('div');
    panel.className = 'geo-control';

    const label = document.createElement('label');

    label.textContent = 'Departamento (opcional)';
    label.htmlFor = `geo-departamento-${nombre}`;

    const select = document.createElement('select');

    select.id = `geo-departamento-${nombre}`;

    select.add(
        new Option('Todos los departamentos', '')
    );

    for (const dep of departamentos) {
        select.add(new Option(dep, dep));
    }

    // Recuperar departamento si ya existe en la direccion.
    const actual = normalizar(input.value);

    select.value = departamentos.find(dep =>
        actual.split(',').some(parte =>
            parte.trim() === normalizar(dep)
        )
    ) || '';

    panel.append(label, select);

    input.before(panel);

    const resultados = document.createElement('div');

    resultados.className = 'geo-results';
    resultados.hidden = true;

    resultados.setAttribute(
        'aria-label',
        'Direcciones sugeridas'
    );

    const mensaje = document.createElement('small');

    mensaje.className = 'geo-status';
    mensaje.setAttribute('role', 'status');

    mensaje.textContent =
        'Selecciona una sugerencia o escribe la dirección manualmente.';

    input.after(resultados, mensaje);

    let timer;
    let version = 0;

    function cerrar() {
        resultados.hidden = true;
        resultados.replaceChildren();
    }

    function mostrar(texto, estado = '') {
        mensaje.textContent = texto;
        mensaje.className = `geo-status ${estado}`;
    }

    function elegir(lugar) {
        clearTimeout(timer);
        version++;

        input.value = lugar.nombre;
        input.dataset.geoSeleccion = lugar.nombre;

        cerrar();

        mostrar(
            '✓ Dirección seleccionada correctamente.',
            'geo-success'
        );

        input.focus();
    }

    async function consultar(actualVersion) {
        if (!input.isConnected) return;

        const texto = input.value.trim();

        if (texto.length < 3) return;

        const departamento = select.value;

        const consulta =
            departamento &&
            !normalizar(texto).includes(
                normalizar(departamento)
            )
                ? `${texto}, ${departamento}`
                : texto;

        mostrar('Buscando ubicaciones...');

        try {
            const lugares = await api(
                `/geo/sugerencias?q=${enc(consulta)}`
            );

            if (
                actualVersion !== version ||
                !input.isConnected
            ) {
                return;
            }

            cerrar();

            if (!Array.isArray(lugares) || !lugares.length) {
                mostrar(
                    'No encontramos coincidencias. Puedes ingresar la dirección manualmente.'
                );
                return;
            }

            for (const lugar of lugares) {
                const boton = document.createElement('button');

                boton.type = 'button';
                boton.className = 'geo-option';

                const nombre = document.createElement('strong');

                nombre.textContent = lugar.nombre;

                const detalle = document.createElement('small');

                detalle.textContent = [
                    lugar.localidad,
                    lugar.departamento
                ].filter(Boolean).join(' · ');

                boton.append(nombre, detalle);

                boton.addEventListener(
                    'click',
                    () => elegir(lugar)
                );

                resultados.append(boton);
            }

            resultados.hidden = false;

            mostrar(
                'Selecciona la ubicación que corresponda.'
            );

        } catch (error) {
            if (actualVersion !== version) return;

            cerrar();

            mostrar(
                'Buscador no disponible. Puedes continuar manualmente.',
                'geo-warning'
            );
        }
    }

    function programar() {
        clearTimeout(timer);

        version++;

        delete input.dataset.geoSeleccion;

        cerrar();

        if (input.value.trim().length < 3) {
            mostrar('Escribe al menos 3 caracteres.');
            return;
        }

        const actualVersion = version;

        timer = setTimeout(
            () => consultar(actualVersion),
            700
        );
    }

    input.addEventListener('input', programar);

    select.addEventListener('change', () => {

        // Si cambia de departamento, debe escoger de nuevo.
        if (input.dataset.geoSeleccion) {
            input.value = '';
        }

        programar();
        input.focus();
    });

    input.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !resultados.hidden) {
            event.preventDefault();
            event.stopPropagation();

            cerrar();
        }

        if (
            event.key === 'ArrowDown' &&
            !resultados.hidden
        ) {
            event.preventDefault();

            resultados.querySelector('button')?.focus();
        }
    });
}

export function activarDirecciones() {
    activarDireccion('origen');
    activarDireccion('destino');
}

// ======================================
// PREPARAR DIRECCIONES PARA POSTGRESQL
// ======================================

export function normalizarDirecciones(body) {
    for (const campo of ['origen', 'destino']) {
        const input = buscarCampo(campo);

        const departamento = document.getElementById(
            `geo-departamento-${campo}`
        )?.value || '';

        let valor = String(body[campo] || '').trim();

        if (!valor) {
            throw new Error(
                `Debes ingresar el ${campo}.`
            );
        }

        // Si escogio una sugerencia, conservarla completa.
        const seleccionado =
            input?.dataset.geoSeleccion === valor;

        if (
            !seleccionado &&
            departamento &&
            !normalizar(valor).includes(
                normalizar(departamento)
            )
        ) {
            valor += `, ${departamento}`;
        }

        if (valor.length > 80) {
            throw new Error(
                `El campo ${campo} no debe superar los 80 caracteres.`
            );
        }

        body[campo] = valor;
    }

    if (
        normalizar(body.origen) ===
        normalizar(body.destino)
    ) {
        throw new Error(
            'El origen y el destino deben ser diferentes.'
        );
    }

    return body;
}
