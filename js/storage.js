// CAPA DE DATOS — hoy localStorage, mañana Supabase

const PREFIJO = 'mi_almacen_';

export function guardar(clave, datos) {
    try {
        localStorage.setItem(PREFIJO + clave, JSON.stringify(datos));
        return true;
    } catch (error) {
        console.error('Error al guardar:', error);
        return false;
    }
}

export function obtener(clave, valorPorDefecto = null) {
    try {
        const datos = localStorage.getItem(PREFIJO + clave);
        if (datos === null) return valorPorDefecto;
        return JSON.parse(datos);
    } catch (error) {
        console.error('Error al obtener:', error);
        return valorPorDefecto;
    }
}

export function eliminar(clave) {
    localStorage.removeItem(PREFIJO + clave);
}

export function obtenerLista(clave) {
    return obtener(clave, []);
}

export function agregarItem(clave, item) {
    const lista = obtenerLista(clave);
    lista.push(item);
    guardar(clave, lista);
    return item;
}

export function actualizarItem(clave, id, cambios) {
    const lista = obtenerLista(clave);
    const indice = lista.findIndex((item) => item.id === id);
    if (indice === -1) return false;
    lista[indice] = { ...lista[indice], ...cambios };
    guardar(clave, lista);
    return true;
}

export function eliminarItem(clave, id) {
    const lista = obtenerLista(clave);
    const filtrada = lista.filter((item) => item.id !== id);
    guardar(clave, filtrada);
    return lista.length !== filtrada.length;
}

export const COLECCIONES = {
    PRODUCTOS: 'productos',
    VENTAS: 'ventas',
    FIADOS: 'fiados',
    OFERTAS: 'ofertas',
    MOVIMIENTOS: 'movimientos',
    CONTENEDORES: 'contenedores',
    CLIENTES: 'clientes',
    DEVOLUCIONES: 'devoluciones',
    SALDOS_FAVOR: 'saldos_favor',
    CIERRES: 'cierres_caja'
};