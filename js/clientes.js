// Módulo de gestión de clientes
import {
    obtenerLista,
    agregarItem,
    actualizarItem,
    eliminarItem,
    COLECCIONES
} from './storage.js';
import {
    generarId,
    escaparHtml,
    escaparAtributo,
    formatearMoneda,
    formatearFecha,
    formatearFechaHora
} from './utils.js';
import {
    validarNombre,
    validarCodigo,
    validarEmail,
    validarTelefono,
    aplicarValidaciones
} from './validaciones.js';
import { obtenerPrefijo } from './configuracion.js';

let clientesCache = [];
let ventasCache = [];
let fiadosCache = [];
let filtroBusqueda = '';
let filtroEstado = 'activos';

/* ============================================================
   API PÚBLICA (exportada para ventas y fiados)
   ============================================================ */

export function obtenerClientes() {
    return obtenerLista(COLECCIONES.CLIENTES);
}

export function obtenerClientePorId(id) {
    if (!id) return null;
    return obtenerClientes().find(c => c.id === id) || null;
}

export function buscarPorNombre(nombre) {
    if (!nombre) return null;
    const lower = String(nombre).trim().toLowerCase();
    if (!lower) return null;
    return obtenerClientes().find(c => (c.nombre || '').toLowerCase() === lower) || null;
}

export function buscarOCrearPorNombre(nombre) {
    const nombreLimpio = String(nombre || '').trim();
    if (!nombreLimpio) return null;
    const existente = buscarPorNombre(nombreLimpio);
    if (existente) return existente;

    const clientes = obtenerClientes();
    const prefijo = obtenerPrefijo('cliente') || 'CLI';
    let contador = clientes.length;
    let codigo;
    do {
        contador++;
        codigo = `${prefijo}-${String(contador).padStart(3, '0')}`;
    } while (clientes.some(c => c.codigo === codigo));

    const ahora = new Date().toISOString();
    const nuevo = {
        id: generarId(),
        codigo,
        nombre: nombreLimpio,
        telefono: '',
        email: '',
        direccion: '',
        notas: 'Creado automáticamente al registrar venta/fiado',
        limite_credito_cup: 0,
        limite_credito_usd: 0,
        activo: true,
        creado_en: ahora,
        actualizado_en: ahora
    };
    agregarItem(COLECCIONES.CLIENTES, nuevo);
    return nuevo;
}

export function calcularDeudaCliente(clienteId) {
    const fiados = obtenerLista(COLECCIONES.FIADOS);
    let cup = 0, usd = 0;
    fiados.forEach(f => {
        if (f.cliente_id !== clienteId) return;
        if (f.estado !== 'pendiente') return;
        const saldo = Number(f.saldo_pendiente) || 0;
        if (f.moneda === 'USD') usd += saldo;
        else cup += saldo;
    });
    return { cup, usd };
}

export function calcularEstadisticasCliente(clienteId) {
    const ventas = obtenerLista(COLECCIONES.VENTAS);
    const ventasCliente = ventas.filter(v =>
        v.cliente_id === clienteId && v.estado === 'completada'
    );

    let totalCUP = 0, totalUSD = 0;
    const productos = {};
    let ultimaFecha = null;

    ventasCliente.forEach(v => {
        if (v.moneda === 'USD') totalUSD += Number(v.total) || 0;
        else totalCUP += Number(v.total) || 0;
        if (!ultimaFecha || new Date(v.fecha) > new Date(ultimaFecha)) {
            ultimaFecha = v.fecha;
        }
        v.items.forEach(item => {
            if (!productos[item.producto_id]) {
                productos[item.producto_id] = {
                    producto_id: item.producto_id,
                    codigo: item.codigo,
                    nombre: item.nombre,
                    cantidad: 0
                };
            }
            productos[item.producto_id].cantidad += item.cantidad;
        });
    });

    const topProductos = Object.values(productos)
        .sort((a, b) => b.cantidad - a.cantidad)
        .slice(0, 5);

    const deuda = calcularDeudaCliente(clienteId);

    return {
        totalCompras: ventasCliente.length,
        totalCUP,
        totalUSD,
        ultimaCompra: ultimaFecha,
        deuda,
        topProductos,
        ventas: ventasCliente.sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
    };
}

/* ============================================================
   SALDO A FAVOR DEL CLIENTE
   ============================================================ */

export function obtenerSaldoFavorCliente(clienteId, moneda) {
    if (!clienteId) return 0;
    const movimientos = obtenerLista(COLECCIONES.SALDOS_FAVOR);
    const filtrados = movimientos.filter(m =>
        m.cliente_id === clienteId && m.moneda === moneda
    );
    const total = filtrados.reduce((s, m) => s + Number(m.monto || 0), 0);
    return Math.round(total * 100) / 100;
}

export function crearMovimientoSaldoFavor({
    cliente_id,
    monto,
    moneda,
    descripcion,
    referencia_id = null,
    tipo = 'ajuste'
}) {
    if (!cliente_id) return null;
    const montoNum = Number(monto);
    if (!isFinite(montoNum) || montoNum === 0) return null;

    const mov = {
        id: generarId(),
        cliente_id,
        monto: montoNum,
        moneda,
        tipo,
        descripcion: descripcion || '',
        referencia_id,
        fecha: new Date().toISOString()
    };
    agregarItem(COLECCIONES.SALDOS_FAVOR, mov);
    return mov;
}

/* ============================================================
   UI
   ============================================================ */

export function render(container) {
    clientesCache = obtenerLista(COLECCIONES.CLIENTES);
    ventasCache = obtenerLista(COLECCIONES.VENTAS);
    fiadosCache = obtenerLista(COLECCIONES.FIADOS);
    filtroBusqueda = '';
    filtroEstado = 'activos';

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Clientes</h2>
                    <p class="modulo-descripcion">Gestión de clientes, historial de compras y estado de cuenta.</p>
                </div>
                <button id="btn-nuevo-cliente" class="btn btn-primary">+ Nuevo cliente</button>
            </div>
        </div>
        <div class="tarjeta">
            <div class="toolbar">
                <input type="text" id="buscar-cliente" placeholder="Buscar por código, nombre o teléfono..." class="busqueda-input">
                <select id="filtro-estado-cliente" class="filtro-select">
                    <option value="activos">Activos</option>
                    <option value="inactivos">Inactivos</option>
                    <option value="con_deuda">Con deuda</option>
                    <option value="todos">Todos</option>
                </select>
            </div>
            <div id="tabla-clientes-container"></div>
        </div>
    `;

    document.getElementById('btn-nuevo-cliente').addEventListener('click', () => abrirModalCliente());
    document.getElementById('buscar-cliente').addEventListener('input', (e) => {
        filtroBusqueda = e.target.value.toLowerCase().trim();
        renderTabla();
    });
    document.getElementById('filtro-estado-cliente').addEventListener('change', (e) => {
        filtroEstado = e.target.value;
        renderTabla();
    });

    renderTabla();
}

function filtrarClientes() {
    let lista = clientesCache;

    if (filtroEstado === 'activos') lista = lista.filter(c => c.activo !== false);
    else if (filtroEstado === 'inactivos') lista = lista.filter(c => c.activo === false);
    else if (filtroEstado === 'con_deuda') {
        lista = lista.filter(c => {
            const d = calcularDeudaCliente(c.id);
            return d.cup > 0 || d.usd > 0;
        });
    }

    if (filtroBusqueda) {
        lista = lista.filter(c =>
            (c.codigo || '').toLowerCase().includes(filtroBusqueda) ||
            (c.nombre || '').toLowerCase().includes(filtroBusqueda) ||
            (c.telefono || '').toLowerCase().includes(filtroBusqueda)
        );
    }

    return lista;
}

function renderTabla() {
    const cont = document.getElementById('tabla-clientes-container');
    const filtrados = filtrarClientes();

    if (filtrados.length === 0) {
        cont.innerHTML = `
            <div class="tarjeta-vacia">
                <p>${clientesCache.length === 0 ? 'Sin clientes registrados' : 'Sin resultados'}</p>
                <span>${clientesCache.length === 0
                    ? 'Pulsa "+ Nuevo cliente" o registra una venta con nombre de cliente.'
                    : 'Prueba con otro filtro.'}</span>
            </div>
        `;
        return;
    }

    const ordenados = [...filtrados].sort((a, b) =>
        (a.nombre || '').localeCompare(b.nombre || '')
    );

    const filas = ordenados.map(c => {
        const deuda = calcularDeudaCliente(c.id);
        const ventasCliente = ventasCache.filter(v =>
            v.cliente_id === c.id && v.estado === 'completada'
        );
        const ultima = ventasCliente.length > 0
            ? ventasCliente.sort((a, b) => new Date(b.fecha) - new Date(a.fecha))[0].fecha
            : null;

        const deudaHtml = [];
        if (deuda.cup > 0) deudaHtml.push(`<span class="badge badge-peligro">${formatearMoneda(deuda.cup, 'CUP')}</span>`);
        if (deuda.usd > 0) deudaHtml.push(`<span class="badge badge-peligro">${formatearMoneda(deuda.usd, 'USD')}</span>`);
        const deudaTxt = deudaHtml.length > 0 ? deudaHtml.join(' ') : '<span class="texto-suave">—</span>';

        const estadoBadge = c.activo === false
            ? '<span class="badge" style="background:var(--color-superficie-alt);color:var(--color-texto-suave);">Inactivo</span>'
            : '';

        return `
            <tr>
                <td><strong>${escaparHtml(c.codigo)}</strong></td>
                <td>
                    ${escaparHtml(c.nombre)} ${estadoBadge}
                    ${c.telefono ? `<br><small class="texto-suave">${escaparHtml(c.telefono)}</small>` : ''}
                </td>
                <td class="texto-center">${ventasCliente.length}</td>
                <td>${ultima ? formatearFecha(ultima) : '<span class="texto-suave">—</span>'}</td>
                <td>${deudaTxt}</td>
                <td class="acciones-celda">
                    <button class="btn-icono" data-accion="ver" data-id="${escaparAtributo(c.id)}" title="Ver detalle">👁</button>
                    <button class="btn-icono" data-accion="editar" data-id="${escaparAtributo(c.id)}" title="Editar">✎</button>
                    <button class="btn-icono btn-icono-peligro" data-accion="eliminar" data-id="${escaparAtributo(c.id)}" title="Eliminar">✕</button>
                </td>
            </tr>
        `;
    }).join('');

    cont.innerHTML = `
        <table class="tabla">
            <thead>
                <tr>
                    <th>Código</th><th>Nombre</th><th class="texto-center">Compras</th>
                    <th>Última compra</th><th>Deuda pendiente</th><th></th>
                </tr>
            </thead>
            <tbody>${filas}</tbody>
        </table>
        <div class="tabla-pie">${ordenados.length} cliente(s)</div>
    `;

    cont.querySelectorAll('[data-accion]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.id;
            if (btn.dataset.accion === 'ver') abrirDetalleCliente(id);
            if (btn.dataset.accion === 'editar') abrirModalCliente(id);
            if (btn.dataset.accion === 'eliminar') confirmarEliminar(id);
        });
    });
}

/* ============================================================
   MODAL CREAR / EDITAR CLIENTE
   ============================================================ */

function abrirModalCliente(id = null) {
    const cliente = id ? clientesCache.find(c => c.id === id) : null;
    const esEdicion = !!cliente;

    const v = (campo, porDefecto = '') =>
        escaparAtributo(cliente?.[campo] ?? porDefecto);

    let codigoSugerido = '';
    if (!esEdicion) {
        const prefijo = obtenerPrefijo('cliente') || 'CLI';
        let contador = clientesCache.length;
        do {
            contador++;
            codigoSugerido = `${prefijo}-${String(contador).padStart(3, '0')}`;
        } while (clientesCache.some(c => c.codigo === codigoSugerido));
    }

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>${esEdicion ? 'Editar cliente' : 'Nuevo cliente'}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <form id="form-cliente" class="modal-body" novalidate>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Código *</label>
                        <input type="text" name="codigo" required value="${esEdicion ? v('codigo') : codigoSugerido}">
                    </div>
                    <div class="form-group">
                        <label>Nombre *</label>
                        <input type="text" name="nombre" required value="${v('nombre')}" placeholder="Nombre completo o razón social">
                    </div>
                </div>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Teléfono</label>
                        <input type="text" name="telefono" value="${v('telefono')}" placeholder="+53 5xxx xxxx">
                    </div>
                    <div class="form-group">
                        <label>Email</label>
                        <input type="email" name="email" value="${v('email')}" placeholder="cliente@email.com">
                    </div>
                </div>
                <div class="form-group">
                    <label>Dirección</label>
                    <input type="text" name="direccion" value="${v('direccion')}" placeholder="Calle, número, ciudad">
                </div>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Límite de crédito CUP</label>
                        <input type="number" name="limite_credito_cup" min="0" step="0.01" value="${cliente?.limite_credito_cup ?? 0}">
                        <small class="texto-suave">0 = sin límite</small>
                    </div>
                    <div class="form-group">
                        <label>Límite de crédito USD</label>
                        <input type="number" name="limite_credito_usd" min="0" step="0.01" value="${cliente?.limite_credito_usd ?? 0}">
                        <small class="texto-suave">0 = sin límite</small>
                    </div>
                </div>
                <div class="form-group">
                    <label>Notas internas</label>
                    <textarea name="notas" rows="2" placeholder="Notas sobre el cliente, condiciones especiales...">${cliente?.notas ? escaparHtml(cliente.notas) : ''}</textarea>
                </div>
                <div class="form-group">
                    <label class="checkbox-label">
                        <input type="checkbox" name="activo" ${cliente?.activo !== false ? 'checked' : ''}>
                        Cliente activo
                    </label>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${esEdicion ? 'Guardar cambios' : 'Crear cliente'}</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('form-cliente').addEventListener('submit', (e) => {
        e.preventDefault();
        const form = e.target;
        const datos = Object.fromEntries(new FormData(form).entries());

        const inputCodigo = form.querySelector('input[name="codigo"]');
        const inputNombre = form.querySelector('input[name="nombre"]');
        const inputEmail = form.querySelector('input[name="email"]');
        const inputTelefono = form.querySelector('input[name="telefono"]');

        const vCod = validarCodigo(datos.codigo, 'código');
        const vNom = validarNombre(datos.nombre, 'nombre');
        const vEmail = validarEmail(datos.email, { permitirVacio: true });
        const vTel = validarTelefono(datos.telefono);

        const valido = aplicarValidaciones([
            { input: inputCodigo, resultado: vCod },
            { input: inputNombre, resultado: vNom },
            { input: inputEmail, resultado: vEmail },
            { input: inputTelefono, resultado: vTel }
        ]);
        if (!valido) return;

        const codigo = vCod.valor;
        const nombre = vNom.valor;

        const duplicadoCodigo = clientesCache.find(
            c => (c.codigo || '').toUpperCase() === codigo && c.id !== id
        );
        if (duplicadoCodigo) {
            alert('Ya existe un cliente con ese código.');
            return;
        }

        const duplicadoNombre = clientesCache.find(
            c => (c.nombre || '').toLowerCase() === nombre.toLowerCase() && c.id !== id
        );
        if (duplicadoNombre) {
            if (!confirm(`Ya existe un cliente llamado "${duplicadoNombre.nombre}" (${duplicadoNombre.codigo}). ¿Continuar de todos modos?`)) {
                return;
            }
        }

        const data = {
            codigo,
            nombre,
            telefono: vTel.valor,
            email: vEmail.valor,
            direccion: (datos.direccion || '').trim(),
            notas: (datos.notas || '').trim(),
            limite_credito_cup: Math.max(0, Number(datos.limite_credito_cup) || 0),
            limite_credito_usd: Math.max(0, Number(datos.limite_credito_usd) || 0),
            activo: datos.activo === 'on',
            actualizado_en: new Date().toISOString()
        };

        if (esEdicion) {
            actualizarItem(COLECCIONES.CLIENTES, id, data);
        } else {
            agregarItem(COLECCIONES.CLIENTES, {
                id: generarId(),
                ...data,
                creado_en: new Date().toISOString()
            });
        }

        clientesCache = obtenerLista(COLECCIONES.CLIENTES);
        modal.remove();
        renderTabla();
    });

    modal.querySelector('input[name="nombre"]').focus();
}

/* ============================================================
   MODAL DETALLE CLIENTE
   ============================================================ */

function abrirDetalleCliente(id) {
    const cliente = clientesCache.find(c => c.id === id);
    if (!cliente) return;

    const stats = calcularEstadisticasCliente(id);

    const filasCompras = stats.ventas.slice(0, 10).map(v => `
        <tr>
            <td><strong>${escaparHtml(v.numero)}</strong></td>
            <td>${formatearFechaHora(v.fecha)}</td>
            <td>${v.items.length}</td>
            <td>${formatearMoneda(v.total, v.moneda)}</td>
            <td>${v.estado === 'anulada' ? '<span class="badge badge-peligro">Anulada</span>' : '<span class="badge badge-exito">OK</span>'}</td>
        </tr>
    `).join('');

    const fiadosCliente = fiadosCache.filter(f =>
        f.cliente_id === id && f.estado === 'pendiente'
    );

    const filasFiados = fiadosCliente.map(f => `
        <tr>
            <td>${formatearFecha(f.fecha)}</td>
            <td>${escaparHtml(f.numero_venta || 'Manual')}</td>
            <td>${formatearMoneda(f.monto_total, f.moneda)}</td>
            <td>${formatearMoneda(f.monto_pagado, f.moneda)}</td>
            <td class="negrita texto-peligro">${formatearMoneda(f.saldo_pendiente, f.moneda)}</td>
        </tr>
    `).join('');

    const topProductosHtml = stats.topProductos.length > 0
        ? stats.topProductos.map(p => `
            <div class="cliente-top-producto">
                <div>
                    <strong>${escaparHtml(p.codigo)}</strong><br>
                    <small class="texto-suave">${escaparHtml(p.nombre)}</small>
                </div>
                <strong class="texto-primario">${p.cantidad} u.</strong>
            </div>
        `).join('')
        : '<p class="texto-suave">Sin compras registradas aún.</p>';

    const deudaHtml = [];
    if (stats.deuda.cup > 0) deudaHtml.push(`<strong class="texto-peligro">${formatearMoneda(stats.deuda.cup, 'CUP')}</strong>`);
    if (stats.deuda.usd > 0) deudaHtml.push(`<strong class="texto-peligro">${formatearMoneda(stats.deuda.usd, 'USD')}</strong>`);
    const deudaTxt = deudaHtml.length > 0 ? deudaHtml.join(' · ') : '<span class="texto-exito">Sin deuda</span>';

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>${escaparHtml(cliente.nombre)} <span class="texto-suave" style="font-size:0.8em;">· ${escaparHtml(cliente.codigo)}</span></h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="detalle-info">
                    <div><span class="texto-suave">Teléfono:</span> ${escaparHtml(cliente.telefono || '—')}</div>
                    <div><span class="texto-suave">Email:</span> ${escaparHtml(cliente.email || '—')}</div>
                    <div><span class="texto-suave">Dirección:</span> ${escaparHtml(cliente.direccion || '—')}</div>
                    <div><span class="texto-suave">Estado:</span> ${cliente.activo === false ? 'Inactivo' : 'Activo'}</div>
                    <div><span class="texto-suave">Límite CUP:</span> ${Number(cliente.limite_credito_cup) > 0 ? formatearMoneda(cliente.limite_credito_cup, 'CUP') : 'Sin límite'}</div>
                    <div><span class="texto-suave">Límite USD:</span> ${Number(cliente.limite_credito_usd) > 0 ? formatearMoneda(cliente.limite_credito_usd, 'USD') : 'Sin límite'}</div>
                </div>

                ${cliente.notas ? `<div class="alerta alerta-info"><strong>Notas internas</strong><span>${escaparHtml(cliente.notas)}</span></div>` : ''}

                <div class="kpi-grid mt-4">
                    <div class="kpi">
                        <span class="kpi-label">Total compras</span>
                        <span class="kpi-valor">${stats.totalCompras}</span>
                    </div>
                    <div class="kpi">
                        <span class="kpi-label">Comprado USD</span>
                        <span class="kpi-valor">${formatearMoneda(stats.totalUSD, 'USD')}</span>
                    </div>
                    <div class="kpi">
                        <span class="kpi-label">Comprado CUP</span>
                        <span class="kpi-valor">${formatearMoneda(stats.totalCUP, 'CUP')}</span>
                    </div>
                    <div class="kpi">
                        <span class="kpi-label">Deuda pendiente</span>
                        <span class="kpi-valor" style="font-size:16px;">${deudaTxt}</span>
                    </div>
                </div>

                <div class="mt-4">
                    <h4 class="seccion-titulo">Top productos comprados</h4>
                    <div class="cliente-top-productos">${topProductosHtml}</div>
                </div>

                ${stats.ventas.length > 0 ? `
                    <h4 class="seccion-titulo mt-4">Últimas compras</h4>
                    <div class="tabla-historial-wrapper" style="max-height: 240px;">
                        <table class="tabla">
                            <thead><tr><th>Número</th><th>Fecha</th><th>Ítems</th><th>Total</th><th>Estado</th></tr></thead>
                            <tbody>${filasCompras}</tbody>
                        </table>
                    </div>
                ` : ''}

                ${fiadosCliente.length > 0 ? `
                    <h4 class="seccion-titulo mt-4">Fiados pendientes (${fiadosCliente.length})</h4>
                    <div class="tabla-historial-wrapper" style="max-height: 200px;">
                        <table class="tabla">
                            <thead><tr><th>Fecha</th><th>Venta</th><th>Total</th><th>Pagado</th><th>Saldo</th></tr></thead>
                            <tbody>${filasFiados}</tbody>
                        </table>
                    </div>
                ` : ''}
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cerrar</button>
                <button type="button" class="btn btn-primary" id="btn-editar-desde-detalle">✎ Editar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-editar-desde-detalle').addEventListener('click', () => {
        modal.remove();
        abrirModalCliente(id);
    });
}

/* ============================================================
   ELIMINAR CLIENTE
   ============================================================ */

function confirmarEliminar(id) {
    const cliente = clientesCache.find(c => c.id === id);
    if (!cliente) return;

    const ventasCliente = ventasCache.filter(v => v.cliente_id === id);
    const deuda = calcularDeudaCliente(id);

    let advertencia = '';
    if (ventasCliente.length > 0) {
        advertencia += `<p class="texto-suave mt-2">Este cliente tiene <strong>${ventasCliente.length}</strong> venta(s) asociada(s). Se eliminará el cliente pero las ventas se mantienen.</p>`;
    }
    if (deuda.cup > 0 || deuda.usd > 0) {
        const partes = [];
        if (deuda.cup > 0) partes.push(formatearMoneda(deuda.cup, 'CUP'));
        if (deuda.usd > 0) partes.push(formatearMoneda(deuda.usd, 'USD'));
        advertencia += `<p class="texto-peligro mt-2"><strong>⚠ Tiene deuda pendiente: ${partes.join(' · ')}</strong></p>`;
    }

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>Eliminar cliente</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p>¿Eliminar a <strong>${escaparHtml(cliente.nombre)}</strong> (${escaparHtml(cliente.codigo)})?</p>
                ${advertencia}
                <p class="texto-suave mt-2">Si solo quieres ocultarlo, considera <strong>marcarlo como inactivo</strong>.</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-danger" id="btn-confirmar-eliminar-cliente">Eliminar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-confirmar-eliminar-cliente').addEventListener('click', () => {
        eliminarItem(COLECCIONES.CLIENTES, id);
        clientesCache = obtenerLista(COLECCIONES.CLIENTES);
        modal.remove();
        renderTabla();
    });
}