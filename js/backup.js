// Sistema de respaldo completo en JSON
import { obtenerUsuarioActual } from './auth.js';

const PREFIJO = 'mi_almacen_';
const CLAVE_ULTIMO_BACKUP = PREFIJO + 'ultimo_backup';
// No exportamos la sesión para no forzar el login del usuario que hizo el backup
const CLAVES_EXCLUIDAS = [PREFIJO + 'sesion', CLAVE_ULTIMO_BACKUP];

export function exportarBackup() {
    const datos = {};
    const clavesExportadas = [];

    for (let i = 0; i < localStorage.length; i++) {
        const clave = localStorage.key(i);
        if (!clave.startsWith(PREFIJO)) continue;
        if (CLAVES_EXCLUIDAS.includes(clave)) continue;
        try {
            datos[clave] = JSON.parse(localStorage.getItem(clave));
            clavesExportadas.push(clave);
        } catch {
            datos[clave] = localStorage.getItem(clave);
            clavesExportadas.push(clave);
        }
    }

    const backup = {
        app: 'Mi Almacén',
        version: '1.0',
        fecha_exportacion: new Date().toISOString(),
        usuario: obtenerUsuarioActual() || 'desconocido',
        claves: clavesExportadas,
        datos
    };

    const contenido = JSON.stringify(backup, null, 2);
    const blob = new Blob([contenido], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
    a.href = url;
    a.download = `backup_mi_almacen_${ts}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    localStorage.setItem(CLAVE_ULTIMO_BACKUP, new Date().toISOString());

    const resumen = clavesExportadas.map(k => {
        const v = datos[k];
        const tam = Array.isArray(v) ? `${v.length} ítems` : 'objeto';
        return `• ${k.replace(PREFIJO, '')}: ${tam}`;
    }).join('\n');

    mostrarToast(`Backup exportado\n${resumen}`, 'exito', 5000);
}

export function importarBackup(archivo) {
    return new Promise((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = (e) => {
            try {
                const backup = JSON.parse(e.target.result);

                if (!backup.datos || typeof backup.datos !== 'object') {
                    reject(new Error('El archivo no tiene el formato esperado (falta "datos").'));
                    return;
                }

                const claves = Object.keys(backup.datos).filter(k => !CLAVES_EXCLUIDAS.includes(k));
                if (claves.length === 0) {
                    reject(new Error('El backup está vacío.'));
                    return;
                }

                const resumen = claves.map(k => {
                    const v = backup.datos[k];
                    const tam = Array.isArray(v) ? `${v.length} ítems` : 'objeto';
                    return `• ${k.replace(PREFIJO, '')}: ${tam}`;
                }).join('\n');

                const mensaje =
                    `¿Restaurar este backup?\n\n` +
                    `Fecha:  ${backup.fecha_exportacion || 'desconocida'}\n` +
                    `Usuario: ${backup.usuario || 'desconocido'}\n\n` +
                    `Contenido a restaurar:\n${resumen}\n\n` +
                    `⚠ ATENCIÓN: esto REEMPLAZARÁ todos los datos actuales.\n` +
                    `¿Deseas continuar?`;

                if (!confirm(mensaje)) {
                    resolve(false);
                    return;
                }

                // Borrar datos actuales (excepto sesión y último backup)
                const clavesActuales = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const clave = localStorage.key(i);
                    if (clave.startsWith(PREFIJO) && !CLAVES_EXCLUIDAS.includes(clave)) {
                        clavesActuales.push(clave);
                    }
                }
                clavesActuales.forEach(k => localStorage.removeItem(k));

                // Restaurar
                let restauradas = 0;
                for (const [clave, valor] of Object.entries(backup.datos)) {
                    if (CLAVES_EXCLUIDAS.includes(clave)) continue;
                    try {
                        if (typeof valor === 'string') {
                            localStorage.setItem(clave, valor);
                        } else {
                            localStorage.setItem(clave, JSON.stringify(valor));
                        }
                        restauradas++;
                    } catch (err) {
                        console.error(`Error restaurando ${clave}:`, err);
                    }
                }

                mostrarToast(`Backup restaurado: ${restauradas} colecciones. Recargando...`, 'exito', 2000);
                setTimeout(() => window.location.reload(), 1500);
                resolve(true);
            } catch (err) {
                reject(new Error('El archivo no es un JSON válido o está corrupto: ' + err.message));
            }
        };
        lector.onerror = () => reject(new Error('No se pudo leer el archivo.'));
        lector.readAsText(archivo);
    });
}

export function obtenerFechaUltimoBackup() {
    const fecha = localStorage.getItem(CLAVE_ULTIMO_BACKUP);
    return fecha ? new Date(fecha) : null;
}

function mostrarToast(mensaje, tipo = 'exito', duracion = 3500) {
    const aviso = document.createElement('div');
    aviso.className = `toast toast-${tipo}`;
    aviso.style.whiteSpace = 'pre-line';
    aviso.textContent = mensaje;
    document.body.appendChild(aviso);
    setTimeout(() => aviso.remove(), duracion);
}

function mostrarToastError(mensaje) {
    mostrarToast(mensaje, 'error', 5000);
}

export function initBackupButtons() {
    const btnExportar = document.getElementById('btn-exportar-backup');
    const btnImportar = document.getElementById('btn-importar-backup');
    const inputArchivo = document.getElementById('input-importar-backup');

    if (btnExportar) {
        btnExportar.addEventListener('click', () => {
            try {
                exportarBackup();
            } catch (err) {
                mostrarToastError('Error al exportar: ' + err.message);
            }
        });
    }

    if (btnImportar && inputArchivo) {
        btnImportar.addEventListener('click', () => inputArchivo.click());
        inputArchivo.addEventListener('change', async (e) => {
            const archivo = e.target.files[0];
            if (!archivo) return;
            try {
                await importarBackup(archivo);
            } catch (err) {
                mostrarToastError(err.message);
            }
            e.target.value = '';
        });
    }
}