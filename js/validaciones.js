// Helpers de validación reutilizables en todos los formularios
import { obtenerLista, COLECCIONES } from './storage.js';

/* ============================================================
   VALIDADORES BÁSICOS
   ============================================================ */

export function validarCodigo(valor, campo = 'código', opciones = {}) {
    const { permitirEspacios = false, maxLen = 30, minLen = 2 } = opciones;
    const texto = String(valor || '').trim().toUpperCase();
    if (!texto) return { valido: false, mensaje: `El ${campo} es obligatorio.`, valor: '' };
    if (texto.length < minLen) return { valido: false, mensaje: `El ${campo} debe tener al menos ${minLen} caracteres.`, valor: texto };
    if (texto.length > maxLen) return { valido: false, mensaje: `El ${campo} es demasiado largo (máx. ${maxLen}).`, valor: texto };
    if (!permitirEspacios && /\s/.test(texto)) {
        return { valido: false, mensaje: `El ${campo} no puede tener espacios.`, valor: texto };
    }
    if (!/^[A-Z0-9\-_.]+$/.test(texto)) {
        return { valido: false, mensaje: `El ${campo} solo puede tener letras, números, guiones, puntos y guiones bajos.`, valor: texto };
    }
    return { valido: true, mensaje: '', valor: texto };
}

export function validarNombre(valor, campo = 'nombre', opciones = {}) {
    const { minLen = 2, maxLen = 120, requerido = true } = opciones;
    const texto = String(valor || '').trim();
    if (!texto) {
        if (requerido) return { valido: false, mensaje: `El ${campo} es obligatorio.`, valor: '' };
        return { valido: true, mensaje: '', valor: '' };
    }
    if (texto.length < minLen) return { valido: false, mensaje: `El ${campo} debe tener al menos ${minLen} caracteres.`, valor: texto };
    if (texto.length > maxLen) return { valido: false, mensaje: `El ${campo} es demasiado largo (máx. ${maxLen}).`, valor: texto };
    return { valido: true, mensaje: '', valor: texto };
}

export function validarPrecio(valor, campo = 'precio', opciones = {}) {
    const { permitirCero = false, permitirVacio = false, max = 999999999 } = opciones;
    if ((valor === '' || valor === null || valor === undefined) && permitirVacio) {
        return { valido: true, mensaje: '', valor: null };
    }
    const num = Number(valor);
    if (!isFinite(num)) return { valido: false, mensaje: `El ${campo} debe ser un número válido.`, valor: 0 };
    if (num < 0) return { valido: false, mensaje: `El ${campo} no puede ser negativo.`, valor: 0 };
    if (num === 0 && !permitirCero) return { valido: false, mensaje: `El ${campo} debe ser mayor a cero.`, valor: 0 };
    if (num > max) return { valido: false, mensaje: `El ${campo} no puede superar ${max}.`, valor: num };
    return { valido: true, mensaje: '', valor: Math.round(num * 100) / 100 };
}

export function validarCantidad(valor, campo = 'cantidad', opciones = {}) {
    const { minimo = 0, maximo = 9999999, permitirCero = true } = opciones;
    const num = Number(valor);
    if (!isFinite(num)) return { valido: false, mensaje: `La ${campo} debe ser un número válido.`, valor: minimo };
    if (!Number.isInteger(num)) return { valido: false, mensaje: `La ${campo} debe ser un número entero.`, valor: Math.round(num) };
    if (num < minimo) return { valido: false, mensaje: `La ${campo} debe ser al menos ${minimo}.`, valor: minimo };
    if (!permitirCero && num === 0) return { valido: false, mensaje: `La ${campo} debe ser mayor a cero.`, valor: 1 };
    if (num > maximo) return { valido: false, mensaje: `La ${campo} no puede superar ${maximo}.`, valor: maximo };
    return { valido: true, mensaje: '', valor: num };
}

export function validarDescuento(valor, subtotal) {
    const num = Number(valor) || 0;
    if (num < 0) return { valido: false, mensaje: 'El descuento no puede ser negativo.', valor: 0 };
    if (num > subtotal) return { valido: false, mensaje: `El descuento (${num}) supera el subtotal (${subtotal}).`, valor: subtotal };
    return { valido: true, mensaje: '', valor: Math.round(num * 100) / 100 };
}

export function validarStockNoNegativo(nuevoStock) {
    const num = Number(nuevoStock);
    if (!isFinite(num)) return { valido: false, mensaje: 'Stock inválido.', valor: 0 };
    if (num < 0) return { valido: false, mensaje: `El stock no puede quedar negativo (${num}).`, valor: 0 };
    return { valido: true, mensaje: '', valor: Math.floor(num) };
}

export function validarTelefono(valor) {
    const texto = String(valor || '').trim();
    if (!texto) return { valido: true, mensaje: '', valor: '' };
    if (texto.length > 30) return { valido: false, mensaje: 'El teléfono es demasiado largo.', valor: texto };
    if (!/^[\d\s\+\-\(\)]{5,30}$/.test(texto)) {
        return { valido: false, mensaje: 'El teléfono solo puede tener números, +, -, ( ) y espacios.', valor: texto };
    }
    return { valido: true, mensaje: '', valor: texto };
}

export function validarEmail(valor, opciones = {}) {
    const { permitirVacio = true } = opciones;
    const texto = String(valor || '').trim();
    if (!texto) {
        if (permitirVacio) return { valido: true, mensaje: '', valor: '' };
        return { valido: false, mensaje: 'El email es obligatorio.', valor: '' };
    }
    if (texto.length > 100) return { valido: false, mensaje: 'El email es demasiado largo.', valor: texto };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto)) {
        return { valido: false, mensaje: 'El formato del email no es válido.', valor: texto };
    }
    return { valido: true, mensaje: '', valor: texto };
}

export function validarTexto(texto, campo = 'texto', opciones = {}) {
    const { maxLen = 500, requerido = false } = opciones;
    const t = String(texto || '');
    if (!t.trim()) {
        if (requerido) return { valido: false, mensaje: `El ${campo} es obligatorio.`, valor: '' };
        return { valido: true, mensaje: '', valor: '' };
    }
    if (t.length > maxLen) {
        return { valido: false, mensaje: `El ${campo} no puede tener más de ${maxLen} caracteres.`, valor: t };
    }
    return { valido: true, mensaje: '', valor: t.trim() };
}

export function validarPorcentaje(valor) {
    const num = Number(valor);
    if (!isFinite(num)) return { valido: false, mensaje: 'Porcentaje inválido.', valor: 0 };
    if (num < 0) return { valido: false, mensaje: 'El porcentaje no puede ser negativo.', valor: 0 };
    if (num > 100) return { valido: false, mensaje: 'El porcentaje no puede superar 100%.', valor: 100 };
    return { valido: true, mensaje: '', valor: num };
}

/* ============================================================
   VALIDADORES DE UNICIDAD (tu versión original, mejorada)
   ============================================================ */

export function validarCodigoUnico(codigo, coleccion, idExcluir = null) {
    if (!codigo) return { valido: true, mensaje: '' };
    const lista = obtenerLista(coleccion);
    const cLower = String(codigo).trim().toLowerCase();
    const duplicado = lista.find(x =>
        (x.codigo || '').toLowerCase() === cLower && x.id !== idExcluir
    );
    if (duplicado) {
        return { valido: false, mensaje: `Ya existe un registro con el código "${duplicado.codigo}"` };
    }
    return { valido: true, mensaje: '' };
}

export function validarNombreUnico(nombre, coleccion, idExcluir = null) {
    if (!nombre) return { valido: true, mensaje: '' };
    const lista = obtenerLista(coleccion);
    const nLower = String(nombre).trim().toLowerCase();
    const duplicado = lista.find(x =>
        (x.nombre || '').toLowerCase() === nLower && x.id !== idExcluir
    );
    if (duplicado) {
        return { valido: false, mensaje: `Ya existe "${duplicado.nombre}"` };
    }
    return { valido: true, mensaje: '' };
}

/* ============================================================
   VALIDADOR DE LISTA (compone varios)
   ============================================================ */

export function validarLista(validaciones) {
    for (const v of validaciones) {
        if (!v.valido) return v;
    }
    return { valido: true, mensaje: '' };
}

/* ============================================================
   HELPERS DE UI
   ============================================================ */

export function marcarInvalido(input, mensaje) {
    if (!input) return;
    input.classList.add('input-error');
    input.setAttribute('title', mensaje);

    let aviso = input.parentElement?.querySelector('.validacion-mensaje');
    if (!aviso) {
        aviso = document.createElement('small');
        aviso.className = 'validacion-mensaje';
        input.parentElement?.appendChild(aviso);
    }
    aviso.textContent = mensaje;
    aviso.style.display = 'block';

    const handler = () => {
        input.classList.remove('input-error');
        input.removeAttribute('title');
        if (aviso) aviso.style.display = 'none';
        input.removeEventListener('input', handler);
    };
    input.addEventListener('input', handler);
}

// Alias por compatibilidad (usado en algunos módulos)
export const marcarError = marcarInvalido;

export function limpiarError(input) {
    if (!input) return;
    input.classList.remove('input-error');
    input.removeAttribute('title');
    const aviso = input.parentElement?.querySelector('.validacion-mensaje');
    if (aviso) aviso.style.display = 'none';
}

export function limpiarErrores(form) {
    if (!form) return;
    form.querySelectorAll('.input-error').forEach(el => el.classList.remove('input-error'));
    form.querySelectorAll('.validacion-mensaje').forEach(el => el.style.display = 'none');
}

/**
 * Valida un grupo de campos. Acepta { input, resultado } o { input, validacion }.
 * Retorna true si todos son válidos.
 */
export function aplicarValidaciones(validaciones) {
    let todoValido = true;
    let primerInvalido = null;

    validaciones.forEach(({ input, resultado, validacion }) => {
        const res = resultado || validacion;
        if (!res) return;
        if (res.valido) {
            limpiarError(input);
        } else {
            todoValido = false;
            marcarInvalido(input, res.mensaje || 'Valor inválido');
            if (!primerInvalido) primerInvalido = input;
        }
    });

    if (primerInvalido) {
        primerInvalido.focus();
        primerInvalido.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    return todoValido;
}