import {
    obtenerLista,
    COLECCIONES
} from '../storage.js';
import {
    formatearMoneda,
    formatearFecha,
    formatearFechaHora,
    exportarCSV,
    escaparHtml,
    escaparAtributo
} from '../utils.js';
import { SIN_CONTENEDOR } from '../movimientos.js';
import { renderReporteMensual, renderReporteAnual } from '../reportes-periodos.js';

let ventasCache = [];
let productosCache = [];
let fiadosCache = [];
let contenedoresCache = [];
let devolucionesCache = [];
let pestañaActiva = 'ventas';
let rangoInicio = '';
let rangoFin = '';
let contenedorSeleccionado = '';

export function render(container) {
    ventasCache = obtenerLista(COLECCIONES.VENTAS);
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
    fiadosCache = obtenerLista(COLECCIONES.FIADOS);
    contenedoresCache = obtenerLista(COLECCIONES.CONTENEDORES);
    devolucionesCache = obtenerLista(COLECCIONES.DEVOLUCIONES);

    const ahora = new Date();
    rangoInicio = new Date(ahora.getFullYear(), ahora.getMonth(), 1).toISOString().slice(0, 10);
    rangoFin = ahora.toISOString().slice(0, 10);
    contenedorSeleccionado = '';

    container.innerHTML = `
        <div class="modulo-encabezado">
            <h2>Reportes</h2>
            <p class="modulo-descripcion">Análisis del negocio y exportación para el socio en Panamá.</p>
        </div>

        <div class="tabs">
            <button class="tab-btn activo" data-tab="ventas">📊 Ventas por período</button>
            <button class="tab-btn" data-tab="productos">🏆 Más vendidos</button>
            <button class="tab-btn" data-tab="stock">⚠ Stock bajo</button>
            <button class="tab-btn" data-tab="contenedores">📦 Stock por contenedor</button>
            <button class="tab-btn" data-tab="fiados">📝 Fiados por cliente</button>
            <button class="tab-btn" data-tab="devoluciones">↩ Devoluciones</button>
            <button class="tab-btn" data-tab="mensual">📅 Resumen mensual</button>
            <button class="tab-btn" data-tab="anual">📆 Resumen anual</button>
        </div>

        <div id="reporte-contenido"></div>
    `;

    container.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            pestañaActiva = btn.dataset.tab;
            container.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('activo', b === btn));
            renderPestaña();
        });
    });

    renderPestaña();
}

function renderPestaña() {
    const contenedor = document.getElementById('reporte-contenido');
    contenedor.innerHTML = '';
    if (pestañaActiva === 'ventas') renderReporteVentas(contenedor);
    if (pestañaActiva === 'productos') renderReporteProductos(contenedor);
    if (pestañaActiva === 'stock') renderReporteStock(contenedor);
    if (pestañaActiva === 'contenedores') renderReporteContenedores(contenedor);
    if (pestañaActiva === 'fiados') renderReporteFiados(contenedor);
    if (pestañaActiva === 'devoluciones') renderReporteDevoluciones(contenedor);
    if (pestañaActiva === 'mensual') renderReporteMensual(contenedor);
    if (pestañaActiva === 'anual') renderReporteAnual(contenedor);
}

/* ========== HELPERS ========== */

function enRango(fechaISO) {
    if (!fechaISO) return false;
    const fecha = new Date(fechaISO);
    if (isNaN(fecha.getTime())) return false;
    const dia = fecha.toISOString().slice(0, 10);
    if (rangoInicio && dia < rangoInicio) return false;
    if (rangoFin && dia > rangoFin) return false;
    return true;
}

function renderSelectorFechas() {
    return `
        <div class="toolbar toolbar-fechas">
            <div class="form-group-inline">
                <label>Desde</label>
                <input type="date" id="rango-inicio" value="${rangoInicio}">
            </div>
            <div class="form-group-inline">
                <label>Hasta</label>
                <input type="date" id="rango-fin" value="${rangoFin}">
            </div>
            <button class="btn btn-primary" id="btn-aplicar-rango">Aplicar</button>
            <button class="btn btn-secondary-modal" id="btn-rango-mes">Este mes</button>
            <button class="btn btn-secondary-modal" id="btn-rango-30d">Últimos 30 días</button>
        </div>
    `;
}

function enlazarControlesFecha() {
    const inicio = document.getElementById('rango-inicio');
    const fin = document.getElementById('rango-fin');
    const btnAplicar = document.getElementById('btn-aplicar-rango');
    const btnMes = document.getElementById('btn-rango-mes');
    const btn30 = document.getElementById('btn-rango-30d');

    btnAplicar.addEventListener('click', () => {
        rangoInicio = inicio.value;
        rangoFin = fin.value;
        if (rangoInicio && rangoFin && rangoInicio > rangoFin) {
            alert('La fecha "Desde" no puede ser posterior a "Hasta".');
            return;
        }
        renderPestaña();
    });

    btnMes.addEventListener('click', () => {
        const ahora = new Date();
        rangoInicio = new Date(ahora.getFullYear(), ahora.getMonth(), 1).toISOString().slice(0, 10);
        rangoFin = ahora.toISOString().slice(0, 10);
        renderPestaña();
    });

    btn30.addEventListener('click', () => {
        const ahora = new Date();
        const hace30 = new Date(ahora);
        hace30.setDate(ahora.getDate() - 30);
        rangoInicio = hace30.toISOString().slice(0, 10);
        rangoFin = ahora.toISOString().slice(0, 10);
        renderPestaña();
    });
}

/* ========== REPORTE 1: VENTAS POR PERÍODO ========== */

function renderReporteVentas(contenedor) {
    const ventasPeriodo = ventasCache.filter(v =>
        (v.estado === 'completada' || v.estado === 'parcial_devuelta') && enRango(v.fecha)
    );
    const ordenadas = [...ventasPeriodo].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    const totales = {
        CUP: ordenadas.filter(v => v.moneda === 'CUP').reduce((s, v) => s + Number(v.total), 0),
        USD: ordenadas.filter(v => v.moneda === 'USD').reduce((s, v) => s + Number(v.total), 0)
    };
    const metodos = { efectivo: 0, transferencia: 0, fiado: 0 };
    ordenadas.forEach(v => { metodos[v.metodo_pago] = (metodos[v.metodo_pago] || 0) + 1; });

    const filas = ordenadas.map(v => `
        <tr>
            <td><strong>${escaparHtml(v.numero)}</strong></td>
            <td>${formatearFechaHora(v.fecha)}</td>
            <td>${escaparHtml(v.cliente || '—')}</td>
            <td>${formatearMoneda(v.total, v.moneda)}</td>
            <td>${v.metodo_pago}</td>
        </tr>
    `).join('');

    contenedor.innerHTML = `
        <div class="tarjeta">
            ${renderSelectorFechas()}

            <div class="kpi-grid">
                <div class="kpi">
                    <span class="kpi-label">Ventas registradas</span>
                    <span class="kpi-valor">${ordenadas.length}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Total USD</span>
                    <span class="kpi-valor">${formatearMoneda(totales.USD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Total CUP</span>
                    <span class="kpi-valor">${formatearMoneda(totales.CUP, 'CUP')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Ticket promedio (USD)</span>
                    <span class="kpi-valor">${ordenadas.filter(v => v.moneda === 'USD').length > 0
                        ? formatearMoneda(totales.USD / ordenadas.filter(v => v.moneda === 'USD').length, 'USD')
                        : '—'}</span>
                </div>
            </div>

            <div class="metodos-pago">
                <span class="texto-suave">Por método de pago:</span>
                <span class="badge badge-info">Efectivo: ${metodos.efectivo}</span>
                <span class="badge badge-info">Transferencia: ${metodos.transferencia}</span>
                <span class="badge badge-advertencia">Fiado: ${metodos.fiado}</span>
            </div>

            <div class="encabezado-tabla">
                <h4>Detalle</h4>
                <button class="btn btn-secondary-modal" id="btn-exportar-ventas">⬇ Exportar CSV</button>
            </div>

            ${ordenadas.length === 0
                ? '<div class="tarjeta-vacia"><p>Sin ventas en el período seleccionado</p></div>'
                : `<table class="tabla">
                    <thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th>Total</th><th>Método</th></tr></thead>
                    <tbody>${filas}</tbody>
                </table>`}
        </div>
    `;

    enlazarControlesFecha();

    document.getElementById('btn-exportar-ventas').addEventListener('click', () => {
        const datos = ordenadas.map(v => ({
            numero: v.numero,
            fecha: formatearFechaHora(v.fecha),
            cliente: v.cliente || '',
            items: v.items.length,
            subtotal: v.subtotal,
            descuento: v.descuento,
            total: v.total,
            moneda: v.moneda,
            metodo_pago: v.metodo_pago
        }));
        exportarCSV(datos, [
            { key: 'numero', label: 'Número' },
            { key: 'fecha', label: 'Fecha' },
            { key: 'cliente', label: 'Cliente' },
            { key: 'items', label: 'Ítems' },
            { key: 'subtotal', label: 'Subtotal' },
            { key: 'descuento', label: 'Descuento' },
            { key: 'total', label: 'Total' },
            { key: 'moneda', label: 'Moneda' },
            { key: 'metodo_pago', label: 'Método de pago' }
        ], 'reporte_ventas');
    });
}

/* ========== REPORTE 2: PRODUCTOS MÁS VENDIDOS ========== */

function renderReporteProductos(contenedor) {
    const acumulado = {};
    ventasCache
        .filter(v => (v.estado === 'completada' || v.estado === 'parcial_devuelta') && enRango(v.fecha))
        .forEach(v => {
            v.items.forEach(item => {
                if (!acumulado[item.producto_id]) {
                    acumulado[item.producto_id] = {
                        producto_id: item.producto_id,
                        codigo: item.codigo,
                        nombre: item.nombre,
                        cantidad: 0,
                        monto_CUP: 0,
                        monto_USD: 0,
                        moneda: v.moneda
                    };
                }
                acumulado[item.producto_id].cantidad += item.cantidad;
                if (v.moneda === 'USD') acumulado[item.producto_id].monto_USD += item.subtotal;
                else acumulado[item.producto_id].monto_CUP += item.subtotal;
            });
        });

    const ranking = Object.values(acumulado).sort((a, b) => b.cantidad - a.cantidad);

    const filas = ranking.map((r, i) => `
        <tr>
            <td><strong>#${i + 1}</strong></td>
            <td>${escaparHtml(r.codigo)}</td>
            <td>${escaparHtml(r.nombre)}</td>
            <td><strong>${r.cantidad}</strong></td>
            <td>${r.monto_USD > 0 ? formatearMoneda(r.monto_USD, 'USD') : '—'}</td>
            <td>${r.monto_CUP > 0 ? formatearMoneda(r.monto_CUP, 'CUP') : '—'}</td>
        </tr>
    `).join('');

    contenedor.innerHTML = `
        <div class="tarjeta">
            ${renderSelectorFechas()}
            <div class="encabezado-tabla">
                <h4>Ranking por cantidad vendida</h4>
                <button class="btn btn-secondary-modal" id="btn-exportar-productos">⬇ Exportar CSV</button>
            </div>
            ${ranking.length === 0
                ? '<div class="tarjeta-vacia"><p>Sin ventas en el período seleccionado</p></div>'
                : `<table class="tabla">
                    <thead><tr><th>#</th><th>Código</th><th>Producto</th><th>Cantidad</th><th>Monto USD</th><th>Monto CUP</th></tr></thead>
                    <tbody>${filas}</tbody>
                </table>`}
        </div>
    `;

    enlazarControlesFecha();

    document.getElementById('btn-exportar-productos').addEventListener('click', () => {
        exportarCSV(ranking, [
            { key: 'codigo', label: 'Código' },
            { key: 'nombre', label: 'Producto' },
            { key: 'cantidad', label: 'Cantidad vendida' },
            { key: 'monto_USD', label: 'Monto USD' },
            { key: 'monto_CUP', label: 'Monto CUP' }
        ], 'reporte_productos_mas_vendidos');
    });
}

/* ========== REPORTE 3: STOCK BAJO ========== */

function renderReporteStock(contenedor) {
    const bajos = productosCache
        .filter(p => Number(p.stock_actual) <= Number(p.stock_minimo))
        .sort((a, b) => (a.stock_actual - a.stock_minimo) - (b.stock_actual - b.stock_minimo));

    const filas = bajos.map(p => {
        const faltante = Math.max(0, Number(p.stock_minimo) - Number(p.stock_actual));
        const enTransito = Number(p.stock_en_transito) || 0;
        return `
            <tr>
                <td><strong>${escaparHtml(p.codigo)}</strong></td>
                <td>${escaparHtml(p.nombre)}</td>
                <td>${escaparHtml(p.categoria || '—')}</td>
                <td class="texto-peligro negrita">${p.stock_actual}</td>
                <td>${p.stock_minimo}</td>
                <td class="negrita">${faltante}</td>
                <td>${enTransito > 0
                    ? `<span class="badge badge-info">+${enTransito} en tránsito</span>`
                    : '<span class="texto-suave">—</span>'}</td>
            </tr>
        `;
    }).join('');

    contenedor.innerHTML = `
        <div class="tarjeta">
            <div class="encabezado-fila">
                <div>
                    <h4>Productos con stock bajo o agotado</h4>
                    <p class="texto-suave mt-2">
                        ${bajos.length > 0
                            ? `Hay <strong>${bajos.length}</strong> producto(s) por debajo del mínimo. Comparte este reporte con tu socio en Panamá.`
                            : 'Todos los productos están por encima del stock mínimo.'}
                    </p>
                </div>
                <button class="btn btn-secondary-modal" id="btn-exportar-stock">⬇ Exportar CSV</button>
            </div>
            ${bajos.length === 0
                ? '<div class="tarjeta-vacia mt-4"><p>Sin alertas de stock</p><span>Buen trabajo manteniendo el inventario.</span></div>'
                : `<table class="tabla mt-4">
                    <thead><tr><th>Código</th><th>Producto</th><th>Categoría</th><th>Stock actual</th><th>Mínimo</th><th>Faltante</th><th>En tránsito</th></tr></thead>
                    <tbody>${filas}</tbody>
                </table>`}
        </div>
    `;

    document.getElementById('btn-exportar-stock').addEventListener('click', () => {
        const datos = bajos.map(p => ({
            codigo: p.codigo,
            nombre: p.nombre,
            categoria: p.categoria || '',
            stock_actual: p.stock_actual,
            stock_minimo: p.stock_minimo,
            faltante: Math.max(0, Number(p.stock_minimo) - Number(p.stock_actual)),
            stock_en_transito: p.stock_en_transito || 0,
            precio_mayorista: p.precio_mayorista,
            moneda: p.moneda
        }));
        exportarCSV(datos, [
            { key: 'codigo', label: 'Código' },
            { key: 'nombre', label: 'Producto' },
            { key: 'categoria', label: 'Categoría' },
            { key: 'stock_actual', label: 'Stock actual' },
            { key: 'stock_minimo', label: 'Stock mínimo' },
            { key: 'faltante', label: 'Faltante' },
            { key: 'stock_en_transito', label: 'En tránsito' },
            { key: 'precio_mayorista', label: 'Precio mayorista' },
            { key: 'moneda', label: 'Moneda' }
        ], 'reporte_stock_bajo');
    });
}

/* ========== REPORTE 4: STOCK POR CONTENEDOR ========== */

function renderReporteContenedores(contenedor) {
    const activos = contenedoresCache.filter(c => c.estado !== 'cerrado');

    const datosPorContenedor = [];

    activos.forEach(c => {
        const productos = productosCache.filter(p => Number(p.stocks_por_contenedor?.[c.id] || 0) > 0);
        const unidades = productos.reduce((s, p) => s + Number(p.stocks_por_contenedor[c.id] || 0), 0);
        const valor = productos.reduce((s, p) => {
            const cant = Number(p.stocks_por_contenedor[c.id] || 0);
            const precio = Number(p.precio_compra) || 0;
            return s + cant * precio;
        }, 0);
        datosPorContenedor.push({
            id: c.id,
            codigo: c.codigo,
            nombre: c.nombre,
            estado: 'activo',
            creado_en: c.creado_en,
            productos,
            unidades,
            valor,
            moneda: productos[0]?.moneda || 'USD'
        });
    });

    const productosSinCont = productosCache.filter(p => Number(p.stocks_por_contenedor?.[SIN_CONTENEDOR] || 0) > 0);
    if (productosSinCont.length > 0) {
        const unidades = productosSinCont.reduce((s, p) => s + Number(p.stocks_por_contenedor[SIN_CONTENEDOR] || 0), 0);
        const valor = productosSinCont.reduce((s, p) => {
            const cant = Number(p.stocks_por_contenedor[SIN_CONTENEDOR] || 0);
            const precio = Number(p.precio_compra) || 0;
            return s + cant * precio;
        }, 0);
        datosPorContenedor.push({
            id: SIN_CONTENEDOR,
            codigo: 'Sin contenedor',
            nombre: 'Stock suelto sin asignar',
            estado: 'sin_asignar',
            creado_en: null,
            productos: productosSinCont,
            unidades,
            valor,
            moneda: productosSinCont[0]?.moneda || 'USD'
        });
    }

    datosPorContenedor.sort((a, b) => {
        if (a.id === SIN_CONTENEDOR) return 1;
        if (b.id === SIN_CONTENEDOR) return -1;
        return new Date(a.creado_en || 0) - new Date(b.creado_en || 0);
    });

    const totalUnidades = datosPorContenedor.reduce((s, c) => s + c.unidades, 0);
    const totalValorUSD = datosPorContenedor.filter(c => c.moneda === 'USD').reduce((s, c) => s + c.valor, 0);
    const totalValorCUP = datosPorContenedor.filter(c => c.moneda === 'CUP').reduce((s, c) => s + c.valor, 0);
    const contenedoresConStock = datosPorContenedor.filter(c => c.id !== SIN_CONTENEDOR).length;

    const tarjetas = datosPorContenedor.map(c => {
        const esSinCont = c.id === SIN_CONTENEDOR;
        const claseChip = esSinCont ? 'sin-contenedor-chip' : '';
        return `
            <div class="contenedor-reporte-card ${esSinCont ? 'contenedor-reporte-sin' : ''}">
                <div class="contenedor-reporte-header">
                    <span class="contenedor-chip ${claseChip}"><strong>${escaparHtml(c.codigo)}</strong></span>
                    ${esSinCont ? '' : `<span class="badge badge-exito">Activo</span>`}
                </div>
                <div class="contenedor-reporte-nombre">${escaparHtml(c.nombre)}</div>
                <div class="contenedor-reporte-stats">
                    <div>
                        <span class="texto-suave">Productos:</span>
                        <strong>${c.productos.length}</strong>
                    </div>
                    <div>
                        <span class="texto-suave">Unidades:</span>
                        <strong>${c.unidades}</strong>
                    </div>
                    <div>
                        <span class="texto-suave">Valor:</span>
                        <strong>${formatearMoneda(c.valor, c.moneda)}</strong>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    const opcionesContenedor = datosPorContenedor.map(c =>
        `<option value="${escaparAtributo(c.id)}" ${contenedorSeleccionado === c.id ? 'selected' : ''}>${escaparHtml(c.codigo)} — ${escaparHtml(c.nombre)}</option>`
    ).join('');

    const datosFiltrados = contenedorSeleccionado
        ? datosPorContenedor.filter(c => c.id === contenedorSeleccionado)
        : datosPorContenedor;

    const filas = [];
    datosFiltrados.forEach(c => {
        c.productos.forEach(p => {
            const cant = Number(p.stocks_por_contenedor[c.id] || 0);
            const precioCompra = Number(p.precio_compra) || 0;
            const valor = cant * precioCompra;
            filas.push(`
                <tr>
                    <td><strong>${escaparHtml(p.codigo)}</strong></td>
                    <td>${escaparHtml(p.nombre)}</td>
                    <td>${escaparHtml(p.categoria || '—')}</td>
                    <td>
                        <span class="contenedor-chip ${c.id === SIN_CONTENEDOR ? 'sin-contenedor-chip' : ''}">
                            <strong>${escaparHtml(c.codigo)}</strong>
                        </span>
                    </td>
                    <td class="texto-right negrita">${cant}</td>
                    <td class="texto-right">${formatearMoneda(precioCompra, p.moneda || 'USD')}</td>
                    <td class="texto-right negrita">${formatearMoneda(valor, p.moneda || 'USD')}</td>
                </tr>
            `);
        });
    });

    contenedor.innerHTML = `
        <div class="tarjeta">
            <div class="encabezado-fila">
                <div>
                    <h4>Stock distribuido por contenedor</h4>
                    <p class="texto-suave mt-2">
                        ${datosPorContenedor.length > 0
                            ? `<strong>${contenedoresConStock}</strong> contenedor(es) con stock · <strong>${productosSinCont.length}</strong> producto(s) sin asignar`
                            : 'Aún no hay contenedores con stock.'}
                    </p>
                </div>
                <button class="btn btn-secondary-modal" id="btn-exportar-contenedores">⬇ Exportar CSV</button>
            </div>

            <div class="kpi-grid mt-4">
                <div class="kpi">
                    <span class="kpi-label">Contenedores con stock</span>
                    <span class="kpi-valor">${contenedoresConStock}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Total unidades</span>
                    <span class="kpi-valor">${totalUnidades}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Valor total USD</span>
                    <span class="kpi-valor">${formatearMoneda(totalValorUSD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Valor total CUP</span>
                    <span class="kpi-valor">${formatearMoneda(totalValorCUP, 'CUP')}</span>
                </div>
            </div>

            ${datosPorContenedor.length === 0
                ? '<div class="tarjeta-vacia mt-4"><p>Sin stock en contenedores</p><span>Crea un contenedor y asígnale stock desde Inventario.</span></div>'
                : `
                    <h4 class="seccion-titulo mt-4">Resumen por contenedor</h4>
                    <div class="contenedores-reporte-grid">${tarjetas}</div>

                    <div class="encabezado-tabla mt-6">
                        <h4>Detalle por producto</h4>
                        <select id="filtro-contenedor-reporte" class="filtro-select">
                            <option value="">Todos los contenedores</option>
                            ${opcionesContenedor}
                        </select>
                    </div>

                    ${filas.length === 0
                        ? '<div class="tarjeta-vacia"><p>Sin productos en este contenedor</p></div>'
                        : `<table class="tabla">
                            <thead><tr>
                                <th>Código</th><th>Producto</th><th>Categoría</th><th>Contenedor</th>
                                <th class="texto-right">Cantidad</th><th class="texto-right">Precio compra</th><th class="texto-right">Valor</th>
                            </tr></thead>
                            <tbody>${filas.join('')}</tbody>
                        </table>`}
                `}
        </div>
    `;

    document.getElementById('btn-exportar-contenedores').addEventListener('click', () => {
        const datos = [];
        datosFiltrados.forEach(c => {
            c.productos.forEach(p => {
                const cant = Number(p.stocks_por_contenedor[c.id] || 0);
                const precioCompra = Number(p.precio_compra) || 0;
                datos.push({
                    contenedor_codigo: c.codigo,
                    contenedor_nombre: c.nombre,
                    producto_codigo: p.codigo,
                    producto_nombre: p.nombre,
                    categoria: p.categoria || '',
                    cantidad: cant,
                    precio_compra: precioCompra,
                    valor: cant * precioCompra,
                    moneda: p.moneda || 'USD'
                });
            });
        });
        exportarCSV(datos, [
            { key: 'contenedor_codigo', label: 'Contenedor' },
            { key: 'contenedor_nombre', label: 'Nombre contenedor' },
            { key: 'producto_codigo', label: 'Código producto' },
            { key: 'producto_nombre', label: 'Producto' },
            { key: 'categoria', label: 'Categoría' },
            { key: 'cantidad', label: 'Cantidad' },
            { key: 'precio_compra', label: 'Precio compra' },
            { key: 'valor', label: 'Valor' },
            { key: 'moneda', label: 'Moneda' }
        ], 'reporte_stock_por_contenedor');
    });

    const filtroSelect = document.getElementById('filtro-contenedor-reporte');
    if (filtroSelect) {
        filtroSelect.addEventListener('change', (e) => {
            contenedorSeleccionado = e.target.value;
            renderPestaña();
        });
    }
}

/* ========== REPORTE 5: FIADOS POR CLIENTE ========== */

function renderReporteFiados(contenedor) {
    const pendientes = fiadosCache.filter(f => f.estado === 'pendiente');
    const porCliente = {};

    pendientes.forEach(f => {
        const clave = f.cliente_id || f.cliente.trim().toLowerCase();
        if (!porCliente[clave]) {
            porCliente[clave] = {
                cliente: f.cliente,
                cliente_id: f.cliente_id || null,
                cantidad: 0,
                saldo_CUP: 0,
                saldo_USD: 0,
                mas_antiguo: f.fecha
            };
        }
        const c = porCliente[clave];
        c.cantidad += 1;
        if (f.moneda === 'USD') c.saldo_USD += Number(f.saldo_pendiente);
        else c.saldo_CUP += Number(f.saldo_pendiente);
        if (new Date(f.fecha) < new Date(c.mas_antiguo)) c.mas_antiguo = f.fecha;
    });

    const lista = Object.values(porCliente).sort((a, b) =>
        (b.saldo_USD + b.saldo_CUP / 100) - (a.saldo_USD + a.saldo_CUP / 100)
    );

    const filas = lista.map(c => {
        const dias = Math.floor((new Date() - new Date(c.mas_antiguo)) / (1000 * 60 * 60 * 24));
        return `
            <tr>
                <td><strong>${escaparHtml(c.cliente)}</strong></td>
                <td>${c.cantidad}</td>
                <td>${c.saldo_USD > 0 ? formatearMoneda(c.saldo_USD, 'USD') : '—'}</td>
                <td>${c.saldo_CUP > 0 ? formatearMoneda(c.saldo_CUP, 'CUP') : '—'}</td>
                <td>${dias} día(s)</td>
            </tr>
        `;
    }).join('');

    const totalUSD = lista.reduce((s, c) => s + c.saldo_USD, 0);
    const totalCUP = lista.reduce((s, c) => s + c.saldo_CUP, 0);

    contenedor.innerHTML = `
        <div class="tarjeta">
            <div class="encabezado-fila">
                <div>
                    <h4>Deuda pendiente agrupada por cliente</h4>
                    <p class="texto-suave mt-2">
                        ${lista.length > 0
                            ? `<strong>${lista.length}</strong> cliente(s) con deuda · Total: ${totalUSD > 0 ? formatearMoneda(totalUSD, 'USD') : ''} ${totalCUP > 0 ? ' · ' + formatearMoneda(totalCUP, 'CUP') : ''}`
                            : 'Sin deudas pendientes.'}
                    </p>
                </div>
                <button class="btn btn-secondary-modal" id="btn-exportar-fiados">⬇ Exportar CSV</button>
            </div>
            ${lista.length === 0
                ? '<div class="tarjeta-vacia mt-4"><p>Sin deudas pendientes</p></div>'
                : `<table class="tabla mt-4">
                    <thead><tr><th>Cliente</th><th>Fiados</th><th>Saldo USD</th><th>Saldo CUP</th><th>Antigüedad</th></tr></thead>
                    <tbody>${filas}</tbody>
                </table>`}
        </div>
    `;

    document.getElementById('btn-exportar-fiados').addEventListener('click', () => {
        const datos = lista.map(c => ({
            cliente: c.cliente,
            cantidad_fiados: c.cantidad,
            saldo_USD: c.saldo_USD,
            saldo_CUP: c.saldo_CUP,
            mas_antiguo: formatearFecha(c.mas_antiguo)
        }));
        exportarCSV(datos, [
            { key: 'cliente', label: 'Cliente' },
            { key: 'cantidad_fiados', label: 'Fiados pendientes' },
            { key: 'saldo_USD', label: 'Saldo USD' },
            { key: 'saldo_CUP', label: 'Saldo CUP' },
            { key: 'mas_antiguo', label: 'Deuda más antigua' }
        ], 'reporte_fiados_por_cliente');
    });
}

/* ========== REPORTE 6: DEVOLUCIONES ========== */

function renderReporteDevoluciones(contenedor) {
    const devolucionesPeriodo = devolucionesCache.filter(d => enRango(d.fecha));
    const ordenadas = [...devolucionesPeriodo].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    // KPIs
    const totalMontoUSD = ordenadas.filter(d => d.moneda === 'USD').reduce((s, d) => s + Number(d.monto_total), 0);
    const totalMontoCUP = ordenadas.filter(d => d.moneda === 'CUP').reduce((s, d) => s + Number(d.monto_total), 0);
    const cantUSD = ordenadas.filter(d => d.moneda === 'USD').length;
    const cantCUP = ordenadas.filter(d => d.moneda === 'CUP').length;
    const promedioUSD = cantUSD > 0 ? totalMontoUSD / cantUSD : 0;

    // Desglose por método
    const metodos = { efectivo: 0, saldo_favor: 0, reducir_deuda: 0 };
    ordenadas.forEach(d => {
        metodos[d.metodo] = (metodos[d.metodo] || 0) + 1;
    });

    // Productos más devueltos
    const productosDevueltos = {};
    ordenadas.forEach(d => {
        d.items.forEach(it => {
            if (!productosDevueltos[it.producto_id]) {
                productosDevueltos[it.producto_id] = {
                    producto_id: it.producto_id,
                    codigo: it.codigo,
                    nombre: it.nombre,
                    cantidad: 0
                };
            }
            productosDevueltos[it.producto_id].cantidad += it.cantidad;
        });
    });
    const topProductos = Object.values(productosDevueltos)
        .sort((a, b) => b.cantidad - a.cantidad)
        .slice(0, 5);

    const filas = ordenadas.map(d => {
        const metodoEtiqueta = d.metodo === 'efectivo'
            ? '💵 Efectivo'
            : d.metodo === 'saldo_favor'
                ? '📋 Saldo a favor'
                : '📝 Reducir deuda';
        return `
            <tr>
                <td>${formatearFechaHora(d.fecha)}</td>
                <td><strong>${escaparHtml(d.venta_numero || '—')}</strong></td>
                <td>${escaparHtml(d.cliente || '—')}</td>
                <td>${d.items.length}</td>
                <td>${formatearMoneda(d.monto_total, d.moneda)}</td>
                <td>${metodoEtiqueta}</td>
                <td>${escaparHtml(d.motivo || '—')}</td>
            </tr>
        `;
    }).join('');

    const topProductosHtml = topProductos.length > 0
        ? topProductos.map(p => `
            <div class="cliente-top-producto">
                <div>
                    <strong>${escaparHtml(p.codigo)}</strong><br>
                    <small class="texto-suave">${escaparHtml(p.nombre)}</small>
                </div>
                <strong class="texto-peligro">${p.cantidad} u.</strong>
            </div>
        `).join('')
        : '<p class="texto-suave">Sin devoluciones de productos en el período.</p>';

    contenedor.innerHTML = `
        <div class="tarjeta">
            ${renderSelectorFechas()}

            <div class="kpi-grid">
                <div class="kpi">
                    <span class="kpi-label">Devoluciones</span>
                    <span class="kpi-valor">${ordenadas.length}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Total devuelto USD</span>
                    <span class="kpi-valor">${formatearMoneda(totalMontoUSD, 'USD')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Total devuelto CUP</span>
                    <span class="kpi-valor">${formatearMoneda(totalMontoCUP, 'CUP')}</span>
                </div>
                <div class="kpi">
                    <span class="kpi-label">Promedio USD</span>
                    <span class="kpi-valor">${formatearMoneda(promedioUSD, 'USD')}</span>
                </div>
            </div>

            <div class="metodos-pago">
                <span class="texto-suave">Por método de resolución:</span>
                <span class="badge badge-info">💵 Efectivo: ${metodos.efectivo}</span>
                <span class="badge badge-info">📋 Saldo a favor: ${metodos.saldo_favor}</span>
                <span class="badge badge-advertencia">📝 Reducir deuda: ${metodos.reducir_deuda}</span>
            </div>

            ${ordenadas.length > 0 ? `
                <h4 class="seccion-titulo mt-4">Top productos devueltos</h4>
                <div class="cliente-top-productos">${topProductosHtml}</div>
            ` : ''}

            <div class="encabezado-tabla mt-4">
                <h4>Detalle de devoluciones</h4>
                <button class="btn btn-secondary-modal" id="btn-exportar-devoluciones">⬇ Exportar CSV</button>
            </div>

            ${ordenadas.length === 0
                ? '<div class="tarjeta-vacia"><p>Sin devoluciones en el período</p><span>Buen trabajo. Ninguna venta fue devuelta parcial o totalmente.</span></div>'
                : `<table class="tabla">
                    <thead>
                        <tr>
                            <th>Fecha</th><th>Venta origen</th><th>Cliente</th>
                            <th>Ítems</th><th>Monto</th><th>Método</th><th>Motivo</th>
                        </tr>
                    </thead>
                    <tbody>${filas}</tbody>
                </table>`}
        </div>
    `;

    enlazarControlesFecha();

    document.getElementById('btn-exportar-devoluciones').addEventListener('click', () => {
        const datos = [];
        ordenadas.forEach(d => {
            d.items.forEach(it => {
                datos.push({
                    fecha: formatearFechaHora(d.fecha),
                    venta_origen: d.venta_numero || '',
                    cliente: d.cliente || '',
                    producto_codigo: it.codigo,
                    producto_nombre: it.nombre,
                    cantidad: it.cantidad,
                    precio_unitario: it.precio_unitario,
                    subtotal: it.subtotal,
                    moneda: d.moneda,
                    metodo: d.metodo,
                    motivo: d.motivo || '',
                    notas: d.notas || '',
                    usuario: d.usuario || ''
                });
            });
        });
        exportarCSV(datos, [
            { key: 'fecha', label: 'Fecha' },
            { key: 'venta_origen', label: 'Venta origen' },
            { key: 'cliente', label: 'Cliente' },
            { key: 'producto_codigo', label: 'Código producto' },
            { key: 'producto_nombre', label: 'Producto' },
            { key: 'cantidad', label: 'Cantidad' },
            { key: 'precio_unitario', label: 'Precio unitario' },
            { key: 'subtotal', label: 'Subtotal' },
            { key: 'moneda', label: 'Moneda' },
            { key: 'metodo', label: 'Método' },
            { key: 'motivo', label: 'Motivo' },
            { key: 'notas', label: 'Notas' },
            { key: 'usuario', label: 'Usuario' }
        ], 'reporte_devoluciones');
    });
}