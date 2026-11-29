const BASE_URL = 'https://api.heigit.org';

const cache = new Map();

// ======================================
// COMUNICACION CON LA API
// ======================================

async function solicitar(endpoint, options = {}) {
    const key = String(
        process.env.ORS_API_KEY || ''
    ).trim();

    if (
        !key ||
        key === 'PEGA_AQUI_TU_API_KEY' ||
        key === 'TU_CLAVE_DE_HEIGIT'
    ) {
        throw new Error(
            'Configura ORS_API_KEY en .env'
        );
    }

    const url = `${BASE_URL}${endpoint}`;

    const servicio = endpoint.startsWith('/pelias')
        ? 'Geocodificación'
        : 'Cálculo de ruta';

    console.log(`[ORS] ${servicio}...`);

    const response = await fetch(url, {
        ...options,

        headers: {
            Authorization: key,

            Accept: 'application/json, application/geo+json, */*',

            ...options.headers
        },

        signal: AbortSignal.timeout(30000)
    });

    const contenido = await response.text();

    if (!response.ok) {
        throw new Error(
            `[ORS - ${servicio}] HTTP ${response.status}: ${
                contenido.replaceAll(key, '[REDACTADO]').slice(0, 800)
            }`
        );
    }

    let data;

    try {
        data = JSON.parse(contenido);

    } catch {
        throw new Error(
            `[ORS - ${servicio}] Respuesta JSON inválida.`
        );
    }

    console.log(`[ORS] ${servicio}: OK`);

    return data;
}

// ======================================
// CONVERTIR DIRECCION A COORDENADAS
// ======================================

async function geocodificar(direccion) {
    const texto = String(direccion || '').trim();

    if (!texto) {
        throw new Error('Dirección vacía.');
    }

    const key = texto.toLowerCase();

    if (cache.has(key)) {
        return cache.get(key);
    }

    const params = new URLSearchParams({
        text: texto,
        'boundary.country': 'PER',
        size: '1'
    });

    const data = await solicitar(
        `/pelias/v1/search?${params.toString()}`
    );

    const feature = data.features?.[0];

    const coordenadas =
        feature?.geometry?.coordinates;

    if (
        !Array.isArray(coordenadas) ||
        coordenadas.length < 2 ||
        !coordenadas.slice(0, 2).every(Number.isFinite)
    ) {
        throw new Error(
            `No se encontró la dirección: ${texto}`
        );
    }

    const resultado = {
        coordenadas: coordenadas.slice(0, 2),

        nombre:
            feature.properties?.label || texto
    };

    if (cache.size >= 200) {
        cache.delete(
            cache.keys().next().value
        );
    }

    cache.set(key, resultado);

    console.log(
        `[ORS] Lugar encontrado: ${resultado.nombre}`
    );

    return resultado;
}

// ======================================
// CALCULAR RUTA POR CARRETERA
// ======================================

async function calcularRuta(origen, destino) {
    const salida = await geocodificar(origen);

    const llegada = await geocodificar(destino);

    const data = await solicitar(
        '/openrouteservice/v2/directions/driving-car/geojson',

        {
            method: 'POST',

            headers: {
                'Content-Type': 'application/json; charset=utf-8',

                Accept: 'application/geo+json, application/json, */*'
            },

            body: JSON.stringify({
                coordinates: [
                    salida.coordenadas,
                    llegada.coordenadas
                ],

                instructions: false
            })
        }
    );

    const ruta = data.features?.[0];

    const coordenadas =
        ruta?.geometry?.coordinates;

    if (
        !Array.isArray(coordenadas) ||
        coordenadas.length < 2
    ) {
        throw new Error(
            'No se encontró una ruta por carretera.'
        );
    }

    if (!coordenadas.every(p =>
        Array.isArray(p) &&
        Number.isFinite(p[0]) &&
        Number.isFinite(p[1])
    )) {
        throw new Error(
            'La ruta contiene coordenadas inválidas.'
        );
    }

    const resumen =
        ruta.properties?.summary || {};

    const resultado = {
        origen: salida.nombre,
        destino: llegada.nombre,

        distancia: resumen.distance,
        duracion: resumen.duration,

        puntos: coordenadas.map(([lng, lat]) => ({
            lat,
            lng
        }))
    };

    console.log('[ORS] Ruta calculada correctamente.');

    return resultado;
}

// ======================================
// EXPORTACIONES
// ======================================

module.exports = {
    geocodificar,
    calcularRuta
};