
const express = require('express');
const bcrypt = require('bcryptjs');
const { randomInt } = require('node:crypto');

const db = require('./db');
const { sugerirDirecciones } = require('./ors');
const { calcularETA, obtenerRutaDemo } = require('./gps');
const { generarQR, interpretarQR } = require('./qr');
const { generarBoleta } = require('./boleta');
const registroRouter = require('./registro');

// ======================================
// UTILIDADES Y VALIDACIONES
// ======================================

const wrap = fn => (req, res, next) =>
    Promise.resolve()
        .then(() => fn(req, res, next))
        .catch(next);

function fail(status, message) {
    throw Object.assign(new Error(message), { status });
}

function texto(value, max, required = true) {
    if (value == null && !required) return null;

    if (typeof value !== 'string') {
        fail(400, 'Campo de texto inválido.');
    }

    const t = value.trim();

    if (!t && !required) return null;

    if (!t || t.length > max) {
        fail(400, 'Campo obligatorio o longitud inválida.');
    }

    return t;
}

function entero(value, required = true) {
    if (!required && (value == null || value === '')) {
        return null;
    }

    const n = Number(value);

    if (!Number.isSafeInteger(n) || n <= 0) {
        fail(400, 'Identificador inválido.');
    }

    return n;
}

function codigo(value) {
    const c = texto(value, 20).toUpperCase();

    if (!/^[A-Z0-9-]+$/.test(c)) {
        fail(400, 'Código de encomienda inválido.');
    }

    return c;
}

// ======================================
// GENERAR CODIGO AUTOMATICO
// ======================================

function generarCodigoEncomienda() {
    const caracteres =
        'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    let resultado;

    do {
        resultado = '';

        for (let i = 0; i < 6; i++) {
            resultado += caracteres[
                randomInt(caracteres.length)
            ];
        }

    } while (
        !/[A-Z]/.test(resultado) ||
        !/[0-9]/.test(resultado)
    );

    return resultado;
}

function dni(value) {
    const d = texto(value, 8);

    if (!/^\d{8}$/.test(d)) {
        fail(400, 'El DNI debe contener 8 dígitos.');
    }

    return d;
}

function correo(value) {
    const e = texto(value, 120).toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
        fail(400, 'Correo electrónico inválido.');
    }

    return e;
}

function password(value) {
    if (
        typeof value !== 'string' ||
        value.length < 8 ||
        Buffer.byteLength(value, 'utf8') > 72
    ) {
        fail(400, 'Contraseña inválida: mínimo 8 caracteres.');
    }

    return value;
}

function booleano(value, defecto = true) {
    if (value === undefined) return defecto;

    if (value === true || value === 'true') return true;

    if (value === false || value === 'false') return false;

    fail(400, 'Estado activo inválido.');
}

// ======================================
// CONSULTAR USUARIO ACTUAL
// ======================================

async function usuarioActual(id) {
    const { rows } = await db.query(`
        SELECT
            u.id,
            u.nombres AS nombre,
            r.nombre AS rol
        FROM usuarios u
        JOIN roles r ON r.id = u.rol_id
        WHERE u.id = $1
          AND u.activo = true
    `, [id]);

    return rows[0] || null;
}

// ======================================
// CONSTRUIR API REST
// ======================================

module.exports = function buildRouter(io) {
    const router = express.Router();
    const intentos = new Map();

    router.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });

    // ==================================
    // SEGURIDAD DE PETICIONES
    // ==================================

    router.use((req, res, next) => {
        if (
            ['POST', 'PUT', 'PATCH', 'DELETE']
                .includes(req.method)
        ) {
            if (!req.is('application/json')) {
                return res.status(415).json({
                    error: 'Utilice application/json.'
                });
            }

            const origin = req.get('Origin');

            if (
                origin &&
                origin !== `${req.protocol}://${req.get('host')}`
            ) {
                return res.status(403).json({
                    error: 'Origen no autorizado.'
                });
            }
        }

        next();
    });

    // ==================================
    // REGISTRO PUBLICO
    // ==================================

    router.use('/registro', registroRouter);

    // ==================================
    // CONSULTAR SESION
    // ==================================

    router.get('/me', wrap(async (req, res) => {
        const sesion = req.session?.user;

        if (!sesion?.id) {
            return res.json({ user: null });
        }

        const user = await usuarioActual(sesion.id);

        if (
            !user ||
            user.rol !== sesion.rol ||
            !['ADMIN', 'CLIENTE'].includes(user.rol)
        ) {
            const sid = req.sessionID;

            await new Promise((resolve, reject) => {
                req.session.destroy(err =>
                    err ? reject(err) : resolve()
                );
            });

            io.in(`sesion:${sid}`).disconnectSockets(true);

            res.clearCookie('civa2.sid', {
                path: '/'
            });

            return res.json({ user: null });
        }

        return res.json({ user });
    }));

    // ==================================
    // LOGIN
    // ==================================

    router.post('/login', wrap(async (req, res) => {
        const ip = req.ip;
        const ahora = Date.now();

        for (const [key, value] of intentos) {
            if (value.hasta <= ahora) {
                intentos.delete(key);
            }
        }

        const registro = intentos.get(ip) || {
            cantidad: 0,
            hasta: ahora + 15 * 60000
        };

        if (registro.cantidad >= 8) {
            fail(429, 'Demasiados intentos. Espere 15 minutos.');
        }

        const email = correo(req.body?.email);
        const clave = req.body?.password;

        if (
            typeof clave !== 'string' ||
            !clave ||
            Buffer.byteLength(clave, 'utf8') > 72
        ) {
            fail(400, 'Credenciales inválidas.');
        }

        const { rows } = await db.query(`
            SELECT
                u.id,
                u.nombres AS nombre,
                u.password_hash,
                r.nombre AS rol
            FROM usuarios u
            JOIN roles r ON r.id = u.rol_id
            WHERE lower(u.email) = $1
              AND u.activo = true
        `, [email]);

        const u = rows[0];

        if (
            !u ||
            !['ADMIN', 'CLIENTE'].includes(u.rol) ||
            !await bcrypt.compare(clave, u.password_hash)
        ) {
            registro.cantidad++;
            intentos.set(ip, registro);

            fail(401, 'Correo o contraseña incorrectos.');
        }

        intentos.delete(ip);

        const sesionAnterior = req.sessionID;

        await new Promise((resolve, reject) => {
            req.session.regenerate(err =>
                err ? reject(err) : resolve()
            );
        });

        io.in(`sesion:${sesionAnterior}`)
            .disconnectSockets(true);

        req.session.user = {
            id: u.id,
            nombre: u.nombre,
            rol: u.rol
        };

        await new Promise((resolve, reject) => {
            req.session.save(err =>
                err ? reject(err) : resolve()
            );
        });

        return res.json({
            user: req.session.user,
            redirect: u.rol === 'ADMIN'
                ? '/dashboard'
                : '/en-vivo'
        });
    }));

    // ==================================
    // LOGOUT
    // ==================================

    router.post('/logout', wrap(async (req, res) => {
        const sid = req.sessionID;

        await new Promise((resolve, reject) => {
            req.session.destroy(err =>
                err ? reject(err) : resolve()
            );
        });

        io.in(`sesion:${sid}`).disconnectSockets(true);

        res.clearCookie('civa2.sid', {
            path: '/'
        });

        res.json({
            mensaje: 'Sesión cerrada.'
        });
    }));

    // ==================================
    // PROTEGER API
    // ==================================

    router.use(wrap(async (req, res, next) => {
        const sesion = req.session?.user;

        if (!sesion?.id) {
            fail(401, 'Inicie sesión.');
        }

        const user = await usuarioActual(sesion.id);

        if (
            !user ||
            user.rol !== sesion.rol ||
            !['ADMIN', 'CLIENTE'].includes(user.rol)
        ) {
            fail(401, 'Sesión no autorizada.');
        }

        req.user = user;
        next();
    }));

    function admin(req, res, next) {
        if (req.user?.rol !== 'ADMIN') {
            return res.status(403).json({
                error: 'Acceso exclusivo del administrador.'
            });
        }

        next();
    }

    // ==================================
    // AUTOCOMPLETADO DE DIRECCIONES
    // ==================================

    let consultasGeo = [];

    router.get(
        '/geo/sugerencias',
        admin,
        wrap(async (req, res) => {
            const q = String(req.query.q || '').trim();

            if (q.length < 3 || q.length > 160) {
                return res.json([]);
            }

            const ahora = Date.now();

            consultasGeo = consultasGeo.filter(
                fecha => ahora - fecha < 60000
            );

            if (consultasGeo.length >= 30) {
                return res.status(429).json({
                    error: 'Límite temporal de búsqueda alcanzado.'
                });
            }

            consultasGeo.push(ahora);

            try {
                const resultados = await sugerirDirecciones(q);

                return res.json(resultados);

            } catch (error) {
                console.error('[GEO]', error.message);

                return res.status(503).json({
                    error: 'Buscador temporalmente no disponible. Puedes escribir la dirección manualmente.'
                });
            }
        })
    );

    const filtro = req =>
        req.user.rol === 'ADMIN'
            ? null
            : req.user.id;

    // ==================================
    // CONSULTAS DE ENCOMIENDAS
    // ==================================

    const consultaEnvios = `
        SELECT
            e.id,
            v.codigo,
            v.descripcion,
            v.origen,
            v.destino,
            v.estado,
            v.peso_kg,
            v.conductor,
            v.placa,
            v.lat,
            v.lng,
            v.velocidad,
            v.rumbo,
            v.fuente,
            v.fecha_gps,
            e.cliente_id,
            e.conductor_id,
            e.vehiculo_id,
            e.fecha_admision,
            e.fecha_entrega,
            e.destinatario_nombre,
            e.destinatario_telefono,

            CONCAT_WS(
                ' ',
                remitente.nombres,
                remitente.apellidos
            ) AS cliente_nombre

        FROM v_ultima_posicion v

        JOIN encomiendas e
            ON e.id = v.encomienda_id

        JOIN clientes cl
            ON cl.usuario_id = e.cliente_id

        JOIN usuarios remitente
            ON remitente.id = cl.usuario_id
    `;

    // ==================================
    // RESPUESTA SEGUN EL ROL
    // ==================================

    function enriquecer(envio, req) {

        // El administrador conserva toda la informacion GPS.

        if (req.user.rol === 'ADMIN') {
            const segundos = calcularETA(envio);

            return {
                ...envio,
                eta: segundos,
                eta_demo_segundos: segundos,
                gps_simulado: envio.fuente === 'MANUAL'
            };
        }

        // El cliente solo recibe informacion logistica.
        // No se incluyen coordenadas, conductor, placa,
        // velocidad, rumbo, ruta ni ultima posicion.

        return {
            codigo: envio.codigo,
            descripcion: envio.descripcion,
            origen: envio.origen,
            destino: envio.destino,
            peso_kg: envio.peso_kg,
            estado: envio.estado,
            cliente_nombre: envio.cliente_nombre,
            destinatario_nombre: envio.destinatario_nombre,
            fecha_admision: envio.fecha_admision,
            fecha_entrega: envio.fecha_entrega
        };
    }

    async function obtenerEnvio(req, code) {
        const { rows } = await db.query(
            consultaEnvios + `
                WHERE e.codigo = $1
                  AND (
                    $2::int IS NULL
                    OR e.cliente_id = $2
                  )
            `,
            [code, filtro(req)]
        );

        if (!rows.length) {
            fail(
                404,
                'Encomienda no encontrada o no autorizada.'
            );
        }

        return enriquecer(rows[0], req);
    }

    // ==================================
    // LISTAR ENCOMIENDAS
    // ==================================

    router.get('/encomiendas', wrap(async (req, res) => {
        const { rows } = await db.query(
            consultaEnvios + `
                WHERE (
                    $1::int IS NULL
                    OR e.cliente_id = $1
                )
                ORDER BY e.fecha_admision DESC, e.id DESC
            `,
            [filtro(req)]
        );

        res.json(
            rows.map(envio => enriquecer(envio, req))
        );
    }));

    // ==================================
    // CONSULTAR ENCOMIENDA
    // ==================================

    router.get(
        '/encomiendas/:codigo',
        wrap(async (req, res) => {
            const envio = await obtenerEnvio(
                req,
                codigo(req.params.codigo)
            );

            res.json(envio);
        })
    );

    // ==================================
    // HISTORIAL GPS - SOLO ADMINISTRADOR
    // ==================================

    router.get(
        '/encomiendas/:codigo/historial',
        admin,
        wrap(async (req, res) => {
            const code = codigo(req.params.codigo);

            await obtenerEnvio(req, code);

            const { rows } = await db.query(`
                SELECT
                    ST_Y(p.geom) AS lat,
                    ST_X(p.geom) AS lng,
                    p.velocidad,
                    p.rumbo,
                    p.fecha_gps,
                    p.fuente
                FROM posiciones p
                JOIN encomiendas e
                    ON e.id = p.encomienda_id
                WHERE e.codigo = $1
                ORDER BY p.fecha_gps DESC, p.id DESC
                LIMIT 500
            `, [code]);

            res.json(rows.reverse());
        })
    );

    // ==================================
    // RUTA GPS - SOLO ADMINISTRADOR
    // ==================================

    router.get(
        '/encomiendas/:codigo/ruta-demo',
        admin,
        wrap(async (req, res) => {
            const envio = await obtenerEnvio(
                req,
                codigo(req.params.codigo)
            );

            const ruta = obtenerRutaDemo(envio);

            return res.json(ruta);
        })
    );

    // ==================================
    // GENERAR QR
    // ==================================

    router.get(
        '/encomiendas/:codigo/qr',
        wrap(async (req, res) => {
            const envio = await obtenerEnvio(
                req,
                codigo(req.params.codigo)
            );

            const imagen = await generarQR(envio.codigo);

            res.set('Cache-Control', 'private, no-store');

            res.type('png').send(imagen);
        })
    );

    // ==================================
    // ESCANEAR QR
    // ==================================

    router.post('/qr/escanear', wrap(async (req, res) => {
        const contenido = texto(req.body?.contenido, 2048);

        const code = interpretarQR(contenido);

        if (!code) {
            fail(
                400,
                'El código QR no corresponde a CIVA Tracker.'
            );
        }

        const envio = await obtenerEnvio(req, code);

        res.json(envio);
    }));

    // ==================================
    // VALIDAR DATOS DE ENCOMIENDA
    // ==================================

    async function datosEnvio(body) {
        const cliente = entero(body.cliente_id);

        const conductor = entero(
            body.conductor_id,
            false
        );

        const vehiculo = entero(
            body.vehiculo_id,
            false
        );

        const peso = Number(body.peso_kg);

        if (
            !Number.isFinite(peso) ||
            peso <= 0 ||
            peso > 999999.99
        ) {
            fail(400, 'Peso inválido.');
        }

        const { rows: clientes } = await db.query(`
            SELECT c.usuario_id
            FROM clientes c
            JOIN usuarios u ON u.id = c.usuario_id
            WHERE c.usuario_id = $1
              AND u.activo = true
        `, [cliente]);

        if (!clientes.length) {
            fail(400, 'Cliente no disponible.');
        }

        if (vehiculo) {
            const { rows } = await db.query(`
                SELECT id
                FROM vehiculos
                WHERE id = $1
                  AND activo = true
            `, [vehiculo]);

            if (!rows.length) {
                fail(400, 'Vehículo no disponible.');
            }
        }

        if (conductor) {
            const { rows } = await db.query(`
                SELECT id, vehiculo_id
                FROM conductores
                WHERE id = $1
                  AND activo = true
            `, [conductor]);

            if (!rows.length) {
                fail(400, 'Conductor no disponible.');
            }

            if (
                vehiculo &&
                Number(rows[0].vehiculo_id) !== vehiculo
            ) {
                fail(
                    400,
                    'El conductor no está asignado a ese vehículo.'
                );
            }
        }

        const origen = texto(body.origen, 80);
        const destino = texto(body.destino, 80);

        if (origen.toLowerCase() === destino.toLowerCase()) {
            fail(400, 'El origen y destino deben ser diferentes.');
        }

        return [
            texto(body.descripcion, 1000, false),
            origen,
            destino,
            peso,
            texto(body.destinatario_nombre, 120),
            texto(body.destinatario_telefono, 15),
            cliente,
            conductor,
            vehiculo
        ];
    }

    // ==================================
    // REGISTRAR ENCOMIENDA + BOLETA PDF
    // ==================================

    router.post(
        '/encomiendas',
        admin,
        wrap(async (req, res) => {
            const datos = await datosEnvio(req.body);
            const client = await db.connect();

            let code = null;
            let envio = null;
            let respuesta = null;

            try {
                await client.query('BEGIN');

                // Generacion automatica del codigo.
                // No utiliza req.body.codigo.

                for (let intento = 0; intento < 12; intento++) {
                    const candidato = generarCodigoEncomienda();

                    const resultado = await client.query(`
                        INSERT INTO encomiendas (
                            codigo,
                            descripcion,
                            origen,
                            destino,
                            peso_kg,
                            destinatario_nombre,
                            destinatario_telefono,
                            cliente_id,
                            conductor_id,
                            vehiculo_id
                        )
                        VALUES (
                            $1, $2, $3, $4, $5,
                            $6, $7, $8, $9, $10
                        )
                        ON CONFLICT (codigo)
                        DO NOTHING
                        RETURNING codigo
                    `, [candidato, ...datos]);

                    if (resultado.rowCount > 0) {
                        code = resultado.rows[0].codigo;
                        break;
                    }
                }

                if (!code) {
                    fail(503, 'No se pudo generar un código único.');
                }

                const { rows } = await client.query(
                    consultaEnvios + `
                        WHERE e.codigo = $1
                    `,
                    [code]
                );

                if (!rows.length) {
                    fail(500, 'No se pudo recuperar la encomienda.');
                }

                envio = rows[0];

                // Generar la boleta exclusivamente en memoria.

                const pdf = await generarBoleta(envio);

                respuesta = {
                    ...enriquecer(envio, req),
                    boleta_pdf: pdf.toString('base64')
                };

                await client.query('COMMIT');

            } catch (error) {
                await client.query('ROLLBACK')
                    .catch(console.error);

                throw error;

            } finally {
                client.release();
            }

            // Notificar el nuevo registro.
            // No se envian posiciones GPS.

            io.to('admin')
                .to(`cliente:${envio.cliente_id}`)
                .emit('encomienda:actualizada', {
                    codigo: code,
                    estado: envio.estado
                });

            return res.status(201).json(respuesta);
        })
    );

    // ==================================
    // EDITAR ENCOMIENDA
    // ==================================

    router.put(
        '/encomiendas/:codigo',
        admin,
        wrap(async (req, res) => {
            const code = codigo(req.params.codigo);

            const anterior = await obtenerEnvio(req, code);

            if (anterior.estado !== 'REGISTRADA') {
                fail(409, 'Solo se editan encomiendas registradas.');
            }

            const datos = await datosEnvio(req.body);

            const result = await db.query(`
                UPDATE encomiendas
                SET
                    descripcion = $1,
                    origen = $2,
                    destino = $3,
                    peso_kg = $4,
                    destinatario_nombre = $5,
                    destinatario_telefono = $6,
                    cliente_id = $7,
                    conductor_id = $8,
                    vehiculo_id = $9
                WHERE codigo = $10
                  AND estado = 'REGISTRADA'
            `, [...datos, code]);

            if (!result.rowCount) {
                fail(409, 'La encomienda cambió de estado.');
            }

            io.to('admin')
                .to(`cliente:${anterior.cliente_id}`)
                .to(`cliente:${datos[6]}`)
                .emit('encomienda:actualizada', {
                    codigo: code
                });

            res.json(await obtenerEnvio(req, code));
        })
    );

    // ==================================
    // ACTUALIZAR ESTADO
    // ==================================

    router.patch(
        '/encomiendas/:codigo/estado',
        admin,
        wrap(async (req, res) => {
            const code = codigo(req.params.codigo);

            const nuevo = texto(
                req.body?.estado,
                20
            ).toUpperCase();

            const transiciones = {
                REGISTRADA: ['EN_RUTA'],
                EN_RUTA: ['ENTREGADA', 'INCIDENCIA'],
                INCIDENCIA: ['EN_RUTA'],
                ENTREGADA: []
            };

            if (!Object.hasOwn(transiciones, nuevo)) {
                fail(400, 'Estado no válido.');
            }

            const client = await db.connect();
            let envio;

            try {
                await client.query('BEGIN');

                const { rows } = await client.query(`
                    SELECT *
                    FROM encomiendas
                    WHERE codigo = $1
                    FOR UPDATE
                `, [code]);

                envio = rows[0];

                if (!envio) {
                    fail(404, 'Encomienda no encontrada.');
                }

                if (envio.estado !== nuevo) {
                    if (
                        !transiciones[envio.estado]
                            ?.includes(nuevo)
                    ) {
                        fail(409, 'Cambio de estado no permitido.');
                    }

                    if (nuevo === 'EN_RUTA') {
                        if (
                            !envio.conductor_id ||
                            !envio.vehiculo_id
                        ) {
                            fail(409, 'Asigne un conductor y vehículo.');
                        }

                        const transporte = await client.query(`
                            SELECT c.id
                            FROM conductores c
                            JOIN vehiculos v
                                ON v.id = c.vehiculo_id
                            WHERE c.id = $1
                              AND v.id = $2
                              AND c.activo = true
                              AND v.activo = true
                        `, [
                            envio.conductor_id,
                            envio.vehiculo_id
                        ]);

                        if (!transporte.rowCount) {
                            fail(
                                409,
                                'El conductor y vehículo deben estar activos y correctamente asignados.'
                            );
                        }
                    }

                    await client.query(`
                        UPDATE encomiendas
                        SET
                            estado = $1::varchar(20),
                            fecha_entrega = CASE
                                WHEN $1::varchar(20) = 'ENTREGADA'
                                    THEN NOW()
                                ELSE fecha_entrega
                            END
                        WHERE id = $2::integer
                    `, [nuevo, envio.id]);
                }

                await client.query('COMMIT');

            } catch (error) {
                await client.query('ROLLBACK')
                    .catch(console.error);

                console.error(
                    '[ERROR CAMBIO ESTADO]',
                    error.code,
                    error.message
                );

                throw error;

            } finally {
                client.release();
            }

            io.to('admin')
                .to(`cliente:${envio.cliente_id}`)
                .emit('encomienda:actualizada', {
                    codigo: code,
                    estado: nuevo
                });

            res.json(await obtenerEnvio(req, code));
        })
    );

    // ==================================
    // LISTAR CLIENTES
    // ==================================

    router.get('/clientes', admin, wrap(async (req, res) => {
        const { rows } = await db.query(`
            SELECT
                u.id,
                u.nombres,
                u.apellidos,
                u.dni,
                u.email,
                u.telefono,
                u.activo,
                c.ruc
            FROM clientes c
            JOIN usuarios u ON u.id = c.usuario_id
            ORDER BY u.id DESC
        `);

        res.json(rows);
    }));

    // ==================================
    // CREAR Y EDITAR CLIENTE
    // ==================================

    async function guardarCliente(req, res) {
        const id = req.params.id
            ? entero(req.params.id)
            : null;

        const b = req.body;

        const datos = [
            texto(b.nombres, 80),
            texto(b.apellidos, 80),
            dni(b.dni),
            correo(b.email),
            texto(b.telefono, 15)
        ];

        const ruc = texto(b.ruc, 11, false);

        if (ruc && !/^\d{11}$/.test(ruc)) {
            fail(400, 'El RUC debe tener 11 dígitos.');
        }

        const hash = (!id || b.password)
            ? await bcrypt.hash(password(b.password), 12)
            : null;

        const activo = b.activo === undefined
            ? null
            : booleano(b.activo);

        const client = await db.connect();

        try {
            await client.query('BEGIN');

            if (!id) {
                const { rows } = await client.query(`
                    INSERT INTO usuarios (
                        rol_id,
                        nombres,
                        apellidos,
                        dni,
                        email,
                        telefono,
                        password_hash,
                        activo
                    )
                    VALUES (2,$1,$2,$3,$4,$5,$6,$7)
                    RETURNING id
                `, [...datos, hash, activo ?? true]);

                await client.query(`
                    INSERT INTO clientes (
                        usuario_id,
                        ruc
                    )
                    VALUES ($1,$2)
                `, [rows[0].id, ruc]);

            } else {
                const result = await client.query(`
                    UPDATE usuarios
                    SET
                        nombres = $1,
                        apellidos = $2,
                        dni = $3,
                        email = $4,
                        telefono = $5,
                        password_hash = COALESCE(
                            $6,
                            password_hash
                        ),
                        activo = COALESCE(
                            $7::boolean,
                            activo
                        )
                    WHERE id = $8
                      AND rol_id = 2
                `, [...datos, hash, activo, id]);

                if (!result.rowCount) {
                    fail(404, 'Cliente no encontrado.');
                }

                await client.query(`
                    UPDATE clientes
                    SET ruc = $1
                    WHERE usuario_id = $2
                `, [ruc, id]);
            }

            await client.query('COMMIT');

            if (id && activo === false) {
                io.in(`cliente:${id}`)
                    .disconnectSockets(true);
            }

            res.status(id ? 200 : 201).json({
                mensaje: 'Cliente guardado correctamente.'
            });

        } catch (error) {
            await client.query('ROLLBACK')
                .catch(console.error);

            throw error;

        } finally {
            client.release();
        }
    }

    router.post('/clientes', admin, wrap(guardarCliente));

    router.put('/clientes/:id', admin, wrap(guardarCliente));

    // ==================================
    // CONFIGURACION DE CATALOGOS
    // ==================================

    const catalogos = {
        vehiculos: {
            columnas: [
                'placa',
                'marca',
                'modelo',
                'segursat_id'
            ],

            valores: b => [
                texto(b.placa, 10).toUpperCase(),
                texto(b.marca, 40, false),
                texto(b.modelo, 40, false),
                texto(b.segursat_id, 50, false)
            ]
        },

        conductores: {
            columnas: [
                'nombres',
                'apellidos',
                'dni',
                'telefono',
                'licencia',
                'categoria_licencia',
                'licencia_vence',
                'vehiculo_id'
            ],

            valores: b => [
                texto(b.nombres, 80),
                texto(b.apellidos, 80),
                dni(b.dni),
                texto(b.telefono, 15, false),
                texto(b.licencia, 12),
                texto(b.categoria_licencia, 10, false),
                texto(b.licencia_vence, 10, false),
                entero(b.vehiculo_id, false)
            ]
        }
    };

    // ==================================
    // CRUD VEHICULOS Y CONDUCTORES
    // ==================================

    for (const [tabla, config] of Object.entries(catalogos)) {
        router.get(
            '/' + tabla,
            admin,
            wrap(async (req, res) => {
                const { rows } = await db.query(
                    `SELECT * FROM ${tabla} ORDER BY id DESC`
                );

                res.json(rows);
            })
        );

        router.post(
            '/' + tabla,
            admin,
            wrap(async (req, res) => {
                const valores = config.valores(req.body);

                const columnas = [
                    ...config.columnas,
                    'activo'
                ];

                valores.push(booleano(req.body.activo));

                const params = valores.map(
                    (_, i) => `$${i + 1}`
                ).join(',');

                const { rows } = await db.query(`
                    INSERT INTO ${tabla} (
                        ${columnas.join(',')}
                    )
                    VALUES (${params})
                    RETURNING *
                `, valores);

                res.status(201).json(rows[0]);
            })
        );

        router.put(
            '/' + tabla + '/:id',
            admin,
            wrap(async (req, res) => {
                const id = entero(req.params.id);
                const valores = config.valores(req.body);

                const activo = req.body.activo === undefined
                    ? null
                    : booleano(req.body.activo);

                const fk = tabla === 'conductores'
                    ? 'conductor_id'
                    : 'vehiculo_id';

                if (activo === false) {
                    const { rowCount } = await db.query(`
                        SELECT id
                        FROM encomiendas
                        WHERE ${fk} = $1
                          AND estado IN ('EN_RUTA','INCIDENCIA')
                        LIMIT 1
                    `, [id]);

                    if (rowCount) {
                        fail(409, 'El registro tiene encomiendas activas.');
                    }
                }

                if (tabla === 'conductores') {
                    const { rows } = await db.query(`
                        SELECT e.id
                        FROM encomiendas e
                        JOIN conductores c
                            ON c.id = e.conductor_id
                        WHERE c.id = $1
                          AND e.estado IN ('EN_RUTA','INCIDENCIA')
                          AND c.vehiculo_id IS DISTINCT FROM $2::int
                        LIMIT 1
                    `, [id, valores[7]]);

                    if (rows.length) {
                        fail(409, 'El conductor tiene encomiendas activas.');
                    }
                }

                const columnas = config.columnas.map(
                    (c, i) => `${c} = $${i + 1}`
                ).join(',');

                const indiceActivo = valores.length + 1;
                const indiceId = valores.length + 2;

                const { rows } = await db.query(`
                    UPDATE ${tabla}
                    SET
                        ${columnas},
                        activo = COALESCE(
                            $${indiceActivo}::boolean,
                            activo
                        )
                    WHERE id = $${indiceId}
                    RETURNING *
                `, [...valores, activo, id]);

                if (!rows.length) {
                    fail(404, 'Registro no encontrado.');
                }

                res.json(rows[0]);
            })
        );
    }

    return router;
};

module.exports.usuarioActual = usuarioActual;
