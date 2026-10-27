require('dotenv').config();
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const express = require('express');
const helmet = require('helmet');
const { Server } = require('socket.io');
const db = require('./src/db');
const buildRouter = require('./src/routes');

const isProd = process.env.NODE_ENV === 'production';
const useSSL = !!(process.env.SSL_KEY_PATH && process.env.SSL_CERT_PATH);

const app = express();

//seguridad para los headers de http
app.use(helmet({
  hsts: isProd,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https://server.arcgisonline.com'],
      connectSrc: ["'self'", 'ws:', 'wss:'],
      upgradeInsecureRequests: isProd ? [] : null
    }
  }
}));
app.use(express.json({ limit: '10kb' }));

const { sessionMiddleware, loginRouter, requireLogin } = require('./src/login');
app.use(express.urlencoded({ extended: false }));
app.use(sessionMiddleware);
app.use(loginRouter);   // /login y /logout
app.use(requireLogin);  // desde aquí, todo exige admin
app.get('/panel', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// Archivos estáticos (Leaflet se sirve local desde node_modules) 
app.use('/vendor/leaflet', express.static(path.join(__dirname, 'node_modules/leaflet/dist')));
app.use(express.static(path.join(__dirname, 'public')));

// Servidor HTTP/HTTPS + Socket.io
const server = useSSL
  ? https.createServer({
      key: fs.readFileSync(process.env.SSL_KEY_PATH),
      cert: fs.readFileSync(process.env.SSL_CERT_PATH)
    }, app)
  : http.createServer(app);

const io = new Server(server);
io.engine.use(sessionMiddleware);
io.use((socket, next) => {
  const u = socket.request.session && socket.request.session.user;
    u ? next() : next(new Error('404'));
});
io.on('connection', (socket) => {
const u = socket.request.session.user;
socket.join(u.rol === 'ADMIN' ? 'admin' : `cliente:${u.id}`);
  console.log('Cliente conectado:', socket.id);
});

app.use('/api', buildRouter(io));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

const port = useSSL ? (process.env.HTTPS_PORT || 443) : (process.env.PORT || 3000);
server.listen(port, async () => {
  try { await db.query('SELECT PostGIS_Version()'); console.log('PostgreSQL + PostGIS OK'); }
  catch (e) { console.error('No se pudo conectar a PostGIS:', e.message); }
  console.log(`CIVA Tracker en ${useSSL ? 'https' : 'http'}://localhost:${port}`);
});

if (useSSL) {
  http.createServer((req, res) => {
    res.writeHead(301, { Location: `https://${req.headers.host}${req.url}` });
    res.end();
  }).listen(80);
}
