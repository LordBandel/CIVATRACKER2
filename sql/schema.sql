CREATE USER civa_user WITH PASSWORD 'prueba1';
CREATE DATABASE civa_tracker OWNER civa_user;

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE vehiculos (
    id            SERIAL PRIMARY KEY,
    placa         VARCHAR(10) NOT NULL UNIQUE,
    segursat_id   VARCHAR(50) UNIQUE,          -- ID de la unidad en SegurSat
    creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE encomiendas (
    id            SERIAL PRIMARY KEY,
    codigo        VARCHAR(20) NOT NULL UNIQUE,  -- código de seguimiento que ve el cliente
    descripcion   TEXT,
    origen        VARCHAR(80) NOT NULL,
    destino       VARCHAR(80) NOT NULL,
    estado        VARCHAR(20) NOT NULL DEFAULT 'EN_RUTA'
                  CHECK (estado IN ('REGISTRADA','EN_RUTA','ENTREGADA','INCIDENCIA')),
    vehiculo_id   INT REFERENCES vehiculos(id),
    creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE posiciones (
    id            BIGSERIAL PRIMARY KEY,
    encomienda_id INT NOT NULL REFERENCES encomiendas(id) ON DELETE CASCADE,
    geom          geometry(Point, 4326) NOT NULL,  -- Usa WGS84 que por lo que encontre en google es un estandar
    velocidad     NUMERIC(5,1),
    rumbo         NUMERIC(5,1),
    fuente        VARCHAR(10) NOT NULL DEFAULT 'MANUAL'
                  CHECK (fuente IN ('MANUAL','SEGURSAT')),
    fecha_gps     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_posiciones_geom ON posiciones USING GIST (geom);
CREATE INDEX idx_posiciones_encomienda_fecha ON posiciones (encomienda_id, fecha_gps DESC);

CREATE VIEW v_ultima_posicion AS
SELECT e.id AS encomienda_id, e.codigo, e.descripcion, e.origen, e.destino, e.estado,
       p.velocidad, p.rumbo, p.fuente, p.fecha_gps,
       ST_Y(p.geom) AS lat, ST_X(p.geom) AS lng
FROM encomiendas e
LEFT JOIN LATERAL (
    SELECT * FROM posiciones WHERE encomienda_id = e.id ORDER BY fecha_gps DESC LIMIT 1
) p ON true;

GRANT ALL ON ALL TABLES    IN SCHEMA public TO civa_user;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO civa_user;

INSERT INTO vehiculos (placa) VALUES ('ABC-123'), ('XYZ-789');

INSERT INTO encomiendas (codigo, descripcion, origen, destino, vehiculo_id) VALUES
 ('CIVA-0001', 'Caja de repuestos',  'Chiclayo', 'Lima',     1),
 ('CIVA-0002', 'Documentos legales', 'Chiclayo', 'Trujillo', 2);

INSERT INTO posiciones (encomienda_id, geom, velocidad, rumbo) VALUES
 (1, ST_SetSRID(ST_MakePoint(-79.8400, -6.7714), 4326), 0, 0),
 (2, ST_SetSRID(ST_MakePoint(-79.8400, -6.7714), 4326), 0, 0);