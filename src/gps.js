
const db = require('./db');
const { calcularRuta } = require('./ors');

const rutas = new Map();
const simulaciones = new Map();
const reintentos = new Map();
const avisos = new Set();

// ======================================
// CONFIGURACION
// ======================================

function numero(nombre, defecto, min, max) {
    const valor = Number(process.env[nombre] || defecto);

    return Number.isFinite(valor)
        ? Math.min(max, Math.max(min, valor))
        : defecto;
}

function config() {
    return {
        intervalo: numero(
            'GPS_INTERVALO_MS', 5000, 3000, 300000
        ),

        velocidad: numero(
            'GPS_VELOCIDAD_KMH', 60, 1, 100
        ),

        factor: numero(
            'GPS_FACTOR_TIEMPO', 120, 1, 300
        )
    };
}

const clave = e => JSON.stringify([
    e.origen,
    e.destino
]);

const rad = n => n * Math.PI / 180;

// ======================================
// DISTANCIA GEOGRAFICA
// ======================================

function distancia(a, b) {
    const h =
        Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
        Math.cos(rad(a.lat)) *
        Math.cos(rad(b.lat)) *
        Math.sin(rad(b.lng - a.lng) / 2) ** 2;

    return 12742000 * Math.asin(
        Math.sqrt(
            Math.min(1, Math.max(0, h))
        )
    );
}

// ======================================
// PREPARAR RUTA DE OPENROUTESERVICE
// ======================================

function prepararRuta(data) {
    const puntos = data.puntos;

    if (
        !Array.isArray(puntos) ||
        puntos.length < 2 ||
        !puntos.every(p =>
            Number.isFinite(p.lat) &&
            Number.isFinite(p.lng)
        )
    ) {
        throw new Error(
            'Ruta sin coordenadas válidas.'
        );
    }

    const acumuladas = [0];

    for (let i = 1; i < puntos.length; i++) {
        acumuladas.push(
            acumuladas[i - 1] +
            distancia(
                puntos[i - 1],
                puntos[i]
            )
        );
    }

    const total =
        acumuladas[acumuladas.length - 1];

    if (!(total > 0)) {
        throw new Error(
            'Ruta sin distancia válida.'
        );
    }

    return {
        ...data,
        puntos,
        acumuladas,
        total
    };
}

// ======================================
// INTERPOLAR POSICION SOBRE LA RUTA
// ======================================

function puntoEnRuta(ruta, avance) {
    const d = Math.max(
        0,
        Math.min(avance, ruta.total)
    );

    if (d === 0) {
        return ruta.puntos[0];
    }

    if (d === ruta.total) {
        return ruta.puntos.at(-1);
    }

    let i = 1;

    while (
        i < ruta.acumuladas.length - 1 &&
        ruta.acumuladas[i] < d
    ) {
        i++;
    }

    const a = ruta.puntos[i - 1];
    const b = ruta.puntos[i];

    const tramo =
        ruta.acumuladas[i] -
        ruta.acumuladas[i - 1];

    const t = tramo > 0
        ? (d - ruta.acumuladas[i - 1]) / tramo
        : 0;

    return {
        lat: a.lat + (b.lat - a.lat) * t,
        lng: a.lng + (b.lng - a.lng) * t
    };
}

// ======================================
// RECUPERAR POSICION ANTERIOR
// ======================================

function avanceInicial(envio, ruta) {
    if (envio.lat == null || envio.lng == null) {
        return 0;
    }

    const p = {
        lat: Number(envio.lat),
        lng: Number(envio.lng)
    };

    if (
        !Number.isFinite(p.lat) ||
        !Number.isFinite(p.lng)
    ) {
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
                Math.min(
                    1,
                    (px * dx + py * dy) / den
                )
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

    return mejor <= 5000
        ? avance
        : null;
}

// ======================================
// OBTENER RUTA PLANIFICADA
// ======================================

function obtenerRutaDemo(envio) {
    const s = simulaciones.get(envio.codigo);

    const ruta = s?.key === clave(envio)
        ? s.ruta
        : rutas.get(clave(envio));

    // Una ruta pendiente no es un error.
    if (!ruta) {
        return {
            puntos: [],
            distancia: null,
            duracion: null
        };
    }

    return {
        origen: ruta.origen,
        destino: ruta.destino,
        puntos: ruta.puntos,

        distancia:
            ruta.distancia ?? ruta.total,

        duracion:
            ruta.duracion ?? null
    };
}

// ======================================
// CALCULAR ETA EN SEGUNDOS
// ======================================

function calcularETA(envio) {
    if (
        !envio ||
        envio.estado !== 'EN_RUTA' ||
        envio.fuente === 'SEGURSAT'
    ) {
        return null;
    }

    const s = simulaciones.get(envio.codigo);

    if (
        !s ||
        s.key !== clave(envio) ||
        s.id !== envio.id
    ) {
        return null;
    }

    const c = config();

    const pendientes = Math.max(
        0,
        s.ruta.total - s.avance
    );

    const velocidad =
        c.velocidad * 1000 / 3600;

    return Math.ceil(
        pendientes /
        (velocidad * c.factor)
    );
}

// ======================================
// GUARDAR POSICION EN POSTGRESQL
// ======================================

async function guardarPosicion(
    envio,
    punto,
    velocidad
) {
    const { rows } = await db.query(`
        WITH objetivo AS (

            SELECT
                id,
                codigo,
                cliente_id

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

            FROM objetivo

            RETURNING
                encomienda_id,
                fecha_gps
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
// MOVER VEHICULO SIMULADO
// ======================================

async function mover(envio, ruta, io, c) {
    let s = simulaciones.get(envio.codigo);

    const key = clave(envio);

    if (
        !s ||
        s.id !== envio.id ||
        s.key !== key
    ) {
        const avance = avanceInicial(
            envio,
            ruta
        );

        if (avance === null) {
            if (!avisos.has(envio.codigo)) {
                console.warn(
                    `[GPS] ${envio.codigo}: ` +
                    'posición anterior alejada de la ruta. ' +
                    'Usa un envío nuevo para probar.'
                );

                avisos.add(envio.codigo);
            }

            return;
        }

        s = {
            id: envio.id,
            key,
            ruta,
            avance,
            primera: true,
            terminado: false
        };

        simulaciones.set(
            envio.codigo,
            s
        );
    }

    if (s.terminado) {
        return;
    }

    const paso =
        c.velocidad * 1000 / 3600 *
        c.intervalo / 1000 *
        c.factor;

    const avance = s.primera

        ? s.avance

        : Math.min(
            s.ruta.total,
            s.avance + paso
        );

    const punto = puntoEnRuta(
        s.ruta,
        avance
    );

    const terminado =
        avance >= s.ruta.total;

    const velocidad = terminado
        ? 0
        : c.velocidad;

    const fila = await guardarPosicion(
        envio,
        punto,
        velocidad
    );

    if (!fila) {
        return;
    }

    s.avance = avance;
    s.primera = false;
    s.terminado = terminado;

    // Notificar solamente al administrador
    // y al propietario de la encomienda.

    io.to('admin')
        .to(`cliente:${fila.cliente_id}`)
        .emit('posicion:nueva', {
            codigo: fila.codigo,

            ...punto,

            velocidad,
            rumbo: null,
            fuente: 'MANUAL',
            fecha_gps: fila.fecha_gps,
            simulado: true
        });
}

// ======================================
// INICIAR SIMULADOR GPS DINAMICO
// ======================================

function iniciarGPS(io) {
    if (
        process.env.GPS_SIMULADO !== 'true' ||
        process.env.NODE_ENV !== 'development'
    ) {
        console.log(
            '[GPS] Simulación desactivada.'
        );

        return () => {};
    }

    const c = config();

    let detenido = false;
    let timer;
    let consultando = false;

    async function ciclo() {
        try {
            const { rows } = await db.query(`
                SELECT
                    e.id,
                    e.codigo,
                    e.origen,
                    e.destino,
                    e.estado,
                    e.cliente_id,

                    v.lat,
                    v.lng,
                    v.fuente

                FROM encomiendas e

                JOIN v_ultima_posicion v
                    ON v.encomienda_id = e.id

                WHERE e.estado = 'EN_RUTA'
                  AND e.vehiculo_id IS NOT NULL

                ORDER BY e.id
            `);

            const activos = new Set(
                rows.map(e => e.codigo)
            );

            for (const code of simulaciones.keys()) {
                if (!activos.has(code)) {
                    simulaciones.delete(code);
                }
            }

            for (const envio of rows) {
                if (detenido) {
                    break;
                }

                // No mezclar GPS real con simulado.
                if (envio.fuente === 'SEGURSAT') {
                    continue;
                }

                const key = clave(envio);

                const s = simulaciones.get(
                    envio.codigo
                );

                const ruta = s?.key === key
                    ? s.ruta
                    : rutas.get(key);

                // Calcular rutas nuevas sin bloquear
                // las encomiendas que ya tienen recorrido.

                if (!ruta) {
                    if (
                        !consultando &&
                        Date.now() >= (
                            reintentos.get(key) || 0
                        )
                    ) {
                        consultando = true;

                        calcularRuta(
                            envio.origen,
                            envio.destino
                        )

                            .then(prepararRuta)

                            .then(r => {
                                if (detenido) return;

                                if (rutas.size >= 100) {
                                    rutas.delete(
                                        rutas.keys()
                                            .next().value
                                    );
                                }

                                rutas.set(key, r);

                                reintentos.delete(key);

                                console.log(
                                    `[GPS] Ruta calculada: ${envio.codigo}`
                                );
                            })

                            .catch(error => {
                                // Esperar cinco minutos antes
                                // de repetir una consulta fallida.

                                reintentos.set(
                                    key,
                                    Date.now() + 300000
                                );

                                console.error(
                                    `[GPS/ORS] ${envio.codigo}: ${error.message}`
                                );
                            })

                            .finally(() => {
                                consultando = false;
                            });
                    }

                    continue;
                }

                try {
                    await mover(
                        envio,
                        ruta,
                        io,
                        c
                    );

                } catch (error) {
                    console.error(
                        `[GPS] ${envio.codigo}: ${error.message}`
                    );
                }
            }

        } catch (error) {
            console.error(
                '[GPS]',
                error.message
            );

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
        `[GPS] Simulador dinámico activo ` +
        `(${c.intervalo} ms, ${c.factor}x).`
    );

    ciclo();

    return () => {
        detenido = true;
        clearTimeout(timer);
    };
}

// ======================================
// EXPORTACIONES
// ======================================

module.exports = {
    iniciarGPS,
    calcularETA,
    obtenerRutaDemo
};
