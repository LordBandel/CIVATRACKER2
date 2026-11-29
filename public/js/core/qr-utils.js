export function obtenerCodigo(value) {

    const contenido = String(value || '').trim();

    let codigo = contenido;

    if (/^CIVA:/i.test(contenido)) {

        codigo = contenido.replace(/^CIVA:/i, '');

    } else if (/^https?:\/\//i.test(contenido)) {

        try {
            const url = new URL(contenido);

            if (
                url.origin !== location.origin ||
                url.pathname !== '/rastrear'
            ) {
                return '';
            }

            codigo = url.searchParams.get('codigo') || '';

        } catch {
            return '';
        }
    }

    codigo = codigo.trim().toUpperCase();

    return /^[A-Z0-9-]{1,20}$/.test(codigo)
        ? codigo
        : '';
}