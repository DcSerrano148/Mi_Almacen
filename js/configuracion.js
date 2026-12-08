// Módulo de configuración centralizada del sistema
import {
    guardar,
    obtener,
    COLECCIONES
} from './storage.js';
import {
    escaparHtml,
    escaparAtributo,
    formatearFechaHora
} from './utils.js';

const CLAVE = 'configuracion';

const CONFIG_DEFECTO = {
    negocio: {
        nombre: 'Mi Almacén',
        eslogan: '',
        direccion: '',
        telefono: '',
        email: '',
        notas_pie: '¡Gracias por su compra!'
    },
    defaults: {
        moneda: 'USD',
        prefijo_producto: 'PROD',
        prefijo_cliente: 'CLI',
        prefijo_contenedor: 'CONT'
    },
    ui: {
        tema: 'claro'
    }
};

/* ============================================================
   API PÚBLICA
   ============================================================ */

export function obtenerConfiguracion() {
    const guardada = obtener(CLAVE, null);
    if (!guardada || typeof guardada !== 'object') {
        return clonar(CONFIG_DEFECTO);
    }
    return {
        negocio: { ...CONFIG_DEFECTO.negocio, ...(guardada.negocio || {}) },
        defaults: { ...CONFIG_DEFECTO.defaults, ...(guardada.defaults || {}) },
        ui: { ...CONFIG_DEFECTO.ui, ...(guardada.ui || {}) }
    };
}

export function guardarConfiguracion(config) {
    guardar(CLAVE, config);
    aplicarTema(config.ui?.tema);
}

export function obtenerMonedaPorDefecto() {
    return obtenerConfiguracion().defaults.moneda || 'USD';
}

export function obtenerPrefijo(tipo) {
    const config = obtenerConfiguracion();
    const mapa = {
        producto: config.defaults.prefijo_producto,
        cliente: config.defaults.prefijo_cliente,
        contenedor: config.defaults.prefijo_contenedor
    };
    return (mapa[tipo] || '').toUpperCase();
}

export function aplicarTema(tema) {
    const html = document.documentElement;
    if (tema === 'oscuro') {
        html.setAttribute('data-tema', 'oscuro');
    } else if (tema === 'auto') {
        const hora = new Date().getHours();
        const esNoche = hora >= 19 || hora < 7;
        html.setAttribute('data-tema', esNoche ? 'oscuro' : 'claro');
    } else {
        html.setAttribute('data-tema', 'claro');
    }
}

/* ============================================================
   MIGRACIÓN DESDE CONFIGURACIONES ANTIGUAS
   ============================================================ */

export function migrarConfiguraciones() {
    const FLAG = 'configuracion_migrada_v1';
    if (localStorage.getItem(FLAG) === 'true') return 0;

    let migrados = 0;
    const config = obtenerConfiguracion();

    // Migrar factura_config si existe
    const facturaConfig = obtener('factura_config', null);
    if (facturaConfig && typeof facturaConfig === 'object') {
        if (facturaConfig.nombre_negocio) config.negocio.nombre = facturaConfig.nombre_negocio;
        if (facturaConfig.eslogan) config.negocio.eslogan = facturaConfig.eslogan;
        if (facturaConfig.direccion) config.negocio.direccion = facturaConfig.direccion;
        if (facturaConfig.telefono) config.negocio.telefono = facturaConfig.telefono;
        if (facturaConfig.email) config.negocio.email = facturaConfig.email;
        if (facturaConfig.notas_pie) config.negocio.notas_pie = facturaConfig.notas_pie;
        migrados++;
    }

    if (migrados > 0) {
        guardarConfiguracion(config);
        console.log('📋 Configuraciones migradas al módulo central');
    }

    localStorage.setItem(FLAG, 'true');
    return migrados;
}

/* ============================================================
   UI
   ============================================================ */

export function render(container) {
    const config = obtenerConfiguracion();

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Configuración</h2>
                    <p class="modulo-descripcion">Ajustes generales del sistema. Todos los módulos leen de aquí.</p>
                </div>
                <div style="display:flex; gap:8px;">
                    <button id="btn-exportar-config" class="btn btn-secondary-modal">⬇ Exportar</button>
                    <button id="btn-importar-config" class="btn btn-secondary-modal">⬆ Importar</button>
                    <input type="file" id="input-config" accept=".json,application/json" hidden>
                </div>
            </div>
        </div>

        <div class="tarjeta">
            <h4 class="seccion-titulo">🏢 Datos del negocio</h4>
            <p class="texto-suave" style="font-size:13px; margin-bottom:16px;">
                Esta información aparece en las facturas, tickets y reportes impresos.
            </p>

            <form id="form-config">
                <div class="form-fila">
                    <div class="form-group">
                        <label>Nombre del negocio *</label>
                        <input type="text" name="nombre" required value="${escaparAtributo(config.negocio.nombre)}">
                    </div>
                    <div class="form-group">
                        <label>Eslogan (opcional)</label>
                        <input type="text" name="eslogan" value="${escaparAtributo(config.negocio.eslogan)}" placeholder="Ej: Distribución al por mayor">
                    </div>
                </div>
                <div class="form-group">
                    <label>Dirección</label>
                    <input type="text" name="direccion" value="${escaparAtributo(config.negocio.direccion)}" placeholder="Calle, número, ciudad">
                </div>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Teléfono</label>
                        <input type="text" name="telefono" value="${escaparAtributo(config.negocio.telefono)}" placeholder="+53 5512 3456">
                    </div>
                    <div class="form-group">
                        <label>Email</label>
                        <input type="email" name="email" value="${escaparAtributo(config.negocio.email)}" placeholder="contacto@almacen.com">
                    </div>
                </div>
                <div class="form-group">
                    <label>Notas al pie (facturas y tickets)</label>
                    <input type="text" name="notas_pie" value="${escaparAtributo(config.negocio.notas_pie)}">
                </div>

                <h4 class="seccion-titulo mt-6">⚙ Valores por defecto</h4>
                <p class="texto-suave" style="font-size:13px; margin-bottom:16px;">
                    Estos valores se usan en todos los formularios del sistema.
                </p>

                <div class="form-fila">
                    <div class="form-group">
                        <label>Moneda por defecto</label>
                        <select name="moneda">
                            <option value="USD" ${config.defaults.moneda === 'USD' ? 'selected' : ''}>USD — Dólar</option>
                            <option value="CUP" ${config.defaults.moneda === 'CUP' ? 'selected' : ''}>CUP — Peso cubano</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Prefijo de códigos de producto</label>
                        <input type="text" name="prefijo_producto" maxlength="10" value="${escaparAtributo(config.defaults.prefijo_producto)}" placeholder="PROD">
                        <small class="texto-suave">Ejemplo: PROD-001</small>
                    </div>
                </div>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Prefijo de códigos de cliente</label>
                        <input type="text" name="prefijo_cliente" maxlength="10" value="${escaparAtributo(config.defaults.prefijo_cliente)}" placeholder="CLI">
                        <small class="texto-suave">Ejemplo: CLI-001</small>
                    </div>
                    <div class="form-group">
                        <label>Prefijo de códigos de contenedor</label>
                        <input type="text" name="prefijo_contenedor" maxlength="10" value="${escaparAtributo(config.defaults.prefijo_contenedor)}" placeholder="CONT">
                        <small class="texto-suave">Ejemplo: CONT-2026-001</small>
                    </div>
                </div>

                <h4 class="seccion-titulo mt-6">🎨 Apariencia</h4>

                <div class="form-group">
                    <label>Tema de la interfaz</label>
                    <select name="tema">
                        <option value="claro" ${config.ui.tema === 'claro' ? 'selected' : ''}>Claro</option>
                        <option value="oscuro" ${config.ui.tema === 'oscuro' ? 'selected' : ''}>Oscuro</option>
                        <option value="auto" ${config.ui.tema === 'auto' ? 'selected' : ''}>Auto (oscuro de noche)</option>
                    </select>
                    <small class="texto-suave">Útil para trabajar de noche o con poca luz.</small>
                </div>

                <div class="modal-footer" style="margin-top: 24px;">
                    <button type="button" class="btn btn-secondary-modal" id="btn-restaurar">Restaurar valores por defecto</button>
                    <button type="submit" class="btn btn-primary">💾 Guardar configuración</button>
                </div>
            </form>
        </div>

        <div class="tarjeta mt-4">
            <h4 class="seccion-titulo">ℹ Información del sistema</h4>
            <div class="detalle-info">
                <div><span class="texto-suave">Versión:</span> v1.0</div>
                <div><span class="texto-suave">Modo:</span> Offline (localStorage)</div>
                <div><span class="texto-suave">Última actualización:</span> ${formatearFechaHora(new Date())}</div>
                <div><span class="texto-suave">Espacio usado:</span> <span id="espacio-usado">Calculando...</span></div>
            </div>
        </div>
    `;

    // Calcular espacio usado
    setTimeout(() => {
        let bytes = 0;
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key.startsWith('mi_almacen_') && key !== 'configuracion') continue;
            const valor = localStorage.getItem(key) || '';
            bytes += (key.length + valor.length) * 2;
        }
        const kb = bytes / 1024;
        const mb = kb / 1024;
        const texto = mb > 1 ? `${mb.toFixed(2)} MB` : `${kb.toFixed(1)} KB`;
        const el = document.getElementById('espacio-usado');
        if (el) el.textContent = texto;
    }, 100);

    // Guardar
    document.getElementById('form-config').addEventListener('submit', (e) => {
        e.preventDefault();
        const datos = Object.fromEntries(new FormData(e.target).entries());

        const nuevaConfig = {
            negocio: {
                nombre: (datos.nombre || '').trim() || 'Mi Almacén',
                eslogan: (datos.eslogan || '').trim(),
                direccion: (datos.direccion || '').trim(),
                telefono: (datos.telefono || '').trim(),
                email: (datos.email || '').trim(),
                notas_pie: (datos.notas_pie || '').trim()
            },
            defaults: {
                moneda: datos.moneda === 'CUP' ? 'CUP' : 'USD',
                prefijo_producto: (datos.prefijo_producto || 'PROD').toUpperCase().trim() || 'PROD',
                prefijo_cliente: (datos.prefijo_cliente || 'CLI').toUpperCase().trim() || 'CLI',
                prefijo_contenedor: (datos.prefijo_contenedor || 'CONT').toUpperCase().trim() || 'CONT'
            },
            ui: {
                tema: ['claro', 'oscuro', 'auto'].includes(datos.tema) ? datos.tema : 'claro'
            }
        };

        guardarConfiguracion(nuevaConfig);
        alert('✅ Configuración guardada correctamente.');
    });

    // Restaurar
    document.getElementById('btn-restaurar').addEventListener('click', () => {
        if (!confirm('¿Restaurar TODOS los valores por defecto?\n\nSe perderán los datos actuales del negocio y de apariencia.\n\nRecomendación: exporta la configuración primero.')) return;
        guardarConfiguracion(clonar(CONFIG_DEFECTO));
        alert('✅ Configuración restaurada. La página se recargará.');
        const cont = document.getElementById('contenido');
        if (cont) render(cont);
    });

    // Exportar
    document.getElementById('btn-exportar-config').addEventListener('click', () => {
        const config = obtenerConfiguracion();
        const json = JSON.stringify(config, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `configuracion_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
    });

    // Importar
    document.getElementById('btn-importar-config').addEventListener('click', () => {
        document.getElementById('input-config').click();
    });

    document.getElementById('input-config').addEventListener('change', (e) => {
        const archivo = e.target.files[0];
        if (!archivo) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const datos = JSON.parse(ev.target.result);
                if (!datos.negocio && !datos.defaults && !datos.ui) {
                    alert('Archivo de configuración inválido.');
                    return;
                }
                if (!confirm('¿Importar esta configuración? Los valores actuales serán reemplazados.')) return;
                guardarConfiguracion({
                    negocio: { ...CONFIG_DEFECTO.negocio, ...(datos.negocio || {}) },
                    defaults: { ...CONFIG_DEFECTO.defaults, ...(datos.defaults || {}) },
                    ui: { ...CONFIG_DEFECTO.ui, ...(datos.ui || {}) }
                });
                alert('✅ Configuración importada correctamente.');
                const cont = document.getElementById('contenido');
                if (cont) render(cont);
            } catch (err) {
                alert('Error al leer el archivo: ' + err.message);
            }
        };
        reader.readAsText(archivo);
        e.target.value = '';
    });
}

function clonar(obj) {
    return JSON.parse(JSON.stringify(obj));
}