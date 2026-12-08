// Módulo de gestión de contenedores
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
    formatearFecha
} from './utils.js';
import {
    validarNombre,
    validarCodigo,
    aplicarValidaciones
} from './validaciones.js';
import { obtenerPrefijo } from './configuracion.js';

let contenedoresCache = [];
let productosCache = [];
let filtroEstado = 'activos';

export function render(container) {
    contenedoresCache = obtenerLista(COLECCIONES.CONTENEDORES);
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
    filtroEstado = 'activos';

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Contenedores</h2>
                    <p class="modulo-descripcion">Agrupa el stock por envíos desde Panamá.</p>
                </div>
                <button id="btn-nuevo-contenedor" class="btn btn-primary">+ Nuevo contenedor</button>
            </div>
        </div>
        <div class="tarjeta">
            <div class="toolbar">
                <select id="filtro-estado-contenedor" class="filtro-select">
                    <option value="activos">Activos</option>
                    <option value="cerrados">Cerrados</option>
                    <option value="todos">Todos</option>
                </select>
            </div>
            <div id="tabla-contenedores-container"></div>
        </div>
    `;

    document.getElementById('btn-nuevo-contenedor').addEventListener('click', () => abrirModalContenedor());
    document.getElementById('filtro-estado-contenedor').addEventListener('change', (e) => {
        filtroEstado = e.target.value;
        renderTabla();
    });

    renderTabla();
}

function calcularInfoContenedor(contenedor) {
    let productosDistintos = 0;
    let unidadesTotales = 0;
    productosCache.forEach(p => {
        const stock = Number(p.stocks_por_contenedor?.[contenedor.id] || 0);
        if (stock > 0) {
            productosDistintos++;
            unidadesTotales += stock;
        }
    });
    return { productosDistintos, unidadesTotales };
}

function renderTabla() {
    contenedoresCache = obtenerLista(COLECCIONES.CONTENEDORES);
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);

    const cont = document.getElementById('tabla-contenedores-container');
    let filtrados = contenedoresCache;

    if (filtroEstado === 'activos') {
        filtrados = contenedoresCache.filter(c => c.estado !== 'cerrado');
    } else if (filtroEstado === 'cerrados') {
        filtrados = contenedoresCache.filter(c => c.estado === 'cerrado');
    }

    const ordenados = [...filtrados].sort((a, b) =>
        new Date(b.creado_en || 0) - new Date(a.creado_en || 0)
    );

    if (ordenados.length === 0) {
        cont.innerHTML = `
            <div class="tarjeta-vacia">
                <p>${contenedoresCache.length === 0 ? 'Sin contenedores registrados' : 'Sin contenedores en este filtro'}</p>
                <span>${contenedoresCache.length === 0
                    ? 'Pulsa "+ Nuevo contenedor" para crear el primero.'
                    : 'Prueba con otro filtro.'}</span>
            </div>
        `;
        return;
    }

    const filas = ordenados.map(c => {
        const info = calcularInfoContenedor(c);
        const esCerrado = c.estado === 'cerrado';
        const estadoBadge = esCerrado
            ? '<span class="badge badge-peligro">Cerrado</span>'
            : '<span class="badge badge-exito">Activo</span>';
        const sinStock = info.unidadesTotales === 0;
        return `
            <tr class="${esCerrado ? 'fila-anulada' : ''}">
                <td><strong>${escaparHtml(c.codigo)}</strong></td>
                <td>${escaparHtml(c.nombre)}</td>
                <td>${formatearFecha(c.creado_en)}</td>
                <td>${info.productosDistintos}</td>
                <td class="${sinStock ? 'texto-suave' : 'negrita'}">${info.unidadesTotales}</td>
                <td>${estadoBadge}</td>
                <td class="acciones-celda">
                    ${!esCerrado && sinStock ? `<button class="btn-icono btn-icono-peligro" data-accion="cerrar" data-id="${escaparAtributo(c.id)}" title="Cerrar contenedor (sin stock)">🔒</button>` : ''}
                    ${!esCerrado ? `<button class="btn-icono" data-accion="editar" data-id="${escaparAtributo(c.id)}" title="Editar">✎</button>` : ''}
                    ${esCerrado ? `<button class="btn-icono" data-accion="reabrir" data-id="${escaparAtributo(c.id)}" title="Reabrir">🔓</button>` : ''}
                    ${info.unidadesTotales === 0 ? `<button class="btn-icono btn-icono-peligro" data-accion="eliminar" data-id="${escaparAtributo(c.id)}" title="Eliminar">✕</button>` : ''}
                </td>
            </tr>
        `;
    }).join('');

    cont.innerHTML = `
        <table class="tabla">
            <thead>
                <tr>
                    <th>Código</th><th>Nombre</th><th>Creado</th>
                    <th>Productos</th><th>Unidades</th><th>Estado</th><th></th>
                </tr>
            </thead>
            <tbody>${filas}</tbody>
        </table>
        <div class="tabla-pie">${ordenados.length} contenedor(es)</div>
    `;

    cont.querySelectorAll('[data-accion]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.id;
            if (btn.dataset.accion === 'editar') abrirModalContenedor(id);
            if (btn.dataset.accion === 'cerrar') confirmarCambioEstado(id, 'cerrado');
            if (btn.dataset.accion === 'reabrir') confirmarCambioEstado(id, 'activo');
            if (btn.dataset.accion === 'eliminar') confirmarEliminar(id);
        });
    });
}

function abrirModalContenedor(id = null) {
    const contenedor = id ? contenedoresCache.find(c => c.id === id) : null;
    const esEdicion = !!contenedor;
    const v = (campo, porDefecto = '') =>
        escaparAtributo(contenedor?.[campo] ?? porDefecto);

    const año = new Date().getFullYear();
    const prefijo = obtenerPrefijo('contenedor') || 'CONT';
    const delAño = contenedoresCache.filter(c => (c.codigo || '').includes(String(año)));
    const sugerido = `${prefijo}-${año}-${String(delAño.length + 1).padStart(3, '0')}`;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>${esEdicion ? 'Editar contenedor' : 'Nuevo contenedor'}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <form id="form-contenedor" class="modal-body" novalidate>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Código *</label>
                        <input type="text" name="codigo" required value="${esEdicion ? v('codigo') : sugerido}">
                    </div>
                    <div class="form-group">
                        <label>Fecha de creación</label>
                        <input type="date" name="creado_en_fecha" value="${(contenedor?.creado_en || new Date().toISOString()).slice(0, 10)}">
                    </div>
                </div>
                <div class="form-group">
                    <label>Nombre *</label>
                    <input type="text" name="nombre" required value="${v('nombre')}" placeholder="Ej: Envío noviembre 2026">
                </div>
                <div class="form-group">
                    <label>Notas (opcional)</label>
                    <input type="text" name="notas" value="${v('notas')}" placeholder="Barco, naviera, factura...">
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${esEdicion ? 'Guardar cambios' : 'Crear contenedor'}</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('form-contenedor').addEventListener('submit', (e) => {
        e.preventDefault();
        const form = e.target;
        const datos = Object.fromEntries(new FormData(form).entries());

        const inputCodigo = form.querySelector('input[name="codigo"]');
        const inputNombre = form.querySelector('input[name="nombre"]');

        const vCod = validarCodigo(datos.codigo, 'código');
        const vNom = validarNombre(datos.nombre, 'nombre');

        const valido = aplicarValidaciones([
            { input: inputCodigo, resultado: vCod },
            { input: inputNombre, resultado: vNom }
        ]);
        if (!valido) return;

        const codigo = vCod.valor;
        const duplicado = contenedoresCache.find(
            c => (c.codigo || '').toUpperCase() === codigo && c.id !== id
        );
        if (duplicado) {
            alert('Ya existe un contenedor con ese código.');
            return;
        }

        const base = {
            codigo,
            nombre: vNom.valor,
            notas: (datos.notas || '').trim()
        };

        if (esEdicion) {
            actualizarItem(COLECCIONES.CONTENEDORES, id, base);
        } else {
            const fecha = datos.creado_en_fecha
                ? new Date(datos.creado_en_fecha + 'T12:00:00').toISOString()
                : new Date().toISOString();
            agregarItem(COLECCIONES.CONTENEDORES, {
                id: generarId(),
                ...base,
                estado: 'activo',
                creado_en: fecha
            });
        }

        contenedoresCache = obtenerLista(COLECCIONES.CONTENEDORES);
        modal.remove();
        renderTabla();
    });

    modal.querySelector('input[name="codigo"]').focus();
}

function confirmarCambioEstado(id, nuevoEstado) {
    const contenedor = contenedoresCache.find(c => c.id === id);
    if (!contenedor) return;

    const esCerrar = nuevoEstado === 'cerrado';

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>${esCerrar ? 'Cerrar' : 'Reabrir'} contenedor</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p>¿${esCerrar ? 'Cerrar' : 'Reabrir'} <strong>${escaparHtml(contenedor.codigo)}</strong>?</p>
                <p class="texto-suave mt-2">${esCerrar
                    ? 'Los contenedores cerrados no aparecen en el filtro de Inventario y no aceptan nuevas entradas.'
                    : 'El contenedor vuelve a estar disponible para nuevas entradas y filtros.'}</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="btn-confirmar-estado">${esCerrar ? 'Cerrar' : 'Reabrir'}</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-confirmar-estado').addEventListener('click', () => {
        actualizarItem(COLECCIONES.CONTENEDORES, id, { estado: nuevoEstado });
        contenedoresCache = obtenerLista(COLECCIONES.CONTENEDORES);
        modal.remove();
        renderTabla();
    });
}

function confirmarEliminar(id) {
    const contenedor = contenedoresCache.find(c => c.id === id);
    if (!contenedor) return;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>Eliminar contenedor</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p>¿Eliminar <strong>${escaparHtml(contenedor.codigo)} — ${escaparHtml(contenedor.nombre)}</strong>?</p>
                <p class="texto-suave mt-2">Solo se pueden eliminar contenedores sin stock. Los movimientos históricos quedan con la referencia.</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-danger" id="btn-confirmar-eliminar-cont">Eliminar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-confirmar-eliminar-cont').addEventListener('click', () => {
        eliminarItem(COLECCIONES.CONTENEDORES, id);
        contenedoresCache = obtenerLista(COLECCIONES.CONTENEDORES);
        modal.remove();
        renderTabla();
    });
}