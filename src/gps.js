
const db = require('./db');
const { calcularRuta } = require('./ors');

const rutas = new Map();
const simulaciones = new Map();
const errores = new Map();

let consultando = false;

const rad = n => n * Math.PI / 180;

const clave = e => JSON.stringify([
    e.origen,
    e.destino
]);

function numero(nombre, defecto, min, max) {
    const n = Number(process.env[nombre] || defecto);

    return Number.isFinite(n)
        ? Math.min(max, Math.max(min, n))
        : defecto;
}

function config() {
    return {
        intervalo: numero(
            'GPS_INTERVALO_MS', 5000, 3000, 60000
        ),

        velocidad: numero(
            'GPS_VELOCIDAD_KMH', 65, 1, 100
        ),

        factor: numero(
            'GPS_FACTOR_TIEMPO', 120, 1, 300
        )
    };
}

// ======================================
// GEOMETRIA DE LA RUTA
// ======================================

function distancia(a, b) {
    const h =
        Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
        Math.cos(rad(a.lat)) *
        Math.cos(rad(b.lat)) *
        Math.sin(rad(b.lng - a.lng) / 2) ** 2;

    return 12742000 * Math.asin(
        Math.sqrt(Math.min(1, Math.max(0, h)))
    );
}

function prepararRuta(data) {
    const puntos = [];

    for (const p of data.puntos || []) {
        if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) {
            continue;
        }

        const anterior = puntos.at(-1);

        if (!anterior || distancia(anterior, p) > 0.01) {
            puntos.push(p);
        }
    }

    if (puntos.length < 2) {
        throw new Error('Ruta sin coordenadas suficientes.');
    }

    const acumuladas = [0];

    for (let i = 1; i < puntos.length; i++) {
        acumuladas.push(
            acumuladas[i - 1] +
            distancia(puntos[i - 1], puntos[i])
        );
    }

    const total = acumuladas.at(-1);

    if (!(total > 0)) {
        throw new Error('Recorrido sin distancia válida.');
    }

    return {
        ...data,
        puntos,
        acumuladas,
        total
    };
}

function puntoEnRuta(ruta, avance) {
    const d = Math.max(0, Math.min(avance, ruta.total));

    if (d === 0) return ruta.puntos[0];

    if (d === ruta.total) {
        return ruta.puntos.at(-1);
    }

    let izq = 1;
    let der = ruta.acumuladas.length - 1;

    while (izq < der) {
        const medio = Math.floor((izq + der) / 2);

        if (ruta.acumuladas[medio] < d) {
            izq = medio + 1;
        } else {
            der = medio;
        }
    }

    const i = izq;

    const a = ruta.puntos[i - 1];
    const b = ruta.puntos[i];

    const t =
        (d - ruta.acumuladas[i - 1]) /
        (ruta.acumuladas[i] - ruta.acumuladas[i - 1]);

    return {
        lat: a.lat + (b.lat - a.lat) * t,
        lng: a.lng + (b.lng - a.lng) * t
    };
}

function tramoRuta(ruta, desde, hasta) {
    const puntos = [puntoEnRuta(ruta, desde)];

    for (let i = 1; i < ruta.puntos.length; i++) {
        const d = ruta.acumuladas[i];

        if (d > desde && d < hasta) {
            puntos.push(ruta.puntos[i]);
        }
    }

    puntos.push(puntoEnRuta(ruta, hasta));

    return puntos;
}

// ======================================
// RECUPERAR POSICION AL REINICIAR
// ======================================

function avanceInicial(envio, ruta) {
    if (envio.lat == null || envio.lng == null) {
        return 0;
    }

    const p = {
        lat: Number(envio.lat),
        lng: Number(envio.lng)
    };

    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) {
        return null;
    }

    let mejor = Infinity;
    let avance = 0;

    const escala = Math.cos(rad(p.lat));

    for (let i = 1; i < ruta.puntos.length; i++) {
        const a = ruta.puntos[i - 1];
        const b = ruta.puntos[i];

        const dx = (b.lng - a.lng) * escala;
        const dy = b.lat - a.lat;

        const px = (p.lng - a.lng) * escala;
        const py = p.lat - a.lat;

        const den = dx * dx + dy * dy;

        const t = den
            ? Math.max(
                0,
                Math.min(1, (px * dx + py * dy) / den)
            )
            : 0;

        const q = {
            lat: a.lat + (b.lat - a.lat) * t,
            lng: a.lng + (b.lng - a.lng) * t
        };

        const d = distancia(p, q);

        if (d < mejor) {
            mejor = d;

            avance =
                ruta.acumuladas[i - 1] +
                t * (
                    ruta.acumuladas[i] -
                    ruta.acumuladas[i - 1]
                );
        }
    }

    return mejor <= 5000 ? avance : null;
}

// ======================================
// OBTENER Y ALMACENAR RUTAS EN CACHE
// ======================================

function rutaDisponible(envio) {
    const s = simulaciones.get(envio.id);

    if (s?.key === clave(envio)) {
        return s.ruta;
    }

    return rutas.get(clave(envio));
}

function solicitarRuta(envio) {
    const key = clave(envio);

    if (
        rutaDisponible(envio) ||
        consultando ||
        Date.now() < (errores.get(key) || 0)
    ) {
        return;
    }

    consultando = true;

    calcularRuta(envio.origen, envio.destino)
        .then(prepararRuta)

        .then(ruta => {
            if (rutas.size >= 100) {
                rutas.delete(rutas.keys().next().value);
            }

            rutas.set(key, ruta);
            errores.delete(key);

            console.log(
                `[GPS] Ruta preparada: ${envio.codigo}`
            );
        })

        .catch(error => {
            if (errores.size >= 300) {
                errores.delete(errores.keys().next().value);
            }

            errores.set(key, Date.now() + 300000);

            console.error(
                `[GPS/ORS] ${envio.codigo}: ${error.message}`
            );
        })

        .finally(() => {
            consultando = false;
        });
}

function segundosRestantes(ruta, avance) {
    const c = config();

    return Math.ceil(
        Math.max(0, ruta.total - avance) /
        (c.velocidad * 1000 / 3600 * c.factor)
    );
}

// ======================================
// INFORMACION PARA EL MONITOREO
// ======================================

function obtenerRutaDemo(envio) {
    const ruta = rutaDisponible(envio);

    if (!ruta) {
        solicitarRuta(envio);

        return {
            puntos: [],
            recorrido: [],
            distancia: null,
            duracion: null,
            progreso: null,

            estado_ruta:
                Date.now() < (
                    errores.get(clave(envio)) || 0
                )
                    ? 'NO_DISPONIBLE'
                    : 'CALCULANDO'
        };
    }

    const s = simulaciones.get(envio.id);

    let avance = 0;

    if (envio.estado !== 'REGISTRADA') {
        avance = s?.key === clave(envio)
            ? s.avance
            : avanceInicial(envio, ruta);
    }

    const valido = avance !== null;

    const metros = valido ? avance : 0;

    return {
        origen: ruta.origen,
        destino: ruta.destino,

        puntos: ruta.puntos,

        recorrido: valido && metros > 0
            ? tramoRuta(ruta, 0, metros)
            : [],

        distancia: ruta.total,
        duracion: ruta.duracion,

        distancia_recorrida: valido
            ? metros
            : null,

        distancia_restante: valido
            ? Math.max(0, ruta.total - metros)
            : null,

        progreso: valido
            ? Math.min(100, metros / ruta.total * 100)
            : null,

        eta_demo_segundos: valido &&
            ['REGISTRADA', 'EN_RUTA'].includes(envio.estado)

            ? segundosRestantes(ruta, metros)
            : null,

        estado_ruta: valido
            ? 'DISPONIBLE'
            : 'POSICION_INCOMPATIBLE'
    };
}

function calcularETA(envio) {
    if (
        !envio ||
        envio.estado !== 'EN_RUTA' ||
        envio.fuente === 'SEGURSAT'
    ) {
        return null;
    }

    const s = simulaciones.get(envio.id);

    if (!s || s.key !== clave(envio)) {
        return null;
    }

    return segundosRestantes(
        s.ruta,
        s.avance
    );
}

// ======================================
// GUARDAR POSICION GPS
// ======================================

async function guardarPosicion(envio, punto, velocidad) {
    const { rows } = await db.query(`
        WITH objetivo AS (

            SELECT id, codigo, cliente_id
            FROM encomiendas

            WHERE id = $1
              AND estado = 'EN_RUTA'
              AND origen = $2
              AND destino = $3
              AND vehiculo_id IS NOT NULL

            FOR UPDATE

        ), insertado AS (

            INSERT INTO posiciones (
                encomienda_id,
                geom,
                velocidad,
                rumbo,
                fuente,
                fecha_gps
            )

            SELECT
                id,

                ST_SetSRID(
                    ST_MakePoint(
                        $4::double precision,
                        $5::double precision
                    ),
                    4326
                ),

                $6::numeric,
                NULL,
                'MANUAL',
                NOW()

            FROM objetivo o

            WHERE COALESCE(
                (
                    SELECT p.fuente
                    FROM posiciones p
                    WHERE p.encomienda_id = o.id
                    ORDER BY p.fecha_gps DESC, p.id DESC
                    LIMIT 1
                ),
                'MANUAL'
            ) <> 'SEGURSAT'

            RETURNING encomienda_id, fecha_gps
        )

        SELECT
            o.codigo,
            o.cliente_id,
            i.fecha_gps

        FROM objetivo o
        JOIN insertado i
            ON i.encomienda_id = o.id

    `, [
        envio.id,
        envio.origen,
        envio.destino,
        punto.lng,
        punto.lat,
        velocidad
    ]);

    return rows[0] || null;
}

// ======================================
// SIMULAR DESPLAZAMIENTO
// ======================================

async function mover(envio, ruta, io, c) {
    let s = simulaciones.get(envio.id);

    if (!s || s.key !== clave(envio)) {
        const avance = avanceInicial(envio, ruta);

        if (avance === null) return;

        s = {
            key: clave(envio),
            ruta,
            avance,
            primera: true,
            terminado: false,
            ultima: Date.now()
        };

        simulaciones.set(envio.id, s);
    }

    if (s.terminado) return;

    const ahora = Date.now();

    const transcurrido = Math.min(
        c.intervalo * 2,
        Math.max(0, ahora - s.ultima)
    );

    const paso =
        c.velocidad * 1000 / 3600 *
        transcurrido / 1000 *
        c.factor;

    const anterior = s.avance;

    const siguiente = s.primera
        ? anterior
        : Math.min(s.ruta.total, anterior + paso);

    const punto = puntoEnRuta(s.ruta, siguiente);

    const terminado = siguiente >= s.ruta.total;

    const velocidad = terminado ? 0 : c.velocidad;

    const fila = await guardarPosicion(
        envio,
        punto,
        velocidad
    );

    if (!fila) return;

    s.avance = siguiente;
    s.primera = false;
    s.terminado = terminado;
    s.ultima = ahora;

    io.to('admin')
        .to(`cliente:${fila.cliente_id}`)
        .emit('posicion:nueva', {
            codigo: envio.codigo,

            ...punto,

            velocidad,
            fuente: 'MANUAL',
            fecha_gps: fila.fecha_gps,

            simulado: true,

            progreso:
                siguiente / s.ruta.total * 100,

            eta_demo_segundos:
                segundosRestantes(s.ruta, siguiente),

            // Geometria exacta del tramo simulado.
            trayecto:
                tramoRuta(s.ruta, anterior, siguiente),

            animacion_ms:
                Math.max(500, c.intervalo - 500)
        });

    if (terminado) {
        console.log(
            `[GPS] ${envio.codigo}: fin del recorrido simulado.`
        );
    }
}

// ======================================
// EJECUTAR SIMULADOR
// ======================================

function iniciarGPS(io) {
    
    const gpsSimulado =
        String(process.env.GPS_SIMULADO || '')
            .trim()
            .toLowerCase() === 'true';

    const segursatActivo =
        String(process.env.SEGURSAT_ENABLED || '')
            .trim()
            .toLowerCase() === 'true';

    if (!gpsSimulado || segursatActivo) {

        console.log('[GPS] Simulador desactivado.');

        return () => {};
    }

    const c = config();

    let detenido = false;
    let timer;

    async function ciclo() {
        if (detenido) return;

        try {
            const { rows } = await db.query(`
                SELECT
                    e.id,
                    e.codigo,
                    e.origen,
                    e.destino,
                    e.estado,
                    e.cliente_id,
                    e.vehiculo_id,

                    v.lat,
                    v.lng,
                    v.fuente

                FROM encomiendas e

                JOIN v_ultima_posicion v
                    ON v.encomienda_id = e.id

                WHERE e.estado IN (
                    'REGISTRADA',
                    'EN_RUTA'
                )

                ORDER BY
                    CASE WHEN e.estado = 'EN_RUTA'
                        THEN 0 ELSE 1 END,
                    e.id
            `);

            const activos = new Set(
                rows.filter(e =>
                    e.estado === 'EN_RUTA' &&
                    e.vehiculo_id &&
                    e.fuente !== 'SEGURSAT'
                ).map(e => e.id)
            );

            for (const id of simulaciones.keys()) {
                if (!activos.has(id)) {
                    simulaciones.delete(id);
                }
            }

            for (const envio of rows) {
                if (detenido) break;

                if (envio.fuente === 'SEGURSAT') {
                    continue;
                }

                const ruta = rutaDisponible(envio);

                if (!ruta) {
                    solicitarRuta(envio);
                    continue;
                }

                // REGISTRADA: solamente preparar recorrido.
                if (
                    envio.estado !== 'EN_RUTA' ||
                    !envio.vehiculo_id
                ) {
                    continue;
                }

                try {
                    await mover(envio, ruta, io, c);

                } catch (error) {
                    console.error(
                        `[GPS] ${envio.codigo}:`,
                        error.message
                    );
                }
            }

        } catch (error) {
            console.error('[GPS]', error.message);

        } finally {
            if (!detenido) {
                timer = setTimeout(
                    ciclo,
                    c.intervalo
                );
            }
        }
    }

    console.log(
        `[GPS] Simulador activo: ${c.intervalo} ms, ${c.factor}x`
    );

    ciclo();

    return () => {
        detenido = true;
        clearTimeout(timer);
    };
}

module.exports = {
    iniciarGPS,
    calcularETA,
    obtenerRutaDemo
};
