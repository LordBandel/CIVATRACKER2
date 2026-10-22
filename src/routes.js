const express = require('express');
const db = require('./db');
const { requireBearer } = require('./auth');

module.exports = function buildRouter(io) {
  const router = express.Router();

  // Última posicion de las encomiendas
  router.get('/encomiendas', async (_req, res, next) => {
    try {
      const { rows } = await db.query('SELECT * FROM v_ultima_posicion ORDER BY codigo');
      res.json(rows);
    } catch (e) { next(e); }
  });

  // Dibuja la ruta
  router.get('/encomiendas/:codigo/historial', async (req, res, next) => {
    try {
      const { rows } = await db.query(
        `SELECT ST_Y(p.geom) AS lat, ST_X(p.geom) AS lng, p.fecha_gps
           FROM posiciones p JOIN encomiendas e ON e.id = p.encomienda_id
          WHERE e.codigo = $1
          ORDER BY p.fecha_gps DESC LIMIT 500`,
        [req.params.codigo]
      );
      res.json(rows.reverse());
    } catch (e) { next(e); }
  });

  // Registrar una posición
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
         RETURNING fecha_gps`,
        [codigo, lat, lng, velocidad, rumbo]
      );
      if (!rows.length) return res.status(404).json({ error: `No existe la encomienda ${codigo}` });

      // Se transmite en tiempo real a todos los navegadores conectados
      const evento = { codigo, lat, lng, velocidad: Number(velocidad), rumbo: Number(rumbo), fecha_gps: rows[0].fecha_gps };
      io.emit('posicion:nueva', evento);
      res.status(201).json(evento);
    } catch (e) { next(e); }
  });

  return router;
};
