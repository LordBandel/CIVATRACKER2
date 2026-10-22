const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on('error', (err) => console.error('Error inesperado en PostgreSQL:', err.message));
module.exports = pool;
