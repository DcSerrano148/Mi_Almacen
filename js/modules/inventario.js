import {
    obtenerLista,
    agregarItem,
    actualizarItem,
    eliminarItem,
    COLECCIONES
} from '../storage.js';
import {
    formatearMoneda,
    formatearFechaHora,
    generarId,
    escaparHtml,
    escaparAtributo
} from '../utils.js';
import {
    registrarMovimiento,
    obtenerMovimientos,
    etiquetaTipo,
    etiquetaOrigen,
    MOTIVOS,
    SIN_CONTENEDOR,
    asignarStockAContenedor
} from '../movimientos.js';
import { abrirModalEtiquetas } from '../etiquetas.js';
import { abrirModalImportador } from '../importador.js';
import {
    validarNombre,
    validarCodigo,
    validarPrecio,
    validarCantidad,
    validarStockNoNegativo,
    aplicarValidaciones
} from '../validaciones.js';
import { obtenerMonedaPorDefecto, obtenerPrefijo } from '../configuracion.js';

let productosCache = [];
let contenedoresCache = [];
let filtroCategoria = '';
let filtroBusqueda = '';
let filtroContenedor = '';

export function render(container) {
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
    contenedoresCache = obtenerLista(COLECCIONES.CONTENEDORES);
    filtroCategoria = '';
    filtroBusqueda = '';
    filtroContenedor = '';

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Inventario</h2>
                    <p class="modulo-descripcion">Gestión de productos, stock por contenedor y precios.</p>
                </div>
                <div class="acciones-encabezado">
                    <button id="btn-importar-lista" class="btn btn-secondary-modal" title="Pegar lista desde Excel/CSV">📋 Pegar lista</button>
                    <button id="btn-imprimir-etiquetas" class="btn btn-secondary-modal">🏷 Etiquetas</button>
                    <button id="btn-historial-completo" class="btn btn-secondary-modal">📊 Historial</button>
                    <button id="btn-compra-lote" class="btn btn-secondary-modal">📦 Compra</button>
                    <button id="btn-lote-productos" class="btn btn-secondary-modal">+ Varios productos</button>
                    <button id="btn-nuevo-producto" class="btn btn-primary">+ Nuevo producto</button>
                </div>
            </div>
            <div id="inventario-alertas" class="alertas-container"></div>
        </div>

        <div class="tarjeta">
            <div class="toolbar">
                <input type="text" id="buscar-producto" placeholder="Buscar por código o nombre..." class="busqueda-input">
                <select id="filtro-categoria" class="filtro-select">
                    <option value="">Todas las categorías</option>
                </select>
                <select id="filtro-contenedor" class="filtro-select">
                    <option value="">Todos los contenedores</option>
                </select>
            </div>
            <div id="tabla-productos-container"></div>
        </div>
    `;

    document.getElementById('btn-nuevo-producto').addEventListener('click', () => abrirModalProducto());
    document.getElementById('btn-historial-completo').addEventListener('click', () => abrirModalHistorial(null));
    document.getElementById('btn-imprimir-etiquetas').addEventListener('click', () => abrirModalEtiquetas(null));
    document.getElementById('btn-lote-productos').addEventListener('click', () => abrirModalProductosLote());
    document.getElementById('btn-compra-lote').addEventListener('click', () => abrirModalCompraLote());
    document.getElementById('btn-importar-lista').addEventListener('click', () => {
        abrirModalImportador(() => {
            productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
            contenedoresCache = obtenerLista(COLECCIONES.CONTENEDORES);
            actualizarFiltroCategorias();
            actualizarFiltroContenedores();
            renderAlertas();
            renderTabla();
        });
    });
    document.getElementById('buscar-producto').addEventListener('input', (e) => {
        filtroBusqueda = e.target.value.toLowerCase().trim();
        renderTabla();
    });
    document.getElementById('filtro-categoria').addEventListener('change', (e) => {
        filtroCategoria = e.target.value;
        renderTabla();
    });
    document.getElementById('filtro-contenedor').addEventListener('change', (e) => {
        filtroContenedor = e.target.value;
        renderTabla();
    });

    actualizarFiltroCategorias();
    actualizarFiltroContenedores();
    renderAlertas();
    renderTabla();
}

function actualizarFiltroCategorias() {
    const select = document.getElementById('filtro-categoria');
    if (!select) return;
    const categorias = [...new Set(productosCache.map(p => p.categoria).filter(Boolean))].sort();
    const valorActual = select.value;
    select.innerHTML = '<option value="">Todas las categorías</option>' +
        categorias.map(c => `<option value="${escaparAtributo(c)}">${escaparHtml(c)}</option>`).join('');
    select.value = valorActual;
}

function actualizarFiltroContenedores() {
    const select = document.getElementById('filtro-contenedor');
    if (!select) return;
    const valorActual = select.value;

    const activos = contenedoresCache.filter(c => c.estado !== 'cerrado');
    const conStock = activos.filter(c =>
        productosCache.some(p => Number(p.stocks_por_contenedor?.[c.id] || 0) > 0)
    );
    const haySinContenedor = productosCache.some(p => Number(p.stocks_por_contenedor?.[SIN_CONTENEDOR] || 0) > 0);

    let opciones = '<option value="">Todos los contenedores</option>';
    conStock.forEach(c => {
        opciones += `<option value="${escaparAtributo(c.id)}">${escaparHtml(c.codigo)} — ${escaparHtml(c.nombre)}</option>`;
    });
    if (haySinContenedor) {
        opciones += `<option value="${SIN_CONTENEDOR}">Sin contenedor (stock suelto)</option>`;
    }
    select.innerHTML = opciones;
    select.value = valorActual;
}

function renderAlertas() {
    const contenedor = document.getElementById('inventario-alertas');
    if (!contenedor) return;
    const stockBajo = productosCache.filter(p => Number(p.stock_actual) <= Number(p.stock_minimo));
    if (stockBajo.length === 0) { contenedor.innerHTML = ''; return; }
    contenedor.innerHTML = `
        <div class="alerta alerta-advertencia">
            <strong>⚠ ${stockBajo.length} producto(s) con stock bajo.</strong>
            <span>Revisa la columna "Stock" marcada en rojo.</span>
        </div>
    `;
}

function renderDesgloseContenedores(producto) {
    const desglose = producto.stocks_por_contenedor || {};
    const entradas = [];

    contenedoresCache.forEach(c => {
        const cantidad = Number(desglose[c.id] || 0);
        if (cantidad > 0) {
            entradas.push(`<span class="contenedor-chip" title="${escaparAtributo(c.nombre)}"><strong>${escaparHtml(c.codigo)}</strong>: <span class="cantidad">${cantidad}</span></span>`);
        }
    });

    const sinCont = Number(desglose[SIN_CONTENEDOR] || 0);
    if (sinCont > 0) {
        entradas.push(`<span class="contenedor-chip sin-contenedor-chip" title="Stock sin asignar a un contenedor"><strong>Sin cont.</strong>: <span class="cantidad">${sinCont}</span></span>`);
    }

    if (entradas.length === 0) return '<span class="texto-suave">—</span>';
    return `<div class="desglose-contenedores">${entradas.join('')}</div>`;
}

function renderTabla() {
    const contenedor = document.getElementById('tabla-productos-container');
    let productos = productosCache;

    if (filtroBusqueda) {
        productos = productos.filter(p =>
            (p.codigo || '').toLowerCase().includes(filtroBusqueda) ||
            (p.nombre || '').toLowerCase().includes(filtroBusqueda)
        );
    }
    if (filtroCategoria) {
        productos = productos.filter(p => p.categoria === filtroCategoria);
    }
    if (filtroContenedor) {
        productos = productos.filter(p =>
            Number(p.stocks_por_contenedor?.[filtroContenedor] || 0) > 0
        );
    }

    if (productos.length === 0) {
        contenedor.innerHTML = `
            <div class="tarjeta-vacia">
                <p>${productosCache.length === 0 ? 'Sin productos registrados' : 'Sin resultados'}</p>
                <span>${productosCache.length === 0
                    ? 'Pulsa "+ Nuevo producto" o "+ Varios productos" para añadir.'
                    : 'Prueba con otro filtro.'}</span>
            </div>
        `;
        return;
    }

    const filas = productos.map(p => {
        const stockBajo = Number(p.stock_actual) <= Number(p.stock_minimo);
        const claseStock = stockBajo ? 'texto-peligro negrita' : '';
        const enTransito = Number(p.stock_en_transito) > 0
            ? `<span class="badge badge-info" title="En tránsito desde Panamá">+${p.stock_en_transito}</span>`
            : '';
        const desgloseHtml = renderDesgloseContenedores(p);
        const tieneSinCont = Number(p.stocks_por_contenedor?.[SIN_CONTENEDOR] || 0) > 0;
        const puedeAsignar = tieneSinCont && contenedoresCache.some(c => c.estado !== 'cerrado');

        return `
            <tr>
                <td><strong>${escaparHtml(p.codigo || '—')}</strong></td>
                <td>
                    ${escaparHtml(p.nombre)}
                    ${p.descripcion ? `<br><small class="texto-suave">${escaparHtml(p.descripcion)}</small>` : ''}
                </td>
                <td>${escaparHtml(p.categoria || '—')}</td>
                <td>${escaparHtml(p.unidad_medida || 'u')}</td>
                <td class="${claseStock}">${p.stock_actual} ${enTransito}</td>
                <td>${formatearMoneda(p.precio_mayorista, p.moneda || 'USD')}</td>
                <td style="min-width:160px;">${desgloseHtml}</td>
                <td class="acciones-celda">
                    ${puedeAsignar ? `<button class="btn-icono" data-accion="asignar" data-id="${escaparAtributo(p.id)}" title="Asignar stock a un contenedor">📦</button>` : ''}
                    <button class="btn-icono" data-accion="movimiento" data-id="${escaparAtributo(p.id)}" title="Registrar movimiento">📥</button>
                    <button class="btn-icono" data-accion="historial" data-id="${escaparAtributo(p.id)}" title="Ver historial">📊</button>
                    <button class="btn-icono" data-accion="etiqueta" data-id="${escaparAtributo(p.id)}" title="Imprimir etiquetas">🏷</button>
                    <button class="btn-icono" data-accion="editar" data-id="${escaparAtributo(p.id)}" title="Editar">✎</button>
                    <button class="btn-icono btn-icono-peligro" data-accion="eliminar" data-id="${escaparAtributo(p.id)}" title="Eliminar">✕</button>
                </td>
            </tr>
        `;
    }).join('');

    contenedor.innerHTML = `
        <table class="tabla">
            <thead>
                <tr>
                    <th>Código</th><th>Nombre</th><th>Categoría</th><th>Unidad</th>
                    <th>Stock</th><th>Precio mayorista</th><th>Contenedores</th><th></th>
                </tr>
            </thead>
            <tbody>${filas}</tbody>
        </table>
        <div class="tabla-pie">${productos.length} producto(s)</div>
    `;

    contenedor.querySelectorAll('[data-accion]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.id;
            if (btn.dataset.accion === 'editar') abrirModalProducto(id);
            if (btn.dataset.accion === 'eliminar') confirmarEliminar(id);
            if (btn.dataset.accion === 'movimiento') abrirModalNuevoMovimiento(id);
            if (btn.dataset.accion === 'historial') abrirModalHistorial(id);
            if (btn.dataset.accion === 'etiqueta') abrirModalEtiquetas(id);
            if (btn.dataset.accion === 'asignar') abrirModalAsignarContenedor(id);
        });
    });
}

/* ============================================================
   MODAL PRODUCTO (crear / editar)
   ============================================================ */

function abrirModalProducto(id = null) {
    const producto = id ? productosCache.find(p => p.id === id) : null;
    const esEdicion = !!producto;
    const monedaDefecto = obtenerMonedaPorDefecto();

    const v = (campo, porDefecto = '') =>
        escaparAtributo(producto?.[campo] ?? porDefecto);

    const categorias = [...new Set(productosCache.map(p => p.categoria).filter(Boolean))];

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>${esEdicion ? 'Editar producto' : 'Nuevo producto'}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <form id="form-producto" class="modal-body" novalidate>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Código *</label>
                        <input type="text" name="codigo" required value="${v('codigo')}">
                    </div>
                    <div class="form-group">
                        <label>Nombre *</label>
                        <input type="text" name="nombre" required value="${v('nombre')}">
                    </div>
                </div>
                <div class="form-group">
                    <label>Descripción</label>
                    <input type="text" name="descripcion" value="${v('descripcion')}">
                </div>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Categoría</label>
                        <input type="text" name="categoria" list="lista-categorias" value="${v('categoria')}">
                        <datalist id="lista-categorias">
                            ${categorias.map(c => `<option value="${escaparAtributo(c)}">`).join('')}
                        </datalist>
                    </div>
                    <div class="form-group">
                        <label>Unidad de medida</label>
                        <select name="unidad_medida">
                            ${['unidad', 'caja', 'docena', 'paquete', 'kg', 'litro'].map(u =>
                                `<option value="${u}" ${(producto?.unidad_medida || 'unidad') === u ? 'selected' : ''}>${u}</option>`
                            ).join('')}
                        </select>
                    </div>
                </div>
                <div class="form-fila">
                    <div class="form-group">
                        <label>${esEdicion ? 'Stock actual (usa "Registrar movimiento" para cambiarlo)' : 'Stock inicial *'}</label>
                        <input type="number" name="stock_actual" ${esEdicion ? 'disabled' : 'required'} min="0" step="1" value="${producto?.stock_actual ?? 0}">
                    </div>
                    <div class="form-group">
                        <label>Stock mínimo (alerta)</label>
                        <input type="number" name="stock_minimo" min="0" step="1" value="${producto?.stock_minimo ?? 0}">
                    </div>
                    <div class="form-group">
                        <label>Stock en tránsito</label>
                        <input type="number" name="stock_en_transito" min="0" step="1" value="${producto?.stock_en_transito ?? 0}">
                    </div>
                </div>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Precio de compra</label>
                        <input type="number" name="precio_compra" min="0" step="0.01" value="${producto?.precio_compra ?? ''}">
                    </div>
                    <div class="form-group">
                        <label>Precio mayorista *</label>
                        <input type="number" name="precio_mayorista" required min="0" step="0.01" value="${producto?.precio_mayorista ?? ''}">
                    </div>
                    <div class="form-group">
                        <label>Moneda</label>
                        <select name="moneda">
                            <option value="USD" ${producto ? (producto.moneda === 'USD' ? 'selected' : '') : (monedaDefecto === 'USD' ? 'selected' : '')}>USD</option>
                            <option value="CUP" ${producto ? (producto.moneda === 'CUP' ? 'selected' : '') : (monedaDefecto === 'CUP' ? 'selected' : '')}>CUP</option>
                        </select>
                    </div>
                </div>
                ${esEdicion ? '<p class="texto-suave" style="font-size:12.5px;">💡 El stock ya no se edita aquí. Usa el botón 📥 en la tabla para registrar entradas, salidas o ajustes.</p>' : ''}
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${esEdicion ? 'Guardar cambios' : 'Crear producto'}</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn =>
        btn.addEventListener('click', () => modal.remove())
    );
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('form-producto').addEventListener('submit', (e) => {
        e.preventDefault();
        const form = e.target;
        const datos = Object.fromEntries(new FormData(form).entries());

        const inputCodigo = form.querySelector('input[name="codigo"]');
        const inputNombre = form.querySelector('input[name="nombre"]');
        const inputPrecio = form.querySelector('input[name="precio_mayorista"]');
        const inputPrecioC = form.querySelector('input[name="precio_compra"]');
        const inputStockMin = form.querySelector('input[name="stock_minimo"]');
        const inputStockTrans = form.querySelector('input[name="stock_en_transito"]');
        const inputStockIni = form.querySelector('input[name="stock_actual"]');

        const vCodigo = validarCodigo(datos.codigo, 'código');
        const vNombre = validarNombre(datos.nombre, 'nombre');
        const vPrecio = validarPrecio(datos.precio_mayorista, 'precio mayorista');
        const vPrecioC = datos.precio_compra
            ? validarPrecio(datos.precio_compra, 'precio de compra', { permitirCero: true })
            : { valido: true, valor: null, mensaje: '' };
        const vStockMin = validarCantidad(datos.stock_minimo || 0, 'stock mínimo');
        const vStockTrans = validarCantidad(datos.stock_en_transito || 0, 'stock en tránsito');
        const vStockIni = !esEdicion
            ? validarCantidad(datos.stock_actual || 0, 'stock inicial')
            : { valido: true, valor: 0, mensaje: '' };

        const valido = aplicarValidaciones([
            { input: inputCodigo, resultado: vCodigo },
            { input: inputNombre, resultado: vNombre },
            { input: inputPrecio, resultado: vPrecio },
            { input: inputPrecioC, resultado: vPrecioC },
            { input: inputStockMin, resultado: vStockMin },
            { input: inputStockTrans, resultado: vStockTrans },
            { input: inputStockIni, resultado: vStockIni }
        ]);
        if (!valido) return;

        if (vPrecioC.valor && vPrecioC.valor > vPrecio.valor) {
            if (!confirm(`⚠ El precio de compra (${formatearMoneda(vPrecioC.valor, datos.moneda)}) es mayor que el precio de venta (${formatearMoneda(vPrecio.valor, datos.moneda)}).\n\nSe vendería a pérdida. ¿Continuar de todos modos?`)) {
                return;
            }
        }

        const duplicado = productosCache.find(
            p => p.codigo.toLowerCase() === vCodigo.valor.toLowerCase() && p.id !== id
        );
        if (duplicado) {
            alert('Ya existe un producto con ese código.');
            return;
        }

        const productoData = {
            codigo: vCodigo.valor,
            nombre: vNombre.valor,
            descripcion: (datos.descripcion || '').trim(),
            categoria: (datos.categoria || '').trim(),
            unidad_medida: datos.unidad_medida,
            stock_minimo: vStockMin.valor,
            stock_en_transito: vStockTrans.valor,
            precio_compra: vPrecioC.valor,
            precio_mayorista: vPrecio.valor,
            moneda: datos.moneda,
            actualizado_en: new Date().toISOString()
        };

        if (esEdicion) {
            actualizarItem(COLECCIONES.PRODUCTOS, id, productoData);
        } else {
            const nuevoProducto = {
                id: generarId(),
                ...productoData,
                stock_actual: 0,
                stocks_por_contenedor: {},
                activo: true,
                creado_en: new Date().toISOString()
            };
            agregarItem(COLECCIONES.PRODUCTOS, nuevoProducto);

            if (vStockIni.valor > 0) {
                registrarMovimiento({
                    producto_id: nuevoProducto.id,
                    tipo: 'entrada',
                    cantidad: vStockIni.valor,
                    motivo: 'Otro',
                    nota: 'Stock inicial al crear el producto',
                    origen: 'manual',
                    contenedor_id: SIN_CONTENEDOR
                });
            }
        }

        productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
        modal.remove();
        actualizarFiltroCategorias();
        actualizarFiltroContenedores();
        renderAlertas();
        renderTabla();
    });

    modal.querySelector('input[name="codigo"]').focus();
}

/* ============================================================
   MODAL ASIGNAR STOCK A CONTENEDOR
   ============================================================ */

function abrirModalAsignarContenedor(productoId) {
    const producto = productosCache.find(p => p.id === productoId);
    if (!producto) return;

    const contenedoresActivos = contenedoresCache.filter(c => c.estado !== 'cerrado');
    if (contenedoresActivos.length === 0) {
        alert('No hay contenedores activos. Crea uno primero en la sección Contenedores.');
        return;
    }

    const stockSinCont = Number(producto.stocks_por_contenedor?.[SIN_CONTENEDOR] || 0);

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>📦 Asignar stock a contenedor</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <form id="form-asignar" class="modal-body">
                <div class="detalle-info detalle-info-1col">
                    <div><span class="texto-suave">Producto:</span> <strong>${escaparHtml(producto.codigo)} — ${escaparHtml(producto.nombre)}</strong></div>
                    <div><span class="texto-suave">Stock total:</span> <strong>${producto.stock_actual} ${escaparHtml(producto.unidad_medida || 'u')}</strong></div>
                    <div><span class="texto-suave">Stock sin contenedor:</span> <strong class="texto-peligro">${stockSinCont}</strong></div>
                </div>

                <div class="form-group">
                    <label>Contenedor destino *</label>
                    <select name="contenedor_id" required>
                        ${contenedoresActivos.map(c => `<option value="${escaparAtributo(c.id)}">${escaparHtml(c.codigo)} — ${escaparHtml(c.nombre)}</option>`).join('')}
                    </select>
                </div>

                <div class="form-group">
                    <label>Cantidad a mover *</label>
                    <input type="number" name="cantidad" required min="1" max="${stockSinCont}" step="1" value="${stockSinCont}">
                    <small class="texto-suave">Máximo disponible sin contenedor: ${stockSinCont}</small>
                </div>

                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Asignar al contenedor</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('form-asignar').addEventListener('submit', (e) => {
        e.preventDefault();
        const datos = Object.fromEntries(new FormData(e.target).entries());
        const cantidad = Number(datos.cantidad);

        if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > stockSinCont) {
            alert(`Cantidad inválida. Debe ser un entero entre 1 y ${stockSinCont}.`);
            return;
        }

        try {
            asignarStockAContenedor(producto.id, datos.contenedor_id, cantidad);
            productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
            modal.remove();
            actualizarFiltroContenedores();
            renderTabla();
        } catch (err) {
            alert('Error: ' + err.message);
        }
    });
}

/* ============================================================
   MODAL CREAR VARIOS PRODUCTOS (LOTE)
   ============================================================ */

function abrirModalProductosLote() {
    const categorias = [...new Set(productosCache.map(p => p.categoria).filter(Boolean))];
    const monedaDefecto = obtenerMonedaPorDefecto();
    let contadorFilas = 0;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-xl">
            <div class="modal-header">
                <h3>+ Crear varios productos</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p class="texto-suave" style="font-size:13px;">
                    Agrega todos los productos que necesites. Se crearán de una sola vez.
                </p>

                <datalist id="lote-categorias">
                    ${categorias.map(c => `<option value="${escaparAtributo(c)}">`).join('')}
                </datalist>

                <div id="lote-lista"></div>

                <button type="button" class="btn btn-secondary-modal" id="lote-agregar-fila" style="margin-top: 12px;">
                    + Agregar otro producto
                </button>

                <div id="lote-resumen" style="margin-top: 16px;"></div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="lote-guardar">Crear todos los productos</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const lista = document.getElementById('lote-lista');
    const resumen = document.getElementById('lote-resumen');

    const crearFilaDOM = () => {
        contadorFilas++;
        const fila = document.createElement('div');
        fila.className = 'lote-fila';
        fila.dataset.filaId = 'fila-' + contadorFilas;
        fila.innerHTML = `
            <div class="lote-fila-header">
                <span class="lote-fila-numero">#${lista.children.length + 1}</span>
                <button type="button" class="btn-icono btn-icono-peligro" data-eliminar title="Eliminar fila">✕</button>
            </div>
            <div class="form-fila">
                <div class="form-group">
                    <label>Código *</label>
                    <input type="text" data-field="codigo" placeholder="Ej: MOT-001">
                </div>
                <div class="form-group">
                    <label>Nombre *</label>
                    <input type="text" data-field="nombre" placeholder="Ej: Motor 48V 500W">
                </div>
            </div>
            <div class="form-fila">
                <div class="form-group">
                    <label>Categoría</label>
                    <input type="text" data-field="categoria" list="lote-categorias">
                </div>
                <div class="form-group">
                    <label>Unidad</label>
                    <select data-field="unidad_medida">
                        <option value="unidad">unidad</option>
                        <option value="caja">caja</option>
                        <option value="docena">docena</option>
                        <option value="paquete">paquete</option>
                        <option value="kg">kg</option>
                        <option value="litro">litro</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Moneda</label>
                    <select data-field="moneda">
                        <option value="USD" ${monedaDefecto === 'USD' ? 'selected' : ''}>USD</option>
                        <option value="CUP" ${monedaDefecto === 'CUP' ? 'selected' : ''}>CUP</option>
                    </select>
                </div>
            </div>
            <div class="form-fila">
                <div class="form-group">
                    <label>Stock inicial</label>
                    <input type="number" data-field="stock_actual" min="0" step="1" value="0">
                </div>
                <div class="form-group">
                    <label>Stock mínimo</label>
                    <input type="number" data-field="stock_minimo" min="0" step="1" value="0">
                </div>
                <div class="form-group">
                    <label>Stock en tránsito</label>
                    <input type="number" data-field="stock_en_transito" min="0" step="1" value="0">
                </div>
            </div>
            <div class="form-fila">
                <div class="form-group">
                    <label>Precio compra</label>
                    <input type="number" data-field="precio_compra" min="0" step="0.01">
                </div>
                <div class="form-group">
                    <label>Precio mayorista *</label>
                    <input type="number" data-field="precio_mayorista" min="0" step="0.01">
                </div>
            </div>
        `;
        return fila;
    };

    const renumerarFilas = () => {
        Array.from(lista.children).forEach((fila, i) => {
            const num = fila.querySelector('.lote-fila-numero');
            if (num) num.textContent = '#' + (i + 1);
        });
    };

    const leerFila = (fila) => {
        const data = {};
        fila.querySelectorAll('[data-field]').forEach(input => {
            data[input.dataset.field] = input.value;
        });
        return data;
    };

    const filaEstaVacia = (data) => {
        return !data.codigo.trim()
            && !data.nombre.trim()
            && !data.precio_mayorista
            && !data.categoria.trim()
            && (!data.stock_actual || Number(data.stock_actual) === 0)
            && (!data.stock_minimo || Number(data.stock_minimo) === 0);
    };

    const actualizarResumen = () => {
        let llenas = 0, vacias = 0;
        Array.from(lista.children).forEach(fila => {
            const data = leerFila(fila);
            if (filaEstaVacia(data)) vacias++;
            else llenas++;
        });
        if (llenas === 0) { resumen.innerHTML = ''; return; }
        resumen.innerHTML = `
            <div class="alerta alerta-info">
                <strong>${llenas} producto(s) listo(s) para crear</strong>
                ${vacias > 0 ? `<span>Las ${vacias} fila(s) en blanco se ignorarán.</span>` : ''}
            </div>
        `;
    };

    const agregarFila = () => {
        const fila = crearFilaDOM();
        lista.appendChild(fila);

        fila.querySelector('[data-eliminar]').addEventListener('click', () => {
            if (lista.children.length === 1) {
                alert('Debe haber al menos una fila.');
                return;
            }
            fila.remove();
            renumerarFilas();
            actualizarResumen();
        });

        fila.querySelectorAll('input, select').forEach(input => {
            input.addEventListener('input', () => {
                input.classList.remove('input-error');
                const errDiv = fila.querySelector('.lote-fila-error');
                if (errDiv) errDiv.remove();
                actualizarResumen();
            });
        });

        renumerarFilas();
        actualizarResumen();
    };

    agregarFila();
    document.getElementById('lote-agregar-fila').addEventListener('click', () => {
        agregarFila();
        setTimeout(() => {
            const body = modal.querySelector('.modal-body');
            body.scrollTop = body.scrollHeight;
            const ultimaFila = lista.lastElementChild;
            if (ultimaFila) ultimaFila.querySelector('[data-field="codigo"]').focus();
        }, 50);
    });

    document.getElementById('lote-guardar').addEventListener('click', () => {
        lista.querySelectorAll('.input-error').forEach(el => el.classList.remove('input-error'));
        lista.querySelectorAll('.lote-fila-error').forEach(el => el.remove());

        const codigosExistentes = new Set(productosCache.map(p => (p.codigo || '').toLowerCase()));
        const codigosEnLote = new Map();
        const filasConError = [];
        const productosAGuardar = [];

        Array.from(lista.children).forEach((fila, idx) => {
            const data = leerFila(fila);
            if (filaEstaVacia(data)) return;

            const errores = [];
            const vCod = validarCodigo(data.codigo, 'código');
            const codigoLower = vCod.valor ? vCod.valor.toLowerCase() : '';

            if (!vCod.valido) {
                errores.push({ field: 'codigo', msg: vCod.mensaje });
            } else if (codigosExistentes.has(codigoLower)) {
                errores.push({ field: 'codigo', msg: 'Este código ya existe en el inventario' });
            } else if (codigosEnLote.has(codigoLower)) {
                errores.push({ field: 'codigo', msg: 'Duplicado con fila #' + codigosEnLote.get(codigoLower) });
            }

            const vNom = validarNombre(data.nombre, 'nombre');
            if (!vNom.valido) {
                errores.push({ field: 'nombre', msg: vNom.mensaje });
            }

            const vPre = validarPrecio(data.precio_mayorista, 'precio mayorista');
            if (!vPre.valido) {
                errores.push({ field: 'precio_mayorista', msg: vPre.mensaje });
            }

            if (errores.length > 0) {
                filasConError.push({ fila, errores });
                return;
            }

            codigosEnLote.set(codigoLower, idx + 1);
            productosAGuardar.push({ data, vCod, vNom, vPre });
        });

        if (filasConError.length > 0) {
            filasConError.forEach(({ fila, errores }) => {
                errores.forEach(err => {
                    const input = fila.querySelector(`[data-field="${err.field}"]`);
                    if (input) input.classList.add('input-error');
                });
                const errorDiv = document.createElement('div');
                errorDiv.className = 'lote-fila-error';
                errorDiv.innerHTML = errores.map(e => '⚠ ' + e.msg).join('<br>');
                fila.appendChild(errorDiv);
            });
            resumen.innerHTML = `<div class="alerta alerta-advertencia"><strong>Corrige los errores en las filas marcadas</strong><span>Los campos con borde rojo necesitan atención.</span></div>`;
            return;
        }

        if (productosAGuardar.length === 0) {
            alert('No hay productos para crear.');
            return;
        }

        let creados = 0;
        productosAGuardar.forEach(({ data, vCod, vNom, vPre }) => {
            const stockInicial = Math.max(0, parseInt(data.stock_actual) || 0);
            const nuevoProducto = {
                id: generarId(),
                codigo: vCod.valor,
                nombre: vNom.valor,
                descripcion: '',
                categoria: data.categoria.trim(),
                unidad_medida: data.unidad_medida,
                stock_actual: 0,
                stocks_por_contenedor: {},
                stock_minimo: Math.max(0, parseInt(data.stock_minimo) || 0),
                stock_en_transito: Math.max(0, parseInt(data.stock_en_transito) || 0),
                precio_compra: data.precio_compra ? Number(data.precio_compra) : null,
                precio_mayorista: vPre.valor,
                moneda: data.moneda,
                activo: true,
                creado_en: new Date().toISOString(),
                actualizado_en: new Date().toISOString()
            };
            agregarItem(COLECCIONES.PRODUCTOS, nuevoProducto);

            if (stockInicial > 0) {
                try {
                    registrarMovimiento({
                        producto_id: nuevoProducto.id,
                        tipo: 'entrada',
                        cantidad: stockInicial,
                        motivo: 'Otro',
                        nota: 'Stock inicial al crear el producto',
                        origen: 'manual',
                        contenedor_id: SIN_CONTENEDOR
                    });
                } catch (err) { console.error(err); }
            }
            creados++;
        });

        productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
        modal.remove();
        actualizarFiltroCategorias();
        actualizarFiltroContenedores();
        renderAlertas();
        renderTabla();
        alert(`✅ ${creados} producto(s) creado(s) correctamente.`);
    });
}

/* ============================================================
   MODAL REGISTRAR COMPRA (ENTRADA A PRODUCTOS EXISTENTES)
   ============================================================ */

function abrirModalCompraLote() {
    if (productosCache.length === 0) {
        alert('Primero debes tener productos en el inventario.');
        return;
    }

    const contenedoresActivos = contenedoresCache.filter(c => c.estado !== 'cerrado');

    const state = {
        items: [],
        motivo: MOTIVOS.entrada[0] || 'Compra a proveedor',
        nota: '',
        contenedor_id: SIN_CONTENEDOR
    };

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>📦 Registrar compra / entrada</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p class="texto-suave" style="font-size:13px;">
                    Suma stock a varios productos a la vez.
                </p>

                <div class="form-fila">
                    <div class="form-group">
                        <label>Contenedor destino *</label>
                        <select id="compra-contenedor">
                            ${contenedoresActivos.length > 0
                                ? contenedoresActivos.map(c => `<option value="${escaparAtributo(c.id)}">${escaparHtml(c.codigo)} — ${escaparHtml(c.nombre)}</option>`).join('')
                                : '<option value="">— Sin contenedores activos —</option>'}
                            <option value="${SIN_CONTENEDOR}">Sin contenedor (stock suelto)</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Motivo</label>
                        <select id="compra-motivo">
                            ${MOTIVOS.entrada.map(m => `<option value="${escaparAtributo(m)}">${escaparHtml(m)}</option>`).join('')}
                        </select>
                    </div>
                </div>

                <div class="form-group">
                    <label>Nota (opcional)</label>
                    <input type="text" id="compra-nota" placeholder="Ej: Factura #12345...">
                </div>

                <div class="buscador-productos">
                    <label>Buscar producto para agregar</label>
                    <input type="text" id="compra-buscar" placeholder="Buscar por código o nombre..." autocomplete="off">
                    <div id="compra-resultados" class="resultados-productos"></div>
                </div>

                <div>
                    <h4 class="seccion-titulo">Productos a recibir</h4>
                    <div id="compra-items-container"></div>
                </div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="compra-guardar">Registrar entrada</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const contenedorSelect = document.getElementById('compra-contenedor');
    const motivoSelect = document.getElementById('compra-motivo');
    const notaInput = document.getElementById('compra-nota');
    const buscador = document.getElementById('compra-buscar');
    const resultados = document.getElementById('compra-resultados');
    const itemsCont = document.getElementById('compra-items-container');

    state.contenedor_id = contenedorSelect.value || SIN_CONTENEDOR;

    contenedorSelect.addEventListener('change', (e) => { state.contenedor_id = e.target.value || SIN_CONTENEDOR; });
    motivoSelect.addEventListener('change', (e) => { state.motivo = e.target.value; });
    notaInput.addEventListener('input', (e) => { state.nota = e.target.value; });

    buscador.addEventListener('input', () => {
        const q = buscador.value.toLowerCase().trim();
        if (q.length < 2) {
            resultados.innerHTML = '';
            resultados.classList.remove('visible');
            return;
        }
        const matches = productosCache.filter(p =>
            (p.codigo || '').toLowerCase().includes(q) ||
            (p.nombre || '').toLowerCase().includes(q)
        ).slice(0, 8);

        if (matches.length === 0) {
            resultados.innerHTML = '<div class="resultado-vacio">Sin resultados</div>';
        } else {
            resultados.innerHTML = matches.map(p => {
                const yaEnLista = state.items.some(i => i.producto_id === p.id);
                return `
                    <div class="resultado-item" data-id="${escaparAtributo(p.id)}">
                        <div><strong>${escaparHtml(p.codigo)}</strong> — ${escaparHtml(p.nombre)}</div>
                        <div class="resultado-meta">
                            Stock actual: ${p.stock_actual} ${escaparHtml(p.unidad_medida || 'u')}
                            ${yaEnLista ? ' · <span class="texto-exito">✓ Ya en la lista</span>' : ''}
                        </div>
                    </div>
                `;
            }).join('');
        }
        resultados.classList.add('visible');

        resultados.querySelectorAll('.resultado-item').forEach(el => {
            el.addEventListener('click', () => {
                agregarItemCompra(el.dataset.id);
                buscador.value = '';
                resultados.innerHTML = '';
                resultados.classList.remove('visible');
                buscador.focus();
            });
        });
    });

    const agregarItemCompra = (productoId) => {
        const existente = state.items.find(i => i.producto_id === productoId);
        if (existente) existente.cantidad += 1;
        else state.items.push({ producto_id: productoId, cantidad: 1 });
        renderItems();
    };

    const renderItems = () => {
        if (state.items.length === 0) {
            itemsCont.innerHTML = `
                <div class="tarjeta-vacia" style="padding: 24px;">
                    <span class="texto-suave">Busca productos arriba para agregarlos a la entrada.</span>
                </div>
            `;
            return;
        }

        const filas = state.items.map((item, idx) => {
            const p = productosCache.find(x => x.id === item.producto_id);
            if (!p) return '';
            const nuevoStock = Number(p.stock_actual) + item.cantidad;
            return `
                <tr>
                    <td><strong>${escaparHtml(p.codigo)}</strong><br><small class="texto-suave">${escaparHtml(p.nombre)}</small></td>
                    <td>${p.stock_actual}</td>
                    <td><input type="number" class="qty-input" data-idx="${idx}" min="1" step="1" value="${item.cantidad}"></td>
                    <td><strong class="texto-exito">${nuevoStock}</strong></td>
                    <td><button class="btn-icono btn-icono-peligro" data-remove="${idx}" type="button" title="Quitar">✕</button></td>
                </tr>
            `;
        }).join('');

        itemsCont.innerHTML = `
            <table class="tabla">
                <thead><tr><th>Producto</th><th>Stock actual</th><th>Cantidad</th><th>Nuevo stock</th><th></th></tr></thead>
                <tbody>${filas}</tbody>
            </table>
        `;

        itemsCont.querySelectorAll('.qty-input').forEach(input => {
            input.addEventListener('change', (e) => {
                const idx = Number(e.target.dataset.idx);
                let v = Number(e.target.value);
                if (isNaN(v) || v < 1) v = 1;
                state.items[idx].cantidad = Math.floor(v);
                renderItems();
            });
        });

        itemsCont.querySelectorAll('[data-remove]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.items.splice(Number(btn.dataset.remove), 1);
                renderItems();
            });
        });
    };

    renderItems();

    document.getElementById('compra-guardar').addEventListener('click', () => {
        if (state.items.length === 0) {
            alert('Agrega al menos un producto a la entrada.');
            return;
        }

        let registrados = 0;
        let totalUnidades = 0;
        state.items.forEach(item => {
            const p = productosCache.find(x => x.id === item.producto_id);
            if (!p || item.cantidad <= 0) return;
            try {
                registrarMovimiento({
                    producto_id: p.id,
                    tipo: 'entrada',
                    cantidad: item.cantidad,
                    motivo: state.motivo,
                    nota: state.nota || 'Entrada por compra múltiple',
                    origen: 'manual',
                    contenedor_id: state.contenedor_id
                });
                registrados++;
                totalUnidades += item.cantidad;
            } catch (err) {
                console.error('Error registrando entrada:', err);
            }
        });

        productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
        modal.remove();
        actualizarFiltroContenedores();
        renderAlertas();
        renderTabla();
        alert(`✅ Entrada registrada: ${registrados} producto(s), ${totalUnidades} unidad(es).`);
    });
}

/* ============================================================
   MODAL NUEVO MOVIMIENTO (individual)
   ============================================================ */

function abrirModalNuevoMovimiento(productoId) {
    const producto = productosCache.find(p => p.id === productoId);
    if (!producto) return;

    const contenedoresActivos = contenedoresCache.filter(c => c.estado !== 'cerrado');
    const desglose = producto.stocks_por_contenedor || {};

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>Registrar movimiento de stock</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <form id="form-movimiento" class="modal-body">
                <div class="detalle-info detalle-info-1col">
                    <div><span class="texto-suave">Producto:</span> <strong>${escaparHtml(producto.codigo)} — ${escaparHtml(producto.nombre)}</strong></div>
                    <div><span class="texto-suave">Stock total:</span> <strong>${producto.stock_actual} ${escaparHtml(producto.unidad_medida || 'u')}</strong></div>
                </div>

                <div class="form-group">
                    <label>Tipo de movimiento *</label>
                    <div class="tipo-movimiento-selector">
                        <label class="tipo-opcion">
                            <input type="radio" name="tipo" value="entrada" checked>
                            <span class="tipo-card">
                                <span class="tipo-titulo">📥 Entrada</span>
                                <span class="tipo-desc">Suma stock</span>
                            </span>
                        </label>
                        <label class="tipo-opcion">
                            <input type="radio" name="tipo" value="salida">
                            <span class="tipo-card">
                                <span class="tipo-titulo">📤 Salida</span>
                                <span class="tipo-desc">Resta stock</span>
                            </span>
                        </label>
                        <label class="tipo-opcion">
                            <input type="radio" name="tipo" value="ajuste">
                            <span class="tipo-card">
                                <span class="tipo-titulo">⚖ Ajuste</span>
                                <span class="tipo-desc">Fija el total</span>
                            </span>
                        </label>
                    </div>
                </div>

                <div class="form-group">
                    <label id="cont-label">Contenedor (entrada) *</label>
                    <select name="contenedor" id="mov-contenedor"></select>
                </div>

                <div class="form-fila">
                    <div class="form-group">
                        <label id="cantidad-label">Cantidad a sumar *</label>
                        <input type="number" name="cantidad" id="mov-cantidad" required min="1" step="1" value="1">
                    </div>
                    <div class="form-group">
                        <label>Motivo *</label>
                        <select name="motivo" id="mov-motivo" required></select>
                    </div>
                </div>

                <div class="form-group">
                    <label>Nota (opcional)</label>
                    <input type="text" name="nota" placeholder="Detalles adicionales...">
                </div>

                <div id="mov-preview" class="mov-preview"></div>

                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Registrar movimiento</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const tipoRadios = modal.querySelectorAll('input[name="tipo"]');
    const cantidadInput = modal.querySelector('#mov-cantidad');
    const motivoSelect = modal.querySelector('#mov-motivo');
    const cantidadLabel = modal.querySelector('#cantidad-label');
    const contLabel = modal.querySelector('#cont-label');
    const contSelect = modal.querySelector('#mov-contenedor');
    const preview = modal.querySelector('#mov-preview');

    const reconstruirContenedores = (tipo) => {
        contLabel.textContent = tipo === 'entrada' ? 'Contenedor destino *'
            : tipo === 'salida' ? 'Contenedor origen *'
            : 'Contenedor a ajustar';

        let opciones = '';
        if (tipo === 'entrada') {
            opciones = contenedoresActivos.map(c =>
                `<option value="${escaparAtributo(c.id)}">${escaparHtml(c.codigo)} — ${escaparHtml(c.nombre)}</option>`
            ).join('');
            opciones += `<option value="${SIN_CONTENEDOR}" ${contenedoresActivos.length === 0 ? 'selected' : ''}>Sin contenedor (stock suelto)</option>`;
        } else {
            const conStock = contenedoresActivos.filter(c => Number(desglose[c.id] || 0) > 0);
            opciones = conStock.map(c =>
                `<option value="${escaparAtributo(c.id)}">${escaparHtml(c.codigo)} — ${escaparHtml(c.nombre)} (${desglose[c.id]})</option>`
            ).join('');
            if (Number(desglose[SIN_CONTENEDOR] || 0) > 0) {
                opciones += `<option value="${SIN_CONTENEDOR}">Sin contenedor (${desglose[SIN_CONTENEDOR]})</option>`;
            }
            if (opciones === '') {
                opciones = `<option value="">— Sin stock disponible —</option>`;
            }
        }
        contSelect.innerHTML = opciones;
    };

    const actualizarFormulario = () => {
        const tipo = [...tipoRadios].find(r => r.checked).value;
        motivoSelect.innerHTML = MOTIVOS[tipo].map(m =>
            `<option value="${escaparAtributo(m)}">${escaparHtml(m)}</option>`
        ).join('');

        reconstruirContenedores(tipo);

        if (tipo === 'ajuste') {
            cantidadLabel.textContent = 'Nuevo stock total *';
            cantidadInput.min = '0';
            cantidadInput.value = producto.stock_actual;
        } else {
            cantidadLabel.textContent = tipo === 'entrada' ? 'Cantidad a sumar *' : 'Cantidad a restar *';
            cantidadInput.min = '1';
            if (cantidadInput.value === String(producto.stock_actual)) cantidadInput.value = 1;
        }
        actualizarPreview();
    };

    const actualizarPreview = () => {
        const tipo = [...tipoRadios].find(r => r.checked).value;
        const cantidad = Number(cantidadInput.value) || 0;
        const anterior = Number(producto.stock_actual) || 0;
        let nuevo;
        if (tipo === 'entrada') nuevo = anterior + cantidad;
        else if (tipo === 'salida') nuevo = Math.max(0, anterior - cantidad);
        else nuevo = Math.max(0, cantidad);
        const dif = nuevo - anterior;

        preview.innerHTML = `
            <div class="preview-linea"><span class="texto-suave">Stock actual:</span><strong>${anterior}</strong></div>
            <div class="preview-linea"><span class="texto-suave">Después:</span><strong class="${dif > 0 ? 'texto-exito' : dif < 0 ? 'texto-peligro' : ''}">${nuevo}</strong></div>
            <div class="preview-linea"><span class="texto-suave">Diferencia:</span><strong class="${dif > 0 ? 'texto-exito' : dif < 0 ? 'texto-peligro' : ''}">${dif > 0 ? '+' : ''}${dif}</strong></div>
        `;
    };

    tipoRadios.forEach(r => r.addEventListener('change', actualizarFormulario));
    cantidadInput.addEventListener('input', actualizarPreview);
    actualizarFormulario();

    document.getElementById('form-movimiento').addEventListener('submit', (e) => {
        e.preventDefault();
        const tipo = [...tipoRadios].find(r => r.checked).value;
        const cantidad = Number(cantidadInput.value);
        const motivo = motivoSelect.value;
        const nota = modal.querySelector('input[name="nota"]').value.trim();
        const contenedor_id = contSelect.value || SIN_CONTENEDOR;

        if (!Number.isInteger(cantidad) || cantidad < 0) {
            alert('Introduce una cantidad válida (número entero positivo).');
            return;
        }
        if (tipo === 'salida' || tipo === 'ajuste') {
            if (!contenedor_id) {
                alert('Selecciona un contenedor con stock.');
                return;
            }
        }
        if (tipo === 'salida') {
            const disponible = Number(desglose[contenedor_id] || 0);
            if (cantidad > disponible) {
                alert(`No puedes restar ${cantidad}: solo hay ${disponible} en ese contenedor.`);
                return;
            }
        }
        if (tipo === 'ajuste') {
            if (cantidad < 0) {
                alert('El stock no puede ser negativo.');
                return;
            }
            if (cantidad === Number(producto.stock_actual)) {
                alert('El nuevo stock es igual al actual.');
                return;
            }
        }

        try {
            registrarMovimiento({
                producto_id: producto.id,
                tipo,
                cantidad,
                motivo,
                nota,
                origen: 'manual',
                contenedor_id
            });
            productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
            modal.remove();
            actualizarFiltroContenedores();
            renderAlertas();
            renderTabla();
        } catch (err) {
            alert('Error: ' + err.message);
        }
    });

    modal.querySelector('#mov-cantidad').focus();
}

/* ============================================================
   MODAL HISTORIAL DE MOVIMIENTOS
   ============================================================ */

function abrirModalHistorial(productoId = null) {
    const producto = productoId ? productosCache.find(p => p.id === productoId) : null;
    const movimientos = obtenerMovimientos(productoId);
    const titulo = producto
        ? `Historial: ${producto.codigo}`
        : 'Historial completo de movimientos';

    const filas = movimientos.length === 0
        ? `<tr><td colspan="7" class="texto-suave" style="text-align:center; padding:32px;">Sin movimientos registrados</td></tr>`
        : movimientos.map(m => {
            const difClass = m.diferencia > 0 ? 'texto-exito' : m.diferencia < 0 ? 'texto-peligro' : 'texto-suave';
            const difTxt = m.diferencia > 0 ? `+${m.diferencia}` : `${m.diferencia}`;
            const tipoBadge = {
                entrada: 'badge-exito',
                salida: 'badge-peligro',
                ajuste: 'badge-info'
            }[m.tipo] || 'badge-info';
            const origenBadge = m.origen !== 'manual'
                ? `<span class="badge badge-advertencia">${etiquetaOrigen(m.origen)}</span>`
                : '';
            const contTxt = m.contenedor_codigo && m.contenedor_codigo !== SIN_CONTENEDOR
                ? `<span class="contenedor-chip"><strong>${escaparHtml(m.contenedor_codigo)}</strong></span>`
                : '<span class="texto-suave" style="font-size:11px;">—</span>';
            return `
                <tr>
                    <td>${formatearFechaHora(m.fecha)}</td>
                    ${producto ? '' : `<td><strong>${escaparHtml(m.producto_codigo || '')}</strong><br><small class="texto-suave">${escaparHtml(m.producto_nombre || '')}</small></td>`}
                    <td><span class="badge ${tipoBadge}">${etiquetaTipo(m.tipo)}</span> ${origenBadge}</td>
                    <td>${contTxt}</td>
                    <td>${escaparHtml(m.motivo || '—')}${m.nota ? `<br><small class="texto-suave">${escaparHtml(m.nota)}</small>` : ''}</td>
                    <td>${m.cantidad_anterior}</td>
                    <td><strong class="${difClass}">${difTxt}</strong> → ${m.cantidad_nueva}</td>
                </tr>
            `;
        }).join('');

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>${escaparHtml(titulo)}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="tabla-historial-wrapper">
                    <table class="tabla">
                        <thead><tr>
                            <th>Fecha</th>
                            ${producto ? '' : '<th>Producto</th>'}
                            <th>Tipo</th>
                            <th>Contenedor</th>
                            <th>Motivo / Nota</th>
                            <th>Antes</th>
                            <th>Cambio</th>
                        </tr></thead>
                        <tbody>${filas}</tbody>
                    </table>
                </div>
                <p class="texto-suave" style="font-size:12px; text-align:right;">${movimientos.length} movimiento(s)</p>
            </div>
            <div class="modal-footer">
                ${producto ? '<button type="button" class="btn btn-primary" id="btn-nuevo-mov-desde-historial">+ Nuevo movimiento</button>' : ''}
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cerrar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const btnNuevo = document.getElementById('btn-nuevo-mov-desde-historial');
    if (btnNuevo && producto) {
        btnNuevo.addEventListener('click', () => {
            modal.remove();
            abrirModalNuevoMovimiento(producto.id);
        });
    }
}

/* ============================================================
   ELIMINAR PRODUCTO
   ============================================================ */

function confirmarEliminar(id) {
    const producto = productosCache.find(p => p.id === id);
    if (!producto) return;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>Eliminar producto</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p>¿Seguro que quieres eliminar <strong>${escaparHtml(producto.nombre)}</strong>?</p>
                <p class="texto-suave mt-2">Los movimientos de stock quedan guardados en el historial.</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-danger" id="btn-confirmar-eliminar">Eliminar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-confirmar-eliminar').addEventListener('click', () => {
        eliminarItem(COLECCIONES.PRODUCTOS, id);
        productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
        modal.remove();
        actualizarFiltroCategorias();
        actualizarFiltroContenedores();
        renderAlertas();
        renderTabla();
    });
}