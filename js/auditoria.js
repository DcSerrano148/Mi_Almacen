// Módulo de auditoría de integridad de datos
import {
    obtenerLista,
    guardar,
    COLECCIONES
} from './storage.js';
import {
    formatearMoneda,
    formatearFechaHora,
    escaparHtml,
    exportarCSV
} from './utils.js';
import { SIN_CONTENEDOR } from './movimientos.js';

let problemasCache = [];
let ejecutada = false;

/* ============================================================
   AUDITORÍA
   ============================================================ */

function ejecutarAuditoria() {
    const productos = obtenerLista(COLECCIONES.PRODUCTOS);
    const ventas = obtenerLista(COLECCIONES.VENTAS);
    const fiados = obtenerLista(COLECCIONES.FIADOS);
    const movimientos = obtenerLista(COLECCIONES.MOVIMIENTOS);
    const contenedores = obtenerLista(COLECCIONES.CONTENEDORES);
    const clientes = obtenerLista(COLECCIONES.CLIENTES);
    const devoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES);
    const saldosFavor = obtenerLista(COLECCIONES.SALDOS_FAVOR);
    const ofertas = obtenerLista(COLECCIONES.OFERTAS);

    const problemas = [];

    const idsProductos = new Set(productos.map(p => p.id));
    const idsContenedores = new Set(contenedores.map(c => c.id));
    const idsClientes = new Set(clientes.map(c => c.id));
    const idsVentas = new Set(ventas.map(v => v.id));
    const idsFiados = new Set(fiados.map(f => f.id));

    /* --- 1. Stock inconsistente --- */
    productos.forEach(p => {
        const desglose = p.stocks_por_contenedor || {};
        const suma = Object.values(desglose).reduce((s, v) => s + (Number(v) || 0), 0);
        const actual = Number(p.stock_actual) || 0;
        const dif = actual - suma;
        if (Math.abs(dif) > 0.001) {
            problemas.push({
                tipo: 'stock_inconsistente',
                severidad: 'alta',
                autoCorregible: true,
                titulo: `Stock inconsistente en "${p.codigo} — ${p.nombre}"`,
                detalle: `stock_actual = ${actual}, suma de contenedores = ${suma}. Diferencia: ${dif > 0 ? '+' : ''}${dif}`,
                datos: { producto_id: p.id, stock_actual: actual, suma, diferencia: dif },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.PRODUCTOS);
                    const actualizados = lista.map(x => x.id === p.id
                        ? { ...x, stock_actual: suma, actualizado_en: new Date().toISOString() }
                        : x
                    );
                    guardar(COLECCIONES.PRODUCTOS, actualizados);
                },
                descripcionCorreccion: `Ajustar stock_actual a ${suma} (la suma de contenedores)`
            });
        }
    });

    /* --- 2. Stock negativo --- */
    productos.forEach(p => {
        const desglose = p.stocks_por_contenedor || {};
        const negativos = Object.entries(desglose).filter(([_, v]) => Number(v) < 0);
        const totalNeg = Number(p.stock_actual) < 0;
        if (negativos.length > 0 || totalNeg) {
            problemas.push({
                tipo: 'stock_negativo',
                severidad: 'alta',
                autoCorregible: true,
                titulo: `Stock negativo en "${p.codigo} — ${p.nombre}"`,
                detalle: `${totalNeg ? 'stock_actual negativo. ' : ''}${negativos.length > 0 ? 'Contenedores con valores negativos: ' + negativos.map(([k, v]) => `${k}=${v}`).join(', ') : ''}`,
                datos: { producto_id: p.id },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.PRODUCTOS);
                    const actualizados = lista.map(x => {
                        if (x.id !== p.id) return x;
                        const nuevoDesglose = {};
                        Object.entries(x.stocks_por_contenedor || {}).forEach(([k, v]) => {
                            const num = Number(v) || 0;
                            if (num > 0) nuevoDesglose[k] = num;
                        });
                        const nuevaSuma = Object.values(nuevoDesglose).reduce((s, v) => s + v, 0);
                        return {
                            ...x,
                            stocks_por_contenedor: nuevoDesglose,
                            stock_actual: nuevaSuma,
                            actualizado_en: new Date().toISOString()
                        };
                    });
                    guardar(COLECCIONES.PRODUCTOS, actualizados);
                },
                descripcionCorreccion: 'Eliminar contenedores con stock negativo y recalcular total'
            });
        }
    });

    /* --- 3. Contenedores huérfanos en productos --- */
    productos.forEach(p => {
        const desglose = p.stocks_por_contenedor || {};
        const huerfanos = Object.keys(desglose).filter(k =>
            k !== SIN_CONTENEDOR && !idsContenedores.has(k) && Number(desglose[k]) > 0
        );
        if (huerfanos.length > 0) {
            problemas.push({
                tipo: 'contenedor_huerfano',
                severidad: 'media',
                autoCorregible: true,
                titulo: `Contenedor(es) huérfano(s) en "${p.codigo} — ${p.nombre}"`,
                detalle: `Los siguientes contenedores no existen pero tienen stock: ${huerfanos.join(', ')}`,
                datos: { producto_id: p.id, huerfanos },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.PRODUCTOS);
                    const actualizados = lista.map(x => {
                        if (x.id !== p.id) return x;
                        const nuevoDesglose = { ...(x.stocks_por_contenedor || {}) };
                        huerfanos.forEach(h => {
                            const cant = Number(nuevoDesglose[h]) || 0;
                            if (cant > 0) {
                                nuevoDesglose[SIN_CONTENEDOR] = (Number(nuevoDesglose[SIN_CONTENEDOR]) || 0) + cant;
                            }
                            delete nuevoDesglose[h];
                        });
                        const nuevaSuma = Object.values(nuevoDesglose).reduce((s, v) => s + v, 0);
                        return {
                            ...x,
                            stocks_por_contenedor: nuevoDesglose,
                            stock_actual: nuevaSuma,
                            actualizado_en: new Date().toISOString()
                        };
                    });
                    guardar(COLECCIONES.PRODUCTOS, actualizados);
                },
                descripcionCorreccion: 'Mover ese stock a "sin contenedor"'
            });
        }
    });

    /* --- 4. Ventas con cliente huérfano --- */
    ventas.forEach(v => {
        if (v.cliente_id && !idsClientes.has(v.cliente_id)) {
            problemas.push({
                tipo: 'venta_cliente_huerfano',
                severidad: 'media',
                autoCorregible: true,
                titulo: `Venta ${v.numero} con cliente inexistente`,
                detalle: `cliente_id apunta a un cliente que ya no existe. El nombre guardado es "${v.cliente}".`,
                datos: { venta_id: v.id },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.VENTAS);
                    const actualizadas = lista.map(x => x.id === v.id
                        ? { ...x, cliente_id: null }
                        : x
                    );
                    guardar(COLECCIONES.VENTAS, actualizadas);
                },
                descripcionCorreccion: 'Quitar la referencia al cliente (mantiene el nombre)'
            });
        }
    });

    /* --- 5. Fiados con cliente huérfano --- */
    fiados.forEach(f => {
        if (f.cliente_id && !idsClientes.has(f.cliente_id)) {
            problemas.push({
                tipo: 'fiado_cliente_huerfano',
                severidad: 'media',
                autoCorregible: true,
                titulo: `Fiado de "${f.cliente}" con cliente inexistente`,
                detalle: `cliente_id apunta a un cliente que ya no existe.`,
                datos: { fiado_id: f.id },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.FIADOS);
                    const actualizados = lista.map(x => x.id === f.id
                        ? { ...x, cliente_id: null }
                        : x
                    );
                    guardar(COLECCIONES.FIADOS, actualizados);
                },
                descripcionCorreccion: 'Quitar la referencia al cliente'
            });
        }
    });

    /* --- 6. Ventas con total inconsistente --- */
    ventas.forEach(v => {
        if (v.estado === 'anulada') return;
        const subtotal = Number(v.subtotal) || 0;
        const descuento = Number(v.descuento) || 0;
        const saldoFavor = Number(v.saldo_favor_aplicado) || 0;
        const totalDevuelto = Number(v.total_devuelto) || 0;
        const esperado = Math.max(0, subtotal - descuento - saldoFavor - totalDevuelto);
        const actual = Number(v.total) || 0;
        const dif = actual - esperado;
        if (Math.abs(dif) > 0.01) {
            problemas.push({
                tipo: 'venta_total_inconsistente',
                severidad: 'alta',
                autoCorregible: true,
                titulo: `Venta ${v.numero} con total inconsistente`,
                detalle: `total = ${actual}, esperado = ${esperado}. Diferencia: ${dif > 0 ? '+' : ''}${dif.toFixed(2)}`,
                datos: { venta_id: v.id },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.VENTAS);
                    const actualizadas = lista.map(x => x.id === v.id
                        ? { ...x, total: Number(esperado.toFixed(2)) }
                        : x
                    );
                    guardar(COLECCIONES.VENTAS, actualizadas);
                },
                descripcionCorreccion: `Ajustar total a ${esperado.toFixed(2)}`
            });
        }
    });

    /* --- 7. Fiados con saldo inconsistente --- */
    fiados.forEach(f => {
        const montoTotal = Number(f.monto_total) || 0;
        const pagado = Number(f.monto_pagado) || 0;
        const esperado = Math.max(0, montoTotal - pagado);
        const actual = Number(f.saldo_pendiente) || 0;
        const dif = actual - esperado;
        if (Math.abs(dif) > 0.01) {
            problemas.push({
                tipo: 'fiado_saldo_inconsistente',
                severidad: 'alta',
                autoCorregible: true,
                titulo: `Fiado de "${f.cliente}" con saldo inconsistente`,
                detalle: `saldo_pendiente = ${actual}, esperado = ${esperado}. Diferencia: ${dif > 0 ? '+' : ''}${dif.toFixed(2)}`,
                datos: { fiado_id: f.id },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.FIADOS);
                    const actualizados = lista.map(x => {
                        if (x.id !== f.id) return x;
                        const nuevoSaldo = esperado;
                        const nuevoEstado = nuevoSaldo <= 0.001 ? 'pagada' : 'pendiente';
                        return { ...x, saldo_pendiente: Number(nuevoSaldo.toFixed(2)), estado: nuevoEstado };
                    });
                    guardar(COLECCIONES.FIADOS, actualizados);
                },
                descripcionCorreccion: `Ajustar saldo a ${esperado.toFixed(2)}`
            });
        }
    });

    /* --- 8. Devoluciones huérfanas --- */
    devoluciones.forEach(d => {
        if (d.venta_id && !idsVentas.has(d.venta_id)) {
            problemas.push({
                tipo: 'devolucion_huerfana',
                severidad: 'baja',
                autoCorregible: false,
                titulo: `Devolución con venta origen inexistente`,
                detalle: `Devolución del ${formatearFechaHora(d.fecha)} (venta ${d.venta_numero || '?'}) apunta a una venta eliminada.`,
                datos: { devolucion_id: d.id }
            });
        }
    });

    /* --- 9. Movimientos con producto huérfano --- */
    const movimientosHuerfanos = movimientos.filter(m => !idsProductos.has(m.producto_id));
    if (movimientosHuerfanos.length > 0) {
        problemas.push({
            tipo: 'movimientos_huerfanos',
            severidad: 'baja',
            autoCorregible: false,
            titulo: `${movimientosHuerfanos.length} movimiento(s) con producto inexistente`,
            detalle: `Son movimientos históricos de productos eliminados. No afectan la operación pero quedan como historia.`,
            datos: { cantidad: movimientosHuerfanos.length }
        });
    }

    /* --- 10. Ventas con items de producto huérfano --- */
    ventas.forEach(v => {
        const itemsHuerfanos = v.items.filter(it => !idsProductos.has(it.producto_id));
        if (itemsHuerfanos.length > 0 && v.estado !== 'anulada') {
            problemas.push({
                tipo: 'venta_item_huerfano',
                severidad: 'baja',
                autoCorregible: false,
                titulo: `Venta ${v.numero} con productos eliminados`,
                detalle: `Contiene ${itemsHuerfanos.length} ítem(s) de productos que ya no existen. La venta sigue siendo válida históricamente.`,
                datos: { venta_id: v.id, cantidad: itemsHuerfanos.length }
            });
        }
    });

    /* --- 11. Ofertas huérfanas --- */
    ofertas.forEach(o => {
        if (!idsProductos.has(o.producto_id)) {
            problemas.push({
                tipo: 'oferta_huerfana',
                severidad: 'baja',
                autoCorregible: true,
                titulo: `Oferta "${o.nombre || o.producto_nombre}" apunta a producto eliminado`,
                detalle: `La oferta no se aplicará porque el producto ya no existe.`,
                datos: { oferta_id: o.id },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.OFERTAS);
                    const filtradas = lista.filter(x => x.id !== o.id);
                    guardar(COLECCIONES.OFERTAS, filtradas);
                },
                descripcionCorreccion: 'Eliminar la oferta huérfana'
            });
        }
    });

    /* --- 12. IDs duplicados --- */
    const verificarDuplicados = (lista, nombreColeccion) => {
        const vistos = new Set();
        const duplicados = new Set();
        lista.forEach(x => {
            if (vistos.has(x.id)) duplicados.add(x.id);
            vistos.add(x.id);
        });
        if (duplicados.size > 0) {
            problemas.push({
                tipo: 'ids_duplicados',
                severidad: 'alta',
                autoCorregible: false,
                titulo: `IDs duplicados en ${nombreColeccion}`,
                detalle: `${duplicados.size} ID(s) repetidos: ${Array.from(duplicados).slice(0, 5).join(', ')}${duplicados.size > 5 ? '...' : ''}`,
                datos: { coleccion: nombreColeccion, ids: Array.from(duplicados) }
            });
        }
    };
    verificarDuplicados(productos, 'productos');
    verificarDuplicados(ventas, 'ventas');
    verificarDuplicados(fiados, 'fiados');
    verificarDuplicados(clientes, 'clientes');
    verificarDuplicados(contenedores, 'contenedores');

    /* --- 13. Saldos a favor huérfanos --- */
    saldosFavor.forEach(s => {
        if (!idsClientes.has(s.cliente_id)) {
            problemas.push({
                tipo: 'saldo_favor_huerfano',
                severidad: 'media',
                autoCorregible: true,
                titulo: `Saldo a favor con cliente inexistente`,
                detalle: `Movimiento de ${formatearMoneda(s.monto, s.moneda)} del ${formatearFechaHora(s.fecha)} apunta a cliente eliminado.`,
                datos: { saldo_id: s.id },
                correccion: () => {
                    const lista = obtenerLista(COLECCIONES.SALDOS_FAVOR);
                    const filtrados = lista.filter(x => x.id !== s.id);
                    guardar(COLECCIONES.SALDOS_FAVOR, filtrados);
                },
                descripcionCorreccion: 'Eliminar el movimiento huérfano'
            });
        }
    });

    // Ordenar por severidad
    const ordenSeveridad = { alta: 0, media: 1, baja: 2 };
    problemas.sort((a, b) => (ordenSeveridad[a.severidad] || 9) - (ordenSeveridad[b.severidad] || 9));

    return problemas;
}

/* ============================================================
   UI
   ============================================================ */

export function render(container) {
    ejecutada = false;
    problemasCache = [];

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Auditoría del sistema</h2>
                    <p class="modulo-descripcion">Verifica la integridad de los datos antes de migrar a la nube.</p>
                </div>
                <button id="btn-ejecutar-auditoria" class="btn btn-primary">🔍 Ejecutar auditoría</button>
            </div>
        </div>

        <div id="auditoria-resultado">
            <div class="tarjeta">
                <div class="tarjeta-vacia">
                    <p>Auditoría no ejecutada</p>
                    <span>Pulsa "🔍 Ejecutar auditoría" para verificar la integridad de todos los datos.</span>
                </div>
            </div>
        </div>
    `;

    document.getElementById('btn-ejecutar-auditoria').addEventListener('click', () => {
        problemasCache = ejecutarAuditoria();
        ejecutada = true;
        renderResultado();
    });
}

function renderResultado() {
    const cont = document.getElementById('auditoria-resultado');

    if (problemasCache.length === 0) {
        cont.innerHTML = `
            <div class="tarjeta">
                <div class="alerta alerta-info" style="background: #ecfdf5; border-left-color: #059669; color: #065f46;">
                    <strong style="font-size: 16px;">✅ Sistema íntegro</strong>
                    <span style="font-size: 14px;">No se detectaron problemas en los datos. El sistema está listo para migrar a la nube.</span>
                </div>
                <p class="texto-suave mt-4" style="text-align: center;">
                    Ejecutado: ${formatearFechaHora(new Date())}
                </p>
            </div>
        `;
        return;
    }

    const porSeveridad = {
        alta: problemasCache.filter(p => p.severidad === 'alta'),
        media: problemasCache.filter(p => p.severidad === 'media'),
        baja: problemasCache.filter(p => p.severidad === 'baja')
    };
    const autocorregibles = problemasCache.filter(p => p.autoCorregible);

    const tarjetasSeveridad = [
        { key: 'alta', label: 'Alta', color: 'peligro' },
        { key: 'media', label: 'Media', color: 'advertencia' },
        { key: 'baja', label: 'Baja', color: 'info' }
    ].map(({ key, label, color }) => `
        <div class="kpi">
            <span class="kpi-label">Severidad ${label}</span>
            <span class="kpi-valor texto-${color}">${porSeveridad[key].length}</span>
        </div>
    `).join('');

    const filas = problemasCache.map((p, idx) => {
        const sevColor = p.severidad === 'alta' ? 'badge-peligro' : p.severidad === 'media' ? 'badge-advertencia' : 'badge-info';
        const sevLabel = p.severidad === 'alta' ? 'ALTA' : p.severidad === 'media' ? 'MEDIA' : 'BAJA';
        return `
            <div class="auditoria-problema" data-idx="${idx}">
                <div class="auditoria-problema-header">
                    <div class="auditoria-problema-titulo">
                        <span class="badge ${sevColor}">${sevLabel}</span>
                        <strong>${escaparHtml(p.titulo)}</strong>
                    </div>
                    ${p.autoCorregible ? `
                        <button class="btn btn-secondary-modal btn-sm" data-corregir="${idx}">
                            ✅ ${escaparHtml(p.descripcionCorreccion || 'Corregir')}
                        </button>
                    ` : `<span class="badge" style="background:var(--color-superficie-alt); color:var(--color-texto-suave);">Solo informativo</span>`}
                </div>
                <div class="auditoria-problema-detalle">${escaparHtml(p.detalle)}</div>
            </div>
        `;
    }).join('');

    cont.innerHTML = `
        <div class="tarjeta">
            <div class="kpi-grid">
                <div class="kpi">
                    <span class="kpi-label">Total problemas</span>
                    <span class="kpi-valor">${problemasCache.length}</span>
                </div>
                ${tarjetasSeveridad}
                <div class="kpi">
                    <span class="kpi-label">Auto-corregibles</span>
                    <span class="kpi-valor texto-exito">${autocorregibles.length}</span>
                </div>
            </div>

            ${autocorregibles.length > 0 ? `
                <div class="alerta alerta-advertencia">
                    <strong>⚠ Hay ${autocorregibles.length} problema(s) que se pueden corregir automáticamente.</strong>
                    <span>Puedes corregirlos uno por uno o usar el botón "Corregir todos" debajo.</span>
                </div>
            ` : ''}

            <div class="encabezado-tabla mt-4">
                <h4>Problemas detectados</h4>
                <div style="display:flex; gap:8px;">
                    <button class="btn btn-secondary-modal" id="btn-exportar-auditoria">⬇ Exportar reporte</button>
                    ${autocorregibles.length > 0 ? `<button class="btn btn-primary" id="btn-corregir-todos">🔧 Corregir todos los automáticos</button>` : ''}
                </div>
            </div>

            <div class="auditoria-lista">${filas}</div>

            <p class="texto-suave mt-4" style="text-align: center; font-size:12px;">
                Ejecutado: ${formatearFechaHora(new Date())}
            </p>
        </div>
    `;

    // Handler de corrección individual
    cont.querySelectorAll('[data-corregir]').forEach(btn => {
        btn.addEventListener('click', () => {
            const idx = Number(btn.dataset.corregir);
            const problema = problemasCache[idx];
            if (!problema || !problema.correcion && !problema.correccion) return;
            if (!confirm(`¿Aplicar la corrección?\n\n${problema.descripcionCorreccion}`)) return;
            try {
                problema.correccion();
                alert('✅ Corrección aplicada. Ejecuta la auditoría de nuevo para verificar.');
                ejecutarAuditoriaYRender();
            } catch (err) {
                alert('Error al corregir: ' + err.message);
            }
        });
    });

    // Corregir todos
    const btnCorregirTodos = document.getElementById('btn-corregir-todos');
    if (btnCorregirTodos) {
        btnCorregirTodos.addEventListener('click', () => {
            if (!confirm(`¿Aplicar automáticamente ${autocorregibles.length} corrección(es)?\n\nSe corregirán todas las que sean automáticas. Los problemas de solo-aviso se mantendrán.`)) return;
            let corregidos = 0;
            let errores = 0;
            autocorregibles.forEach(p => {
                try {
                    p.correccion();
                    corregidos++;
                } catch (err) {
                    console.error('Error corrigiendo:', p.titulo, err);
                    errores++;
                }
            });
            alert(`✅ ${corregidos} corregido(s).${errores > 0 ? ` ❌ ${errores} error(es) — ver consola.` : ''}\n\nEjecutando auditoría de nuevo para verificar...`);
            ejecutarAuditoriaYRender();
        });
    }

    // Exportar CSV
    document.getElementById('btn-exportar-auditoria').addEventListener('click', () => {
        const datos = problemasCache.map(p => ({
            severidad: p.severidad,
            tipo: p.tipo,
            titulo: p.titulo,
            detalle: p.detalle,
            auto_corregible: p.autoCorregible ? 'Sí' : 'No',
            correccion: p.descripcionCorreccion || ''
        }));
        exportarCSV(datos, [
            { key: 'severidad', label: 'Severidad' },
            { key: 'tipo', label: 'Tipo' },
            { key: 'titulo', label: 'Título' },
            { key: 'detalle', label: 'Detalle' },
            { key: 'auto_corregible', label: 'Auto-corregible' },
            { key: 'correccion', label: 'Corrección' }
        ], 'auditoria_sistema');
    });
}

function ejecutarAuditoriaYRender() {
    problemasCache = ejecutarAuditoria();
    renderResultado();
}