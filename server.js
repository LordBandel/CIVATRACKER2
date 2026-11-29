require('dotenv').config();

// ==========================================
// CONFIGURACION DEL DOMINIO PUBLICO
// ==========================================

process.env.PUBLIC_APP_URL =
    process.env.PUBLIC_APP_URL?.trim() ||
    process.env.RENDER_EXTERNAL_URL ||
    `http://localhost:${process.env.PORT || 3000}`;

// ==========================================
// IMPORTACIONES
// ==========================================

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const express = require('express');
const helmet = require('helmet');
const session = require('express-session');

// IMPORTANTE: siempre después de express-session.
const PgSession = require('connect-pg-simple')(session);

const { Server } = require('socket.io');

const db = require('./src/db');
const buildRouter = require('./src/routes');
const { usuarioActual } = require('./src/routes');
const { iniciarGPS } = require('./src/gps');

const app = express();

app.set(
    'trust proxy',
    process.env.RENDER === 'true'
        ? 1
        : 'loopback'
);

const PUBLIC = path.join(__dirname, 'public');
const VIEWS = path.join(__dirname, 'views');

const isProd = process.env.NODE_ENV === 'production';

const useSSL = Boolean(
    process.env.SSL_KEY_PATH &&
    process.env.SSL_CERT_PATH
);

const port = Number(
    useSSL
        ? process.env.HTTPS_PORT || 443
        : process.env.PORT || 3000
);

if (
    !process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET.length < 32
) {
    throw new Error(
        'SESSION_SECRET debe tener al menos 32 caracteres.'
    );
}

app.disable('x-powered-by');

// ======================================
// 1. SEGURIDAD HTTP
// ======================================

app.use(helmet({
    hsts: isProd && useSSL,

    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],

            scriptSrc: ["'self'"],

            styleSrc: ["'self'"],

            styleSrcAttr: ["'unsafe-inline'"],

            imgSrc: [
                "'self'",
                'data:',
                'blob:',
                'https://server.arcgisonline.com'
            ],

            connectSrc: [
                "'self'",
                'ws:',
                'wss:'
            ],

            mediaSrc: [
                "'self'",
                'blob:'
            ],

            objectSrc: ["'none'"],

            upgradeInsecureRequests:
                useSSL ? [] : null
        }
    }
}));

app.use((req, res, next) => {
    res.set(
        'Permissions-Policy',
        'camera=(self), microphone=()'
    );

    next();
});

app.use(express.json({
    limit: '20kb'
}));

app.use(express.urlencoded({
    extended: false,
    limit: '20kb'
}));

// ======================================
// 2. RECURSOS ESTATICOS
// ======================================

// Imagenes del sistema.
app.use(
    '/img',
    express.static(path.join(PUBLIC, 'img'))
);

// Modulos JavaScript Vanilla.
app.use(
    '/js',
    express.static(path.join(PUBLIC, 'js'))
);

// ======================================
// NUEVA CARPETA DE ESTILOS INDEPENDIENTES
// ======================================

app.use(
    '/css',
    express.static(path.join(PUBLIC, 'css'))
);

// Estilos globales.
app.get('/style.css', (_req, res) => {
    res.sendFile(
        path.join(PUBLIC, 'style.css')
    );
});

// Aplicacion principal.
app.get('/app.js', (_req, res) => {
    res.sendFile(
        path.join(PUBLIC, 'app.js')
    );
});

// Compatibilidad con rutas antiguas.
app.get('/assets/style.css', (_req, res) => {
    res.redirect('/style.css');
});

app.get('/assets/app.js', (_req, res) => {
    res.redirect('/app.js');
});

// Libreria Leaflet.
app.use(
    '/vendor/leaflet',
    express.static(
        path.join(
            __dirname,
            'node_modules',
            'leaflet',
            'dist'
        )
    )
);

// Libreria para escanear codigos QR.
app.get('/vendor/jsqr.js', (_req, res) => {
    res.sendFile(require.resolve('jsqr'));
});

// ======================================
// 3. SESIONES
// ======================================

const sessionMiddleware = session({

    name: 'civa2.sid',

    store: new PgSession({

        pool: db,

        tableName: 'sesiones',

        createTableIfMissing: true
    }),

    secret: process.env.SESSION_SECRET,

    resave: false,

    saveUninitialized: false,

    cookie: {

        httpOnly: true,

        sameSite: 'lax',

        secure: isProd ? true : 'auto',

        maxAge: 8 * 60 * 60 * 1000,

        path: '/'
    }
});

app.use(sessionMiddleware);


// ======================================
// 4. SERVIDOR HTTP / HTTPS
// ======================================

const server = useSSL

    ? https.createServer({
        key: fs.readFileSync(
            process.env.SSL_KEY_PATH
        ),

        cert: fs.readFileSync(
            process.env.SSL_CERT_PATH
        )
    }, app)

    : http.createServer(app);

// ======================================
// 5. SOCKET.IO
// ======================================

const io = new Server(server);

app.set('io', io);

io.engine.use(sessionMiddleware);

// Autenticacion de conexiones WebSocket.
io.use(async (socket, next) => {
    try {

        const sesion =
            socket.request.session?.user;

        if (!sesion?.id) {
            return next(
                new Error('Inicie sesión.')
            );
        }

        const user = await usuarioActual(
            sesion.id
        );

        if (
            !user ||
            user.rol !== sesion.rol ||
            !['ADMIN', 'CLIENTE'].includes(user.rol)
        ) {
            return next(
                new Error('Sesión inválida.')
            );
        }

        socket.data.user = user;

        next();

    } catch (error) {

        console.error(
            '[SOCKET AUTH]',
            error.message
        );

        next(
            new Error('Error de autenticación.')
        );
    }
});

// ======================================
// 6. SALAS POR USUARIO
// ======================================

io.on('connection', socket => {

    const user = socket.data.user;
    const sid = socket.request.sessionID;

    socket.join(`sesion:${sid}`);

    if (user.rol === 'ADMIN') {

        socket.join('admin');

    } else {

        socket.join(`cliente:${user.id}`);
    }

    console.log(
        `[SOCKET] ${user.rol} conectado: ${user.id}`
    );

    // Verificar que la sesion continue activa.
    const revision = setInterval(() => {

        socket.request.session.reload(async error => {

            if (error) {
                return socket.disconnect(true);
            }

            const sesion =
                socket.request.session?.user;

            if (
                !sesion ||
                sesion.id !== user.id ||
                sesion.rol !== user.rol
            ) {
                return socket.disconnect(true);
            }

            try {

                const actual = await usuarioActual(
                    user.id
                );

                if (
                    !actual ||
                    actual.rol !== user.rol
                ) {
                    socket.disconnect(true);
                }

            } catch {

                socket.disconnect(true);
            }
        });

    }, 30000);

    socket.on('disconnect', () => {

        clearInterval(revision);

        console.log(
            `[SOCKET] Usuario desconectado: ${user.id}`
        );
    });
});

// ======================================
// 7. API REST
// ======================================

app.use('/api', buildRouter(io));

// Las rutas API inexistentes devuelven JSON.
app.use('/api', (_req, res) => {

    res.status(404).json({
        error: 'Endpoint no encontrado.'
    });
});

// ======================================
// 8. RENDERIZAR FRONTEND
// ======================================

function render(_req, res) {

    res.set('Cache-Control', 'no-store');

    return res.sendFile(
        path.join(VIEWS, 'sistema.html')
    );
}

// ======================================
// 9. PAGINAS PUBLICAS
// ======================================

app.get([
    '/',
    '/servicios',
    '/servicios-corporativos',
    '/contacto',
    '/rastrear',
    '/login',
    '/registro'
], render);

// ======================================
// 10. GUARDIA DE AUTENTICACION
// ======================================

async function requireSession(req, res, next) {

    try {

        const sesion = req.session?.user;

        if (!sesion?.id) {
            return res.redirect('/login');
        }

        const user = await usuarioActual(
            sesion.id
        );

        if (
            !user ||
            !['ADMIN', 'CLIENTE'].includes(user.rol) ||
            user.rol !== sesion.rol
        ) {

            return req.session.destroy(error => {

                if (error) return next(error);

                res.clearCookie('civa2.sid', {
                    path: '/'
                });

                return res.redirect('/login');
            });
        }

        req.user = user;

        next();

    } catch (error) {

        next(error);
    }
}

// ======================================
// 11. GUARDIA POR ROLES
// ======================================

function requireRole(rol) {

    return (req, res, next) => {

        if (!req.user) {
            return res.redirect('/login');
        }

        if (req.user.rol !== rol) {

            const destino =
                req.user.rol === 'ADMIN'
                    ? '/dashboard'
                    : '/en-vivo';

            return res.redirect(destino);
        }

        next();
    };
}

// ======================================
// 12. PANEL ADMINISTRATIVO
// ======================================

app.get([
    '/dashboard',
    '/encomiendas',
    '/monitoreo',
    '/qr',
    '/clientes',
    '/conductores',
    '/vehiculos'
],
    requireSession,
    requireRole('ADMIN'),
    render
);

// ======================================
// 13. PANEL DEL CLIENTE
// ======================================

app.get([
    '/en-vivo',
    '/mis-encomiendas'
],
    requireSession,
    requireRole('CLIENTE'),
    render
);

// ======================================
// 14. COMPATIBILIDAD CON RUTAS ANTIGUAS
// ======================================

// La ruta /panel redirige segun el rol.
app.get('/panel', requireSession, (req, res) => {

    const destino =
        req.user.rol === 'ADMIN'
            ? '/dashboard'
            : '/en-vivo';

    return res.redirect(destino);
});

// Compatibilidad con el panel anterior.
app.get('/cliente', requireSession, (req, res) => {

    const destino =
        req.user.rol === 'ADMIN'
            ? '/dashboard'
            : '/en-vivo';

    return res.redirect(destino);
});

// ======================================
// 15. PAGINA NO ENCONTRADA
// ======================================

app.use((req, res) => {

    console.warn(
        `[404] ${req.method} ${req.path}`
    );

    res.status(404).send(
        'Página no encontrada.'
    );
});

// ======================================
// 16. MANEJO DE ERRORES
// ======================================

app.use((error, req, res, next) => {

    if (res.headersSent) {
        return next(error);
    }

    console.error('[ERROR]', error.message);

    if (error.code === '23505') {

        return res.status(409).json({
            error: 'Ya existe un registro con esos datos.'
        });
    }

    if ([
        '23503',
        '23514',
        '22001',
        '22007',
        '22008',
        '22P02'
    ].includes(error.code)) {

        return res.status(400).json({
            error: 'Los datos ingresados no son válidos.'
        });
    }

    const status =
        Number.isInteger(error.status) &&
        error.status >= 400 &&
        error.status <= 599

            ? error.status
            : 500;

    res.status(status).json({
        error: status < 500
            ? error.message
            : 'Error interno del servidor.'
    });
});

// ======================================
// 17. INICIALIZACION GPS
// ======================================

let detenerGPS = () => {};

async function iniciar() {

    try {

        await db.query(
            'SELECT PostGIS_Version()'
        );

        if (typeof iniciarGPS !== 'function') {
            throw new Error(
                'src/gps.js no exporta iniciarGPS.'
            );
        }

        server.listen(port, '0.0.0.0', async () => {

            console.log('');
            console.log('================================');
            console.log('        CIVA TRACKER 2');
            console.log('================================');

            console.log(
                'PostgreSQL + PostGIS: conectado'
            );

            console.log('Socket.io: activo');
            console.log('Generación QR: activa');
            console.log('Escáner QR: activo');
            console.log('SegurSat: no conectado');

            console.log(
                `GPS simulado: ${
                    process.env.GPS_SIMULADO === 'true'
                        ? 'activado'
                        : 'desactivado'
                }`
            );

            console.log(
                `Servidor: ${
                    useSSL ? 'https' : 'http'
                }://localhost:${port}`
            );

            console.log('');
            console.log('Rutas disponibles:');
            console.log('Inicio: /');
            console.log('Login: /login');
            console.log('Administrador: /dashboard');
            console.log('Cliente: /en-vivo');
            console.log('Rastreo: /rastrear');
            console.log('================================');

            try {

                const detener = iniciarGPS(io);

                if (typeof detener === 'function') {
                    detenerGPS = detener;
                }

            } catch (error) {

                console.error(
                    '[GPS] Error de inicialización:',
                    error.message
                );
            }
        });

    } catch (error) {

        console.error(
            'No se pudo iniciar el sistema:',
            error.message
        );

        process.exit(1);
    }
}

// ======================================
// 18. ERRORES DEL SERVIDOR
// ======================================

server.on('error', error => {

    if (error.code === 'EADDRINUSE') {

        console.error(
            `El puerto ${port} está ocupado.`
        );

    } else {

        console.error(error.message);
    }

    process.exit(1);
});

// ======================================
// 19. CIERRE CONTROLADO
// ======================================

let cerrando = false;

function cerrar() {

    if (cerrando) return;

    cerrando = true;

    detenerGPS();

    io.close(() => {

        db.end().finally(() => {

            console.log(
                'Servidor CIVA Tracker detenido.'
            );

            process.exit(0);
        });
    });
}

process.once('SIGINT', cerrar);
process.once('SIGTERM', cerrar);

// ======================================
// 20. EJECUTAR SERVIDOR
// ======================================

iniciar();
