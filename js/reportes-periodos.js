// Reportes agregados por mes y por año
import {
    obtenerLista,
    obtener,
    COLECCIONES
} from './storage.js';
import {
    formatearMoneda,
    formatearFecha,
    formatearFechaHora,
    escaparHtml,
    exportarCSV
} from './utils.js';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

let periodoMensual = { año: new Date().getFullYear(), mes: new Date().getMonth() };
let periodoAnual = { año: new Date().getFullYear() };

/* ============================================================
   HELPERS
   ============================================================ */

function ventasValidas(ventas) {
    return ventas.filter(v => v.estado !== 'anulada');
}

function fechaEnMes(fechaISO, año, mes) {
    const f = new Date(fechaISO);
    if (isNaN(f.getTime())) return false;
    return f.getFullYear() === año && f.getMonth() === mes;
}

function fechaEnAño(fechaISO, año) {
    const f = new Date(fechaISO);
    if (isNaN(f.getTime())) return false;
    return f.getFullYear() === año;
}

function calcularTotales(items, campoMoneda = 'moneda', campoMonto = 'total') {
    const r = { USD: 0, CUP: 0, cantidad: 0 };
    items.forEach(it => {
        const m = it[campoMoneda] === 'CUP' ? 'CUP' : 'USD';
        r[m] += Number(it[campoMonto]) || 0;
        r.cantidad++;
    });
    return r;
}

function agruparVentasPorDia(año, mes) {
    const ventas = ventasValidas(obtenerLista(COLECCIONES.VENTAS));
    const diasDelMes = new Date(año, mes + 1, 0).getDate();
    const dias = [];
    for (let d = 1; d <= diasDelMes; d++) {
        dias.push({ dia: d, USD: 0, CUP: 0, cantidad: 0 });
    }
    ventas.forEach(v => {
        if (!fechaEnMes(v.fecha, año, mes)) return;
        const dia = new Date(v.fecha).getDate();
        const m = v.moneda === 'CUP' ? 'CUP' : 'USD';
        dias[dia - 1][m] += Number(v.total) || 0;
        dias[dia - 1].cantidad++;
    });
    return dias;
}

function agruparVentasPorMes(año) {
    const ventas = ventasValidas(obtenerLista(COLECCIONES.VENTAS));
    const meses = MESES.map((nombre, idx) => ({
        idx, nombre, USD: 0, CUP: 0, cantidad: 0
    }));
    ventas.forEach(v => {
        if (!fechaEnAño(v.fecha, año)) return;
        const mes = new Date(v.fecha).getMonth();
        const m = v.moneda === 'CUP' ? 'CUP' : 'USD';
        meses[mes][m] += Number(v.total) || 0;
        meses[mes].cantidad++;
    });
    return meses;
}

function productosEnRango(desdeISO, hastaISO) {
    const ventas = ventasValidas(obtenerLista(COLECCIONES.VENTAS));
    const acumulado = {};
    ventas.forEach(v => {
        const d = (v.fecha || '').slice(0, 10);
        if (d < desdeISO || d > hastaISO) return;
        v.items.forEach(it => {
            if (!acumulado[it.producto_id]) {
                acumulado[it.producto_id] = {
                    producto_id: it.producto_id,
                    codigo: it.codigo,
                    nombre: it.nombre,
                    cantidad: 0,
                    monto_USD: 0,
                    monto_CUP: 0
                };
            }
            acumulado[it.producto_id].cantidad += it.cantidad;
            if (v.moneda === 'USD') acumulado[it.producto_id].monto_USD += it.subtotal;
            else acumulado[it.producto_id].monto_CUP += it.subtotal;
        });
    });
    return Object.values(acumulado).sort((a, b) => b.cantidad - a.cantidad);
}

function obtenerAñosDisponibles() {
    const ventas = obtenerLista(COLECCIONES.VENTAS);
    const años = new Set();
    años.add(new Date().getFullYear());
    ventas.forEach(v => {
        const f = new Date(v.fecha);
        if (!isNaN(f.getTime())) años.add(f.getFullYear());
    });
    return Array.from(años).sort((a, b) => b - a);
}

/* ============================================================
   GRÁFICO DE BARRAS (CSS puro)
   ============================================================ */

function renderGraficoBarras(datos, valorKey = 'USD', titulo = '') {
    if (datos.length === 0) return '';

    const valorMax = Math.max(...datos.map(d => d[valorKey]), 1);
    const barras = datos.map(d => {
        const altura = (d[valorKey] / valorMax) * 100;
        const valor = d[valorKey];
        return `
            <div class="grafico-barra" style="height: ${Math.max(altura, 1)}%;" title="${escaparHtml(d.label)}: ${formatearMoneda(valor, valorKey)}">
                <span class="grafico-barra-valor">${valor > 0 ? formatearMoneda(valor, valorKey) : ''}</span>
                <span class="grafico-barra-label">${escaparHtml(d.label)}</span>
            </div>
        `;
    }).join('');

    return `
        <div class="grafico-contenedor">
            ${titulo ? `<h4 class="seccion-titulo">${escaparHtml(titulo)}</h4>` : ''}
            <div class="grafico-barras">${barras}</div>
        </div>
    `;
}

/* ============================================================
   REPORTE MENSUAL
   ============================================================ */

export function renderReporteMensual(contenedor) {
    const { año, mes } = periodoMensual;

    const añosDisponibles = obtenerAñosDisponibles();
    const selectAños = añosDisponibles.map(a =>
        `<option value="${a}" ${a === año ? 'selected' : ''}>${a}</option>`
    ).join('');
    const selectMeses = MESES.map((m, i) =>
        `<option value="${i}" ${i === mes ? 'selected' : ''}>${m}</option>`
    ).join('');

    const inicioMes = new Date(año, mes, 1).toISOString().slice(0, 10);
    const finMes = new Date(año, mes + 1, 0).toISOString().slice(0, 10);

    const ventas = ventasValidas(obtenerLista(COLECCIONES.VENTAS))
        .filter(v => fechaEnMes(v.fecha, año, mes));
    const devoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES)
        .filter(d => fechaEnMes(d.fecha, año, mes));
    const cierres = obtenerLista(COLECCIONES.CIERRES)
        .filter(c => {
            const f = new Date(c.fecha + 'T12:00:00');
            return f.getFullYear() === año && f.getMonth() === mes;
        });

    const totalesVentas = calcularTotales(ventas);
    const totalesDev = calcularTotales(devoluciones, 'moneda', 'monto_total');
    const ventasNetasUSD = totalesVentas.USD - totalesDev.USD;
    const ventasNetasCUP = totalesVentas.CUP - totalesDev.CUP;

    const porMetodo = { efectivo: { USD: 0, CUP: 0, cantidad: 0 }, transferencia: { USD: 0, CUP: 0, cantidad: 0 }, fiado: { USD: 0, CUP: 0, cantidad: 0 } };
    ventas.forEach(v => {
        const m = v.moneda === 'CUP' ? 'CUP' : 'USD';
        const metodo = v.metodo_pago || 'efectivo';
        if (porMetodo[metodo]) {
            porMetodo[metodo][m] += Number(v.total) || 0;
            porMetodo[metodo].cantidad++;
        }
    });

    const porDia = agruparVentasPorDia(año, mes);
    const datosGrafico = porDia.map(d => ({ label: String(d.dia), USD: d.USD, CUP: d.CUP }));

    const topProductos = productosEnRango(inicioMes, finMes).slice(0, 10);

    const diasConVentas = porDia.filter(d => d.cantidad > 0).length;
    const promedioDiarioUSD = diasConVentas > 0 ? totalesVentas.USD / diasConVentas : 0;

    contenedor.innerHTML = `
        <div class="tarjeta">
            <div class="toolbar">
                <div class="form-group-inline">
                    <label>Mes</label>
                    <select id="selector-mes" class="filtro-select">${selectMeses}</select>
                </div>
                <div class="form-group-inline">
                    <label>Año</label>
                    <select id="selector-año-mes" class="filtro-select">${selectAños}</select>
                </div>
            </div>

            <div class="kpi-grid">
                <div class="kpi">
                    <span class="kpi-label">Ventas USD</span>
                    <span class="kpi-valor">${formatearMoneda(totalesVentas.USD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Ventas CUP</span>
                    <span class="kpi-valor">${formatearMoneda(totalesVentas.CUP, 'CUP')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Devoluciones USD</span>
                    <span class="kpi-valor texto-peligro">${formatearMoneda(totalesDev.USD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Devoluciones CUP</span>
                    <span class="kpi-valor texto-peligro">${formatearMoneda(totalesDev.CUP, 'CUP')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Ventas netas USD</span>
                    <span class="kpi-valor texto-exito">${formatearMoneda(ventasNetasUSD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Ventas netas CUP</span>
                    <span class="kpi-valor texto-exito">${formatearMoneda(ventasNetasCUP, 'CUP')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Transacciones</span>
                    <span class="kpi-valor">${ventas.length}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Cierres realizados</span>
                    <span class="kpi-valor">${cierres.length}</span>
                </div>
            </div>

            <div class="metodos-pago">
                <span class="texto-suave">Promedio diario USD:</span>
                <strong>${formatearMoneda(promedioDiarioUSD, 'USD')}</strong>
                <span class="texto-suave" style="margin-left:16px;">Días con ventas:</span>
                <strong>${diasConVentas}</strong>
            </div>

            ${renderGraficoBarras(datosGrafico, 'USD', 'Tendencia diaria · Ventas USD')}
            ${renderGraficoBarras(datosGrafico, 'CUP', 'Tendencia diaria · Ventas CUP')}

            <div class="encabezado-tabla mt-6">
                <h4>Desglose por método de pago</h4>
                <div style="display:flex; gap:8px;">
                    <button class="btn btn-secondary-modal" id="btn-imprimir-mes">🖨 Imprimir / PDF</button>
                    <button class="btn btn-secondary-modal" id="btn-exportar-mes">⬇ Exportar CSV</button>
                </div>
            </div>
            <table class="tabla">
                <thead>
                    <tr>
                        <th>Método</th>
                        <th class="texto-center">Transacciones</th>
                        <th class="texto-right">USD</th>
                        <th class="texto-right">CUP</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>💵 Efectivo</td>
                        <td class="texto-center">${porMetodo.efectivo.cantidad}</td>
                        <td class="texto-right">${formatearMoneda(porMetodo.efectivo.USD, 'USD')}</td>
                        <td class="texto-right">${formatearMoneda(porMetodo.efectivo.CUP, 'CUP')}</td>
                    </tr>
                    <tr>
                        <td>🏦 Transferencia</td>
                        <td class="texto-center">${porMetodo.transferencia.cantidad}</td>
                        <td class="texto-right">${formatearMoneda(porMetodo.transferencia.USD, 'USD')}</td>
                        <td class="texto-right">${formatearMoneda(porMetodo.transferencia.CUP, 'CUP')}</td>
                    </tr>
                    <tr>
                        <td>📝 Fiado</td>
                        <td class="texto-center">${porMetodo.fiado.cantidad}</td>
                        <td class="texto-right">${formatearMoneda(porMetodo.fiado.USD, 'USD')}</td>
                        <td class="texto-right">${formatearMoneda(porMetodo.fiado.CUP, 'CUP')}</td>
                    </tr>
                    <tr style="border-top: 2px solid var(--color-borde-fuerte);">
                        <td><strong>TOTAL</strong></td>
                        <td class="texto-center negrita">${ventas.length}</td>
                        <td class="texto-right negrita">${formatearMoneda(totalesVentas.USD, 'USD')}</td>
                        <td class="texto-right negrita">${formatearMoneda(totalesVentas.CUP, 'CUP')}</td>
                    </tr>
                </tbody>
            </table>

            ${topProductos.length > 0 ? `
                <h4 class="seccion-titulo mt-6">Top 10 productos del mes</h4>
                <table class="tabla">
                    <thead>
                        <tr>
                            <th>#</th><th>Código</th><th>Producto</th>
                            <th class="texto-center">Cantidad</th>
                            <th class="texto-right">Monto USD</th>
                            <th class="texto-right">Monto CUP</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${topProductos.map((p, i) => `
                            <tr>
                                <td><strong>#${i + 1}</strong></td>
                                <td>${escaparHtml(p.codigo)}</td>
                                <td>${escaparHtml(p.nombre)}</td>
                                <td class="texto-center"><strong>${p.cantidad}</strong></td>
                                <td class="texto-right">${p.monto_USD > 0 ? formatearMoneda(p.monto_USD, 'USD') : '—'}</td>
                                <td class="texto-right">${p.monto_CUP > 0 ? formatearMoneda(p.monto_CUP, 'CUP') : '—'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            ` : '<div class="tarjeta-vacia mt-6"><p>Sin ventas en este mes</p></div>'}
        </div>
    `;

    document.getElementById('selector-mes').addEventListener('change', (e) => {
        periodoMensual.mes = Number(e.target.value);
        renderReporteMensual(contenedor);
    });
    document.getElementById('selector-año-mes').addEventListener('change', (e) => {
        periodoMensual.año = Number(e.target.value);
        renderReporteMensual(contenedor);
    });

    document.getElementById('btn-imprimir-mes').addEventListener('click', () => {
        imprimirMensual(año, mes);
    });

    document.getElementById('btn-exportar-mes').addEventListener('click', () => {
        const datos = [];
        porDia.forEach(d => {
            if (d.cantidad > 0) {
                datos.push({
                    fecha: `${año}-${String(mes + 1).padStart(2, '0')}-${String(d.dia).padStart(2, '0')}`,
                    transacciones: d.cantidad,
                    total_USD: d.USD,
                    total_CUP: d.CUP
                });
            }
        });
        exportarCSV(datos, [
            { key: 'fecha', label: 'Fecha' },
            { key: 'transacciones', label: 'Transacciones' },
            { key: 'total_USD', label: 'Total USD' },
            { key: 'total_CUP', label: 'Total CUP' }
        ], `reporte_mensual_${año}_${String(mes + 1).padStart(2, '0')}`);
    });
}

/* ============================================================
   REPORTE ANUAL
   ============================================================ */

export function renderReporteAnual(contenedor) {
    const { año } = periodoAnual;
    const añosDisponibles = obtenerAñosDisponibles();
    const selectAños = añosDisponibles.map(a =>
        `<option value="${a}" ${a === año ? 'selected' : ''}>${a}</option>`
    ).join('');

    const inicioAño = `${año}-01-01`;
    const finAño = `${año}-12-31`;

    const ventas = ventasValidas(obtenerLista(COLECCIONES.VENTAS))
        .filter(v => fechaEnAño(v.fecha, año));
    const devoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES)
        .filter(d => fechaEnAño(d.fecha, año));

    const totalesVentas = calcularTotales(ventas);
    const totalesDev = calcularTotales(devoluciones, 'moneda', 'monto_total');
    const ventasNetasUSD = totalesVentas.USD - totalesDev.USD;
    const ventasNetasCUP = totalesVentas.CUP - totalesDev.CUP;

    const porMes = agruparVentasPorMes(año);
    const datosGrafico = porMes.map(m => ({ label: m.nombre.slice(0, 3), USD: m.USD, CUP: m.CUP }));

    const mesesConVentas = porMes.filter(m => m.cantidad > 0);
    const mejorMes = mesesConVentas.length > 0
        ? mesesConVentas.reduce((max, m) => (m.USD + m.CUP / 100) > (max.USD + max.CUP / 100) ? m : max)
        : null;
    const peorMes = mesesConVentas.length > 0
        ? mesesConVentas.reduce((min, m) => (m.USD + m.CUP / 100) < (min.USD + min.CUP / 100) ? m : min)
        : null;

    const promedioMensualUSD = mesesConVentas.length > 0 ? totalesVentas.USD / mesesConVentas.length : 0;

    const topProductos = productosEnRango(inicioAño, finAño).slice(0, 20);

    contenedor.innerHTML = `
        <div class="tarjeta">
            <div class="toolbar">
                <div class="form-group-inline">
                    <label>Año</label>
                    <select id="selector-año" class="filtro-select">${selectAños}</select>
                </div>
            </div>

            <div class="kpi-grid">
                <div class="kpi">
                    <span class="kpi-label">Ventas USD</span>
                    <span class="kpi-valor">${formatearMoneda(totalesVentas.USD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Ventas CUP</span>
                    <span class="kpi-valor">${formatearMoneda(totalesVentas.CUP, 'CUP')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Devoluciones USD</span>
                    <span class="kpi-valor texto-peligro">${formatearMoneda(totalesDev.USD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Ventas netas USD</span>
                    <span class="kpi-valor texto-exito">${formatearMoneda(ventasNetasUSD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Transacciones</span>
                    <span class="kpi-valor">${ventas.length}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Promedio mensual USD</span>
                    <span class="kpi-valor">${formatearMoneda(promedioMensualUSD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Mejor mes</span>
                    <span class="kpi-valor" style="font-size:16px;">${mejorMes ? escaparHtml(mejorMes.nombre) : '—'}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Peor mes</span>
                    <span class="kpi-valor" style="font-size:16px;">${peorMes ? escaparHtml(peorMes.nombre) : '—'}</span>
                </div>
            </div>

            ${renderGraficoBarras(datosGrafico, 'USD', 'Ventas por mes · USD')}
            ${renderGraficoBarras(datosGrafico, 'CUP', 'Ventas por mes · CUP')}

            <div class="encabezado-tabla mt-6">
                <h4>Desglose mensual</h4>
                <div style="display:flex; gap:8px;">
                    <button class="btn btn-secondary-modal" id="btn-imprimir-año">🖨 Imprimir / PDF</button>
                    <button class="btn btn-secondary-modal" id="btn-exportar-año">⬇ Exportar CSV</button>
                </div>
            </div>
            <table class="tabla">
                <thead>
                    <tr>
                        <th>Mes</th>
                        <th class="texto-center">Transacciones</th>
                        <th class="texto-right">USD</th>
                        <th class="texto-right">CUP</th>
                    </tr>
                </thead>
                <tbody>
                    ${porMes.map(m => `
                        <tr class="${m.cantidad === 0 ? 'fila-anulada' : ''}">
                            <td>${escaparHtml(m.nombre)}</td>
                            <td class="texto-center">${m.cantidad}</td>
                            <td class="texto-right">${formatearMoneda(m.USD, 'USD')}</td>
                            <td class="texto-right">${formatearMoneda(m.CUP, 'CUP')}</td>
                        </tr>
                    `).join('')}
                    <tr style="border-top: 2px solid var(--color-borde-fuerte);">
                        <td><strong>TOTAL AÑO</strong></td>
                        <td class="texto-center negrita">${ventas.length}</td>
                        <td class="texto-right negrita">${formatearMoneda(totalesVentas.USD, 'USD')}</td>
                        <td class="texto-right negrita">${formatearMoneda(totalesVentas.CUP, 'CUP')}</td>
                    </tr>
                </tbody>
            </table>

            ${topProductos.length > 0 ? `
                <h4 class="seccion-titulo mt-6">Top 20 productos del año</h4>
                <table class="tabla">
                    <thead>
                        <tr>
                            <th>#</th><th>Código</th><th>Producto</th>
                            <th class="texto-center">Cantidad</th>
                            <th class="texto-right">Monto USD</th>
                            <th class="texto-right">Monto CUP</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${topProductos.map((p, i) => `
                            <tr>
                                <td><strong>#${i + 1}</strong></td>
                                <td>${escaparHtml(p.codigo)}</td>
                                <td>${escaparHtml(p.nombre)}</td>
                                <td class="texto-center"><strong>${p.cantidad}</strong></td>
                                <td class="texto-right">${p.monto_USD > 0 ? formatearMoneda(p.monto_USD, 'USD') : '—'}</td>
                                <td class="texto-right">${p.monto_CUP > 0 ? formatearMoneda(p.monto_CUP, 'CUP') : '—'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            ` : '<div class="tarjeta-vacia mt-6"><p>Sin ventas en este año</p></div>'}
        </div>
    `;

    document.getElementById('selector-año').addEventListener('change', (e) => {
        periodoAnual.año = Number(e.target.value);
        renderReporteAnual(contenedor);
    });

    document.getElementById('btn-imprimir-año').addEventListener('click', () => {
        imprimirAnual(año);
    });

    document.getElementById('btn-exportar-año').addEventListener('click', () => {
        const datos = porMes.map(m => ({
            mes: m.nombre,
            transacciones: m.cantidad,
            total_USD: m.USD,
            total_CUP: m.CUP
        }));
        exportarCSV(datos, [
            { key: 'mes', label: 'Mes' },
            { key: 'transacciones', label: 'Transacciones' },
            { key: 'total_USD', label: 'Total USD' },
            { key: 'total_CUP', label: 'Total CUP' }
        ], `reporte_anual_${año}`);
    });
}

/* ============================================================
   IMPRESIÓN A4 · MENSUAL Y ANUAL
   ============================================================ */

function generarEstilosImpresionA4() {
    return `
        @page { size: A4; margin: 15mm; }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
            color: #0f172a;
            background: #fff;
            font-size: 10pt;
            line-height: 1.5;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            padding-bottom: 20px;
            border-bottom: 3px solid #1e3a8a;
            margin-bottom: 24px;
        }
        .negocio { font-size: 20pt; font-weight: 800; color: #1e3a8a; letter-spacing: -0.02em; line-height: 1.1; }
        .datos { font-size: 9pt; color: #475569; margin-top: 8px; line-height: 1.5; }
        .periodo-titulo { text-align: right; }
        .periodo-label { font-size: 10pt; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
        .periodo-nombre { font-size: 22pt; font-weight: 800; color: #1e3a8a; letter-spacing: -0.02em; margin-top: 2px; line-height: 1.1; }
        .periodo-sub { font-size: 10pt; color: #64748b; margin-top: 4px; }
        .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
        .kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; }
        .kpi-label { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; color: #64748b; display: block; margin-bottom: 4px; }
        .kpi-valor { font-size: 15pt; font-weight: 800; color: #1e3a8a; line-height: 1.1; letter-spacing: -0.02em; }
        .kpi-valor.exito { color: #059669; }
        .kpi-valor.peligro { color: #dc2626; }
        .kpi-sub { font-size: 8pt; color: #94a3b8; margin-top: 3px; }
        .subtitulo { font-size: 11pt; font-weight: 700; color: #0f172a; margin: 24px 0 10px; padding-bottom: 6px; border-bottom: 2px solid #1e3a8a; letter-spacing: -0.01em; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
        thead th {
            background: #1e3a8a;
            color: #fff;
            font-size: 8pt;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            padding: 8px 6px;
            text-align: left;
        }
        tbody td {
            padding: 7px 6px;
            border-bottom: 1px solid #e2e8f0;
            font-size: 9.5pt;
            color: #334155;
        }
        tbody tr:last-child td { border-bottom: 2px solid #1e3a8a; }
        .texto-right { text-align: right; }
        .texto-center { text-align: center; }
        .negrita { font-weight: 700; color: #0f172a; }
        .total-row td { background: #f1f5f9; font-weight: 700; color: #1e3a8a; font-size: 10pt; }
        .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #e2e8f0; text-align: center; font-size: 8pt; color: #94a3b8; }
        .print-controls {
            position: fixed; top: 12px; right: 12px;
            background: #fff; border: 1px solid #cbd5e1; padding: 8px; border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.12);
            display: flex; gap: 8px;
        }
        .print-controls button {
            padding: 8px 16px; font-family: inherit; font-size: 13px; font-weight: 600;
            background: #2563eb; color: #fff; border: none; border-radius: 6px; cursor: pointer;
        }
        @media print { .print-controls { display: none; } }
    `;
}

function abrirVentanaImpresion(titulo, htmlBody, estilosExtra = '') {
    const configFactura = obtener('factura_config', {});
    const nombreNegocio = configFactura.nombre_negocio || 'Mi Almacén';
    const direccion = configFactura.direccion || '';
    const telefono = configFactura.telefono || '';
    const email = configFactura.email || '';

    const datosHeader = [
        direccion, telefono ? `Tel: ${telefono}` : '', email
    ].filter(Boolean).join(' · ');

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>${escaparHtml(titulo)}</title>
    <style>${generarEstilosImpresionA4()} ${estilosExtra}</style>
</head>
<body>
    <div class="print-controls">
        <button onclick="window.print()">🖨 Imprimir de nuevo</button>
    </div>

    <div class="header">
        <div>
            <div class="negocio">${escaparHtml(nombreNegocio)}</div>
            ${datosHeader ? `<div class="datos">${escaparHtml(datosHeader)}</div>` : ''}
        </div>
        <div class="periodo-titulo">
            ${htmlBody.tituloHeader}
        </div>
    </div>

    ${htmlBody.contenido}

    <div class="footer">
        Reporte generado electrónicamente · ${escaparHtml(nombreNegocio)} · ${formatearFechaHora(new Date())}
    </div>

    <script>
        window.addEventListener('load', function() {
            setTimeout(function() { window.print(); }, 300);
        });
    <\/script>
</body>
</html>`;

    const ventana = window.open('', '_blank');
    if (!ventana) {
        alert('El navegador bloqueó la ventana. Permite ventanas emergentes.');
        return;
    }
    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();
}

function imprimirMensual(año, mes) {
    const inicioMes = new Date(año, mes, 1).toISOString().slice(0, 10);
    const finMes = new Date(año, mes + 1, 0).toISOString().slice(0, 10);

    const ventas = ventasValidas(obtenerLista(COLECCIONES.VENTAS))
        .filter(v => fechaEnMes(v.fecha, año, mes));
    const devoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES)
        .filter(d => fechaEnMes(d.fecha, año, mes));
    const cierres = obtenerLista(COLECCIONES.CIERRES)
        .filter(c => {
            const f = new Date(c.fecha + 'T12:00:00');
            return f.getFullYear() === año && f.getMonth() === mes;
        });

    const totalesVentas = calcularTotales(ventas);
    const totalesDev = calcularTotales(devoluciones, 'moneda', 'monto_total');
    const ventasNetasUSD = totalesVentas.USD - totalesDev.USD;
    const ventasNetasCUP = totalesVentas.CUP - totalesDev.CUP;

    const porMetodo = { efectivo: { USD: 0, CUP: 0, cantidad: 0 }, transferencia: { USD: 0, CUP: 0, cantidad: 0 }, fiado: { USD: 0, CUP: 0, cantidad: 0 } };
    ventas.forEach(v => {
        const m = v.moneda === 'CUP' ? 'CUP' : 'USD';
        const metodo = v.metodo_pago || 'efectivo';
        if (porMetodo[metodo]) {
            porMetodo[metodo][m] += Number(v.total) || 0;
            porMetodo[metodo].cantidad++;
        }
    });

    const porDia = agruparVentasPorDia(año, mes);
    const diasConVentas = porDia.filter(d => d.cantidad > 0).length;
    const promedioDiarioUSD = diasConVentas > 0 ? totalesVentas.USD / diasConVentas : 0;

    const topProductos = productosEnRango(inicioMes, finMes).slice(0, 15);

    const tituloHeader = `
        <div class="periodo-label">Reporte mensual</div>
        <div class="periodo-nombre">${MESES[mes]} ${año}</div>
        <div class="periodo-sub">${diasConVentas} día(s) con ventas</div>
    `;

    const contenido = `
        <div class="kpi-grid">
            <div class="kpi">
                <span class="kpi-label">Ventas USD</span>
                <span class="kpi-valor">${formatearMoneda(totalesVentas.USD, 'USD')}</span>
                <div class="kpi-sub">${totalesVentas.cantidad} transacciones</div>
            </div>
            <div class="kpi">
                <span class="kpi-label">Ventas CUP</span>
                <span class="kpi-valor">${formatearMoneda(totalesVentas.CUP, 'CUP')}</span>
            </div>
            <div class="kpi">
                <span class="kpi-label">Devoluciones USD</span>
                <span class="kpi-valor peligro">${formatearMoneda(totalesDev.USD, 'USD')}</span>
            </div>
            <div class="kpi">
                <span class="kpi-label">Ventas netas USD</span>
                <span class="kpi-valor exito">${formatearMoneda(ventasNetasUSD, 'USD')}</span>
            </div>
        </div>

        <div class="subtitulo">Resumen general</div>
        <table>
            <tbody>
                <tr><td>Total ventas USD</td><td class="texto-right negrita">${formatearMoneda(totalesVentas.USD, 'USD')}</td></tr>
                <tr><td>Total ventas CUP</td><td class="texto-right negrita">${formatearMoneda(totalesVentas.CUP, 'CUP')}</td></tr>
                <tr><td>Total devoluciones USD</td><td class="texto-right negrita" style="color:#dc2626">- ${formatearMoneda(totalesDev.USD, 'USD')}</td></tr>
                <tr><td>Total devoluciones CUP</td><td class="texto-right negrita" style="color:#dc2626">- ${formatearMoneda(totalesDev.CUP, 'CUP')}</td></tr>
                <tr class="total-row"><td>VENTAS NETAS USD</td><td class="texto-right">${formatearMoneda(ventasNetasUSD, 'USD')}</td></tr>
                <tr class="total-row"><td>VENTAS NETAS CUP</td><td class="texto-right">${formatearMoneda(ventasNetasCUP, 'CUP')}</td></tr>
            </tbody>
        </table>

        <div class="subtitulo">Desglose por método de pago</div>
        <table>
            <thead>
                <tr>
                    <th>Método</th>
                    <th class="texto-center">Transacciones</th>
                    <th class="texto-right">USD</th>
                    <th class="texto-right">CUP</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <td>💵 Efectivo</td>
                    <td class="texto-center">${porMetodo.efectivo.cantidad}</td>
                    <td class="texto-right">${formatearMoneda(porMetodo.efectivo.USD, 'USD')}</td>
                    <td class="texto-right">${formatearMoneda(porMetodo.efectivo.CUP, 'CUP')}</td>
                </tr>
                <tr>
                    <td>🏦 Transferencia</td>
                    <td class="texto-center">${porMetodo.transferencia.cantidad}</td>
                    <td class="texto-right">${formatearMoneda(porMetodo.transferencia.USD, 'USD')}</td>
                    <td class="texto-right">${formatearMoneda(porMetodo.transferencia.CUP, 'CUP')}</td>
                </tr>
                <tr>
                    <td>📝 Fiado</td>
                    <td class="texto-center">${porMetodo.fiado.cantidad}</td>
                    <td class="texto-right">${formatearMoneda(porMetodo.fiado.USD, 'USD')}</td>
                    <td class="texto-right">${formatearMoneda(porMetodo.fiado.CUP, 'CUP')}</td>
                </tr>
                <tr class="total-row">
                    <td>TOTAL</td>
                    <td class="texto-center">${ventas.length}</td>
                    <td class="texto-right">${formatearMoneda(totalesVentas.USD, 'USD')}</td>
                    <td class="texto-right">${formatearMoneda(totalesVentas.CUP, 'CUP')}</td>
                </tr>
            </tbody>
        </table>

        <div class="subtitulo">Indicadores operativos</div>
        <table>
            <tbody>
                <tr><td>Cierres de caja realizados</td><td class="texto-right negrita">${cierres.length}</td></tr>
                <tr><td>Días con ventas</td><td class="texto-right negrita">${diasConVentas}</td></tr>
                <tr><td>Promedio diario USD</td><td class="texto-right negrita">${formatearMoneda(promedioDiarioUSD, 'USD')}</td></tr>
            </tbody>
        </table>

        ${topProductos.length > 0 ? `
            <div class="subtitulo">Top ${topProductos.length} productos del mes</div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 8%;">#</th>
                        <th style="width: 15%;">Código</th>
                        <th>Producto</th>
                        <th class="texto-center" style="width: 12%;">Cantidad</th>
                        <th class="texto-right" style="width: 18%;">Monto USD</th>
                        <th class="texto-right" style="width: 18%;">Monto CUP</th>
                    </tr>
                </thead>
                <tbody>
                    ${topProductos.map((p, i) => `
                        <tr>
                            <td><strong>#${i + 1}</strong></td>
                            <td>${escaparHtml(p.codigo)}</td>
                            <td>${escaparHtml(p.nombre)}</td>
                            <td class="texto-center negrita">${p.cantidad}</td>
                            <td class="texto-right">${p.monto_USD > 0 ? formatearMoneda(p.monto_USD, 'USD') : '—'}</td>
                            <td class="texto-right">${p.monto_CUP > 0 ? formatearMoneda(p.monto_CUP, 'CUP') : '—'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        ` : ''}
    `;

    abrirVentanaImpresion(`Reporte mensual ${MESES[mes]} ${año}`, { tituloHeader, contenido });
}

function imprimirAnual(año) {
    const inicioAño = `${año}-01-01`;
    const finAño = `${año}-12-31`;

    const ventas = ventasValidas(obtenerLista(COLECCIONES.VENTAS))
        .filter(v => fechaEnAño(v.fecha, año));
    const devoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES)
        .filter(d => fechaEnAño(d.fecha, año));

    const totalesVentas = calcularTotales(ventas);
    const totalesDev = calcularTotales(devoluciones, 'moneda', 'monto_total');
    const ventasNetasUSD = totalesVentas.USD - totalesDev.USD;
    const ventasNetasCUP = totalesVentas.CUP - totalesDev.CUP;

    const porMes = agruparVentasPorMes(año);
    const mesesConVentas = porMes.filter(m => m.cantidad > 0);
    const mejorMes = mesesConVentas.length > 0
        ? mesesConVentas.reduce((max, m) => (m.USD + m.CUP / 100) > (max.USD + max.CUP / 100) ? m : max)
        : null;
    const peorMes = mesesConVentas.length > 0
        ? mesesConVentas.reduce((min, m) => (m.USD + m.CUP / 100) < (min.USD + min.CUP / 100) ? m : min)
        : null;
    const promedioMensualUSD = mesesConVentas.length > 0 ? totalesVentas.USD / mesesConVentas.length : 0;

    const topProductos = productosEnRango(inicioAño, finAño).slice(0, 20);

    const tituloHeader = `
        <div class="periodo-label">Reporte anual</div>
        <div class="periodo-nombre">Año ${año}</div>
        <div class="periodo-sub">${mesesConVentas.length} mes(es) con actividad</div>
    `;

    const contenido = `
        <div class="kpi-grid">
            <div class="kpi">
                <span class="kpi-label">Ventas USD</span>
                <span class="kpi-valor">${formatearMoneda(totalesVentas.USD, 'USD')}</span>
                <div class="kpi-sub">${totalesVentas.cantidad} transacciones</div>
            </div>
            <div class="kpi">
                <span class="kpi-label">Ventas CUP</span>
                <span class="kpi-valor">${formatearMoneda(totalesVentas.CUP, 'CUP')}</span>
            </div>
            <div class="kpi">
                <span class="kpi-label">Ventas netas USD</span>
                <span class="kpi-valor exito">${formatearMoneda(ventasNetasUSD, 'USD')}</span>
            </div>
            <div class="kpi">
                <span class="kpi-label">Promedio mensual</span>
                <span class="kpi-valor">${formatearMoneda(promedioMensualUSD, 'USD')}</span>
            </div>
        </div>

        <div class="subtitulo">Resumen general del año</div>
        <table>
            <tbody>
                <tr><td>Total ventas USD</td><td class="texto-right negrita">${formatearMoneda(totalesVentas.USD, 'USD')}</td></tr>
                <tr><td>Total ventas CUP</td><td class="texto-right negrita">${formatearMoneda(totalesVentas.CUP, 'CUP')}</td></tr>
                <tr><td>Total devoluciones USD</td><td class="texto-right negrita" style="color:#dc2626">- ${formatearMoneda(totalesDev.USD, 'USD')}</td></tr>
                <tr><td>Total devoluciones CUP</td><td class="texto-right negrita" style="color:#dc2626">- ${formatearMoneda(totalesDev.CUP, 'CUP')}</td></tr>
                <tr class="total-row"><td>VENTAS NETAS USD</td><td class="texto-right">${formatearMoneda(ventasNetasUSD, 'USD')}</td></tr>
                <tr class="total-row"><td>VENTAS NETAS CUP</td><td class="texto-right">${formatearMoneda(ventasNetasCUP, 'CUP')}</td></tr>
                <tr><td>Mejor mes</td><td class="texto-right negrita">${mejorMes ? escaparHtml(mejorMes.nombre) : '—'}</td></tr>
                <tr><td>Peor mes</td><td class="texto-right negrita">${peorMes ? escaparHtml(peorMes.nombre) : '—'}</td></tr>
            </tbody>
        </table>

        <div class="subtitulo">Desglose mensual</div>
        <table>
            <thead>
                <tr>
                    <th>Mes</th>
                    <th class="texto-center">Transacciones</th>
                    <th class="texto-right">USD</th>
                    <th class="texto-right">CUP</th>
                </tr>
            </thead>
            <tbody>
                ${porMes.map(m => `
                    <tr${m.cantidad === 0 ? ' style="opacity:0.4"' : ''}>
                        <td>${escaparHtml(m.nombre)}</td>
                        <td class="texto-center">${m.cantidad}</td>
                        <td class="texto-right">${formatearMoneda(m.USD, 'USD')}</td>
                        <td class="texto-right">${formatearMoneda(m.CUP, 'CUP')}</td>
                    </tr>
                `).join('')}
                <tr class="total-row">
                    <td>TOTAL AÑO</td>
                    <td class="texto-center">${ventas.length}</td>
                    <td class="texto-right">${formatearMoneda(totalesVentas.USD, 'USD')}</td>
                    <td class="texto-right">${formatearMoneda(totalesVentas.CUP, 'CUP')}</td>
                </tr>
            </tbody>
        </table>

        ${topProductos.length > 0 ? `
            <div class="subtitulo">Top ${topProductos.length} productos del año</div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 8%;">#</th>
                        <th style="width: 15%;">Código</th>
                        <th>Producto</th>
                        <th class="texto-center" style="width: 12%;">Cantidad</th>
                        <th class="texto-right" style="width: 18%;">Monto USD</th>
                        <th class="texto-right" style="width: 18%;">Monto CUP</th>
                    </tr>
                </thead>
                <tbody>
                    ${topProductos.map((p, i) => `
                        <tr>
                            <td><strong>#${i + 1}</strong></td>
                            <td>${escaparHtml(p.codigo)}</td>
                            <td>${escaparHtml(p.nombre)}</td>
                            <td class="texto-center negrita">${p.cantidad}</td>
                            <td class="texto-right">${p.monto_USD > 0 ? formatearMoneda(p.monto_USD, 'USD') : '—'}</td>
                            <td class="texto-right">${p.monto_CUP > 0 ? formatearMoneda(p.monto_CUP, 'CUP') : '—'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        ` : ''}
    `;

    abrirVentanaImpresion(`Reporte anual ${año}`, { tituloHeader, contenido });
}