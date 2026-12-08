import {
    obtenerLista,
    agregarItem,
    actualizarItem,
    eliminarItem,
    COLECCIONES
} from '../storage.js';
import {
    formatearFecha,
    formatearMoneda,
    generarId,
    escaparHtml,
    escaparAtributo
} from '../utils.js';

let ofertasCache = [];
let productosCache = [];
let filtroEstado = 'todas';

/* ==========================================================
   FUNCIONES EXPORTADAS PARA VENTAS
   ========================================================== */

/**
 * Devuelve la mejor oferta aplicable a un producto para una cantidad dada.
 * Si hay varias, elige la que deja el precio final más bajo.
 * @returns {{precio_final: number, precio_original: number, oferta: object|null}}
 */
export function calcularMejorPrecio(producto, cantidad) {
    const precioBase = Number(producto.precio_mayorista) || 0;

    // Siempre leemos de storage para no depender del cache interno del módulo
    const ofertas = obtenerLista(COLECCIONES.OFERTAS);

    const aplicables = ofertas.filter(o =>
        o.activa !== false &&
        o.producto_id === producto.id &&
        esOfertaVigente(o) &&
        aplicaCantidad(o, cantidad)
    );

    if (aplicables.length === 0) {
        return { precio_final: precioBase, precio_original: precioBase, oferta: null };
    }

    const conDescuento = aplicables.map(o => {
        let precioConOferta;
        if (o.tipo_descuento === 'porcentaje') {
            precioConOferta = precioBase * (1 - Number(o.valor) / 100);
        } else {
            precioConOferta = precioBase - Number(o.valor);
        }
        return { precio_final: Math.max(0, precioConOferta), oferta: o };
    });

    conDescuento.sort((a, b) => a.precio_final - b.precio_final);
    const mejor = conDescuento[0];

    return {
        precio_final: Number(mejor.precio_final.toFixed(2)),
        precio_original: precioBase,
        oferta: mejor.oferta
    };
}

/* ==========================================================
   RENDER PRINCIPAL DEL MÓDULO
   ========================================================== */

export function render(container) {
    ofertasCache = obtenerLista(COLECCIONES.OFERTAS);
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
    filtroEstado = 'todas';

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Ofertas</h2>
                    <p class="modulo-descripcion">Descuentos por producto y por volumen. Se aplican automáticamente al vender.</p>
                </div>
                <button id="btn-nueva-oferta" class="btn btn-primary">+ Nueva oferta</button>
            </div>
        </div>
        <div class="tarjeta">
            <div class="toolbar">
                <select id="filtro-estado-oferta" class="filtro-select">
                    <option value="todas">Todas las ofertas</option>
                    <option value="activas">Solo activas</option>
                    <option value="programadas">Programadas</option>
                    <option value="vencidas">Vencidas</option>
                    <option value="inactivas">Inactivas</option>
                </select>
            </div>
            <div id="lista-ofertas-container"></div>
        </div>
    `;

    document.getElementById('btn-nueva-oferta').addEventListener('click', () => abrirModalOferta());
    document.getElementById('filtro-estado-oferta').addEventListener('change', (e) => {
        filtroEstado = e.target.value;
        renderLista();
    });

    renderLista();
}

/* ==========================================================
   HELPERS DE ESTADO / VIGENCIA
   ========================================================== */

function esOfertaVigente(oferta) {
    const hoy = new Date().toISOString().slice(0, 10);
    if (oferta.fecha_inicio && hoy < oferta.fecha_inicio) return false;
    if (oferta.fecha_fin && hoy > oferta.fecha_fin) return false;
    return true;
}

function aplicaCantidad(oferta, cantidad) {
    const minimo = Number(oferta.cantidad_minima) || 0;
    return cantidad >= Math.max(1, minimo);
}

function estadoOferta(oferta) {
    if (oferta.activa === false) return 'inactiva';
    const hoy = new Date().toISOString().slice(0, 10);
    if (oferta.fecha_fin && hoy > oferta.fecha_fin) return 'vencida';
    if (oferta.fecha_inicio && hoy < oferta.fecha_inicio) return 'programada';
    return 'activa';
}

function etiquetaEstado(estado) {
    const etiquetas = {
        activa: 'Activa',
        programada: 'Programada',
        vencida: 'Vencida',
        inactiva: 'Inactiva'
    };
    return `<span class="oferta-estado-badge oferta-estado-${estado}">${etiquetas[estado]}</span>`;
}

function formatearDescuento(oferta, moneda = 'CUP') {
    if (oferta.tipo_descuento === 'porcentaje') {
        return `-${oferta.valor}%`;
    }
    return `-${formatearMoneda(oferta.valor, moneda)}`;
}

/* ==========================================================
   LISTA
   ========================================================== */

function filtrarOfertas() {
    if (filtroEstado === 'todas') return ofertasCache;
    const mapa = {
        activas: 'activa',
        programadas: 'programada',
        vencidas: 'vencida',
        inactivas: 'inactiva'
    };
    const estadoBuscado = mapa[filtroEstado];
    return ofertasCache.filter(o => estadoOferta(o) === estadoBuscado);
}

function renderLista() {
    const contenedor = document.getElementById('lista-ofertas-container');
    const filtradas = filtrarOfertas();
    const ordenadas = [...filtradas].sort((a, b) => {
        // Activas primero, luego por fecha de inicio descendente
        const estados = { activa: 0, programada: 1, vencida: 2, inactiva: 3 };
        const ea = estados[estadoOferta(a)] ?? 9;
        const eb = estados[estadoOferta(b)] ?? 9;
        if (ea !== eb) return ea - eb;
        return (b.fecha_inicio || '').localeCompare(a.fecha_inicio || '');
    });

    if (ordenadas.length === 0) {
        contenedor.innerHTML = `
            <div class="tarjeta-vacia">
                <p>${ofertasCache.length === 0 ? 'Sin ofertas registradas' : 'Sin ofertas en este filtro'}</p>
                <span>${ofertasCache.length === 0
                    ? 'Pulsa "+ Nueva oferta" para crear la primera.'
                    : 'Prueba con otro filtro de estado.'}</span>
            </div>
        `;
        return;
    }

    const filas = ordenadas.map(o => {
        const producto = productosCache.find(p => p.id === o.producto_id);
        const nombreProducto = producto
            ? `${escaparHtml(producto.codigo)} — ${escaparHtml(producto.nombre)}`
            : `<span class="texto-peligro">${escaparHtml(o.producto_nombre || 'Producto eliminado')}</span>`;
        const monedaProducto = producto?.moneda || 'CUP';
        const descuentoTxt = formatearDescuento(o, monedaProducto);
        const minimoTxt = Number(o.cantidad_minima) > 1
            ? `Desde ${o.cantidad_minima} u.`
            : 'Sin mínimo';
        const vigencia = o.fecha_fin
            ? `${formatearFecha(o.fecha_inicio)} → ${formatearFecha(o.fecha_fin)}`
            : `Desde ${formatearFecha(o.fecha_inicio)}`;
        const estado = estadoOferta(o);

        return `
            <tr>
                <td><strong>${nombreProducto}</strong>${o.nombre ? `<br><small class="texto-suave">${escaparHtml(o.nombre)}</small>` : ''}</td>
                <td><strong class="texto-exito">${descuentoTxt}</strong></td>
                <td>${minimoTxt}</td>
                <td>${vigencia}</td>
                <td>${etiquetaEstado(estado)}</td>
                <td class="acciones-celda">
                    <button class="btn-icono" data-accion="editar" data-id="${escaparAtributo(o.id)}" title="Editar">✎</button>
                    <button class="btn-icono btn-icono-peligro" data-accion="eliminar" data-id="${escaparAtributo(o.id)}" title="Eliminar">✕</button>
                </td>
            </tr>
        `;
    }).join('');

    contenedor.innerHTML = `
        <table class="tabla">
            <thead><tr>
                <th>Producto</th><th>Descuento</th><th>Cantidad</th><th>Vigencia</th><th>Estado</th><th></th>
            </tr></thead>
            <tbody>${filas}</tbody>
        </table>
        <div class="tabla-pie">${ordenadas.length} oferta(s)</div>
    `;

    contenedor.querySelectorAll('[data-accion]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.id;
            if (btn.dataset.accion === 'editar') abrirModalOferta(id);
            if (btn.dataset.accion === 'eliminar') confirmarEliminar(id);
        });
    });
}

/* ==========================================================
   MODAL CREAR / EDITAR
   ========================================================== */

function abrirModalOferta(id = null) {
    productosCache = obtenerLista(COLECCIONES.PRODUCTOS);
    if (productosCache.length === 0) {
        alert('Primero debes registrar productos en el Inventario.');
        return;
    }

    const oferta = id ? ofertasCache.find(o => o.id === id) : null;
    const esEdicion = !!oferta;
    const hoy = new Date().toISOString().slice(0, 10);
    const en30 = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const productoActual = oferta?.producto_id
        ? productosCache.find(p => p.id === oferta.producto_id)
        : null;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>${esEdicion ? 'Editar oferta' : 'Nueva oferta'}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <form id="form-oferta" class="modal-body">
                <div class="form-group">
                    <label>Producto *</label>
                    <select name="producto_id" required ${esEdicion ? 'disabled' : ''}>
                        <option value="">— Selecciona un producto —</option>
                        ${productosCache.map(p => {
                            const sel = productoActual?.id === p.id ? 'selected' : '';
                            return `<option value="${escaparAtributo(p.id)}" ${sel}>${escaparHtml(p.codigo)} — ${escaparHtml(p.nombre)}</option>`;
                        }).join('')}
                    </select>
                </div>

                <div class="form-group">
                    <label>Nombre interno (opcional)</label>
                    <input type="text" name="nombre" value="${escaparAtributo(oferta?.nombre || '')}" placeholder="Ej: Promo fin de año">
                </div>

                <div class="form-fila">
                    <div class="form-group">
                        <label>Tipo de descuento *</label>
                        <select name="tipo_descuento" id="oferta-tipo" required>
                            <option value="porcentaje" ${oferta?.tipo_descuento !== 'monto' ? 'selected' : ''}>Porcentaje (%)</option>
                            <option value="monto" ${oferta?.tipo_descuento === 'monto' ? 'selected' : ''}>Monto fijo</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label id="oferta-valor-label">Valor del descuento *</label>
                        <input type="number" name="valor" id="oferta-valor" required min="0.01" step="0.01" value="${oferta?.valor ?? 10}">
                    </div>
                </div>

                <div class="form-fila">
                    <div class="form-group">
                        <label>Cantidad mínima (para volumen)</label>
                        <input type="number" name="cantidad_minima" min="0" step="1" value="${oferta?.cantidad_minima ?? 1}">
                        <small class="texto-suave">1 = aplica desde la primera unidad. 10 = solo desde 10 unidades.</small>
                    </div>
                </div>

                <div class="form-fila">
                    <div class="form-group">
                        <label>Fecha de inicio *</label>
                        <input type="date" name="fecha_inicio" required value="${oferta?.fecha_inicio || hoy}">
                    </div>
                    <div class="form-group">
                        <label>Fecha de fin</label>
                        <input type="date" name="fecha_fin" value="${oferta?.fecha_fin || en30}">
                        <small class="texto-suave">Déjala vacía si no quieres que venza.</small>
                    </div>
                </div>

                <div class="form-group">
                    <label class="checkbox-label">
                        <input type="checkbox" name="activa" ${oferta?.activa !== false ? 'checked' : ''}>
                        Oferta activa (si la desactivas no se aplicará en las ventas)
                    </label>
                </div>

                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${esEdicion ? 'Guardar cambios' : 'Crear oferta'}</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    // Cambiar etiqueta del valor según tipo de descuento
    const tipoSelect = modal.querySelector('#oferta-tipo');
    const valorLabel = modal.querySelector('#oferta-valor-label');
    const valorInput = modal.querySelector('#oferta-valor');
    const actualizarLabel = () => {
        if (tipoSelect.value === 'porcentaje') {
            valorLabel.textContent = 'Porcentaje de descuento (%) *';
            valorInput.max = 100;
            valorInput.step = '0.01';
        } else {
            valorLabel.textContent = 'Monto de descuento *';
            valorInput.removeAttribute('max');
            valorInput.step = '0.01';
        }
    };
    tipoSelect.addEventListener('change', actualizarLabel);
    actualizarLabel();

    modal.querySelector('#form-oferta').addEventListener('submit', (e) => {
        e.preventDefault();
        const datos = Object.fromEntries(new FormData(e.target).entries());

        const productoId = esEdicion
            ? oferta.producto_id
            : datos.producto_id;

        if (!productoId) {
            alert('Debes seleccionar un producto.');
            return;
        }

        const producto = productosCache.find(p => p.id === productoId);

        const ofertaData = {
            producto_id: productoId,
            producto_nombre: producto ? `${producto.codigo} — ${producto.nombre}` : '',
            nombre: (datos.nombre || '').trim(),
            tipo_descuento: datos.tipo_descuento,
            valor: Number(datos.valor),
            cantidad_minima: Number(datos.cantidad_minima) || 1,
            fecha_inicio: datos.fecha_inicio,
            fecha_fin: datos.fecha_fin || '',
            activa: datos.activa === 'on',
            actualizado_en: new Date().toISOString()
        };

        // Validaciones
        if (ofertaData.valor <= 0) {
            alert('El valor del descuento debe ser mayor a cero.');
            return;
        }
        if (ofertaData.tipo_descuento === 'porcentaje' && ofertaData.valor > 100) {
            alert('El porcentaje no puede superar el 100%.');
            return;
        }
        if (ofertaData.fecha_fin && ofertaData.fecha_fin < ofertaData.fecha_inicio) {
            alert('La fecha de fin no puede ser anterior a la de inicio.');
            return;
        }
        if (ofertaData.tipo_descuento === 'monto' && producto) {
            if (ofertaData.valor >= Number(producto.precio_mayorista)) {
                alert(`El monto de descuento (${ofertaData.valor}) debe ser menor al precio del producto (${producto.precio_mayorista}).`);
                return;
            }
        }

        if (esEdicion) {
            actualizarItem(COLECCIONES.OFERTAS, id, ofertaData);
        } else {
            agregarItem(COLECCIONES.OFERTAS, {
                id: generarId(),
                ...ofertaData,
                creado_en: new Date().toISOString()
            });
        }

        ofertasCache = obtenerLista(COLECCIONES.OFERTAS);
        modal.remove();
        renderLista();
    });
}

/* ==========================================================
   ELIMINAR
   ========================================================== */

function confirmarEliminar(id) {
    const oferta = ofertasCache.find(o => o.id === id);
    if (!oferta) return;

    const producto = productosCache.find(p => p.id === oferta.producto_id);
    const nombre = producto ? `${producto.codigo} — ${producto.nombre}` : (oferta.producto_nombre || 'Producto');

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>Eliminar oferta</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p>¿Eliminar la oferta de <strong>${escaparHtml(nombre)}</strong>?</p>
                <p class="texto-suave mt-2">Esta acción no se puede deshacer. Las ventas ya registradas no se modifican.</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-danger" id="btn-confirmar-eliminar-oferta">Eliminar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-confirmar-eliminar-oferta').addEventListener('click', () => {
        eliminarItem(COLECCIONES.OFERTAS, id);
        ofertasCache = obtenerLista(COLECCIONES.OFERTAS);
        modal.remove();
        renderLista();
    });
}