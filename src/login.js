const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const db = require('./db');

const isProd = process.env.NODE_ENV === 'production';

// Sesión (cookie firmada, solo accesible por el servidor)
const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 8 * 60 * 60 * 1000 }
});

// Respuesta 404 única para cualquiera que no sea admin
function notFound(_req, res) {
  res.status(404).type('html').send(
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>404 Not Found</title></head>' +
    '<body><h1>Not Found</h1><p>The requested URL was not found on this server.</p></body></html>'
  );
}

// Límite de intentos: 5 fallos por IP = timout de 15min
const fallos = new Map();
function bloqueado(ip) {
  const f = fallos.get(ip);
  if (!f) return false;
  if (Date.now() > f.hasta) { fallos.delete(ip); return false; }
  return f.n >= 5;
}
function registrarFallo(ip) {
  const f = fallos.get(ip) || { n: 0 };
  f.n++;
  f.hasta = Date.now() + 15 * 60 * 1000;
  fallos.set(ip, f);
}

// Rutas públicas: solo el login
const loginRouter = express.Router();
const VIEWS = path.join(__dirname, '..', 'views');

loginRouter.get('/login', (req, res) => {
  if (req.session.user && req.session.user.rol === 'ADMIN') return res.redirect('/panel');
  res.sendFile(path.join(VIEWS, 'login.html'));
});
loginRouter.get('/login.css', (_req, res) => res.sendFile(path.join(VIEWS, 'login.css')));

// Página de inicio pública
loginRouter.get('/', (_req, res) => res.sendFile(path.join(VIEWS, 'inicio.html')));
loginRouter.get('/inicio.css', (_req, res) => res.sendFile(path.join(VIEWS, 'inicio.css')));
loginRouter.use('/img', express.static(path.join(__dirname, '..', 'public', 'img')));

loginRouter.post('/login', async (req, res, next) => {
  try {
    if (bloqueado(req.ip)) return notFound(req, res);

    const email = String(req.body.email || '');
    const password = String(req.body.password || '');
    const { rows } = await db.query(
      `SELECT u.id, u.nombres, u.password_hash, r.nombre AS rol
         FROM usuarios u JOIN roles r ON r.id = u.rol_id
        WHERE lower(u.email) = lower($1) AND u.activo`,
      [email]
    );
    const u = rows[0];
    const ok = u && u.rol === 'ADMIN' && await bcrypt.compare(password, u.password_hash);

    if (!ok) { registrarFallo(req.ip); return notFound(req, res); }

    fallos.delete(req.ip);
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = { id: u.id, nombre: u.nombres, rol: u.rol };
      res.redirect('/panel');
    });
  } catch (e) { next(e); }
});

loginRouter.get('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));

// Guardia: todo lo que esté después de este middleware exige admin
function requireAdmin(req, res, next) {
  if (req.session.user && req.session.user.rol === 'ADMIN') return next();
  // Excepción: envío máquina a máquina con Bearer (la ruta valida el token)
  if (req.method === 'POST' && req.path === '/api/posiciones' && req.get('Authorization')) return next();
  notFound(req, res);
}

module.exports = { sessionMiddleware, loginRouter, requireAdmin };
