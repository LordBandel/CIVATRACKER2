
const db = require('./db');

// Recorridos ficticios.
// No representan rutas verificadas por carretera.
const recorridos = [
    {
        codigo: 'CIVA-0001',
        velocidad: 65,
        puntos: [
            [-6.7714, -79.8400],
            [-7.2270, -79.4270],
            [-8.1116, -79.0288],
            [-9.0745, -78.5936],
            [-10.7530, -77.7610],
            [-12.0464, -77.0428]
        ]
    },
    {
        codigo: 'CIVA-0002',
        velocidad: 55,
        puntos: [
            [-6.7714, -79.8400],
            [-7.0000, -79.5700],
            [-7.2270, -79.4270],
            [-7.6500, -79.2000],
            [-8.1116, -79.0288]
        ]
    }
];

const PASOS = 120;

// ======================================
// INTERPOLAR COORDENADAS
// ======================================

function interpolar(puntos, progreso) {

    const posicion = progreso * (puntos.length - 1);

    const indice = Math.min(
        Math.floor(posicion),
        puntos.length - 2
    );

    const avance = posicion - indice;

    const inicio = puntos[indice];
    const fin = puntos[indice + 1];

    return {
        lat: Number(
            (inicio[0] + (fin[0] - inicio[0]) * avance)
                .toFixed(6)
        ),

        lng: Number(
            (inicio[1] + (fin[1] - inicio[1]) * avance)
                .toFixed(6)
        )
    };
}

// ======================================
// CALCULAR DISTANCIA GEOGRAFICA
// ======================================

function distanciaKm(lat1, lng1, lat2, lng2) {

    const rad = n => n * Math.PI / 180;

    const a =
        Math.sin(rad(lat2 - lat1) / 2) ** 2 +
        Math.cos(rad(lat1)) *
        Math.cos(rad(lat2)) *
        Math.sin(rad(lng2 - lng1) / 2) ** 2;

    return 6371 * 2 *
        Math.asin(Math.sqrt(Math.min(1, a)));
}

// ======================================
// ESTIMACION DE LLEGADA
// ======================================

function calcularETA(envio) {

    if (
        !envio ||
        envio.estado !== 'EN_RUTA' ||
        envio.lat == null ||
        envio.lng == null ||
        Number(envio.velocidad) <= 0
    ) {
        return null;
    }

    const destinos = {
        lima: [-12.0464, -77.0428],
        trujillo: [-8.1116, -79.0288],
        chiclayo: [-6.7714, -79.8400],
        piura: [-5.1945, -80.6328]
    };

    const destino = destinos[
        String(envio.destino).trim().toLowerCase()
    ];

    if (!destino) return null;

    const km = distanciaKm(
        Number(envio.lat),
        Number(envio.lng),
        destino[0],
        destino[1]
    );

    // Estimacion en linea recta.
    // No incluye trafico ni rutas reales.
    const minutos = Math.ceil(
        km / Number(envio.velocidad) * 60
    );

    return {
        distancia_km: Number(km.toFixed(1)),
        minutos,

        llegada_estimada: new Date(
            new Date(envio.fecha_gps).getTime() +
            minutos * 60000
        ).toISOString(),

        referencial: true
    };
}

// ======================================
// GUARDAR POSICION EN POSTGRESQL
// ======================================

async function registrarPosicion(io, recorrido, progreso) {

    const coordenadas = interpolar(
        recorrido.puntos,
        progreso
    );

    const velocidad =
        progreso >= 1 ? 0 : recorrido.velocidad;

    // Solo se utilizan encomiendas de demostracion
    // que estan en ruta y tienen un vehiculo.
    const { rows } = await db.query(
        `
        WITH objetivo AS (
            SELECT id, codigo, cliente_id
            FROM encomiendas
            WHERE codigo = $1
              AND estado = 'EN_RUTA'
              AND vehiculo_id IS NOT NULL
            FOR UPDATE
        ),
        insertado AS (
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
                    ST_MakePoint($2, $3),
                    4326
                ),
                $4,
                135,
                'MANUAL',
                now()
            FROM objetivo
            RETURNING encomienda_id, fecha_gps
        )
        SELECT
            o.codigo,
            o.cliente_id,
            i.fecha_gps
        FROM objetivo o
        JOIN insertado i
          ON i.encomienda_id = o.id
        `,
        [
            recorrido.codigo,
            coordenadas.lng,
            coordenadas.lat,
            velocidad
        ]
    );

    for (const row of rows) {

        const evento = {
            codigo: row.codigo,
            ...coordenadas,
            velocidad,
            rumbo: 135,
            fuente: 'MANUAL',
            fecha_gps: row.fecha_gps,
            simulado: true
        };

        // No se transmite al publico general.
        io.to('admin')
            .to(`cliente:${row.cliente_id}`)
            .emit('posicion:nueva', evento);

        console.log(
            `[GPS SIMULADO] ${row.codigo} ` +
            `${coordenadas.lat}, ${coordenadas.lng}`
        );
    }
}

// ======================================
// INICIAR SIMULACION AUTOMATICA
// ======================================

function iniciarGPS(io) {

    if (
        process.env.GPS_SIMULADO !== 'true' ||
        process.env.NODE_ENV !== 'development'
    ) {
        console.log('[GPS] Simulador desactivado.');
        return () => {};
    }

    const intervalo = Math.max(
        1000,
        Number(process.env.GPS_INTERVALO_MS) || 5000
    );

    let paso = 0;
    let detenido = false;
    let timer;

    async function ciclo() {

        try {

            const progreso = Math.min(
                paso / PASOS,
                1
            );

            for (const recorrido of recorridos) {

                if (detenido) break;

                await registrarPosicion(
                    io,
                    recorrido,
                    progreso
                );
            }

            paso++;

        } catch (error) {

            console.error(
                '[GPS SIMULADO]',
                error.message
            );

        } finally {

            // Al llegar al punto final, se detiene.
            // No se confirma automaticamente la entrega.
            if (!detenido && paso <= PASOS) {
                timer = setTimeout(ciclo, intervalo);
            }
        }
    }

    console.log('[GPS] Simulacion automatica habilitada.');
    console.log(`[GPS] Intervalo: ${intervalo} ms.`);
    console.log('[GPS] Sin conexion a SegurSat.');

    ciclo();

    return () => {
        detenido = true;
        clearTimeout(timer);
    };
}

module.exports = {
    iniciarGPS,
    calcularETA
};
