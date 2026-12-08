import { requireAuth, logout, obtenerUsuarioActual } from './auth.js';
import { initBackupButtons } from './backup.js';
import { migrarProductosAContenedores, migrarClientes } from './migraciones.js';
import { migrarConfiguraciones, aplicarTema, obtenerConfiguracion } from './configuracion.js';

if (requireAuth()) {
    iniciarApp();
}

function iniciarApp() {
    // Migraciones automáticas al iniciar
    migrarProductosAContenedores();
    migrarClientes();
    migrarConfiguraciones();

    // Aplicar tema guardado
    const config = obtenerConfiguracion();
    aplicarTema(config.ui?.tema);

    const usuarioActual = obtenerUsuarioActual();
    document.getElementById('usuario-actual').textContent = usuarioActual || 'Usuario';

    const avatar = document.getElementById('user-avatar');
    if (avatar && usuarioActual) {
        const iniciales = usuarioActual
            .split(/[\s._-]+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(p => p[0].toUpperCase())
            .join('');
        avatar.textContent = iniciales || usuarioActual[0]?.toUpperCase() || '?';
    }

    document.getElementById('btn-logout').addEventListener('click', logout);
    initBackupButtons();

    const RUTAS = {
    inventario:    { titulo: 'Inventario',    modulo: './modules/inventario.js' },
    contenedores:  { titulo: 'Contenedores',  modulo: './contenedores.js' },
    ventas:        { titulo: 'Ventas',        modulo: './modules/ventas.js' },
    fiados:        { titulo: 'Fiados',        modulo: './modules/fiados.js' },
    clientes:      { titulo: 'Clientes',      modulo: './clientes.js' },
    ofertas:       { titulo: 'Ofertas',       modulo: './modules/ofertas.js' },
    reportes:      { titulo: 'Reportes',      modulo: './modules/reportes.js' },
    cierres:       { titulo: 'Cierres de caja', modulo: './cierres.js' },
    auditoria:     { titulo: 'Auditoría',     modulo: './auditoria.js' },
    configuracion: { titulo: 'Configuración', modulo: './configuracion.js' }
};
    const RUTA_DEFECTO = 'inventario';

    async function navegar() {
        let hash = window.location.hash.replace('#', '').trim();

        if (!hash || !RUTAS[hash]) {
            hash = RUTA_DEFECTO;
            window.location.hash = `#${hash}`;
            return;
        }

        document.querySelectorAll('.nav-item').forEach((item) => {
            item.classList.toggle('activo', item.dataset.ruta === hash);
        });

        document.getElementById('header-titulo').textContent = RUTAS[hash].titulo;

        const contenedor = document.getElementById('contenido');
        contenedor.innerHTML = '<div class="cargando">Cargando módulo...</div>';

        try {
            const modulo = await import(RUTAS[hash].modulo);
            contenedor.innerHTML = '';
            if (typeof modulo.render === 'function') {
                modulo.render(contenedor);
            } else {
                contenedor.innerHTML = '<p class="error">El módulo no exporta una función render.</p>';
            }
        } catch (error) {
            console.error('Error al cargar módulo:', error);
            contenedor.innerHTML = `<p class="error">Error al cargar el módulo: ${error.message}</p>`;
        }
    }

    window.addEventListener('hashchange', navegar);
    navegar();
}