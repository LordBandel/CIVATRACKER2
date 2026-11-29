const QRCode = require('qrcode');

// ==========================================
// URL PUBLICA DEL SISTEMA
// ==========================================

function urlPublica() {

    const valor = String(
        process.env.PUBLIC_APP_URL ||
        'http://localhost:3000'
    ).trim();

    const url = new URL(valor);

    if (!['http:', 'https:'].includes(url.protocol)) {

        throw new Error(
            'PUBLIC_APP_URL debe utilizar HTTP o HTTPS.'
        );
    }

    return url;
}

// ==========================================
// VALIDAR CODIGO DE ENCOMIENDA
// ==========================================

function validarCodigo(value) {

    const codigo = String(value || '')
        .trim()
        .toUpperCase();

    return /^[A-Z0-9-]{1,20}$/.test(codigo)
        ? codigo
        : null;
}

// ==========================================
// GENERAR ENLACE ACTUALIZADO
// ==========================================

function crearEnlace(codigo) {

    const valido = validarCodigo(codigo);

    if (!valido) {

        throw new Error(
            'Código de encomienda inválido.'
        );
    }

    const url = new URL(
        '/rastrear',
        urlPublica()
    );

    url.searchParams.set('codigo', valido);

    return url.toString();
}

// ==========================================
// GENERAR IMAGEN QR
// ==========================================

async function generarQR(codigo) {

    const enlace = crearEnlace(codigo);

    console.log('[QR] Enlace generado:', enlace);

    return QRCode.toBuffer(enlace, {

        type: 'png',

        width: 420,

        margin: 4,

        errorCorrectionLevel: 'M',

        color: {
            dark: '#000000',
            light: '#FFFFFF'
        }
    });
}

// ==========================================
// INTERPRETAR CODIGOS QR
// ==========================================

function interpretarQR(contenido) {

    const valor = String(contenido || '').trim();

    if (!valor) {
        return null;
    }

    // Formato antiguo.
    if (/^CIVA:/i.test(valor)) {

        return validarCodigo(
            valor.replace(/^CIVA:/i, '')
        );
    }

    // Código directo.
    if (!/^https?:\/\//i.test(valor)) {

        return validarCodigo(valor);
    }

    try {

        const url = new URL(valor);

        const host = url.hostname.toLowerCase();

        const esOrigenActual =
            url.origin === urlPublica().origin;

        const esCloudflare =
            url.protocol === 'https:' &&
            /^[a-z0-9-]+\.trycloudflare\.com$/.test(host);

        const esLocal =
            host === 'localhost' ||
            host === '127.0.0.1';

        if (
            !esOrigenActual &&
            !esCloudflare &&
            !esLocal
        ) {
            return null;
        }

        if (
            url.pathname.replace(/\/+$/, '') !==
            '/rastrear'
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

// ==========================================
// EXPORTACIONES
// ==========================================

module.exports = {
    crearEnlace,
    generarQR,
    interpretarQR
};