import {
    obtenerLista,
    agregarItem,
    actualizarItem,
    eliminarItem,
    COLECCIONES
} from '../storage.js';
import {
    formatearMoneda,
    formatearFecha,
    formatearFechaHora,
    generarId,
    escaparHtml,
    escaparAtributo
} from '../utils.js';
import { calcularMejorPrecio } from './ofertas.js';
import { registrarMovimiento, descontarFIFO, SIN_CONTENEDOR } from '../movimientos.js';
import { abrirModalFactura } from '../factura.js';
import {
    obtenerClientes,
    obtenerClientePorId,
    buscarOCrearPorNombre,
    calcularDeudaCliente,
    obtenerSaldoFavorCliente,
    crearMovimientoSaldoFavor
} from '../clientes.js';
import { validarDescuento } from '../validaciones.js';
import { obtenerMonedaPorDefecto } from '../configuracion.js';

let ventasCache = [];
let productosCache = [];
let clientesCache = [];
let filtroFecha = 'mes';

export function render(container) {
    ventasCache = obtenerLista(COLECCIONES.VENTAS);
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
    clientesCache = obtenerClientes();
    filtroFecha = 'mes';

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Ventas</h2>
                    <p class="modulo-descripcion">Registro de ventas al por mayor. Ofertas automáticas, FIFO por contenedor y devoluciones parciales.</p>
                </div>
                <button id="btn-nueva-venta" class="btn btn-primary">+ Nueva venta</button>
            </div>
        </div>
        <div class="tarjeta">
            <div class="toolbar">
                <select id="filtro-fecha" class="filtro-select">
                    <option value="hoy">Hoy</option>
                    <option value="semana">Esta semana</option>
                    <option value="mes" selected>Este mes</option>
                    <option value="todo">Todo</option>
                </select>
                <div class="totales-ventas" id="totales-ventas"></div>
            </div>
            <div id="tabla-ventas-container"></div>
        </div>
    `;

    document.getElementById('btn-nueva-venta').addEventListener('click', abrirModalVenta);
    document.getElementById('filtro-fecha').addEventListener('change', (e) => {
        filtroFecha = e.target.value;
        renderTabla();
    });

    renderTabla();
}

function filtrarPorFecha(ventas) {
    const ahora = new Date();
    const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());

    return ventas.filter(v => {
        const fecha = new Date(v.fecha);
        if (filtroFecha === 'hoy') return fecha >= hoy;
        if (filtroFecha === 'semana') {
            const inicio = new Date(hoy);
            inicio.setDate(hoy.getDate() - hoy.getDay());
            return fecha >= inicio;
        }
        if (filtroFecha === 'mes') {
            const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
            return fecha >= inicio;
        }
        return true;
    });
}

function renderTabla() {
    const contenedor = document.getElementById('tabla-ventas-container');
    const totalesCont = document.getElementById('totales-ventas');

    const filtradas = filtrarPorFecha(ventasCache);
    const ordenadas = [...filtradas].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    const completadas = ordenadas.filter(v => v.estado === 'completada' || v.estado === 'parcial_devuelta');
    const totalCUP = completadas.filter(v => v.moneda === 'CUP').reduce((s, v) => s + Number(v.total), 0);
    const totalUSD = completadas.filter(v => v.moneda === 'USD').reduce((s, v) => s + Number(v.total), 0);

    totalesCont.innerHTML = `
        <div class="resumen">
            <div class="resumen-item"><span class="texto-suave">Ventas:</span><strong>${ordenadas.length}</strong></div>
            <div class="resumen-item"><span class="texto-suave">USD:</span><strong>${formatearMoneda(totalUSD, 'USD')}</strong></div>
            <div class="resumen-item"><span class="texto-suave">CUP:</span><strong>${formatearMoneda(totalCUP, 'CUP')}</strong></div>
        </div>
    `;

    if (ordenadas.length === 0) {
        contenedor.innerHTML = `
            <div class="tarjeta-vacia">
                <p>${ventasCache.length === 0 ? 'Sin ventas registradas' : 'Sin ventas en el período'}</p>
                <span>${ventasCache.length === 0
                    ? 'Pulsa "+ Nueva venta" para registrar la primera.'
                    : 'Prueba con otro filtro de fecha.'}</span>
            </div>
        `;
        return;
    }

    const filas = ordenadas.map(v => {
        let badge = '';
        if (v.estado === 'anulada') badge = '<span class="badge badge-peligro">Anulada</span>';
        else if (v.estado === 'parcial_devuelta') badge = '<span class="badge badge-advertencia">Devuelta parcial</span>';
        else if (v.estado === 'devuelta_total') badge = '<span class="badge badge-info">Devuelta total</span>';

        const clienteInfo = v.cliente_id
            ? `${escaparHtml(v.cliente || '—')} <small class="texto-suave">(${escaparHtml(obtenerCodigoCliente(v.cliente_id))})</small>`
            : escaparHtml(v.cliente || '—');

        const puedeDevolver = v.estado !== 'anulada' && v.estado !== 'devuelta_total' && tieneStockDevolvible(v);

        return `
            <tr class="${v.estado === 'anulada' ? 'fila-anulada' : ''}">
                <td><strong>${escaparHtml(v.numero)}</strong></td>
                <td>${formatearFechaHora(v.fecha)}</td>
                <td>${clienteInfo} ${badge}</td>
                <td>${v.items.length}</td>
                <td>${formatearMoneda(v.total, v.moneda)}</td>
                <td>${etiquetaPago(v.metodo_pago)}</td>
                <td class="acciones-celda">
                    <button class="btn-icono" data-accion="ver" data-id="${escaparAtributo(v.id)}" title="Ver detalle">👁</button>
                    <button class="btn-icono" data-accion="imprimir" data-id="${escaparAtributo(v.id)}" title="Imprimir factura">🖨</button>
                    ${puedeDevolver ? `<button class="btn-icono" data-accion="devolver" data-id="${escaparAtributo(v.id)}" title="Devolución parcial">↩</button>` : ''}
                    ${v.estado !== 'anulada' ? `<button class="btn-icono btn-icono-peligro" data-accion="anular" data-id="${escaparAtributo(v.id)}" title="Anular venta completa">⊘</button>` : ''}
                </td>
            </tr>
        `;
    }).join('');

    contenedor.innerHTML = `
        <table class="tabla">
            <thead><tr>
                <th>Número</th><th>Fecha</th><th>Cliente</th><th>Ítems</th>
                <th>Total</th><th>Pago</th><th></th>
            </tr></thead>
            <tbody>${filas}</tbody>
        </table>
        <div class="tabla-pie">${ordenadas.length} venta(s)</div>
    `;

    contenedor.querySelectorAll('[data-accion]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.id;
            if (btn.dataset.accion === 'ver') verDetalle(id);
            if (btn.dataset.accion === 'imprimir') abrirModalFactura(id);
            if (btn.dataset.accion === 'anular') confirmarAnular(id);
            if (btn.dataset.accion === 'devolver') abrirModalDevolucion(id);
        });
    });
}

function tieneStockDevolvible(venta) {
    const devueltas = calcularCantidadesDevueltas(venta.id);
    return venta.items.some(item => {
        const dev = devueltas[item.producto_id] || 0;
        return item.cantidad > dev;
    });
}

function calcularCantidadesDevueltas(ventaId) {
    const devoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES);
    const porProducto = {};
    devoluciones
        .filter(d => d.venta_id === ventaId)
        .forEach(d => {
            d.items.forEach(it => {
                porProducto[it.producto_id] = (porProducto[it.producto_id] || 0) + it.cantidad;
            });
        });
    return porProducto;
}

function obtenerCodigoCliente(clienteId) {
    const c = obtenerClientePorId(clienteId);
    return c ? c.codigo : '—';
}

function etiquetaPago(metodo) {
    return { efectivo: '💵 Efectivo', transferencia: '🏦 Transferencia', fiado: '📝 Fiado' }[metodo] || metodo || '—';
}

function generarNumeroVenta() {
    const año = new Date().getFullYear();
    const delAño = ventasCache.filter(v => v.numero && v.numero.startsWith(`V-${año}-`));
    return `V-${año}-${String(delAño.length + 1).padStart(4, '0')}`;
}

function renderizarPrecioItem(item) {
    if (!item.oferta_aplicada) {
        return `<span>${formatearMoneda(item.precio_unitario, item.moneda)}</span>`;
    }
    const descuentoTag = item.oferta_aplicada.tipo_descuento === 'porcentaje'
        ? `-${item.oferta_aplicada.valor}%`
        : `-${formatearMoneda(item.oferta_aplicada.valor, item.moneda)}`;
    return `
        <div class="celda-precio-con-oferta">
            <span class="precio-original">${formatearMoneda(item.precio_original, item.moneda)}</span>
            <span class="precio-con-oferta">${formatearMoneda(item.precio_unitario, item.moneda)}</span>
            <span class="tag-oferta" title="${escaparAtributo(item.oferta_aplicada.nombre || 'Oferta aplicada')}">🏷 ${descuentoTag}</span>
        </div>
    `;
}

function recalcularItemConOferta(item, producto) {
    if (!producto) return;
    const calculo = calcularMejorPrecio(producto, item.cantidad);
    item.precio_unitario = calculo.precio_final;
    item.precio_original = calculo.precio_original;
    item.oferta_aplicada = calculo.oferta
        ? {
            id: calculo.oferta.id,
            nombre: calculo.oferta.nombre || '',
            tipo_descuento: calculo.oferta.tipo_descuento,
            valor: calculo.oferta.valor,
            cantidad_minima: calculo.oferta.cantidad_minima
        }
        : null;
}

/* ============================================================
   MODAL NUEVA VENTA
   ============================================================ */

function abrirModalVenta() {
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
    clientesCache = obtenerClientes();
    if (productosCache.length === 0) {
        alert('Primero debes registrar al menos un producto en el Inventario.');
        return;
    }

    const monedaDefecto = obtenerMonedaPorDefecto();

    const state = {
        cliente_id: null,
        cliente: '',
        metodo_pago: 'efectivo',
        moneda: monedaDefecto,
        descuento: 0,
        saldo_favor_aplicado: 0,
        items: []
    };

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>Nueva venta</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="form-fila">
                    <div class="form-group" style="position:relative;">
                        <label>Cliente <small class="texto-suave">(opcional)</small></label>
                        <input type="text" id="venta-cliente" placeholder="Buscar o escribir nombre..." autocomplete="off">
                        <div id="venta-clientes-resultados" class="resultados-productos"></div>
                    </div>
                    <div class="form-group">
                        <label>Método de pago *</label>
                        <select id="venta-metodo">
                            <option value="efectivo">Efectivo</option>
                            <option value="transferencia">Transferencia</option>
                            <option value="fiado">Fiado</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Moneda</label>
                        <select id="venta-moneda">
                            <option value="USD" ${monedaDefecto === 'USD' ? 'selected' : ''}>USD</option>
                            <option value="CUP" ${monedaDefecto === 'CUP' ? 'selected' : ''}>CUP</option>
                        </select>
                    </div>
                </div>

                <div id="venta-saldo-favor-container"></div>

                <div class="buscador-productos">
                    <label>Buscar producto</label>
                    <input type="text" id="venta-buscar" placeholder="Código o nombre..." autocomplete="off">
                    <div id="venta-resultados" class="resultados-productos"></div>
                </div>

                <div>
                    <h4 class="seccion-titulo">Ítems de la venta</h4>
                    <div id="venta-items-container"></div>
                </div>

                <div id="venta-totales" class="venta-totales"></div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="btn-guardar-venta">Registrar venta</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);

    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    // --- Selector de cliente ---
    const clienteInput = modal.querySelector('#venta-cliente');
    const clientesResultados = modal.querySelector('#venta-clientes-resultados');
    const saldoFavorContainer = modal.querySelector('#venta-saldo-favor-container');

    const actualizarSaldoFavor = () => {
        state.saldo_favor_aplicado = 0;
        if (!state.cliente_id) {
            saldoFavorContainer.innerHTML = '';
            return;
        }
        const saldo = obtenerSaldoFavorCliente(state.cliente_id, state.moneda);
        if (saldo <= 0) {
            saldoFavorContainer.innerHTML = '';
            return;
        }
        saldoFavorContainer.innerHTML = `
            <div class="alerta alerta-info" style="margin: 0;">
                <label class="checkbox-label" style="display:flex; gap:8px; align-items:center; cursor:pointer;">
                    <input type="checkbox" id="chk-saldo-favor">
                    <span>Aplicar saldo a favor disponible: <strong>${formatearMoneda(saldo, state.moneda)}</strong></span>
                </label>
            </div>
        `;
        const checkbox = document.getElementById('chk-saldo-favor');
        checkbox.addEventListener('change', () => {
            state.saldo_favor_aplicado = checkbox.checked ? saldo : 0;
            renderTotales(state);
        });
    };

    clienteInput.addEventListener('input', () => {
        const q = clienteInput.value.toLowerCase().trim();
        state.cliente_id = null;
        state.cliente = clienteInput.value;
        actualizarSaldoFavor();

        if (q.length < 1) {
            clientesResultados.innerHTML = '';
            clientesResultados.classList.remove('visible');
            return;
        }

        const matches = clientesCache.filter(c =>
            c.activo !== false &&
            ((c.codigo || '').toLowerCase().includes(q) ||
             (c.nombre || '').toLowerCase().includes(q) ||
             (c.telefono || '').toLowerCase().includes(q))
        ).slice(0, 8);

        let html = matches.map(c => {
            const deuda = calcularDeudaCliente(c.id);
            const saldoFav = obtenerSaldoFavorCliente(c.id, state.moneda);
            const partes = [];
            if (deuda.usd > 0) partes.push(`Deuda: ${formatearMoneda(deuda.usd, 'USD')}`);
            if (deuda.cup > 0) partes.push(`Deuda: ${formatearMoneda(deuda.cup, 'CUP')}`);
            if (saldoFav > 0) partes.push(`A favor: ${formatearMoneda(saldoFav, state.moneda)}`);
            return `
                <div class="resultado-item" data-id="${escaparAtributo(c.id)}" data-nombre="${escaparAtributo(c.nombre)}">
                    <div><strong>${escaparHtml(c.codigo)}</strong> — ${escaparHtml(c.nombre)}</div>
                    <div class="resultado-meta">
                        ${c.telefono ? escaparHtml(c.telefono) + ' · ' : ''}
                        ${partes.length > 0 ? partes.join(' · ') : 'Sin deuda'}
                    </div>
                </div>
            `;
        }).join('');

        html += `
            <div class="resultado-item resultado-item-nuevo" data-nuevo="true" style="border-top: 2px solid var(--color-borde);">
                <div>✨ <strong>Usar "${escaparHtml(clienteInput.value)}"</strong></div>
                <div class="resultado-meta">Se creará un cliente nuevo con este nombre al guardar</div>
            </div>
        `;

        clientesResultados.innerHTML = html;
        clientesResultados.classList.add('visible');

        clientesResultados.querySelectorAll('.resultado-item').forEach(el => {
            el.addEventListener('click', () => {
                if (el.dataset.nuevo === 'true') {
                    state.cliente_id = null;
                    state.cliente = clienteInput.value;
                } else {
                    state.cliente_id = el.dataset.id;
                    state.cliente = el.dataset.nombre;
                    clienteInput.value = el.dataset.nombre;
                }
                clientesResultados.innerHTML = '';
                clientesResultados.classList.remove('visible');
                actualizarSaldoFavor();
                renderTotales(state);
            });
        });
    });

    clienteInput.addEventListener('blur', () => {
        setTimeout(() => {
            clientesResultados.innerHTML = '';
            clientesResultados.classList.remove('visible');
        }, 200);
    });

    // --- Selector de productos ---
    const buscarInput = modal.querySelector('#venta-buscar');
    const resultados = modal.querySelector('#venta-resultados');

    buscarInput.addEventListener('input', () => {
        const q = buscarInput.value.toLowerCase().trim();
        if (q.length < 2) {
            resultados.innerHTML = '';
            resultados.classList.remove('visible');
            return;
        }
        const matches = productosCache.filter(p =>
            (p.moneda || 'USD') === state.moneda &&
            (p.codigo.toLowerCase().includes(q) || p.nombre.toLowerCase().includes(q))
        ).slice(0, 8);

        if (matches.length === 0) {
            resultados.innerHTML = '<div class="resultado-vacio">Sin resultados en esta moneda</div>';
        } else {
            resultados.innerHTML = matches.map(p => {
                const disponible = stockDisponiblePara(p, state);
                return `
                    <div class="resultado-item ${disponible <= 0 ? 'sin-stock' : ''}" data-id="${escaparAtributo(p.id)}">
                        <div><strong>${escaparHtml(p.codigo)}</strong> — ${escaparHtml(p.nombre)}</div>
                        <div class="resultado-meta">
                            Stock: ${disponible} ${escaparHtml(p.unidad_medida || 'u')} ·
                            ${formatearMoneda(p.precio_mayorista, p.moneda || 'USD')}
                            ${disponible <= 0 ? ' · <span class="texto-peligro">Sin stock</span>' : ''}
                        </div>
                    </div>
                `;
            }).join('');
        }
        resultados.classList.add('visible');

        resultados.querySelectorAll('.resultado-item').forEach(el => {
            el.addEventListener('click', () => {
                if (el.classList.contains('sin-stock')) return;
                const producto = productosCache.find(p => p.id === el.dataset.id);
                if (producto) {
                    agregarItemVenta(state, producto);
                    buscarInput.value = '';
                    resultados.innerHTML = '';
                    resultados.classList.remove('visible');
                    renderItemsVenta(state);
                }
            });
        });
    });

    modal.querySelector('#venta-metodo').addEventListener('change', (e) => { state.metodo_pago = e.target.value; });
    modal.querySelector('#venta-moneda').addEventListener('change', (e) => {
        if (state.items.length > 0) {
            if (!confirm('Cambiar la moneda vaciará los ítems de la venta. ¿Continuar?')) {
                e.target.value = state.moneda;
                return;
            }
            state.items = [];
        }
        state.moneda = e.target.value;
        actualizarSaldoFavor();
        renderItemsVenta(state);
    });

    modal.querySelector('#btn-guardar-venta').addEventListener('click', () => guardarVenta(state, modal));

    renderItemsVenta(state);
}

function stockDisponiblePara(producto, state) {
    const enCarrito = state.items.find(i => i.producto_id === producto.id);
    return Number(producto.stock_actual) - (enCarrito ? enCarrito.cantidad : 0);
}

function agregarItemVenta(state, producto) {
    const existente = state.items.find(i => i.producto_id === producto.id);
    const disponible = Number(producto.stock_actual);

    if (existente) {
        if (existente.cantidad + 1 > disponible) {
            alert(`No hay más stock disponible de "${producto.nombre}". Disponible: ${disponible}`);
            return;
        }
        existente.cantidad += 1;
        recalcularItemConOferta(existente, producto);
    } else {
        if (disponible <= 0) {
            alert(`"${producto.nombre}" no tiene stock disponible.`);
            return;
        }
        const precioOriginal = Number(producto.precio_mayorista) || 0;
        state.items.push({
            producto_id: producto.id,
            codigo: producto.codigo,
            nombre: producto.nombre,
            precio_original: precioOriginal,
            precio_unitario: precioOriginal,
            oferta_aplicada: null,
            cantidad: 1,
            moneda: state.moneda,
            stock_disponible: disponible
        });
        const item = state.items[state.items.length - 1];
        recalcularItemConOferta(item, producto);
    }
}

function renderItemsVenta(state) {
    const contenedor = document.getElementById('venta-items-container');

    if (state.items.length === 0) {
        contenedor.innerHTML = `
            <div class="tarjeta-vacia" style="padding: 24px;">
                <span class="texto-suave">Busca productos arriba para añadirlos a la venta.</span>
            </div>
        `;
        renderTotales(state);
        return;
    }

    const filas = state.items.map((item, idx) => `
        <tr data-idx="${idx}">
            <td><strong>${escaparHtml(item.codigo)}</strong><br><small class="texto-suave">${escaparHtml(item.nombre)}</small></td>
            <td class="celda-precio">${renderizarPrecioItem(item)}</td>
            <td><input type="number" class="qty-input" data-idx="${idx}" min="1" max="${item.stock_disponible}" value="${item.cantidad}"></td>
            <td class="subtotal-celda">${formatearMoneda(item.cantidad * item.precio_unitario, item.moneda)}</td>
            <td><button class="btn-icono btn-icono-peligro" data-remove="${idx}" type="button" title="Quitar">✕</button></td>
        </tr>
    `).join('');

    contenedor.innerHTML = `
        <table class="tabla tabla-items-venta">
            <thead><tr><th>Producto</th><th>Precio</th><th>Cantidad</th><th>Subtotal</th><th></th></tr></thead>
            <tbody>${filas}</tbody>
        </table>
    `;

    contenedor.querySelectorAll('.qty-input').forEach(input => {
        input.addEventListener('change', (e) => {
            const idx = Number(e.target.dataset.idx);
            const item = state.items[idx];
            let valor = Number(e.target.value);
            if (isNaN(valor) || valor < 1) valor = 1;
            valor = Math.floor(valor);
            if (valor > item.stock_disponible) {
                alert(`Solo hay ${item.stock_disponible} disponible(s) de "${item.nombre}".`);
                valor = item.stock_disponible;
                e.target.value = valor;
            }
            item.cantidad = valor;

            const producto = productosCache.find(p => p.id === item.producto_id);
            recalcularItemConOferta(item, producto);

            const tr = e.target.closest('tr');
            const celdaPrecio = tr.querySelector('.celda-precio');
            if (celdaPrecio) celdaPrecio.innerHTML = renderizarPrecioItem(item);
            tr.querySelector('.subtotal-celda').textContent =
                formatearMoneda(item.cantidad * item.precio_unitario, item.moneda);

            renderTotales(state);
        });
    });

    contenedor.querySelectorAll('[data-remove]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            state.items.splice(Number(e.target.dataset.remove), 1);
            renderItemsVenta(state);
        });
    });

    renderTotales(state);
}

function renderTotales(state) {
    const cont = document.getElementById('venta-totales');
    if (state.items.length === 0) { cont.innerHTML = ''; return; }

    const subtotal = state.items.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0);
    const descuento = Number(state.descuento) || 0;
    const saldoFavor = Math.min(Number(state.saldo_favor_aplicado) || 0, Math.max(0, subtotal - descuento));
    const total = Math.max(0, subtotal - descuento - saldoFavor);

    const ahorroOfertas = state.items.reduce((s, i) => {
        if (i.oferta_aplicada && i.precio_original > i.precio_unitario) {
            return s + (i.precio_original - i.precio_unitario) * i.cantidad;
        }
        return s;
    }, 0);

    cont.innerHTML = `
        <div class="totales-grid">
            <div class="form-group">
                <label>Descuento adicional (${state.moneda})</label>
                <input type="number" id="venta-descuento" min="0" step="0.01" value="${descuento}">
            </div>
            <div class="totales-valores">
                ${ahorroOfertas > 0 ? `<div class="total-linea texto-exito"><span>🏷 Ahorro por ofertas:</span><strong>- ${formatearMoneda(ahorroOfertas, state.moneda)}</strong></div>` : ''}
                <div class="total-linea"><span>Subtotal:</span><strong data-total="subtotal">${formatearMoneda(subtotal, state.moneda)}</strong></div>
                <div class="total-linea"><span>Descuento adicional:</span><strong data-total="descuento">- ${formatearMoneda(descuento, state.moneda)}</strong></div>
                ${saldoFavor > 0 ? `<div class="total-linea texto-exito"><span>Saldo a favor:</span><strong data-total="saldo">- ${formatearMoneda(saldoFavor, state.moneda)}</strong></div>` : ''}
                <div class="total-linea total-final"><span>TOTAL:</span><strong data-total="total">${formatearMoneda(total, state.moneda)}</strong></div>
            </div>
        </div>
    `;

    const descInput = document.getElementById('venta-descuento');
    descInput.addEventListener('input', (e) => {
        const v = validarDescuento(e.target.value, subtotal);
        if (!v.valido) {
            e.target.classList.add('input-error');
        } else {
            e.target.classList.remove('input-error');
        }
        state.descuento = v.valor;
        renderTotales(state);
    });
}

function guardarVenta(state, modal) {
    if (state.items.length === 0) { alert('Añade al menos un producto a la venta.'); return; }

    const nombreClienteLimpio = (state.cliente || '').trim();
    if (state.metodo_pago === 'fiado' && !nombreClienteLimpio) {
        alert('Para vender al fiado debes indicar un cliente.');
        return;
    }

    // Revalidar stock
    const productosActuales = obtenerLista(COLECCIONES.PRODUCTOS);
    for (const item of state.items) {
        const producto = productosActuales.find(p => p.id === item.producto_id);
        if (!producto) { alert(`El producto "${item.nombre}" ya no existe.`); return; }
        if (Number(producto.stock_actual) < item.cantidad) {
            alert(`Stock insuficiente de "${producto.nombre}". Disponible: ${producto.stock_actual}, solicitado: ${item.cantidad}`);
            return;
        }
        recalcularItemConOferta(item, producto);
    }

    const subtotal = state.items.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0);
    const descuento = Math.min(Number(state.descuento) || 0, subtotal);
    const saldoFavorDisponible = state.cliente_id
        ? obtenerSaldoFavorCliente(state.cliente_id, state.moneda)
        : 0;
    const saldoFavorAplicar = Math.min(
        Number(state.saldo_favor_aplicado) || 0,
        saldoFavorDisponible,
        Math.max(0, subtotal - descuento)
    );
    const total = Math.max(0, subtotal - descuento - saldoFavorAplicar);

    if (total <= 0) {
        alert('El total de la venta debe ser mayor a cero.');
        return;
    }

    // Resolver cliente
    let clienteFinal = null;
    let clienteIdFinal = null;

    if (state.cliente_id) {
        clienteFinal = obtenerClientePorId(state.cliente_id);
        clienteIdFinal = state.cliente_id;
    } else if (nombreClienteLimpio) {
        clienteFinal = buscarOCrearPorNombre(nombreClienteLimpio);
        clienteIdFinal = clienteFinal ? clienteFinal.id : null;
    }

    // Validar límite de crédito si es fiado
    if (state.metodo_pago === 'fiado' && clienteFinal) {
        const limite = state.moneda === 'USD'
            ? Number(clienteFinal.limite_credito_usd) || 0
            : Number(clienteFinal.limite_credito_cup) || 0;

        if (limite > 0) {
            const deuda = calcularDeudaCliente(clienteFinal.id);
            const deudaActual = state.moneda === 'USD' ? deuda.usd : deuda.cup;
            const deudaNueva = deudaActual + total;

            if (deudaNueva > limite) {
                const mensaje =
                    `⚠ El cliente ${clienteFinal.nombre} (${clienteFinal.codigo}) superará su límite de crédito.\n\n` +
                    `Límite ${state.moneda}: ${formatearMoneda(limite, state.moneda)}\n` +
                    `Deuda actual: ${formatearMoneda(deudaActual, state.moneda)}\n` +
                    `Nueva deuda: ${formatearMoneda(deudaNueva, state.moneda)}\n\n` +
                    `¿Autorizar excepción y continuar?`;
                if (!confirm(mensaje)) return;
            }
        }
    }

    const ventaId = generarId();

    // Descontar stock con FIFO y guardar de qué contenedor salió cada ítem
    const itemsConDescuentos = state.items.map(item => {
        let descuentos = [];
        try {
            descuentos = descontarFIFO(item.producto_id, item.cantidad);
            descuentos.forEach(d => {
                registrarMovimiento({
                    producto_id: item.producto_id,
                    tipo: 'salida',
                    cantidad: d.cantidad,
                    motivo: 'Venta',
                    nota: `Venta pendiente de numerar`,
                    origen: 'venta',
                    referencia_id: ventaId,
                    contenedor_id: d.contenedor_id
                });
            });
        } catch (err) {
            console.error('Error descontando FIFO:', err);
        }

        return {
            producto_id: item.producto_id,
            codigo: item.codigo,
            nombre: item.nombre,
            precio_original: item.precio_original,
            precio_unitario: item.precio_unitario,
            oferta_aplicada: item.oferta_aplicada,
            cantidad: item.cantidad,
            subtotal: Number((item.cantidad * item.precio_unitario).toFixed(2)),
            descuentos_stock: descuentos
        };
    });

    const nuevaVenta = {
        id: ventaId,
        numero: generarNumeroVenta(),
        fecha: new Date().toISOString(),
        cliente_id: clienteIdFinal,
        cliente: clienteFinal ? clienteFinal.nombre : (nombreClienteLimpio || 'Cliente mostrador'),
        items: itemsConDescuentos,
        subtotal: Number(subtotal.toFixed(2)),
        descuento: Number(descuento.toFixed(2)),
        saldo_favor_aplicado: Number(saldoFavorAplicar.toFixed(2)),
        total: Number(total.toFixed(2)),
        moneda: state.moneda,
        metodo_pago: state.metodo_pago,
        estado: 'completada',
        estado_sincronizacion: 'pendiente',
        creado_en: new Date().toISOString()
    };

    agregarItem(COLECCIONES.VENTAS, nuevaVenta);

    // Aplicar saldo a favor si corresponde
    if (saldoFavorAplicar > 0 && clienteIdFinal) {
        crearMovimientoSaldoFavor({
            cliente_id: clienteIdFinal,
            monto: -saldoFavorAplicar,
            moneda: state.moneda,
            descripcion: `Aplicado a venta ${nuevaVenta.numero}`,
            referencia_id: ventaId,
            tipo: 'aplicado_venta'
        });
    }

    // Crear fiado si es necesario
    if (state.metodo_pago === 'fiado') {
        agregarItem(COLECCIONES.FIADOS, {
            id: generarId(),
            venta_id: ventaId,
            numero_venta: nuevaVenta.numero,
            cliente_id: clienteIdFinal,
            cliente: nuevaVenta.cliente,
            fecha: nuevaVenta.fecha,
            monto_total: total,
            monto_pagado: 0,
            saldo_pendiente: total,
            moneda: state.moneda,
            estado: 'pendiente',
            pagos: [],
            creado_en: new Date().toISOString()
        });
    }

    ventasCache = obtenerLista(COLECCIONES.VENTAS);
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
    modal.remove();
    renderTabla();
    alert(`Venta ${nuevaVenta.numero} registrada correctamente.`);
}

/* ============================================================
   MODAL DEVOLUCIÓN PARCIAL
   ============================================================ */

function abrirModalDevolucion(ventaId) {
    const venta = ventasCache.find(v => v.id === ventaId);
    if (!venta) return;

    const devueltas = calcularCantidadesDevueltas(ventaId);
    const itemsDevolvibles = venta.items
        .map(it => {
            const dev = devueltas[it.producto_id] || 0;
            return {
                ...it,
                cantidad_devuelta: dev,
                cantidad_disponible: it.cantidad - dev
            };
        })
        .filter(it => it.cantidad_disponible > 0);

    if (itemsDevolvibles.length === 0) {
        alert('Esta venta ya ha sido devuelta completamente.');
        return;
    }

    const fiados = obtenerLista(COLECCIONES.FIADOS);
    const fiadoAsociado = fiados.find(f => f.venta_id === ventaId && f.estado === 'pendiente');

    const state = {
        seleccion: itemsDevolvibles.map(it => ({
            producto_id: it.producto_id,
            codigo: it.codigo,
            nombre: it.nombre,
            precio_unitario: it.precio_unitario,
            cantidad_original: it.cantidad,
            cantidad_devuelta: it.cantidad_devuelta,
            cantidad_disponible: it.cantidad_disponible,
            cantidad_devolver: 0,
            contenedores_origen: it.descuentos_stock || []
        })),
        metodo: fiadoAsociado ? 'reducir_deuda' : 'efectivo',
        motivo: 'Producto defectuoso',
        notas: ''
    };

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>↩ Devolución parcial · Venta ${escaparHtml(venta.numero)}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="detalle-info detalle-info-1col">
                    <div><span class="texto-suave">Cliente:</span> <strong>${escaparHtml(venta.cliente || '—')}</strong></div>
                    <div><span class="texto-suave">Total original:</span> ${formatearMoneda(venta.total, venta.moneda)}</div>
                    ${fiadoAsociado ? `<div><span class="texto-peligro"><strong>⚠ Esta venta tiene un fiado pendiente por ${formatearMoneda(fiadoAsociado.saldo_pendiente, venta.moneda)}. La devolución reducirá automáticamente la deuda.</strong></span></div>` : ''}
                </div>

                <div>
                    <h4 class="seccion-titulo">¿Qué se devuelve?</h4>
                    <table class="tabla">
                        <thead>
                            <tr>
                                <th>Producto</th>
                                <th class="texto-center">Vendido</th>
                                <th class="texto-center">Ya devuelto</th>
                                <th class="texto-center">Disponible</th>
                                <th class="texto-center">A devolver</th>
                                <th class="texto-right">Subtotal</th>
                            </tr>
                        </thead>
                        <tbody id="devolucion-items"></tbody>
                    </table>
                </div>

                <div class="form-fila">
                    <div class="form-group">
                        <label>Motivo</label>
                        <select id="dev-motivo">
                            <option value="Producto defectuoso">Producto defectuoso</option>
                            <option value="Error de pedido">Error de pedido</option>
                            <option value="Cliente no lo necesita">Cliente no lo necesita</option>
                            <option value="Otro">Otro</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Método de devolución</label>
                        ${fiadoAsociado
                            ? `<input type="text" value="Reducir deuda del fiado" disabled>`
                            : `<select id="dev-metodo">
                                <option value="efectivo">Devolver efectivo al cliente</option>
                                <option value="saldo_favor">Dejar como saldo a favor</option>
                            </select>`
                        }
                    </div>
                </div>

                <div class="form-group">
                    <label>Notas (opcional)</label>
                    <input type="text" id="dev-notas" placeholder="Detalles de la devolución...">
                </div>

                <div id="dev-resumen" class="dev-resumen"></div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="btn-confirmar-devolucion" disabled>Confirmar devolución</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const itemsContainer = document.getElementById('devolucion-items');
    const resumen = document.getElementById('dev-resumen');
    const btnConfirmar = document.getElementById('btn-confirmar-devolucion');
    const metodoSelect = document.getElementById('dev-metodo');
    const motivoSelect = document.getElementById('dev-motivo');
    const notasInput = document.getElementById('dev-notas');

    if (metodoSelect) {
        metodoSelect.addEventListener('change', (e) => { state.metodo = e.target.value; });
    }
    motivoSelect.addEventListener('change', (e) => { state.motivo = e.target.value; });
    notasInput.addEventListener('input', (e) => { state.notas = e.target.value; });

    const renderItems = () => {
        itemsContainer.innerHTML = state.seleccion.map((it, idx) => {
            const subtotal = it.cantidad_devolver * it.precio_unitario;
            return `
                <tr>
                    <td><strong>${escaparHtml(it.codigo)}</strong><br><small class="texto-suave">${escaparHtml(it.nombre)}</small></td>
                    <td class="texto-center">${it.cantidad_original}</td>
                    <td class="texto-center">${it.cantidad_devuelta}</td>
                    <td class="texto-center negrita">${it.cantidad_disponible}</td>
                    <td class="texto-center">
                        <input type="number" class="qty-input" data-idx="${idx}" min="0" max="${it.cantidad_disponible}" value="${it.cantidad_devolver}">
                    </td>
                    <td class="texto-right negrita">${subtotal > 0 ? formatearMoneda(subtotal, venta.moneda) : '—'}</td>
                </tr>
            `;
        }).join('');

        itemsContainer.querySelectorAll('.qty-input').forEach(input => {
            input.addEventListener('input', (e) => {
                const idx = Number(e.target.dataset.idx);
                let val = Number(e.target.value);
                if (isNaN(val) || val < 0) val = 0;
                val = Math.floor(val);
                if (val > state.seleccion[idx].cantidad_disponible) {
                    val = state.seleccion[idx].cantidad_disponible;
                    e.target.value = val;
                }
                state.seleccion[idx].cantidad_devolver = val;
                renderItems();
            });
        });

        actualizarResumen();
    };

    const actualizarResumen = () => {
        const totalDevolucion = state.seleccion.reduce(
            (s, it) => s + it.cantidad_devolver * it.precio_unitario, 0
        );
        const totalUnidades = state.seleccion.reduce((s, it) => s + it.cantidad_devolver, 0);

        if (totalDevolucion > 0) {
            btnConfirmar.disabled = false;
            btnConfirmar.textContent = `Confirmar devolución (${formatearMoneda(totalDevolucion, venta.moneda)})`;
        } else {
            btnConfirmar.disabled = true;
            btnConfirmar.textContent = 'Confirmar devolución';
        }

        const metodoTxt = state.metodo === 'efectivo'
            ? '💵 Se devolverá efectivo al cliente'
            : state.metodo === 'saldo_favor'
                ? '📋 Se dejará como saldo a favor'
                : '📝 Se reducirá la deuda del fiado';

        resumen.innerHTML = totalDevolucion > 0 ? `
            <div class="totales-valores">
                <div class="total-linea"><span>Unidades a devolver:</span><strong>${totalUnidades}</strong></div>
                <div class="total-linea total-final"><span>MONTO A DEVOLVER:</span><strong>${formatearMoneda(totalDevolucion, venta.moneda)}</strong></div>
                <div class="total-linea mt-2"><span class="texto-suave">${metodoTxt}</span></div>
            </div>
        ` : '';
    };

    renderItems();

    btnConfirmar.addEventListener('click', () => {
        const itemsParaDevolver = state.seleccion
            .filter(it => it.cantidad_devolver > 0)
            .map(it => ({
                producto_id: it.producto_id,
                codigo: it.codigo,
                nombre: it.nombre,
                precio_unitario: it.precio_unitario,
                cantidad: it.cantidad_devolver,
                subtotal: Number((it.cantidad_devolver * it.precio_unitario).toFixed(2)),
                contenedores_origen: it.contenedores_origen
            }));

        if (itemsParaDevolver.length === 0) return;

        const montoTotal = itemsParaDevolver.reduce((s, it) => s + it.subtotal, 0);

        try {
            ejecutarDevolucion({
                venta,
                fiadoAsociado,
                items: itemsParaDevolver,
                montoTotal,
                metodo: state.metodo,
                motivo: state.motivo,
                notas: state.notas
            });
            ventasCache = obtenerLista(COLECCIONES.VENTAS);
            productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
            modal.remove();
            renderTabla();
            alert(`✅ Devolución registrada: ${formatearMoneda(montoTotal, venta.moneda)}`);
        } catch (err) {
            alert('Error en la devolución: ' + err.message);
        }
    });
}

function ejecutarDevolucion({ venta, fiadoAsociado, items, montoTotal, metodo, motivo, notas }) {
    const devolucionId = generarId();
    const ahora = new Date().toISOString();
    const usuario = (JSON.parse(localStorage.getItem('mi_almacen_sesion') || '{}').usuario) || 'desconocido';

    // 1) Devolver stock a los contenedores de origen
    items.forEach(item => {
        const aDevolverTotal = item.cantidad;
        let restante = aDevolverTotal;

        const origenes = Array.isArray(item.contenedores_origen) ? [...item.contenedores_origen].reverse() : [];
        const reembolsos = [];

        for (const origen of origenes) {
            if (restante <= 0) break;
            const cantidadDevolver = Math.min(origen.cantidad, restante);
            restante -= cantidadDevolver;
            reembolsos.push({
                contenedor_id: origen.contenedor_id,
                contenedor_codigo: origen.contenedor_codigo,
                cantidad: cantidadDevolver
            });
        }

        if (restante > 0) {
            reembolsos.push({
                contenedor_id: SIN_CONTENEDOR,
                contenedor_codigo: 'sin-contenedor',
                cantidad: restante
            });
        }

        reembolsos.forEach(r => {
            try {
                registrarMovimiento({
                    producto_id: item.producto_id,
                    tipo: 'entrada',
                    cantidad: r.cantidad,
                    motivo: 'Devolución de cliente',
                    nota: `Devolución de venta ${venta.numero}`,
                    origen: 'manual',
                    referencia_id: devolucionId,
                    contenedor_id: r.contenedor_id
                });
            } catch (err) {
                console.error('Error devolviendo stock:', err);
            }
        });

        item.reembolsos_contenedor = reembolsos;
    });

    // 2) Registrar la devolución
    const devolucion = {
        id: devolucionId,
        venta_id: venta.id,
        venta_numero: venta.numero,
        cliente_id: venta.cliente_id || null,
        cliente: venta.cliente || 'Cliente mostrador',
        fecha: ahora,
        usuario,
        items,
        monto_total: Number(montoTotal.toFixed(2)),
        moneda: venta.moneda,
        metodo,
        motivo,
        notas: (notas || '').trim(),
        creado_en: ahora
    };
    agregarItem(COLECCIONES.DEVOLUCIONES, devolucion);

    // 3) Si era fiado pendiente → reducir deuda
    if (fiadoAsociado) {
        const nuevoMontoTotal = Math.max(0, Number(fiadoAsociado.monto_total) - montoTotal);
        const pagado = Number(fiadoAsociado.monto_pagado) || 0;
        let nuevoSaldo = nuevoMontoTotal - pagado;
        let excedente = 0;

        if (nuevoSaldo < 0) {
            excedente = -nuevoSaldo;
            nuevoSaldo = 0;
        }

        const nuevoEstado = nuevoSaldo <= 0.001 ? 'pagada' : 'pendiente';

        actualizarItem(COLECCIONES.FIADOS, fiadoAsociado.id, {
            monto_total: Number(nuevoMontoTotal.toFixed(2)),
            saldo_pendiente: Number(nuevoSaldo.toFixed(2)),
            estado: nuevoEstado,
            actualizado_en: ahora
        });

        if (excedente > 0 && venta.cliente_id) {
            crearMovimientoSaldoFavor({
                cliente_id: venta.cliente_id,
                monto: excedente,
                moneda: venta.moneda,
                descripcion: `Excedente por devolución de venta ${venta.numero}`,
                referencia_id: devolucionId,
                tipo: 'devolucion_excedente'
            });
        }
    }

    // 4) Si metodo es saldo_favor → crear movimiento
    if (metodo === 'saldo_favor' && venta.cliente_id) {
        crearMovimientoSaldoFavor({
            cliente_id: venta.cliente_id,
            monto: montoTotal,
            moneda: venta.moneda,
            descripcion: `Devolución de venta ${venta.numero}`,
            referencia_id: devolucionId,
            tipo: 'devolucion'
        });
    }

    // 5) Actualizar estado de la venta
    const devueltas = calcularCantidadesDevueltas(venta.id);
    let todasDevueltas = true;
    venta.items.forEach(it => {
        const dev = devueltas[it.producto_id] || 0;
        if (dev < it.cantidad) todasDevueltas = false;
    });

    const nuevoEstadoVenta = todasDevueltas ? 'devuelta_total' : 'parcial_devuelta';

    const todasDevoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES).filter(d => d.venta_id === venta.id);
    const totalDevuelto = todasDevoluciones.reduce((s, d) => s + Number(d.monto_total), 0);
    const nuevoTotalVenta = Math.max(0, Number(venta.total) - montoTotal);

    actualizarItem(COLECCIONES.VENTAS, venta.id, {
        estado: nuevoEstadoVenta,
        total_devuelto: Number(totalDevuelto.toFixed(2)),
        total: Number(nuevoTotalVenta.toFixed(2))
    });
}

/* ============================================================
   VER DETALLE
   ============================================================ */

function verDetalle(id) {
    const venta = ventasCache.find(v => v.id === id);
    if (!venta) return;

    const devoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES).filter(d => d.venta_id === id);
    const devueltasPorProducto = calcularCantidadesDevueltas(id);

    const clienteTxt = venta.cliente_id
        ? `${escaparHtml(venta.cliente || '—')} <small class="texto-suave">(${escaparHtml(obtenerCodigoCliente(venta.cliente_id))})</small>`
        : escaparHtml(venta.cliente || '—');

    const filas = venta.items.map(i => {
        const precioOriginal = i.precio_original ?? i.precio_unitario;
        const tieneOferta = !!i.oferta_aplicada && precioOriginal > i.precio_unitario;
        const precioHtml = tieneOferta
            ? `<div class="celda-precio-con-oferta">
                <span class="precio-original">${formatearMoneda(precioOriginal, venta.moneda)}</span>
                <span class="precio-con-oferta">${formatearMoneda(i.precio_unitario, venta.moneda)}</span>
               </div>`
            : formatearMoneda(i.precio_unitario, venta.moneda);

        const dev = devueltasPorProducto[i.producto_id] || 0;
        const devHtml = dev > 0
            ? `<br><small class="texto-peligro">Devueltas: ${dev}</small>`
            : '';

        return `
            <tr>
                <td><strong>${escaparHtml(i.codigo)}</strong><br><small class="texto-suave">${escaparHtml(i.nombre)}</small>${devHtml}</td>
                <td>${precioHtml}</td>
                <td>${i.cantidad}</td>
                <td>${formatearMoneda(i.subtotal, venta.moneda)}</td>
            </tr>
        `;
    }).join('');

    const devolucionesHtml = devoluciones.length > 0
        ? devoluciones.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(d => `
            <tr>
                <td>${formatearFechaHora(d.fecha)}</td>
                <td>${formatearMoneda(d.monto_total, d.moneda)}</td>
                <td>${d.metodo === 'efectivo' ? '💵 Efectivo' : d.metodo === 'saldo_favor' ? '📋 Saldo a favor' : '📝 Reducir deuda'}</td>
                <td>${escaparHtml(d.motivo || '—')}</td>
                <td>${d.items.length}</td>
            </tr>
        `).join('')
        : '';

    const badgeEstado = venta.estado === 'anulada' ? '<span class="texto-peligro">Anulada</span>'
        : venta.estado === 'parcial_devuelta' ? '<span class="texto-advertencia">Devuelta parcial</span>'
        : venta.estado === 'devuelta_total' ? '<span class="texto-info">Devuelta total</span>'
        : '<span class="texto-exito">Completada</span>';

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>Venta ${escaparHtml(venta.numero)}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="detalle-info">
                    <div><span class="texto-suave">Fecha:</span> ${formatearFechaHora(venta.fecha)}</div>
                    <div><span class="texto-suave">Cliente:</span> ${clienteTxt}</div>
                    <div><span class="texto-suave">Pago:</span> ${etiquetaPago(venta.metodo_pago)}</div>
                    <div><span class="texto-suave">Estado:</span> ${badgeEstado}</div>
                </div>
                <table class="tabla mt-4">
                    <thead><tr><th>Producto</th><th>Precio</th><th>Cant.</th><th>Subtotal</th></tr></thead>
                    <tbody>${filas}</tbody>
                </table>
                <div class="totales-valores mt-4">
                    <div class="total-linea"><span>Subtotal:</span><strong>${formatearMoneda(venta.subtotal, venta.moneda)}</strong></div>
                    <div class="total-linea"><span>Descuento:</span><strong>- ${formatearMoneda(venta.descuento, venta.moneda)}</strong></div>
                    ${venta.saldo_favor_aplicado > 0 ? `<div class="total-linea texto-exito"><span>Saldo a favor aplicado:</span><strong>- ${formatearMoneda(venta.saldo_favor_aplicado, venta.moneda)}</strong></div>` : ''}
                    ${venta.total_devuelto > 0 ? `<div class="total-linea texto-peligro"><span>Total devuelto:</span><strong>- ${formatearMoneda(venta.total_devuelto, venta.moneda)}</strong></div>` : ''}
                    <div class="total-linea total-final"><span>TOTAL ACTUAL:</span><strong>${formatearMoneda(venta.total, venta.moneda)}</strong></div>
                </div>

                ${devoluciones.length > 0 ? `
                    <h4 class="seccion-titulo mt-4">Devoluciones (${devoluciones.length})</h4>
                    <table class="tabla">
                        <thead><tr><th>Fecha</th><th>Monto</th><th>Método</th><th>Motivo</th><th>Ítems</th></tr></thead>
                        <tbody>${devolucionesHtml}</tbody>
                    </table>
                ` : ''}
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" id="btn-imprimir-desde-detalle">🖨 Imprimir</button>
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cerrar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const btnImprimirDetalle = document.getElementById('btn-imprimir-desde-detalle');
    if (btnImprimirDetalle) {
        btnImprimirDetalle.addEventListener('click', () => {
            modal.remove();
            abrirModalFactura(id);
        });
    }
}

/* ============================================================
   ANULAR VENTA
   ============================================================ */

function confirmarAnular(id) {
    const venta = ventasCache.find(v => v.id === id);
    if (!venta) return;

    const fiados = obtenerLista(COLECCIONES.FIADOS);
    const fiadoAsociado = fiados.find(f => f.venta_id === id);

    if (fiadoAsociado && fiadoAsociado.monto_pagado > 0) {
        alert('Esta venta tiene un fiado con pagos registrados. No se puede anular.');
        return;
    }

    const devolucionesExistentes = obtenerLista(COLECCIONES.DEVOLUCIONES).filter(d => d.venta_id === id);
    if (devolucionesExistentes.length > 0) {
        alert('Esta venta ya tiene devoluciones registradas. Anularla dejaría las devoluciones huérfanas. Usa el módulo de devoluciones para corregir.');
        return;
    }

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>Anular venta</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p>¿Anular la venta <strong>${escaparHtml(venta.numero)}</strong>?</p>
                <p class="texto-suave mt-2">El stock será devuelto al contenedor "sin contenedor". La venta quedará marcada como anulada.</p>
                ${fiadoAsociado ? '<p class="texto-peligro mt-2"><strong>Atención:</strong> el fiado asociado también será eliminado.</p>' : ''}
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-danger" id="btn-confirmar-anular">Anular</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));

    document.getElementById('btn-confirmar-anular').addEventListener('click', () => {
        venta.items.forEach(item => {
            try {
                registrarMovimiento({
                    producto_id: item.producto_id,
                    tipo: 'entrada',
                    cantidad: item.cantidad,
                    motivo: 'Anulación de venta',
                    nota: `Reversión de venta ${venta.numero}`,
                    origen: 'anulacion_venta',
                    referencia_id: venta.id,
                    contenedor_id: SIN_CONTENEDOR
                });
            } catch (err) {
                console.error('Error revirtiendo stock:', err);
            }
        });
        actualizarItem(COLECCIONES.VENTAS, id, { estado: 'anulada', anulada_en: new Date().toISOString() });
        if (fiadoAsociado) eliminarItem(COLECCIONES.FIADOS, fiadoAsociado.id);

        ventasCache = obtenerLista(COLECCIONES.VENTAS);
        productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
        modal.remove();
        renderTabla();
    });
}