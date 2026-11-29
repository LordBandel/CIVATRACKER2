
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('./db');

const router = express.Router();

const intentos = new Map();
const LIMITE = 5;
const TIEMPO = 15 * 60 * 1000;

function limitarRegistro(req, res, next) {
    const ahora = Date.now();

    for (const [ip, registro] of intentos) {
        if (registro.expira <= ahora) {
            intentos.delete(ip);
        }
    }

    const ip = req.ip;

    const registro = intentos.get(ip) || {
        cantidad: 0,
        expira: ahora + TIEMPO
    };

    if (registro.cantidad >= LIMITE) {
        return res.status(429).json({
            error: 'Demasiados intentos. Intenta en 15 minutos.'
        });
    }

    registro.cantidad++;
    intentos.set(ip, registro);

    next();
}

router.post('/', limitarRegistro, async (req, res, next) => {
    try {
        if (req.session?.user?.id) {
            return res.status(409).json({
                error: 'Cierra tu sesión antes de crear otra cuenta.'
            });
        }

        const body = req.body || {};

        const nombres = String(body.nombres || '').trim();
        const apellidos = String(body.apellidos || '').trim();
        const dni = String(body.dni || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const telefono = String(body.telefono || '').trim();
        const ruc = String(body.ruc || '').trim() || null;

        const password = body.password;
        const confirmar = body.confirm_password;

        if (!nombres || nombres.length > 80) {
            return res.status(400).json({
                error: 'Ingresa tus nombres correctamente.'
            });
        }

        if (!apellidos || apellidos.length > 80) {
            return res.status(400).json({
                error: 'Ingresa tus apellidos correctamente.'
            });
        }

        if (!/^\d{8}$/.test(dni)) {
            return res.status(400).json({
                error: 'El DNI debe contener 8 dígitos.'
            });
        }

        if (
            email.length > 120 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            return res.status(400).json({
                error: 'Ingresa un correo electrónico válido.'
            });
        }

        if (!/^\+?\d{7,14}$/.test(telefono)) {
            return res.status(400).json({
                error: 'Ingresa un teléfono válido.'
            });
        }

        if (ruc && !/^\d{11}$/.test(ruc)) {
            return res.status(400).json({
                error: 'El RUC debe contener 11 dígitos.'
            });
        }

        if (
            typeof password !== 'string' ||
            password.length < 8 ||
            Buffer.byteLength(password, 'utf8') > 72
        ) {
            return res.status(400).json({
                error: 'La contraseña debe tener al menos 8 caracteres y no superar 72 bytes.'
            });
        }

        if (password !== confirmar) {
            return res.status(400).json({
                error: 'Las contraseñas no coinciden.'
            });
        }

        const hash = await bcrypt.hash(password, 12);

        const client = await db.connect();

        try {
            await client.query('BEGIN');

            // El rol CLIENTE siempre se asigna desde el backend.
            const { rows } = await client.query(
                `INSERT INTO usuarios (
                    rol_id,
                    nombres,
                    apellidos,
                    dni,
                    email,
                    telefono,
                    password_hash,
                    activo
                )
                VALUES (2, $1, $2, $3, $4, $5, $6, true)
                RETURNING id`,
                [
                    nombres,
                    apellidos,
                    dni,
                    email,
                    telefono,
                    hash
                ]
            );

            const usuarioId = rows[0].id;

            await client.query(
                `INSERT INTO clientes (
                    usuario_id,
                    rol_id,
                    ruc
                )
                VALUES ($1, 2, $2)`,
                [usuarioId, ruc]
            );

            await client.query('COMMIT');

            return res.status(201).json({
                mensaje: 'Cuenta creada correctamente.'
            });

        } catch (error) {
            await client.query('ROLLBACK');

            if (error.code === '23505') {
                return res.status(409).json({
                    error: 'No se pudo registrar la cuenta. Es posible que los datos ya estén registrados.'
                });
            }

            throw error;

        } finally {
            client.release();
        }

    } catch (error) {
        next(error);
    }
});

module.exports = router;
