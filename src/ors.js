
const BASE_URL = 'https://api.heigit.org';

const cache = new Map();
const cacheSugerencias = new Map();

function guardarCache(mapa, key, value) {
    if (mapa.size >= 300) {
        mapa.delete(mapa.keys().next().value);
    }

    mapa.set(key, value);
}

async function solicitar(endpoint, options = {}) {
    const key = String(
        process.env.ORS_API_KEY || ''
    ).trim();

    if (!key) {
        throw new Error('Configura ORS_API_KEY en .env');
    }

    const response = await fetch(
        BASE_URL + endpoint,
        {
            ...options,

            headers: {
                Authorization: key,
                Accept: 'application/geo+json, application/json, */*',
                ...options.headers
            },

            signal: AbortSignal.timeout(25000)
        }
    );

    if (!response.ok) {
        throw new Error(
            `Servicio geográfico: HTTP ${response.status}`
        );
    }

    return response.json();
}

function convertirLugar(feature) {
    const p = feature?.properties || {};
    const coords = feature?.geometry?.coordinates;

    if (
        !Array.isArray(coords) ||
        coords.length < 2 ||
        !coords.slice(0, 2).every(Number.isFinite)
    ) {
        return null;
    }

    const [lng, lat] = coords;

    if (
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
    ) {
        return null;
    }

    const nombre = String(
        p.label || p.name || ''
    ).trim();

    if (!nombre) return null;

    return {
        nombre,
        departamento: p.region || '',
        provincia: p.county || '',
        localidad: p.locality || '',
        calle: p.street || '',
        coordenadas: [lng, lat],
        lat,
        lng
    };
}

// ======================================
// BUSCAR SUGERENCIAS AUTOMATICAS
// ======================================

async function sugerirDirecciones(texto) {
    const valor = String(texto || '').trim();

    if (valor.length < 3 || valor.length > 160) {
        return [];
    }

    const key = valor.toLowerCase();

    if (cacheSugerencias.has(key)) {
        return cacheSugerencias.get(key);
    }

    const params = new URLSearchParams({
        text: valor,
        'boundary.country': 'PER',
        size: '6'
    });

    const data = await solicitar(
        `/pelias/v1/autocomplete?${params}`
    );

    const resultados = [];
    const usados = new Set();

    for (const feature of data.features || []) {
        const lugar = convertirLugar(feature);

        if (!lugar) continue;

        // El esquema original permite 80 caracteres.
        // No recortamos direcciones de forma silenciosa.
        if (lugar.nombre.length > 80) continue;

        const id = lugar.nombre.toLowerCase();

        if (usados.has(id)) continue;

        usados.add(id);

        guardarCache(cache, id, lugar);

        resultados.push(lugar);
    }

    guardarCache(
        cacheSugerencias,
        key,
        resultados
    );

    return resultados;
}

// ======================================
// GEOCODIFICAR DIRECCION MANUAL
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
        `/pelias/v1/search?${params}`
    );

    const lugar = convertirLugar(
        data.features?.[0]
    );

    if (!lugar) {
        throw new Error(
            'No se encontró una ubicación para la dirección.'
        );
    }

    guardarCache(cache, key, lugar);

    return lugar;
}

// ======================================
// CALCULAR RECORRIDO POR CARRETERA
// ======================================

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

    const feature = data.features?.[0];

    const coords = feature?.geometry?.coordinates;

    if (
        !Array.isArray(coords) ||
        coords.length < 2 ||
        !coords.every(p =>
            Array.isArray(p) &&
            Number.isFinite(p[0]) &&
            Number.isFinite(p[1])
        )
    ) {
        throw new Error(
            'No se encontró una ruta vial válida.'
        );
    }

    const resumen = feature.properties?.summary || {};

    return {
        origen: salida.nombre,
        destino: llegada.nombre,

        distancia: resumen.distance ?? null,
        duracion: resumen.duration ?? null,

        puntos: coords.map(([lng, lat]) => ({
            lat,
            lng
        }))
    };
}

module.exports = {
    sugerirDirecciones,
    geocodificar,
    calcularRuta
};
