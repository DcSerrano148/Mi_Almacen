// Helper central de movimientos de stock.
// Ahora soporta múltiples contenedores por producto.

import {
    obtenerLista,
    agregarItem,
    actualizarItem,
    COLECCIONES
} from './storage.js';
import { generarId } from './utils.js';

export const SIN_CONTENEDOR = 'sin-contenedor';

export const MOTIVOS = {
    entrada: [
        'Compra a proveedor',
        'Entrada desde Panamá',
        'Devolución de cliente',
        'Otro'
    ],
    salida: [
        'Merma',
        'Producto dañado',
        'Pérdida',
        'Devolución a proveedor',
        'Uso interno',
        'Otro'
    ],
    ajuste: [
        'Conteo físico',
        'Corrección de error'
    ]
};

/* ============================================================
   REGISTRAR MOVIMIENTO
   ============================================================ */

export function registrarMovimiento({
    producto_id,
    tipo,
    cantidad,
    motivo,
    nota = '',
    origen = 'manual',
    referencia_id = null,
    contenedor_id = SIN_CONTENEDOR
}) {
    const productos = obtenerLista(COLECCIONES.PRODUCTOS);
    const producto = productos.find(p => p.id === producto_id);
    if (!producto) throw new Error('Producto no encontrado');

    const desglose = { ...(producto.stocks_por_contenedor || {}) };
    const stockAnterior = Object.values(desglose).reduce((s, v) => s + (Number(v) || 0), 0);

    let stockNuevoTotal;
    let diferencia;

    if (tipo === 'entrada') {
        desglose[contenedor_id] = (Number(desglose[contenedor_id]) || 0) + Number(cantidad);
        stockNuevoTotal = stockAnterior + Number(cantidad);
        diferencia = Number(cantidad);
    } else if (tipo === 'salida') {
        const disponible = Number(desglose[contenedor_id]) || 0;
        const aRestar = Math.min(disponible, Number(cantidad));
        if (aRestar <= 0) {
            throw new Error(`No hay stock en el contenedor seleccionado para restar ${cantidad}.`);
        }
        desglose[contenedor_id] = disponible - aRestar;
        if (desglose[contenedor_id] === 0) delete desglose[contenedor_id];
        stockNuevoTotal = stockAnterior - aRestar;
        diferencia = -aRestar;
    } else if (tipo === 'ajuste') {
        const objetivo = Math.max(0, Number(cantidad));
        const dif = objetivo - stockAnterior;
        const cAjuste = desglose[contenedor_id] !== undefined ? contenedor_id : SIN_CONTENEDOR;
        const actualC = Number(desglose[cAjuste]) || 0;
        const nuevoC = Math.max(0, actualC + dif);
        if (nuevoC > 0) desglose[cAjuste] = nuevoC;
        else delete desglose[cAjuste];
        stockNuevoTotal = objetivo;
        diferencia = dif;
    } else {
        throw new Error('Tipo de movimiento inválido: ' + tipo);
    }

    let contenedorCodigo = SIN_CONTENEDOR;
    if (contenedor_id !== SIN_CONTENEDOR) {
        const contenedores = obtenerLista(COLECCIONES.CONTENEDORES);
        const c = contenedores.find(x => x.id === contenedor_id);
        if (c) contenedorCodigo = c.codigo;
    }

    const movimiento = {
        id: generarId(),
        producto_id: producto.id,
        producto_codigo: producto.codigo,
        producto_nombre: producto.nombre,
        tipo,
        cantidad: Number(cantidad),
        cantidad_anterior: stockAnterior,
        cantidad_nueva: stockNuevoTotal,
        diferencia,
        motivo,
        nota,
        origen,
        referencia_id,
        contenedor_id: contenedor_id || SIN_CONTENEDOR,
        contenedor_codigo: contenedorCodigo,
        fecha: new Date().toISOString(),
        creado_en: new Date().toISOString()
    };

    agregarItem(COLECCIONES.MOVIMIENTOS, movimiento);

    actualizarItem(COLECCIONES.PRODUCTOS, producto.id, {
        stock_actual: stockNuevoTotal,
        stocks_por_contenedor: desglose,
        actualizado_en: new Date().toISOString()
    });

    return movimiento;
}

/* ============================================================
   DESCUENTO FIFO (para ventas)
   ============================================================ */

/**
 * PLANIFICA un descuento FIFO por contenedor.
 * IMPORTANTE: esta función NO modifica el stock del producto.
 * Solo devuelve la lista de contenedores a los que se debe
 * aplicar `registrarMovimiento({ tipo: 'salida', ... })`.
 *
 * Devuelve: [{ contenedor_id, contenedor_codigo, cantidad }]
 */
export function descontarFIFO(producto_id, cantidadTotal) {
    const productos = obtenerLista(COLECCIONES.PRODUCTOS);
    const producto = productos.find(p => p.id === producto_id);
    if (!producto) throw new Error('Producto no encontrado');

    const desglose = { ...(producto.stocks_por_contenedor || {}) };
    const stockTotal = Object.values(desglose).reduce((s, v) => s + (Number(v) || 0), 0);

    if (stockTotal < cantidadTotal) {
        throw new Error(`Stock insuficiente: hay ${stockTotal}, se necesitan ${cantidadTotal}.`);
    }

    const contenedores = obtenerLista(COLECCIONES.CONTENEDORES)
        .filter(c => c.estado !== 'cerrado')
        .sort((a, b) => new Date(a.creado_en || 0) - new Date(b.creado_en || 0));

    const orden = contenedores
        .map(c => c.id)
        .filter(id => Number(desglose[id]) > 0);

    if (Number(desglose[SIN_CONTENEDOR]) > 0) {
        orden.push(SIN_CONTENEDOR);
    }

    // Calcular los descuentos sin tocar el producto
    const descuentos = [];
    let pendiente = cantidadTotal;

    for (const contId of orden) {
        if (pendiente <= 0) break;
        const disponible = Number(desglose[contId]) || 0;
        if (disponible <= 0) continue;

        const aSacar = Math.min(disponible, pendiente);
        pendiente -= aSacar;

        let codigo = SIN_CONTENEDOR;
        if (contId !== SIN_CONTENEDOR) {
            const c = contenedores.find(x => x.id === contId);
            codigo = c ? c.codigo : 'desconocido';
        }

        descuentos.push({
            contenedor_id: contId,
            contenedor_codigo: codigo,
            cantidad: aSacar
        });

        // Simular el descuento solo para el cálculo local del siguiente contenedor
        desglose[contId] = disponible - aSacar;
    }

    if (pendiente > 0) {
        throw new Error(`Stock insuficiente en contenedores activos: faltan ${pendiente}.`);
    }

    // ⚠ NO se actualiza el stock aquí. El llamador debe invocar registrarMovimiento.
    return descuentos;
}

/* ============================================================
   TRANSFERENCIA (asignar stock existente a un contenedor)
   ============================================================ */

export function asignarStockAContenedor(producto_id, contenedor_id, cantidad) {
    if (contenedor_id === SIN_CONTENEDOR) {
        throw new Error('Selecciona un contenedor específico.');
    }

    const productos = obtenerLista(COLECCIONES.PRODUCTOS);
    const producto = productos.find(p => p.id === producto_id);
    if (!producto) throw new Error('Producto no encontrado');

    const desglose = { ...(producto.stocks_por_contenedor || {}) };
    const sinCont = Number(desglose[SIN_CONTENEDOR]) || 0;
    if (sinCont < cantidad) {
        throw new Error(`Solo hay ${sinCont} unidades sin contenedor. No puedes asignar ${cantidad}.`);
    }

    const contenedores = obtenerLista(COLECCIONES.CONTENEDORES);
    const cont = contenedores.find(c => c.id === contenedor_id);
    if (!cont) throw new Error('Contenedor no encontrado');
    if (cont.estado === 'cerrado') throw new Error('El contenedor está cerrado.');

    desglose[SIN_CONTENEDOR] = sinCont - cantidad;
    if (desglose[SIN_CONTENEDOR] === 0) delete desglose[SIN_CONTENEDOR];
    desglose[contenedor_id] = (Number(desglose[contenedor_id]) || 0) + cantidad;

    actualizarItem(COLECCIONES.PRODUCTOS, producto_id, {
        stocks_por_contenedor: desglose,
        actualizado_en: new Date().toISOString()
    });

    agregarItem(COLECCIONES.MOVIMIENTOS, {
        id: generarId(),
        producto_id: producto.id,
        producto_codigo: producto.codigo,
        producto_nombre: producto.nombre,
        tipo: 'ajuste',
        cantidad: cantidad,
        cantidad_anterior: producto.stock_actual,
        cantidad_nueva: producto.stock_actual,
        diferencia: 0,
        motivo: 'Asignación a contenedor',
        nota: `Movidas ${cantidad} unidades de "sin contenedor" a ${cont.codigo}`,
        origen: 'manual',
        referencia_id: null,
        contenedor_id: contenedor_id,
        contenedor_codigo: cont.codigo,
        fecha: new Date().toISOString(),
        creado_en: new Date().toISOString()
    });

    return true;
}

/* ============================================================
   CONSULTAS
   ============================================================ */

export function obtenerMovimientos(productoId = null) {
    const todos = obtenerLista(COLECCIONES.MOVIMIENTOS);
    const filtrados = productoId
        ? todos.filter(m => m.producto_id === productoId)
        : todos;
    return filtrados.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}

export function etiquetaTipo(tipo) {
    return { entrada: 'Entrada', salida: 'Salida', ajuste: 'Ajuste' }[tipo] || tipo;
}

export function etiquetaOrigen(origen) {
    return {
        manual: 'Manual',
        venta: 'Venta',
        anulacion_venta: 'Anulación'
    }[origen] || origen;
}