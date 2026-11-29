const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
    throw new Error(
        'DATABASE_URL no está configurada.'
    );
}

const pool = new Pool({

    connectionString: process.env.DATABASE_URL,

    max: 10,

    idleTimeoutMillis: 30000,

    connectionTimeoutMillis: 15000
});

pool.on('error', (error) => {

    console.error(
        '[POSTGRESQL] Error inesperado:',
        error.message
    );
});

module.exports = pool;