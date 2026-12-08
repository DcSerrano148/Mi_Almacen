const CLAVE_SESION = 'mi_almacen_sesion';

export function login(usuario, password) {
    if (password !== '1234') {
        return { ok: false, mensaje: 'Credenciales incorrectas' };
    }
    const sesion = {
        logueado: true,
        usuario,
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

if (document.getElementById('login-form')) {
    if (estaLogueado()) {
        window.location.href = 'app.html';
    } else {
        const form = document.getElementById('login-form');
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const usuario = document.getElementById('usuario').value.trim();
            const password = document.getElementById('password').value;
            const resultado = login(usuario, password);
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