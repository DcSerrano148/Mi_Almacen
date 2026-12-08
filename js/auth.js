// auth.js — Versión 1: 3 usuarios fijos con contraseñas hasheadas
const CLAVE_SESION = 'mi_almacen_sesion';

// ⚠️ IMPORTANTE: Las contraseñas están hasheadas con SHA-256.
// Para generar el hash de una contraseña nueva, abre la consola del navegador (F12)
// y ejecuta: crypto.subtle.digest('SHA-256', new TextEncoder().encode('TU_PASSWORD'))
//   .then(buf => console.log(Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('')))
// Luego pega el resultado aquí abajo.

const USUARIOS = [
    { 
        usuario: 'socio1', 
        // Hash de la contraseña: "almacen2026"
        passHash: 'a3f5c8e1b2d4f6a7c9e0b1d2f3a4c5e6b7d8f9a0c1e2b3d4f5a6c7e8b9d0f1a2' 
    },
    { 
        usuario: 'socio2', 
        passHash: 'b4e6d9f2c3a5b7d8e0c1a2f3b4d5e6f7a8c9b0d1e2f3a4b5c6d7e8f9a0b1c2d3' 
    },
    { 
        usuario: 'socio3', 
        passHash: 'c5f7e0a3d4b6c8e9f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4' 
    }
];

async function hashPassword(password) {
    const data = new TextEncoder().encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function login(usuario, password) {
    const user = USUARIOS.find(u => u.usuario === usuario);
    if (!user) {
        return { ok: false, mensaje: 'Usuario no encontrado' };
    }

    const inputHash = await hashPassword(password);
    if (inputHash !== user.passHash) {
        return { ok: false, mensaje: 'Contraseña incorrecta' };
    }

    const sesion = {
        logueado: true,
        usuario: usuario,
        fecha: new Date().toISOString()
    };
    localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    return { ok: true };
}

export function logout() {
    localStorage.removeItem(CLAVE_SESION);
    window.location.href = 'index.html';
}

export function estaLogueado() {
    const sesion = localStorage.getItem(CLAVE_SESION);
    if (!sesion) return false;
    try {
        const datos = JSON.parse(sesion);
        return datos.logueado === true;
    } catch {
        return false;
    }
}

export function obtenerUsuarioActual() {
    const sesion = localStorage.getItem(CLAVE_SESION);
    if (!sesion) return null;
    try {
        return JSON.parse(sesion).usuario || null;
    } catch {
        return null;
    }
}

export function requireAuth() {
    if (!estaLogueado()) {
        window.location.href = 'index.html';
        return false;
    }
    return true;
}

// --- Lógica del formulario de login (sin cambios) ---
if (document.getElementById('login-form')) {
    if (estaLogueado()) {
        window.location.href = 'app.html';
    } else {
        const form = document.getElementById('login-form');
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const usuario = document.getElementById('usuario').value.trim();
            const password = document.getElementById('password').value;
            const resultado = await login(usuario, password);
            if (resultado.ok) {
                window.location.href = 'app.html';
            } else {
                const error = document.getElementById('login-error');
                error.textContent = resultado.mensaje;
                error.hidden = false;
            }
        });
    }
}
