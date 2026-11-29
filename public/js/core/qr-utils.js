export function obtenerCodigo(value) {

    const contenido = String(value || '').trim();

    if (!contenido) {
        return '';
    }

    let codigo = contenido;

    // ==========================================
    // FORMATO QR ANTIGUO: CIVA:CIVA-0006
    // ==========================================

    if (/^CIVA:/i.test(contenido)) {

        codigo = contenido.replace(/^CIVA:/i, '');

    // ==========================================
    // FORMATO QR CON URL
    // ==========================================

    } else if (/^https?:\/\//i.test(contenido)) {

        try {

            const url = new URL(contenido);

            const host = url.hostname.toLowerCase();

            const esOrigenActual =
                url.origin === window.location.origin;

            const esCloudflare =
                url.protocol === 'https:' &&
                /^[a-z0-9-]+\.trycloudflare\.com$/.test(host);

            const esLocal =
                host === 'localhost' ||
                host === '127.0.0.1';

            // Solo interpretar formatos conocidos.
            if (
                !esOrigenActual &&
                !esCloudflare &&
                !esLocal
            ) {
                return '';
            }

            // Validar ruta de seguimiento.
            if (
                url.pathname.replace(/\/+$/, '') !==
                '/rastrear'
            ) {
                return '';
            }

            codigo =
                url.searchParams.get('codigo') || '';

        } catch {
            return '';
        }
    }

    // ==========================================
    // NORMALIZAR Y VALIDAR CODIGO
    // ==========================================

    codigo = codigo.trim().toUpperCase();

    return /^[A-Z0-9-]{1,20}$/.test(codigo)
        ? codigo
        : '';
}