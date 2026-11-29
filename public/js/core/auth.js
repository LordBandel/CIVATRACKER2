
import { api } from './api.js';

export let usuario = null;

// ======================================
// NORMALIZAR RESPUESTA DEL BACKEND
// ======================================

function normalizarUsuario(data) {

    if (!data || typeof data !== 'object') {
        return null;
    }

    const user = Object.prototype.hasOwnProperty.call(data, 'user')
        ? data.user
        : data;

    if (!user || !user.id) {
        return null;
    }

    const rol = String(user.rol || '')
        .trim()
        .toUpperCase();

    if (!['ADMIN', 'CLIENTE'].includes(rol)) {
        return null;
    }

    return {
        id: user.id,
        nombre: user.nombre || user.nombres || 'Usuario',
        rol
    };
}

// ======================================
// VALIDAR ROL
// ======================================

export function esAdmin() {
    return usuario?.rol === 'ADMIN';
}

// ======================================
// OBTENER PANEL SEGUN EL ROL
// ======================================

export function inicioUsuario() {

    if (usuario?.rol === 'ADMIN') {
        return '/dashboard';
    }

    if (usuario?.rol === 'CLIENTE') {
        return '/en-vivo';
    }

    return '/login';
}

// ======================================
// VERIFICAR SESION
// ======================================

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

// ======================================
// INICIAR SESION
// ======================================

export async function login(email, password) {

    usuario = null;

    const data = await api('/login', 'POST', {
        email: email.trim(),
        password
    });

    const autenticado = normalizarUsuario(data);

    if (!autenticado) {
        throw new Error(
            'El servidor no devolvió un usuario válido.'
        );
    }

    // Verificar que la cookie de sesión fue almacenada.

    const sesion = await verificarSesion();

    if (
        !sesion ||
        String(sesion.id) !== String(autenticado.id) ||
        sesion.rol !== autenticado.rol
    ) {
        usuario = null;

        throw new Error(
            'No se pudo conservar la sesión del usuario.'
        );
    }

    console.log('[AUTH] Login exitoso:', usuario.rol);
    console.log('[AUTH] Destino:', inicioUsuario());

    return usuario;
}

// ======================================
// CERRAR SESION
// ======================================

export async function logout() {

    await api('/logout', 'POST', {});

    usuario = null;

    window.location.replace('/login');
}
