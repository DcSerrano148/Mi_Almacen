// Helpers reutilizables

export function formatearMoneda(valor, moneda = 'CUP') {
    const numero = Number(valor);
    if (!isFinite(numero)) return '—';
    const simbolo = moneda === 'USD' ? 'US$' : '$';
    const formato = new Intl.NumberFormat('es-ES', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(numero);
    return `${simbolo} ${formato}`;
}

export function formatearFecha(fecha) {
    if (!fecha) return '';
    const f = fecha instanceof Date ? fecha : new Date(fecha);
    if (isNaN(f.getTime())) return '';
    return new Intl.DateTimeFormat('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    }).format(f);
}

export function formatearFechaHora(fecha) {
    if (!fecha) return '';
    const f = fecha instanceof Date ? fecha : new Date(fecha);
    if (isNaN(f.getTime())) return '';
    return new Intl.DateTimeFormat('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).format(f);
}

export function generarId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

export function escaparHtml(texto) {
    const div = document.createElement('div');
    div.textContent = String(texto);
    return div.innerHTML;
}

export function escaparAtributo(texto) {
    return String(texto ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

export function exportarCSV(filas, columnas, nombreArchivo) {
    const escaparCSV = (valor) => {
        if (valor === null || valor === undefined) return '';
        const texto = String(valor);
        if (/[",\n;]/.test(texto)) {
            return '"' + texto.replace(/"/g, '""') + '"';
        }
        return texto;
    };

    const encabezados = columnas.map(c => escaparCSV(c.label)).join(',');
    const cuerpo = filas.map(fila =>
        columnas.map(c => escaparCSV(fila[c.key])).join(',')
    ).join('\n');

    const contenido = '\uFEFF' + encabezados + '\n' + cuerpo;
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${nombreArchivo}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}