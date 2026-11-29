export async function api(endpoint, method = 'GET', body) {
    const url = `/api${endpoint}`;

    let response;

    try {
        response = await fetch(url, {
            method,
            credentials: 'same-origin',
            cache: 'no-store',
            headers: {
                Accept: 'application/json',
                ...(body !== undefined
                    ? { 'Content-Type': 'application/json' }
                    : {})
            },
            ...(body !== undefined
                ? { body: JSON.stringify(body) }
                : {})
        });
    } catch {
        throw new Error('No se pudo conectar con el servidor.');
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw Object.assign(
            new Error(data?.error || `Error HTTP ${response.status}`),
            { status: response.status }
        );
    }

    if (response.status === 204) return null;

    if (data === null) {
        throw new Error(`Respuesta inválida de ${url}`);
    }

    return data;
}