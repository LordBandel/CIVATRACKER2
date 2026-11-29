import { api } from './api.js';

export let usuario = null;

function normalizarUsuario(data) {
    const user = data?.user ?? null;

    if (!user || !user.id) {
        return null;
    }

    if (!['ADMIN', 'CLIENTE'].includes(user.rol)) {
        return null;
    }

    return {
        id: user.id,
        nombre: user.nombre || 'Usuario',
        rol: user.rol
    };
}

export function esAdmin() {
    return usuario?.rol === 'ADMIN';
}

export function inicioUsuario() {
    if (usuario?.rol === 'ADMIN') {
        return '/dashboard';
    }

    if (usuario?.rol === 'CLIENTE') {
        return '/en-vivo';
    }

    return '/login';
}

export async function verificarSesion() {
    usuario = null;

    try {
        const data = await api('/me');

        usuario = normalizarUsuario(data);

        console.log('[AUTH] Sesión válida:', Boolean(usuario));

        return usuario;

    } catch (error) {
        usuario = null;

        if (error.status === 401) {
            return null;
        }

        throw error;
    }
}

export async function login(email, password) {
    usuario = null;

    const data = await api('/login', 'POST', {
        email,
        password
    });

    const autenticado = normalizarUsuario(data);

    if (!autenticado) {
        throw new Error(
            'El servidor no devolvió un usuario válido.'
        );
    }

    // Comprobar que la cookie y la sesión realmente funcionan.
    const sesion = await verificarSesion();

    if (!sesion || sesion.id !== autenticado.id) {
        usuario = null;

        throw new Error(
            'No se pudo conservar la sesión. Verifica las cookies del navegador.'
        );
    }

    return usuario;
}

export async function logout() {
    await api('/logout', 'POST', {});

    usuario = null;

    window.location.replace('/login');
}