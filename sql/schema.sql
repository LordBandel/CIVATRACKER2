-- CIVA Tracker v2
-- Ejecutenlo encima de la anterior, no pasa nada

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- solo para generar hashes de las claves de prueba

DROP VIEW  IF EXISTS v_ultima_posicion;
DROP TABLE IF EXISTS posiciones, encomiendas, conductores, clientes, usuarios, roles, vehiculos CASCADE;

-- 1) Tipos de usuario (solo quienes tienen cuenta en la web)
CREATE TABLE roles (
    id      SMALLINT PRIMARY KEY,
    nombre  VARCHAR(20) NOT NULL UNIQUE
);
INSERT INTO roles (id, nombre) VALUES (1, 'ADMIN'), (2, 'CLIENTE');


-- 2) Vehículos
CREATE TABLE vehiculos (
    id           SERIAL PRIMARY KEY,
    placa        VARCHAR(10) NOT NULL UNIQUE,
    marca        VARCHAR(40),
    modelo       VARCHAR(40),
    segursat_id  VARCHAR(50) UNIQUE,
    activo       BOOLEAN NOT NULL DEFAULT true,
    creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- 3) Usuarios
CREATE TABLE usuarios (
    id             SERIAL PRIMARY KEY,
    rol_id         SMALLINT NOT NULL REFERENCES roles(id),
    nombres        VARCHAR(80)  NOT NULL,
    apellidos      VARCHAR(80)  NOT NULL,
    dni            CHAR(8)      NOT NULL UNIQUE CHECK (dni ~ '^[0-9]{8}$'),
    email          VARCHAR(120) NOT NULL,
    telefono       VARCHAR(15) NOT NULL,
    password_hash  VARCHAR(100) NOT NULL,        -- hash bcrypt, nunca la clave
    activo         BOOLEAN NOT NULL DEFAULT true,
    creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (id, rol_id)                          -- permite validar el rol en clientes
);
CREATE UNIQUE INDEX uq_usuarios_email ON usuarios (lower(email));

-- Usuarios con rol cliente
CREATE TABLE clientes (
    usuario_id  INT PRIMARY KEY,
    rol_id      SMALLINT NOT NULL DEFAULT 2 CHECK (rol_id = 2),
    ruc         CHAR(11) UNIQUE CHECK (ruc ~ '^[0-9]{11}$'),   -- opcional
    FOREIGN KEY (usuario_id, rol_id) REFERENCES usuarios (id, rol_id) ON DELETE CASCADE
);


-- 4) Conductores (no los catalogo como usuarios del sistema, únicamente se usara para fichas informativas)
CREATE TABLE conductores (
    id                  SERIAL PRIMARY KEY,
    nombres             VARCHAR(80) NOT NULL,
    apellidos           VARCHAR(80) NOT NULL,
    dni                 CHAR(8)     NOT NULL UNIQUE CHECK (dni ~ '^[0-9]{8}$'),
    telefono            VARCHAR(15),
    licencia            VARCHAR(12) NOT NULL UNIQUE,
    categoria_licencia  VARCHAR(10),
    licencia_vence      DATE,
    vehiculo_id         INT REFERENCES vehiculos(id),       -- flota asignada
    activo              BOOLEAN NOT NULL DEFAULT true,
    creado_en           TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- 5) Encomiendas, "codigo" es el código de seguimiento que posteriormente se codifica en QR
CREATE TABLE encomiendas (
    id                     SERIAL PRIMARY KEY,
    codigo                 VARCHAR(20) NOT NULL UNIQUE,
    descripcion            TEXT,
    origen                 VARCHAR(80) NOT NULL,
    destino                VARCHAR(80) NOT NULL,
    peso_kg                NUMERIC(8,2) CHECK (peso_kg > 0),
    estado                 VARCHAR(20) NOT NULL DEFAULT 'REGISTRADA'
                           CHECK (estado IN ('REGISTRADA','EN_RUTA','ENTREGADA','INCIDENCIA')),
    destinatario_nombre    VARCHAR(120),
    destinatario_telefono  VARCHAR(15),
    cliente_id             INT NOT NULL REFERENCES clientes(usuario_id),     -- remitente
    conductor_id           INT REFERENCES conductores(id),
    vehiculo_id            INT REFERENCES vehiculos(id),
    fecha_admision         TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_entrega          TIMESTAMPTZ
);
CREATE INDEX idx_encomiendas_cliente   ON encomiendas (cliente_id);
CREATE INDEX idx_encomiendas_conductor ON encomiendas (conductor_id);


-- 6) Posiciones GPS
CREATE TABLE posiciones (
    id             BIGSERIAL PRIMARY KEY,
    encomienda_id  INT NOT NULL REFERENCES encomiendas(id) ON DELETE CASCADE,
    geom           geometry(Point, 4326) NOT NULL,   -- Usa WGS84 que por lo que encontre en google es un estandar
    velocidad      NUMERIC(5,1),
    rumbo          NUMERIC(5,1),
    fuente         VARCHAR(10) NOT NULL DEFAULT 'MANUAL' CHECK (fuente IN ('MANUAL','SEGURSAT')),
    fecha_gps      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_posiciones_geom ON posiciones USING GIST (geom);
CREATE INDEX idx_posiciones_encomienda_fecha ON posiciones (encomienda_id, fecha_gps DESC);

-- 7) Esto utiliza la web para la posicion
CREATE VIEW v_ultima_posicion AS
SELECT e.id AS encomienda_id, e.codigo, e.descripcion, e.origen, e.destino, e.estado,
       e.peso_kg, e.destinatario_nombre,
       c.nombres || ' ' || c.apellidos AS conductor,
       c.telefono AS conductor_telefono,
       v.placa,
       p.velocidad, p.rumbo, p.fuente, p.fecha_gps,
       ST_Y(p.geom) AS lat, ST_X(p.geom) AS lng
FROM encomiendas e
LEFT JOIN conductores c ON c.id = e.conductor_id
LEFT JOIN vehiculos   v ON v.id = e.vehiculo_id
LEFT JOIN LATERAL (
    SELECT * FROM posiciones WHERE encomienda_id = e.id ORDER BY fecha_gps DESC LIMIT 1
) p ON true;


-- 8) Permisos para el usuario de la aplicación
GRANT ALL ON ALL TABLES    IN SCHEMA public TO civa_user;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO civa_user;


-- 9) Datos de prueba (clave de los usuarios: Prueba123!)
INSERT INTO vehiculos (placa, marca, modelo) VALUES
 ('ABC-123', 'Volvo',   'FH'),
 ('XYZ-789', 'Hyundai', 'HD78');

INSERT INTO usuarios (rol_id, nombres, apellidos, dni, email, telefono, password_hash) VALUES
 (1, 'Admin',  'CIVA',   '70000001', 'admin@civa.pe',   '900000001', crypt('admin123', gen_salt('bf'))),
 (2, 'Sandy',  'Ampuero', '70000002', 'Saa@mail.com',  '900000002', crypt('Pruebasandy', gen_salt('bf'))),
 (2, 'Rodrigo', 'Ruiz',  '70000003', 'Rdr@mail.com', '900000003', crypt('Pruebarodrigo', gen_salt('bf')));

INSERT INTO clientes (usuario_id) VALUES
 (2),
 (3);

INSERT INTO conductores (nombres, apellidos, dni, telefono, licencia, categoria_licencia, licencia_vence, vehiculo_id) VALUES
 ('Luis', 'Bazán',   '77777777', '900000004', 'Q12345678', 'A-IIIc', '2028-05-30', 1),
 ('Cristopher', 'Cueva', '88888888', '900000005', 'Q87654321', 'A-IIb',  '2027-11-15', 2);

INSERT INTO encomiendas (codigo, descripcion, origen, destino, peso_kg, estado,
                         destinatario_nombre, destinatario_telefono, cliente_id, conductor_id, vehiculo_id) VALUES
 ('CIVA-0001', 'Caja de repuestos',  'Chiclayo', 'Lima',     12.5, 'EN_RUTA', 'Alberto Zegarra',  '911111111', 2, 1, 1),
 ('CIVA-0002', 'Documentos legales', 'Chiclayo', 'Trujillo',  1.2, 'EN_RUTA', 'Daniel Mendoza', '922222222', 3, 2, 2);

INSERT INTO posiciones (encomienda_id, geom, velocidad, rumbo) VALUES
 (1, ST_SetSRID(ST_MakePoint(-79.8400, -6.7714), 4326), 0, 0),
 (2, ST_SetSRID(ST_MakePoint(-79.8400, -6.7714), 4326), 0, 0);
