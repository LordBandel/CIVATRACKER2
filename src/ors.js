
const BASE_URL = 'https://api.heigit.org';

const cache = new Map();

async function solicitar(endpoint, options = {}) {

    const key = process.env.ORS_API_KEY;

    if (!key || key === 'PEGA_AQUI_TU_API_KEY') {
        throw new Error('Configura ORS_API_KEY en .env');
    }

    const response = await fetch(
        `${BASE_URL}${endpoint}`,
        {
            ...options,

            headers: {
                Authorization: key,
                Accept: 'application/json',
                ...options.headers
            },

            signal: AbortSignal.timeout(20000)
        }
    );

    if (!response.ok) {
        throw new Error(
            `HeiGIT respondió con HTTP ${response.status}`
        );
    }

    return response.json();
}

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

    const coordenadas = feature?.geometry?.coordinates;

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
        nombre: feature.properties?.label || texto
    };

    if (cache.size >= 200) {
        cache.delete(cache.keys().next().value);
    }

    cache.set(key, resultado);

    return resultado;
}

async function calcularRuta(origen, destino) {

    const salida = await geocodificar(origen);

    const llegada = await geocodificar(destino);

    const data = await solicitar(
        '/openrouteservice/v2/directions/driving-car/geojson',
        {
            method: 'POST',

            headers: {
                'Content-Type': 'application/json'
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

    const coordenadas = ruta?.geometry?.coordinates;

    if (
        !Array.isArray(coordenadas) ||
        coordenadas.length < 2
    ) {
        throw new Error('No se encontró una ruta por carretera.');
    }

    if (!coordenadas.every(p =>
        Array.isArray(p) &&
        Number.isFinite(p[0]) &&
        Number.isFinite(p[1])
    )) {
        throw new Error('La ruta contiene coordenadas inválidas.');
    }

    const resumen = ruta.properties?.summary || {};

    return {
        origen: salida.nombre,
        destino: llegada.nombre,

        distancia: resumen.distance,
        duracion: resumen.duration,

        puntos: coordenadas.map(([lng, lat]) => ({
            lat,
            lng
        }))
    };
}

module.exports = {
    geocodificar,
    calcularRuta
};
