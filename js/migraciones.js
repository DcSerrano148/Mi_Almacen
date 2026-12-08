// Migraciones automáticas al iniciar la app
import {
    obtenerLista,
    guardar,
    agregarItem,
    COLECCIONES
} from './storage.js';
import { generarId } from './utils.js';

export const SIN_CONTENEDOR = 'sin-contenedor';

/* ============================================================
   MIGRACIÓN 1: Productos a contenedores
   ============================================================ */

export function migrarProductosAContenedores() {
    const productos = obtenerLista(COLECCIONES.PRODUCTOS);
    if (productos.length === 0) return 0;

    let migrados = 0;
    let cambios = false;

    const actualizados = productos.map(p => {
        if (p.stocks_por_contenedor && typeof p.stocks_por_contenedor === 'object') {
            return p;
        }
        cambios = true;
        migrados++;
        const stock = Number(p.stock_actual) || 0;
        const desglose = {};
        if (stock > 0) desglose[SIN_CONTENEDOR] = stock;
        return { ...p, stocks_por_contenedor: desglose };
    });

    if (cambios) {
        guardar(COLECCIONES.PRODUCTOS, actualizados);
    }

    return migrados;
}

/* ============================================================
   MIGRACIÓN 2: Clientes desde ventas y fiados existentes
   ============================================================ */

export function migrarClientes() {
    const FLAG = 'mi_almacen_clientes_migrado_v1';
    if (localStorage.getItem(FLAG) === 'true') return 0;

    const ventas = obtenerLista(COLECCIONES.VENTAS);
    const fiados = obtenerLista(COLECCIONES.FIADOS);
    const clientesExistentes = obtenerLista(COLECCIONES.CLIENTES);

    // Recolectar nombres únicos (case-insensitive), ignorando "cliente mostrador"
    const nombresOriginales = new Map(); // nombreLower -> nombre original con capitalización

    function agregarNombre(raw) {
        const nombre = (raw || '').trim();
        if (!nombre) return;
        const lower = nombre.toLowerCase();
        if (lower === 'cliente mostrador' || lower === 'mostrador') return;
        if (!nombresOriginales.has(lower)) {
            nombresOriginales.set(lower, nombre);
        }
    }

    ventas.forEach(v => agregarNombre(v.cliente));
    fiados.forEach(f => agregarNombre(f.cliente));

    // Mapa de clientes actuales (para evitar duplicados)
    const mapaClientes = new Map();
    clientesExistentes.forEach(c => {
        mapaClientes.set((c.nombre || '').toLowerCase(), c);
    });

    // Crear clientes faltantes
    let contador = clientesExistentes.length;
    let creados = 0;
    const ahora = new Date().toISOString();

    nombresOriginales.forEach((nombreOriginal, nombreLower) => {
        if (mapaClientes.has(nombreLower)) return;
        contador++;
        const nuevoCliente = {
            id: generarId(),
            codigo: `CLI-${String(contador).padStart(3, '0')}`,
            nombre: nombreOriginal,
            telefono: '',
            email: '',
            direccion: '',
            notas: 'Creado automáticamente desde historial de ventas/fiados',
            limite_credito_cup: 0,
            limite_credito_usd: 0,
            activo: true,
            creado_en: ahora,
            actualizado_en: ahora
        };
        agregarItem(COLECCIONES.CLIENTES, nuevoCliente);
        mapaClientes.set(nombreLower, nuevoCliente);
        creados++;
    });

    // Vincular ventas existentes a sus clientes
    let ventasVinculadas = 0;
    const ventasActualizadas = ventas.map(v => {
        const nombre = (v.cliente || '').trim();
        if (!nombre || v.cliente_id) return v;
        const lower = nombre.toLowerCase();
        if (lower === 'cliente mostrador' || lower === 'mostrador') return v;
        const cliente = mapaClientes.get(lower);
        if (!cliente) return v;
        ventasVinculadas++;
        return { ...v, cliente_id: cliente.id };
    });
    if (ventasVinculadas > 0) {
        guardar(COLECCIONES.VENTAS, ventasActualizadas);
    }

    // Vincular fiados existentes
    let fiadosVinculados = 0;
    const fiadosActualizados = fiados.map(f => {
        const nombre = (f.cliente || '').trim();
        if (!nombre || f.cliente_id) return f;
        const cliente = mapaClientes.get(nombre.toLowerCase());
        if (!cliente) return f;
        fiadosVinculados++;
        return { ...f, cliente_id: cliente.id };
    });
    if (fiadosVinculados > 0) {
        guardar(COLECCIONES.FIADOS, fiadosActualizados);
    }

    localStorage.setItem(FLAG, 'true');

    if (creados > 0 || ventasVinculadas > 0 || fiadosVinculados > 0) {
        console.log(`📋 Migración clientes: ${creados} creados, ${ventasVinculadas} ventas vinculadas, ${fiadosVinculados} fiados vinculados`);
    }

    return { creados, ventasVinculadas, fiadosVinculados };
}

/* ============================================================
   HELPERS
   ============================================================ */

export function calcularStockTotal(stocksPorContenedor) {
    if (!stocksPorContenedor) return 0;
    return Object.values(stocksPorContenedor).reduce((s, v) => s + (Number(v) || 0), 0);
}

export function nombreContenedor(contenedorId) {
    if (!contenedorId || contenedorId === SIN_CONTENEDOR) return 'Sin contenedor';
    const contenedores = obtenerLista(COLECCIONES.CONTENEDORES);
    const c = contenedores.find(x => x.id === contenedorId);
    return c ? `${c.codigo} — ${c.nombre}` : 'Desconocido';
}