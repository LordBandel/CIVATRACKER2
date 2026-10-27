const express = require('express');
const db = require('./db');
const { requireBearer } = require('./auth');

module.exports = function buildRouter(io) {
  const router = express.Router();

  // Si el usuario es CLIENTE devuelve su id (para filtrar); si es ADMIN devuelve null (sin filtro)
  const filtroCliente = (req) => (req.session.user.rol === 'CLIENTE' ? req.session.user.id : null);

  // Datos de la sesión (el panel los usa para ocultar controles de admin)
  router.get('/me', (req, res) => {
    const { nombre, rol } = req.session.user;
    res.json({ nombre, rol });
  });

  // Encomiendas con su última posición: el admin ve todas, el cliente solo las suyas
  router.get('/encomiendas', async (req, res, next) => {
    try {
      const { rows } = await db.query(
        `SELECT v.*
           FROM v_ultima_posicion v
           JOIN encomiendas e ON e.id = v.encomienda_id
          WHERE ($1::int IS NULL OR e.cliente_id = $1)
          ORDER BY v.codigo`,
        [filtroCliente(req)]
      );
      res.json(rows);
    } catch (e) { next(e); }
  });

  // Historial de recorrido (un cliente no puede pedir el de una encomienda ajena)
  router.get('/encomiendas/:codigo/historial', async (req, res, next) => {
    try {
      const { rows } = await db.query(
        `SELECT ST_Y(p.geom) AS lat, ST_X(p.geom) AS lng, p.fecha_gps
           FROM posiciones p JOIN encomiendas e ON e.id = p.encomienda_id
          WHERE e.codigo = $1 AND ($2::int IS NULL OR e.cliente_id = $2)
          ORDER BY p.fecha_gps DESC LIMIT 500`,
        [req.params.codigo, filtroCliente(req)]
      );
      res.json(rows.reverse());
    } catch (e) { next(e); }
  });

  // Registrar una posición (admin con sesión, o un sistema con token Bearer)
  router.post('/posiciones', requireBearer, async (req, res, next) => {
    try {
      const { codigo, velocidad = 0, rumbo = 0 } = req.body;
      const lat = Number(req.body.lat);
      const lng = Number(req.body.lng);

      if (!codigo || !Number.isFinite(lat) || !Number.isFinite(lng) ||
          lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({ error: 'Datos inválidos: codigo, lat (-90..90) y lng (-180..180) son obligatorios' });
      }

      const { rows } = await db.query(
        `INSERT INTO posiciones (encomienda_id, geom, velocidad, rumbo, fuente)
         SELECT id, ST_SetSRID(ST_MakePoint($3, $2), 4326), $4, $5, 'MANUAL'
           FROM encomiendas WHERE codigo = $1
         RETURNING fecha_gps,
                   (SELECT cliente_id FROM encomiendas WHERE codigo = $1) AS cliente_id`,
        [codigo, lat, lng, velocidad, rumbo]
      );
      if (!rows.length) return res.status(404).json({ error: `No existe la encomienda ${codigo}` });

      const evento = { codigo, lat, lng, velocidad: Number(velocidad), rumbo: Number(rumbo), fecha_gps: rows[0].fecha_gps };

      // Tiempo real: a los admins y solo al dueño de la encomienda
      io.to('admin').emit('posicion:nueva', evento);
      if (rows[0].cliente_id) io.to(`cliente:${rows[0].cliente_id}`).emit('posicion:nueva', evento);

      res.status(201).json(evento);
    } catch (e) { next(e); }
  });

  return router;
};