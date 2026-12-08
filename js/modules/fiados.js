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
import {
    obtenerClientes,
    obtenerClientePorId,
    buscarOCrearPorNombre
} from '../clientes.js';
import { validarPrecio } from '../validaciones.js';
import { obtenerMonedaPorDefecto } from '../configuracion.js';

let fiadosCache = [];
let clientesCache = [];
let filtroEstado = 'pendiente';
let filtroBusqueda = '';

export function render(container) {
    fiadosCache = obtenerLista(COLECCIONES.FIADOS);
    clientesCache = obtenerClientes();
    filtroEstado = 'pendiente';
    filtroBusqueda = '';

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Fiados</h2>
                    <p class="modulo-descripcion">Control de créditos a clientes y registro de pagos.</p>
                </div>
                <button id="btn-nuevo-fiado" class="btn btn-primary">+ Nuevo fiado manual</button>
            </div>
        </div>
        <div class="tarjeta">
            <div class="toolbar">
                <input type="text" id="buscar-fiado" placeholder="Buscar por cliente..." class="busqueda-input">
                <select id="filtro-estado" class="filtro-select">
                    <option value="pendiente" selected>Pendientes</option>
                    <option value="pagada">Pagados</option>
                    <option value="todos">Todos</option>
                </select>
            </div>
            <div id="resumen-fiados"></div>
            <div id="tabla-fiados-container"></div>
        </div>
    `;

    document.getElementById('btn-nuevo-fiado').addEventListener('click', abrirModalNuevoFiado);
    document.getElementById('buscar-fiado').addEventListener('input', (e) => {
        filtroBusqueda = e.target.value.toLowerCase().trim();
        renderTabla();
    });
    document.getElementById('filtro-estado').addEventListener('change', (e) => {
        filtroEstado = e.target.value;
        renderTabla();
    });

    renderTabla();
}

function filtrar() {
    let fiados = fiadosCache;
    if (filtroEstado === 'pendiente') fiados = fiados.filter(f => f.estado === 'pendiente');
    else if (filtroEstado === 'pagada') fiados = fiados.filter(f => f.estado === 'pagada');

    if (filtroBusqueda) {
        fiados = fiados.filter(f => (f.cliente || '').toLowerCase().includes(filtroBusqueda));
    }
    return fiados;
}

function renderTabla() {
    const contenedor = document.getElementById('tabla-fiados-container');
    const resumenCont = document.getElementById('resumen-fiados');
    const filtrados = filtrar();
    const ordenados = [...filtrados].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    const pendientesTodos = fiadosCache.filter(f => f.estado === 'pendiente');
    const deudaCUP = pendientesTodos.filter(f => f.moneda === 'CUP')
        .reduce((s, f) => s + Number(f.saldo_pendiente), 0);
    const deudaUSD = pendientesTodos.filter(f => f.moneda === 'USD')
        .reduce((s, f) => s + Number(f.saldo_pendiente), 0);

    if (pendientesTodos.length > 0) {
        const partes = [];
        if (deudaUSD > 0) partes.push(formatearMoneda(deudaUSD, 'USD'));
        if (deudaCUP > 0) partes.push(formatearMoneda(deudaCUP, 'CUP'));
        resumenCont.innerHTML = `
            <div class="alerta alerta-info">
                <strong>Deuda pendiente: ${pendientesTodos.length} fiado(s)</strong>
                <span>${partes.join(' · ')}</span>
            </div>
        `;
    } else {
        resumenCont.innerHTML = '';
    }

    if (ordenados.length === 0) {
        const msg = fiadosCache.length === 0
            ? 'Sin fiados registrados'
            : filtroEstado === 'pendiente' ? 'Sin deudas pendientes' : 'Sin resultados';
        contenedor.innerHTML = `
            <div class="tarjeta-vacia">
                <p>${msg}</p>
                <span>${fiadosCache.length === 0
                    ? 'Puedes crear uno manualmente o registrar una venta al fiado.'
                    : 'Prueba con otro filtro.'}</span>
            </div>
        `;
        return;
    }

    const filas = ordenados.map(f => {
        const pagado = Number(f.monto_pagado) || 0;
        const saldo = Number(f.saldo_pendiente) || 0;
        const pct = f.monto_total > 0 ? Math.round((pagado / f.monto_total) * 100) : 0;
        const codigoCliente = f.cliente_id ? ` <small class="texto-suave">(${escaparHtml(obtenerCodigoCliente(f.cliente_id))})</small>` : '';
        const origen = f.venta_id
            ? `<small class="texto-suave">${escaparHtml(f.numero_venta || 'Venta')}</small>`
            : '<small class="texto-suave">Manual</small>';
        const badge = f.estado === 'pagada'
            ? '<span class="badge badge-exito">Pagada</span>'
            : '<span class="badge badge-advertencia">Pendiente</span>';
        return `
            <tr>
                <td>
                    <strong>${escaparHtml(f.cliente)}</strong>${codigoCliente} ${badge}<br>
                    ${origen}
                </td>
                <td>${formatearFecha(f.fecha)}</td>
                <td>${formatearMoneda(f.monto_total, f.moneda)}</td>
                <td>${formatearMoneda(pagado, f.moneda)}</td>
                <td class="${saldo > 0 ? 'negrita texto-peligro' : 'negrita texto-exito'}">${formatearMoneda(saldo, f.moneda)}</td>
                <td>
                    <div class="barra-progreso"><div class="barra-progreso-fill" style="width:${pct}%"></div></div>
                    <small class="texto-suave">${pct}%</small>
                </td>
                <td class="acciones-celda">
                    <button class="btn-icono" data-accion="ver" data-id="${escaparAtributo(f.id)}" title="Ver detalle">👁</button>
                    ${f.estado === 'pendiente' ? `<button class="btn-icono" data-accion="abonar" data-id="${escaparAtributo(f.id)}" title="Registrar pago">💵</button>` : ''}
                    ${!f.venta_id && pagado === 0 ? `<button class="btn-icono btn-icono-peligro" data-accion="eliminar" data-id="${escaparAtributo(f.id)}" title="Eliminar">✕</button>` : ''}
                </td>
            </tr>
        `;
    }).join('');

    contenedor.innerHTML = `
        <table class="tabla">
            <thead><tr>
                <th>Cliente</th><th>Fecha</th><th>Total</th><th>Pagado</th><th>Saldo</th><th>Progreso</th><th></th>
            </tr></thead>
            <tbody>${filas}</tbody>
        </table>
        <div class="tabla-pie">${ordenados.length} fiado(s)</div>
    `;

    contenedor.querySelectorAll('[data-accion]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.id;
            if (btn.dataset.accion === 'ver') verDetalle(id);
            if (btn.dataset.accion === 'abonar') abrirModalAbono(id);
            if (btn.dataset.accion === 'eliminar') confirmarEliminar(id);
        });
    });
}

function obtenerCodigoCliente(clienteId) {
    const c = obtenerClientePorId(clienteId);
    return c ? c.codigo : '—';
}

/* ========== NUEVO FIADO MANUAL ========== */

function abrirModalNuevoFiado() {
    const monedaDefecto = obtenerMonedaPorDefecto();

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>Nuevo fiado manual</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p class="texto-suave">Registra una deuda que no viene de una venta del sistema (ej. saldo anterior).</p>
                <form id="form-fiado">
                    <div class="form-fila">
                        <div class="form-group" style="position:relative;">
                            <label>Cliente *</label>
                            <input type="text" name="cliente" id="fiado-cliente" required autocomplete="off" placeholder="Buscar o escribir nombre...">
                            <div id="fiado-clientes-resultados" class="resultados-productos"></div>
                        </div>
                        <div class="form-group">
                            <label>Fecha</label>
                            <input type="date" name="fecha" value="${new Date().toISOString().slice(0,10)}">
                        </div>
                    </div>
                    <div class="form-fila">
                        <div class="form-group">
                            <label>Monto total *</label>
                            <input type="number" name="monto_total" required min="0.01" step="0.01">
                        </div>
                        <div class="form-group">
                            <label>Moneda</label>
                            <select name="moneda">
                                <option value="USD" ${monedaDefecto === 'USD' ? 'selected' : ''}>USD</option>
                                <option value="CUP" ${monedaDefecto === 'CUP' ? 'selected' : ''}>CUP</option>
                            </select>
                        </div>
                    </div>
                    <div class="form-group">
                        <label>Concepto (opcional)</label>
                        <input type="text" name="concepto" placeholder="Ej: saldo anterior, mercancía entregada...">
                    </div>
                </form>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="btn-guardar-fiado">Crear fiado</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const clienteInput = modal.querySelector('#fiado-cliente');
    const clientesResultados = modal.querySelector('#fiado-clientes-resultados');
    let clienteIdSeleccionado = null;

    clienteInput.addEventListener('input', () => {
        const q = clienteInput.value.toLowerCase().trim();
        clienteIdSeleccionado = null;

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

        let html = matches.map(c => `
            <div class="resultado-item" data-id="${escaparAtributo(c.id)}" data-nombre="${escaparAtributo(c.nombre)}">
                <div><strong>${escaparHtml(c.codigo)}</strong> — ${escaparHtml(c.nombre)}</div>
                ${c.telefono ? `<div class="resultado-meta">${escaparHtml(c.telefono)}</div>` : ''}
            </div>
        `).join('');

        html += `
            <div class="resultado-item resultado-item-nuevo" data-nuevo="true" style="border-top: 2px solid var(--color-borde);">
                <div>✨ <strong>Usar "${escaparHtml(clienteInput.value)}"</strong></div>
                <div class="resultado-meta">Se creará un cliente nuevo con este nombre</div>
            </div>
        `;

        clientesResultados.innerHTML = html;
        clientesResultados.classList.add('visible');

        clientesResultados.querySelectorAll('.resultado-item').forEach(el => {
            el.addEventListener('click', () => {
                if (el.dataset.nuevo === 'true') {
                    clienteIdSeleccionado = null;
                } else {
                    clienteIdSeleccionado = el.dataset.id;
                    clienteInput.value = el.dataset.nombre;
                }
                clientesResultados.innerHTML = '';
                clientesResultados.classList.remove('visible');
            });
        });
    });

    clienteInput.addEventListener('blur', () => {
        setTimeout(() => {
            clientesResultados.innerHTML = '';
            clientesResultados.classList.remove('visible');
        }, 200);
    });

    modal.querySelector('input[name="cliente"]').focus();

    document.getElementById('btn-guardar-fiado').addEventListener('click', () => {
        const form = document.getElementById('form-fiado');
        const datos = Object.fromEntries(new FormData(form).entries());

        const vMonto = validarPrecio(datos.monto_total, 'monto');
        if (!vMonto.valido) {
            const inputMonto = form.querySelector('input[name="monto_total"]');
            inputMonto.classList.add('input-error');
            alert(vMonto.mensaje);
            inputMonto.focus();
            return;
        }
        const total = vMonto.valor;

        const nombreCliente = (datos.cliente || '').trim();
        if (!nombreCliente) { alert('Indica un cliente.'); return; }

        let clienteFinal = null;
        if (clienteIdSeleccionado) {
            clienteFinal = obtenerClientePorId(clienteIdSeleccionado);
        } else {
            clienteFinal = buscarOCrearPorNombre(nombreCliente);
        }

        const fecha = datos.fecha ? new Date(datos.fecha + 'T12:00:00').toISOString() : new Date().toISOString();

        agregarItem(COLECCIONES.FIADOS, {
            id: generarId(),
            venta_id: null,
            numero_venta: null,
            cliente_id: clienteFinal ? clienteFinal.id : null,
            cliente: clienteFinal ? clienteFinal.nombre : nombreCliente,
            fecha,
            concepto: (datos.concepto || '').trim(),
            monto_total: total,
            monto_pagado: 0,
            saldo_pendiente: total,
            moneda: datos.moneda,
            estado: 'pendiente',
            pagos: [],
            creado_en: new Date().toISOString()
        });

        fiadosCache = obtenerLista(COLECCIONES.FIADOS);
        clientesCache = obtenerClientes();
        modal.remove();
        renderTabla();
    });
}

/* ========== REGISTRAR PAGO ========== */

function abrirModalAbono(id) {
    const fiado = fiadosCache.find(f => f.id === id);
    if (!fiado) return;

    const saldo = Number(fiado.saldo_pendiente);
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>Registrar pago</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="detalle-info detalle-info-1col">
                    <div><span class="texto-suave">Cliente:</span> <strong>${escaparHtml(fiado.cliente)}</strong></div>
                    <div><span class="texto-suave">Saldo pendiente:</span> <strong class="texto-peligro">${formatearMoneda(saldo, fiado.moneda)}</strong></div>
                </div>
                <form id="form-abono">
                    <div class="form-group">
                        <label>Monto a pagar (${fiado.moneda}) *</label>
                        <input type="number" name="monto" required min="0.01" max="${saldo}" step="0.01" value="${saldo}">
                    </div>
                    <div class="form-fila">
                        <div class="form-group">
                            <label>Método de pago</label>
                            <select name="metodo">
                                <option value="efectivo" selected>💵 Efectivo</option>
                                <option value="transferencia">🏦 Transferencia</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label>Nota (opcional)</label>
                            <input type="text" name="nota" placeholder="Ej: pago parcial...">
                        </div>
                    </div>
                </form>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="btn-guardar-abono">Registrar pago</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-guardar-abono').addEventListener('click', () => {
        const form = document.getElementById('form-abono');
        const datos = Object.fromEntries(new FormData(form).entries());
        const monto = Number(datos.monto);

        if (isNaN(monto) || monto <= 0) { alert('El monto debe ser mayor a cero.'); return; }
        if (monto > saldo + 0.001) {
            alert(`El monto no puede superar el saldo de ${formatearMoneda(saldo, fiado.moneda)}.`);
            return;
        }

        const nuevoPagado = Number(fiado.monto_pagado) + monto;
        const nuevoSaldo = Math.max(0, Number(fiado.monto_total) - nuevoPagado);
        const nuevoEstado = nuevoSaldo <= 0.001 ? 'pagada' : 'pendiente';
        const pagos = [...(fiado.pagos || []), {
            id: generarId(),
            fecha: new Date().toISOString(),
            monto,
            metodo: datos.metodo === 'transferencia' ? 'transferencia' : 'efectivo',
            nota: (datos.nota || '').trim()
        }];

        actualizarItem(COLECCIONES.FIADOS, id, {
            monto_pagado: nuevoPagado,
            saldo_pendiente: nuevoSaldo,
            estado: nuevoEstado,
            pagos,
            actualizado_en: new Date().toISOString()
        });

        fiadosCache = obtenerLista(COLECCIONES.FIADOS);
        modal.remove();
        renderTabla();
    });
}

/* ========== VER DETALLE ========== */

function verDetalle(id) {
    const fiado = fiadosCache.find(f => f.id === id);
    if (!fiado) return;

    const codigoCliente = fiado.cliente_id ? ` <small class="texto-suave">(${escaparHtml(obtenerCodigoCliente(fiado.cliente_id))})</small>` : '';

    const pagos = fiado.pagos || [];
    const pagosHtml = pagos.length > 0
        ? pagos.map(p => `
            <tr>
                <td>${formatearFechaHora(p.fecha)}</td>
                <td>${formatearMoneda(p.monto, fiado.moneda)}</td>
                <td>${p.metodo === 'transferencia' ? '🏦' : '💵'} ${p.metodo || 'efectivo'}</td>
                <td>${escaparHtml(p.nota || '—')}</td>
            </tr>
        `).join('')
        : `<tr><td colspan="4" class="texto-suave" style="text-align:center; padding:16px;">Sin pagos registrados aún</td></tr>`;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>Fiado de ${escaparHtml(fiado.cliente)}${codigoCliente}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="detalle-info">
                    <div><span class="texto-suave">Fecha:</span> ${formatearFecha(fiado.fecha)}</div>
                    <div><span class="texto-suave">Origen:</span> ${fiado.venta_id ? escaparHtml(fiado.numero_venta) : 'Manual'}</div>
                    <div><span class="texto-suave">Total:</span> ${formatearMoneda(fiado.monto_total, fiado.moneda)}</div>
                    <div><span class="texto-suave">Pagado:</span> ${formatearMoneda(fiado.monto_pagado, fiado.moneda)}</div>
                    <div><span class="texto-suave">Saldo:</span> <strong class="${fiado.estado === 'pendiente' ? 'texto-peligro' : 'texto-exito'}">${formatearMoneda(fiado.saldo_pendiente, fiado.moneda)}</strong></div>
                    <div><span class="texto-suave">Estado:</span> ${fiado.estado === 'pagada' ? '<span class="texto-exito">Pagada</span>' : '<span class="texto-peligro">Pendiente</span>'}</div>
                </div>
                ${fiado.concepto ? `<p class="mt-2 texto-suave"><strong>Concepto:</strong> ${escaparHtml(fiado.concepto)}</p>` : ''}
                <h4 class="seccion-titulo mt-4">Historial de pagos</h4>
                <table class="tabla">
                    <thead><tr><th>Fecha</th><th>Monto</th><th>Método</th><th>Nota</th></tr></thead>
                    <tbody>${pagosHtml}</tbody>
                </table>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cerrar</button>
                ${fiado.estado === 'pendiente' ? `<button type="button" class="btn btn-primary" id="btn-abonar-desde-detalle">Registrar pago</button>` : ''}
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const btnAbonar = document.getElementById('btn-abonar-desde-detalle');
    if (btnAbonar) {
        btnAbonar.addEventListener('click', () => {
            modal.remove();
            abrirModalAbono(id);
        });
    }
}

/* ========== ELIMINAR FIADO MANUAL ========== */

function confirmarEliminar(id) {
    const fiado = fiadosCache.find(f => f.id === id);
    if (!fiado) return;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>Eliminar fiado</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p>¿Eliminar el fiado de <strong>${escaparHtml(fiado.cliente)}</strong> por <strong>${formatearMoneda(fiado.monto_total, fiado.moneda)}</strong>?</p>
                <p class="texto-suave mt-2">Esta acción no se puede deshacer.</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-danger" id="btn-confirmar-eliminar-fiado">Eliminar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-confirmar-eliminar-fiado').addEventListener('click', () => {
        eliminarItem(COLECCIONES.FIADOS, id);
        fiadosCache = obtenerLista(COLECCIONES.FIADOS);
        modal.remove();
        renderTabla();
    });
}
