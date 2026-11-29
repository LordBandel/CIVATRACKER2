
const express = require('express');
const bcrypt = require('bcryptjs');
const {
    generarQR,
    interpretarQR
} = require('./qr');

const db = require('./db');
const { calcularETA } = require('./gps');

const wrap = fn => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);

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

    if (
        !required &&
        (value == null || value === '')
    ) return null;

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

// ======================================
// AUTENTICACION
// ======================================

async function usuarioActual(id) {

    const { rows } = await db.query(
        `
        SELECT u.id, u.nombres AS nombre, r.nombre AS rol
        FROM usuarios u
        JOIN roles r ON r.id = u.rol_id
        WHERE u.id = $1
          AND u.activo = true
        `,
        [id]
    );

    return rows[0] || null;
}

module.exports = function buildRouter(io) {

    const router = express.Router();
    const intentos = new Map();

    router.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });

    // ==================================
    // VALIDAR PETICIONES DE ESCRITURA
    // ==================================

    router.use((req, res, next) => {

        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {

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
// REGISTRO PUBLICO DE CLIENTES
// ==================================

router.use('/registro', require('./registro'));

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
          await new Promise((resolve, reject) => {
              req.session.destroy(error => {
                  error ? reject(error) : resolve();
              });
          });

          res.clearCookie('civa2.sid', {
              path: '/'
          });

          return res.json({ user: null });
      }

      return res.json({ user });
  }));

    // ==================================
    // INICIAR SESION
    // ==================================

    router.post('/login', wrap(async (req, res) => {

        const ip = req.ip;
        const ahora = Date.now();

        for (const [key, value] of intentos) {
            if (value.hasta <= ahora) intentos.delete(key);
        }

        const registro = intentos.get(ip) || {
            cantidad: 0,
            hasta: ahora + 15 * 60000
        };

        if (registro.cantidad >= 8) {
            fail(429, 'Demasiados intentos. Espere 15 minutos.');
        }

        const email = correo(req.body.email);
        const clave = req.body.password;

        if (
            typeof clave !== 'string' ||
            Buffer.byteLength(clave, 'utf8') > 72
        ) {
            fail(400, 'Credenciales inválidas.');
        }

        const { rows } = await db.query(
            `
            SELECT
                u.id,
                u.nombres AS nombre,
                u.password_hash,
                r.nombre AS rol
            FROM usuarios u
            JOIN roles r ON r.id = u.rol_id
            WHERE lower(u.email) = $1
              AND u.activo = true
            `,
            [email]
        );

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

        let redirect = u.rol === 'ADMIN'
            ? '/panel'
            : '/cliente';

        if (req.body.rastreo === true) {

            redirect = '/rastrear';

            if (req.body.codigo) {
                redirect += '?codigo=' +
                    encodeURIComponent(
                        codigo(req.body.codigo)
                    );
            }
        }

        res.json({
            user: req.session.user,
            redirect
        });
    }));

    // ==================================
    // CERRAR SESION
    // ==================================

    router.post('/logout', wrap(async (req, res) => {

        const sid = req.sessionID;

        await new Promise((resolve, reject) => {
            req.session.destroy(err =>
                err ? reject(err) : resolve()
            );
        });

        io.in(`sesion:${sid}`).disconnectSockets(true);

        res.clearCookie('civa2.sid', { path: '/' });

        res.json({ mensaje: 'Sesión cerrada.' });
    }));

    // ==================================
    // PROTEGER EL RESTO DE LA API
    // ==================================

    router.use(wrap(async (req, res, next) => {

        if (!req.session?.user?.id) {
            fail(401, 'Inicie sesión.');
        }

        const user = await usuarioActual(
            req.session.user.id
        );

        if (
            !user ||
            user.rol !== req.session.user.rol ||
            !['ADMIN', 'CLIENTE'].includes(user.rol)
        ) {
            fail(401, 'Sesión no autorizada.');
        }

        req.user = user;
        next();
    }));

    function admin(req, res, next) {

        if (req.user.rol !== 'ADMIN') {
            return res.status(403).json({
                error: 'Acceso exclusivo del administrador.'
            });
        }

        next();
    }

    const filtro = req =>
        req.user.rol === 'ADMIN' ? null : req.user.id;

    // ==================================
    // CONSULTAS DE ENCOMIENDAS
    // ==================================

    const consultaEnvios = `
        SELECT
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
            e.destinatario_telefono
        FROM v_ultima_posicion v
        JOIN encomiendas e ON e.id = v.encomienda_id
    `;

    function enriquecer(d) {
        return {
            ...d,
            eta: calcularETA(d)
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
            fail(404, 'Encomienda no encontrada o no autorizada.');
        }

        return enriquecer(rows[0]);
    }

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

        res.json(rows.map(enriquecer));
    }));

    router.get(
        '/encomiendas/:codigo',
        wrap(async (req, res) => {
            res.json(
                await obtenerEnvio(
                    req,
                    codigo(req.params.codigo)
                )
            );
        })
    );

    // ==================================
    // HISTORIAL GPS
    // ==================================

    router.get(
        '/encomiendas/:codigo/historial',
        wrap(async (req, res) => {

            const code = codigo(req.params.codigo);

            await obtenerEnvio(req, code);

            const { rows } = await db.query(
                `
                SELECT
                    ST_Y(p.geom) AS lat,
                    ST_X(p.geom) AS lng,
                    p.velocidad,
                    p.fecha_gps,
                    p.fuente
                FROM posiciones p
                JOIN encomiendas e
                  ON e.id = p.encomienda_id
                WHERE e.codigo = $1
                  AND (
                    $2::int IS NULL
                    OR e.cliente_id = $2
                  )
                ORDER BY p.fecha_gps DESC, p.id DESC
                LIMIT 500
                `,
                [code, filtro(req)]
            );

            res.json(rows.reverse());
        })
    );

    // ==================================
    // GENERACION QR REAL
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

// ======================================
// ESCANEAR QR DE ENCOMIENDA
// ======================================

router.post(
    '/qr/escanear',

    wrap(async (req, res) => {

        const contenido = texto(
            req.body?.contenido,
            2048
        );

        const code = interpretarQR(contenido);

        if (!code) {
            fail(
                400,
                'El código QR no corresponde a CIVA Tracker.'
            );
        }

        const envio = await obtenerEnvio(req, code);

        return res.json(envio);
    })
);

    // ==================================
    // VALIDAR DATOS DE ENCOMIENDA
    // ==================================

    async function datosEnvio(body) {

        const cliente = entero(body.cliente_id);
        const conductor = entero(body.conductor_id, false);
        const vehiculo = entero(body.vehiculo_id, false);

        const peso = Number(body.peso_kg);

        if (
            !Number.isFinite(peso) ||
            peso <= 0 ||
            peso > 999999.99
        ) {
            fail(400, 'Peso inválido.');
        }

        const { rows: clientes } = await db.query(
            `
            SELECT c.usuario_id
            FROM clientes c
            JOIN usuarios u ON u.id = c.usuario_id
            WHERE c.usuario_id = $1 AND u.activo
            `,
            [cliente]
        );

        if (!clientes.length) {
            fail(400, 'Cliente no disponible.');
        }

        if (vehiculo) {

            const { rows } = await db.query(
                'SELECT id FROM vehiculos WHERE id = $1 AND activo',
                [vehiculo]
            );

            if (!rows.length) {
                fail(400, 'Vehículo no disponible.');
            }
        }

        if (conductor) {

            const { rows } = await db.query(
                `
                SELECT id, vehiculo_id
                FROM conductores
                WHERE id = $1 AND activo
                `,
                [conductor]
            );

            if (!rows.length) {
                fail(400, 'Conductor no disponible.');
            }

            if (
                vehiculo &&
                rows[0].vehiculo_id !== vehiculo
            ) {
                fail(400, 'El conductor no está asignado a ese vehículo.');
            }
        }

        return [
            texto(body.descripcion, 1000, false),
            texto(body.origen, 80),
            texto(body.destino, 80),
            peso,
            texto(body.destinatario_nombre, 120),
            texto(body.destinatario_telefono, 15),
            cliente,
            conductor,
            vehiculo
        ];
    }

    // ==================================
    // REGISTRAR ENCOMIENDA
    // ==================================

    router.post('/encomiendas', admin, wrap(async (req, res) => {

        const code = codigo(req.body.codigo);
        const datos = await datosEnvio(req.body);

        await db.query(
            `
            INSERT INTO encomiendas (
                codigo, descripcion, origen, destino,
                peso_kg, destinatario_nombre,
                destinatario_telefono, cliente_id,
                conductor_id, vehiculo_id
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            `,
            [code, ...datos]
        );

        io.to('admin').to(`cliente:${datos[6]}`)
            .emit('encomienda:actualizada', { codigo: code });

        res.status(201).json(
            await obtenerEnvio(req, code)
        );
    }));

    // ==================================
    // EDITAR ENCOMIENDA REGISTRADA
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

            const result = await db.query(
                `
                UPDATE encomiendas SET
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
                `,
                [...datos, code]
            );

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

            const { rows } = await client.query(
                `
                SELECT
                    id,
                    codigo,
                    estado,
                    cliente_id,
                    conductor_id,
                    vehiculo_id
                FROM encomiendas
                WHERE codigo = $1
                FOR UPDATE
                `,
                [code]
            );

            envio = rows[0];

            if (!envio) {
                fail(404, 'Encomienda no encontrada.');
            }

            if (envio.estado !== nuevo) {

                if (
                    !transiciones[envio.estado]?.includes(nuevo)
                ) {
                    fail(
                        409,
                        `No se permite cambiar de ${envio.estado} a ${nuevo}.`
                    );
                }

                // Validar el transporte antes del despacho.

                if (nuevo === 'EN_RUTA') {

                    if (!envio.conductor_id || !envio.vehiculo_id) {
                        fail(
                            409,
                            'Primero debes asignar un conductor y un vehículo.'
                        );
                    }

                    const transporte = await client.query(
                        `
                        SELECT c.id
                        FROM conductores c
                        INNER JOIN vehiculos v
                            ON v.id = c.vehiculo_id
                        WHERE c.id = $1
                          AND v.id = $2
                          AND c.activo = true
                          AND v.activo = true
                        `,
                        [
                            envio.conductor_id,
                            envio.vehiculo_id
                        ]
                    );

                    if (!transporte.rowCount) {
                        fail(
                            409,
                            'El conductor y el vehículo deben estar activos y correctamente asignados.'
                        );
                    }
                }

                // Tipos explícitos para evitar errores SQL.

                await client.query(
                    `
                    UPDATE encomiendas
                    SET
                        estado = $1::varchar(20),

                        fecha_entrega = CASE
                            WHEN $1::varchar(20) = 'ENTREGADA'
                                THEN NOW()
                            ELSE fecha_entrega
                        END

                    WHERE id = $2::integer
                    `,
                    [
                        nuevo,
                        envio.id
                    ]
                );
            }

            await client.query('COMMIT');

        } catch (error) {

            await client.query('ROLLBACK').catch(console.error);

            console.error('[CAMBIO DE ESTADO]', {
                codigo: code,
                estado: nuevo,
                sqlstate: error.code,
                mensaje: error.message
            });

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

        const actualizado = await obtenerEnvio(req, code);

        return res.json(actualizado);
    })
);


    // ==================================
    // CATALOGOS ADMINISTRATIVOS
    // ==================================

    router.get('/clientes', admin, wrap(async (req, res) => {

        const { rows } = await db.query(
            `
            SELECT
                u.id, u.nombres, u.apellidos,
                u.dni, u.email, u.telefono,
                u.activo, c.ruc
            FROM clientes c
            JOIN usuarios u ON u.id = c.usuario_id
            ORDER BY u.id DESC
            `
        );

        res.json(rows);
    }));

    // ==================================
    // CREAR O EDITAR CLIENTE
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

        const client = await db.connect();

        try {

            await client.query('BEGIN');

            if (!id) {

                const { rows } = await client.query(
                    `
                    INSERT INTO usuarios (
                        rol_id, nombres, apellidos,
                        dni, email, telefono, password_hash
                    )
                    VALUES (2,$1,$2,$3,$4,$5,$6)
                    RETURNING id
                    `,
                    [...datos, hash]
                );

                await client.query(
                    `
                    INSERT INTO clientes (usuario_id, ruc)
                    VALUES ($1,$2)
                    `,
                    [rows[0].id, ruc]
                );

            } else {

                const result = await client.query(
                    `
                    UPDATE usuarios
                    SET nombres = $1,
                        apellidos = $2,
                        dni = $3,
                        email = $4,
                        telefono = $5,
                        password_hash =
                            COALESCE($6, password_hash)
                    WHERE id = $7 AND rol_id = 2
                    `,
                    [...datos, hash, id]
                );

                if (!result.rowCount) {
                    fail(404, 'Cliente no encontrado.');
                }

                await client.query(
                    `
                    UPDATE clientes SET ruc = $1
                    WHERE usuario_id = $2
                    `,
                    [ruc, id]
                );
            }

            await client.query('COMMIT');

            res.status(id ? 200 : 201).json({
                mensaje: 'Cliente guardado correctamente.'
            });

        } catch (err) {

            await client.query('ROLLBACK');
            throw err;

        } finally {

            client.release();
        }
    }

    router.post('/clientes', admin, wrap(guardarCliente));
    router.put('/clientes/:id', admin, wrap(guardarCliente));

    // ==================================
    // VEHICULOS Y CONDUCTORES
    // ==================================

    const catalogos = {

        vehiculos: {

            columnas: [
                'placa', 'marca', 'modelo', 'segursat_id'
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
                'nombres', 'apellidos', 'dni',
                'telefono', 'licencia',
                'categoria_licencia',
                'licencia_vence', 'vehiculo_id'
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

    // Los nombres de tablas y columnas proceden
    // exclusivamente de esta configuracion fija.

    for (const [tabla, config] of Object.entries(catalogos)) {

        router.get('/' + tabla, admin, wrap(async (req, res) => {

            const { rows } = await db.query(
                `SELECT * FROM ${tabla} ORDER BY id DESC`
            );

            res.json(rows);
        }));

        router.post('/' + tabla, admin, wrap(async (req, res) => {

            const valores = config.valores(req.body);

            const params = valores.map(
                (_, i) => `$${i + 1}`
            ).join(',');

            const { rows } = await db.query(
                `
                INSERT INTO ${tabla} (
                    ${config.columnas.join(',')}
                )
                VALUES (${params})
                RETURNING *
                `,
                valores
            );

            res.status(201).json(rows[0]);
        }));

        router.put(
            '/' + tabla + '/:id',
            admin,

            wrap(async (req, res) => {

                const id = entero(req.params.id);
                const valores = config.valores(req.body);

                if (tabla === 'conductores') {

                    const { rows } = await db.query(
                        `
                        SELECT e.id
                        FROM encomiendas e
                        JOIN conductores c
                          ON c.id = e.conductor_id
                        WHERE c.id = $1
                          AND e.estado IN ('EN_RUTA', 'INCIDENCIA')
                          AND c.vehiculo_id IS DISTINCT FROM $2::int
                        LIMIT 1
                        `,
                        [id, valores[7]]
                    );

                    if (rows.length) {
                        fail(409, 'El conductor tiene encomiendas activas.');
                    }
                }

                const columnas = config.columnas.map(
                    (c, i) => `${c} = $${i + 1}`
                ).join(',');

                const { rows } = await db.query(
                    `
                    UPDATE ${tabla}
                    SET ${columnas}
                    WHERE id = $${valores.length + 1}
                    RETURNING *
                    `,
                    [...valores, id]
                );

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
