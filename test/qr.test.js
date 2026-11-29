require('dotenv').config();

const assert = require('node:assert/strict');
const { test } = require('node:test');

const { PNG } = require('pngjs');
const jsQR = require('jsqr');

const {
    generarQR,
    crearEnlace,
    interpretarQR
} = require('../src/qr');

test('Generar y decodificar un QR real', async () => {

    const codigo = 'CIVA-0003';

    const buffer = await generarQR(codigo);

    const imagen = PNG.sync.read(buffer);

    const resultado = jsQR(
        new Uint8ClampedArray(imagen.data),
        imagen.width,
        imagen.height
    );

    assert.ok(resultado, 'El QR debe ser escaneable.');

    assert.equal(
        resultado.data,
        crearEnlace(codigo)
    );

    assert.equal(
        interpretarQR(resultado.data),
        codigo
    );

    console.log('QR decodificado:', resultado.data);
});

test('Rechazar códigos QR externos', () => {

    assert.equal(
        interpretarQR('https://example.com/rastrear?codigo=CIVA-0003'),
        null
    );
});

test('Aceptar el formato QR anterior', () => {

    assert.equal(
        interpretarQR('CIVA:CIVA-0003'),
        'CIVA-0003'
    );
});