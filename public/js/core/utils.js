export const $ = id => document.getElementById(id);

export const enc = value =>
    encodeURIComponent(String(value ?? ''));

export const params = new URLSearchParams(location.search);

export const pathname =
    location.pathname.replace(/\/+$/, '') || '/';

export function on(id, event, callback) {
    $(id)?.addEventListener(event, callback);
}

export function esc(value) {
    return String(value ?? '').replace(
        /[&<>"']/g,
        c => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]
    );
}

export function fecha(value) {
    if (!value) return 'Sin información';

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? 'Sin información'
        : date.toLocaleString('es-PE');
}

export function formData(form) {
    return Object.fromEntries(new FormData(form).entries());
}

export function lista(data) {
    if (!Array.isArray(data)) {
        throw new Error('El servidor no devolvió una lista válida.');
    }

    return data;
}

export function etaText(envio) {
    if (envio.eta_demo_segundos == null) {
        return 'No disponible';
    }

    const segundos = Number(envio.eta_demo_segundos);

    if (!Number.isFinite(segundos)) return 'No disponible';

    if (segundos <= 0) return 'Fin del recorrido simulado';

    return new Date(Date.now() + segundos * 1000)
        .toLocaleTimeString('es-PE') + ' (demo)';
}

export function puntoGPS(data) {
    if (data.lat == null || data.lng == null) return null;

    const lat = Number(data.lat);
    const lng = Number(data.lng);

    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
    ) {
        return null;
    }

    return [lat, lng];
}