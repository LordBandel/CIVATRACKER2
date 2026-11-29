const QRCode = require('qrcode');

function urlPublica() {
    return new URL(
        process.env.PUBLIC_APP_URL ||
        'http://localhost:3000'
    );
}

function validarCodigo(value) {
    const codigo = String(value || '')
        .trim()
        .toUpperCase();

    if (!/^[A-Z0-9-]{1,20}$/.test(codigo)) {
        return null;
    }

    return codigo;
}

function crearEnlace(codigo) {
    const valido = validarCodigo(codigo);

    if (!valido) {
        throw new Error('Código de encomienda inválido.');
    }

    const url = new URL('/rastrear', urlPublica());

    url.searchParams.set('codigo', valido);

    return url.toString();
}

async function generarQR(codigo) {
    return QRCode.toBuffer(
        crearEnlace(codigo),
        {
            type: 'png',
            width: 420,
            margin: 4,
            errorCorrectionLevel: 'M',
            color: {
                dark: '#000000',
                light: '#FFFFFF'
            }
        }
    );
}

function interpretarQR(contenido) {

    const valor = String(contenido || '').trim();

    // Compatibilidad con códigos QR antiguos.
    if (/^CIVA:/i.test(valor)) {
        return validarCodigo(
            valor.replace(/^CIVA:/i, '')
        );
    }

    // Nuevos QR con enlace de seguimiento.
    try {
        const url = new URL(valor);

        if (
            url.origin !== urlPublica().origin ||
            url.pathname !== '/rastrear'
        ) {
            return null;
        }

        return validarCodigo(
            url.searchParams.get('codigo')
        );

    } catch {
        return null;
    }
}

module.exports = {
    crearEnlace,
    generarQR,
    interpretarQR
};