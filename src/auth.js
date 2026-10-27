const crypto = require('crypto');

// Valida el bearear y compara constantemente
function requireBearer(req, res, next) {
  if (req.session && req.session.user && req.session.user.rol === 'ADMIN') return next();
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  const expected = process.env.INGEST_TOKEN || '';

  if (scheme !== 'Bearer' || !token || !expected) {
    return res.status(401).json({ error: 'Token Bearer requerido' });
  }
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'Token inválido' });
  }
  next();
}

module.exports = { requireBearer };
