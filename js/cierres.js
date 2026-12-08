// Módulo de cierre de caja diario
import {
    obtenerLista,
    agregarItem,
    eliminarItem,
    obtener,
    COLECCIONES
} from './storage.js';
import {
    formatearMoneda,
    formatearFecha,
    formatearFechaHora,
    generarId,
    escaparHtml,
    escaparAtributo
} from './utils.js';
import { obtenerUsuarioActual } from './auth.js';

let cierresCache = [];

/* ============================================================
   CÁLCULOS
   ============================================================ */

function obtenerFechaHoy() {
    return new Date().toISOString().slice(0, 10);
}

function calcularCobrosFiadosDia(fechaISO) {
    const fiados = obtenerLista(COLECCIONES.FIADOS);
    const cobros = [];

    fiados.forEach(f => {
        (f.pagos || []).forEach(p => {
            if ((p.fecha || '').slice(0, 10) === fechaISO) {
                cobros.push({
                    fiado_id: f.id,
                    cliente: f.cliente,
                    monto: Number(p.monto) || 0,
                    moneda: f.moneda === 'CUP' ? 'CUP' : 'USD',
                    metodo: p.metodo === 'transferencia' ? 'transferencia' : 'efectivo',
                    nota: p.nota || '',
                    fecha: p.fecha
                });
            }
        });
    });

    const porMetodo = {
        efectivo: { USD: 0, CUP: 0, cantidad: 0 },
        transferencia: { USD: 0, CUP: 0, cantidad: 0 }
    };
    cobros.forEach(c => {
        porMetodo[c.metodo][c.moneda] += c.monto;
        porMetodo[c.metodo].cantidad++;
    });

    const totalUSD = cobros.filter(c => c.moneda === 'USD').reduce((s, c) => s + c.monto, 0);
    const totalCUP = cobros.filter(c => c.moneda === 'CUP').reduce((s, c) => s + c.monto, 0);

    return { cobros, porMetodo, totalUSD, totalCUP };
}

function calcularDatosDia(fechaISO) {
    const ventas = obtenerLista(COLECCIONES.VENTAS);
    const devoluciones = obtenerLista(COLECCIONES.DEVOLUCIONES);

    const ventasDia = ventas.filter(v =>
        v.estado !== 'anulada' && (v.fecha || '').slice(0, 10) === fechaISO
    );
    const devolucionesDia = devoluciones.filter(d =>
        (d.fecha || '').slice(0, 10) === fechaISO
    );

    const ventasPorMoneda = {
        USD: { efectivo: 0, transferencia: 0, fiado: 0, total: 0, cantidad: 0 },
        CUP: { efectivo: 0, transferencia: 0, fiado: 0, total: 0, cantidad: 0 }
    };

    ventasDia.forEach(v => {
        const m = v.moneda === 'CUP' ? 'CUP' : 'USD';
        const metodo = v.metodo_pago || 'efectivo';
        const total = Number(v.total) || 0;
        if (ventasPorMoneda[m][metodo] !== undefined) {
            ventasPorMoneda[m][metodo] += total;
        }
        ventasPorMoneda[m].total += total;
        ventasPorMoneda[m].cantidad++;
    });

    const ventasAnuladasDia = ventas.filter(v =>
        v.estado === 'anulada' && (v.fecha || '').slice(0, 10) === fechaISO
    ).length;

    const devolucionesPorMetodo = {
        efectivo: { USD: 0, CUP: 0, cantidad: 0 },
        saldo_favor: { USD: 0, CUP: 0, cantidad: 0 },
        reducir_deuda: { USD: 0, CUP: 0, cantidad: 0 }
    };
    let devolucionesTotalUSD = 0;
    let devolucionesTotalCUP = 0;

    devolucionesDia.forEach(d => {
        const m = d.moneda === 'CUP' ? 'CUP' : 'USD';
        const metodo = d.metodo || 'efectivo';
        const monto = Number(d.monto_total) || 0;
        if (devolucionesPorMetodo[metodo]) {
            devolucionesPorMetodo[metodo][m] += monto;
            devolucionesPorMetodo[metodo].cantidad++;
        }
        if (m === 'USD') devolucionesTotalUSD += monto;
        else devolucionesTotalCUP += monto;
    });

    const cobros = calcularCobrosFiadosDia(fechaISO);

    const efectivoNetoUSD =
        ventasPorMoneda.USD.efectivo -
        devolucionesPorMetodo.efectivo.USD +
        cobros.porMetodo.efectivo.USD;
    const efectivoNetoCUP =
        ventasPorMoneda.CUP.efectivo -
        devolucionesPorMetodo.efectivo.CUP +
        cobros.porMetodo.efectivo.CUP;

    return {
        ventasDia,
        devolucionesDia,
        ventasPorMoneda,
        devolucionesPorMetodo,
        devolucionesTotalUSD,
        devolucionesTotalCUP,
        ventasAnuladasDia,
        cobros,
        efectivoNetoUSD,
        efectivoNetoCUP
    };
}

/* ============================================================
   UI PRINCIPAL
   ============================================================ */

export function render(container) {
    cierresCache = obtenerLista(COLECCIONES.CIERRES);
    const hoy = obtenerFechaHoy();
    const cierreHoy = cierresCache.find(c => c.fecha === hoy);

    container.innerHTML = `
        <div class="modulo-encabezado">
            <div class="encabezado-fila">
                <div>
                    <h2>Cierres de caja</h2>
                    <p class="modulo-descripcion">Cierra la caja al final de cada día. Incluye ventas, devoluciones y cobros de fiados.</p>
                </div>
                ${cierreHoy
                    ? `<button id="btn-reabrir-hoy" class="btn btn-secondary-modal">🔓 Reabrir cierre de hoy</button>`
                    : `<button id="btn-cerrar-hoy" class="btn btn-primary">💰 Cerrar caja de hoy</button>`
                }
            </div>
        </div>

        ${cierreHoy ? `
            <div class="alerta alerta-info" style="margin-bottom: 16px;">
                <strong>✅ La caja de hoy (${formatearFecha(hoy)}) ya está cerrada por ${escaparHtml(cierreHoy.usuario || 'usuario')} a las ${formatearFechaHora(cierreHoy.fecha_cierre)}.</strong>
                <span>Si necesitas corregir algo, reabre el cierre, haz los ajustes y vuelve a cerrar.</span>
            </div>
        ` : ''}

        <div class="tarjeta">
            <div class="toolbar">
                <select id="filtro-periodo-cierres" class="filtro-select">
                    <option value="mes" selected>Este mes</option>
                    <option value="mes_anterior">Mes anterior</option>
                    <option value="3meses">Últimos 3 meses</option>
                    <option value="año">Este año</option>
                    <option value="todo">Todos</option>
                </select>
            </div>
            <div id="tabla-cierres-container"></div>
        </div>
    `;

    if (cierreHoy) {
        document.getElementById('btn-reabrir-hoy').addEventListener('click', () => reabrirCierre(cierreHoy.id));
    } else {
        document.getElementById('btn-cerrar-hoy').addEventListener('click', () => abrirModalCierre(hoy));
    }

    document.getElementById('filtro-periodo-cierres').addEventListener('change', () => renderTabla());
    renderTabla();
}

function filtrarCierres() {
    const filtro = document.getElementById('filtro-periodo-cierres')?.value || 'mes';
    const ahora = new Date();
    let desde = null;
    let hasta = null;

    if (filtro === 'mes') {
        desde = new Date(ahora.getFullYear(), ahora.getMonth(), 1).toISOString().slice(0, 10);
        hasta = ahora.toISOString().slice(0, 10);
    } else if (filtro === 'mes_anterior') {
        const inicioMesAnt = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
        const finMesAnt = new Date(ahora.getFullYear(), ahora.getMonth(), 0);
        desde = inicioMesAnt.toISOString().slice(0, 10);
        hasta = finMesAnt.toISOString().slice(0, 10);
    } else if (filtro === '3meses') {
        const inicio = new Date(ahora.getFullYear(), ahora.getMonth() - 2, 1);
        desde = inicio.toISOString().slice(0, 10);
        hasta = ahora.toISOString().slice(0, 10);
    } else if (filtro === 'año') {
        desde = new Date(ahora.getFullYear(), 0, 1).toISOString().slice(0, 10);
        hasta = ahora.toISOString().slice(0, 10);
    }

    return cierresCache.filter(c => {
        if (desde && c.fecha < desde) return false;
        if (hasta && c.fecha > hasta) return false;
        return true;
    });
}

function renderTabla() {
    const cont = document.getElementById('tabla-cierres-container');
    const filtrados = filtrarCierres();

    if (filtrados.length === 0) {
        cont.innerHTML = `
            <div class="tarjeta-vacia">
                <p>${cierresCache.length === 0 ? 'Sin cierres registrados' : 'Sin cierres en este período'}</p>
                <span>${cierresCache.length === 0
                    ? 'Pulsa "💰 Cerrar caja de hoy" al final del día.'
                    : 'Prueba con otro filtro.'}</span>
            </div>
        `;
        return;
    }

    const ordenados = [...filtrados].sort((a, b) => b.fecha.localeCompare(a.fecha));

    const filas = ordenados.map(c => {
        const ventaUSD = Number(c.ventas?.por_moneda?.USD?.total) || 0;
        const ventaCUP = Number(c.ventas?.por_moneda?.CUP?.total) || 0;
        const efUSD = Number(c.efectivo_neto?.USD) || 0;
        const efCUP = Number(c.efectivo_neto?.CUP) || 0;
        return `
            <tr>
                <td><strong>${formatearFecha(c.fecha)}</strong></td>
                <td>${escaparHtml(c.usuario || '—')}</td>
                <td>${c.ventas?.cantidad || 0}</td>
                <td>${formatearMoneda(ventaUSD, 'USD')}</td>
                <td>${formatearMoneda(ventaCUP, 'CUP')}</td>
                <td>${formatearMoneda(efUSD, 'USD')}</td>
                <td>${formatearMoneda(efCUP, 'CUP')}</td>
                <td class="acciones-celda">
                    <button class="btn-icono" data-accion="ver" data-id="${escaparAtributo(c.id)}" title="Ver detalle">👁</button>
                    <button class="btn-icono" data-accion="imprimir" data-id="${escaparAtributo(c.id)}" title="Imprimir Reporte Z">🖨</button>
                    <button class="btn-icono btn-icono-peligro" data-accion="reabrir" data-id="${escaparAtributo(c.id)}" title="Reabrir">🔓</button>
                </td>
            </tr>
        `;
    }).join('');

    cont.innerHTML = `
        <table class="tabla">
            <thead>
                <tr>
                    <th>Fecha</th><th>Usuario</th>
                    <th class="texto-center">Ventas</th>
                    <th>Total USD</th><th>Total CUP</th>
                    <th>Efectivo USD</th><th>Efectivo CUP</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>${filas}</tbody>
        </table>
        <div class="tabla-pie">${ordenados.length} cierre(s)</div>
    `;

    cont.querySelectorAll('[data-accion]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.id;
            if (btn.dataset.accion === 'ver') verCierre(id);
            if (btn.dataset.accion === 'imprimir') imprimirCierre(id);
            if (btn.dataset.accion === 'reabrir') reabrirCierre(id);
        });
    });
}

/* ============================================================
   MODAL DE CIERRE
   ============================================================ */

function abrirModalCierre(fecha) {
    const datos = calcularDatosDia(fecha);
    const usuario = obtenerUsuarioActual() || 'usuario';

    const ventasUSD = datos.ventasPorMoneda.USD;
    const ventasCUP = datos.ventasPorMoneda.CUP;
    const devEf = datos.devolucionesPorMetodo.efectivo;
    const devSF = datos.devolucionesPorMetodo.saldo_favor;
    const devRD = datos.devolucionesPorMetodo.reducir_deuda;
    const cobEf = datos.cobros.porMetodo.efectivo;
    const cobTr = datos.cobros.porMetodo.transferencia;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>💰 Cierre de caja · ${formatearFecha(fecha)}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p class="texto-suave">Revisa los totales antes de confirmar. Al cerrar, se guarda un registro permanente del día.</p>

                <div class="cierre-seccion">
                    <h4 class="seccion-titulo">📊 Ventas del día (${datos.ventasDia.length})</h4>
                    <table class="tabla">
                        <thead>
                            <tr>
                                <th>Método</th>
                                <th class="texto-right">USD</th>
                                <th class="texto-right">CUP</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td>💵 Efectivo</td>
                                <td class="texto-right">${formatearMoneda(ventasUSD.efectivo, 'USD')}</td>
                                <td class="texto-right">${formatearMoneda(ventasCUP.efectivo, 'CUP')}</td>
                            </tr>
                            <tr>
                                <td>🏦 Transferencia</td>
                                <td class="texto-right">${formatearMoneda(ventasUSD.transferencia, 'USD')}</td>
                                <td class="texto-right">${formatearMoneda(ventasCUP.transferencia, 'CUP')}</td>
                            </tr>
                            <tr>
                                <td>📝 Fiado</td>
                                <td class="texto-right">${formatearMoneda(ventasUSD.fiado, 'USD')}</td>
                                <td class="texto-right">${formatearMoneda(ventasCUP.fiado, 'CUP')}</td>
                            </tr>
                            <tr style="border-top: 2px solid var(--color-borde-fuerte);">
                                <td><strong>TOTAL</strong></td>
                                <td class="texto-right negrita">${formatearMoneda(ventasUSD.total, 'USD')}</td>
                                <td class="texto-right negrita">${formatearMoneda(ventasCUP.total, 'CUP')}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                ${datos.cobros.cobros.length > 0 ? `
                    <div class="cierre-seccion">
                        <h4 class="seccion-titulo">💵 Cobros de fiados del día (${datos.cobros.cobros.length})</h4>
                        <table class="tabla">
                            <thead>
                                <tr>
                                    <th>Método</th>
                                    <th class="texto-center">Cantidad</th>
                                    <th class="texto-right">USD</th>
                                    <th class="texto-right">CUP</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td>💵 Efectivo (entra a caja)</td>
                                    <td class="texto-center">${cobEf.cantidad}</td>
                                    <td class="texto-right">${formatearMoneda(cobEf.USD, 'USD')}</td>
                                    <td class="texto-right">${formatearMoneda(cobEf.CUP, 'CUP')}</td>
                                </tr>
                                <tr>
                                    <td>🏦 Transferencia</td>
                                    <td class="texto-center">${cobTr.cantidad}</td>
                                    <td class="texto-right">${formatearMoneda(cobTr.USD, 'USD')}</td>
                                    <td class="texto-right">${formatearMoneda(cobTr.CUP, 'CUP')}</td>
                                </tr>
                                <tr style="border-top: 2px solid var(--color-borde-fuerte);">
                                    <td><strong>TOTAL COBRADO</strong></td>
                                    <td class="texto-center negrita">${datos.cobros.cobros.length}</td>
                                    <td class="texto-right negrita">${formatearMoneda(datos.cobros.totalUSD, 'USD')}</td>
                                    <td class="texto-right negrita">${formatearMoneda(datos.cobros.totalCUP, 'CUP')}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                ` : ''}

                <div class="cierre-seccion">
                    <h4 class="seccion-titulo">↩ Devoluciones del día (${datos.devolucionesDia.length})</h4>
                    <table class="tabla">
                        <thead>
                            <tr>
                                <th>Método</th>
                                <th class="texto-center">Cantidad</th>
                                <th class="texto-right">USD</th>
                                <th class="texto-right">CUP</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td>💵 Efectivo (sale de caja)</td>
                                <td class="texto-center">${devEf.cantidad}</td>
                                <td class="texto-right">${formatearMoneda(devEf.USD, 'USD')}</td>
                                <td class="texto-right">${formatearMoneda(devEf.CUP, 'CUP')}</td>
                            </tr>
                            <tr>
                                <td>📋 Saldo a favor</td>
                                <td class="texto-center">${devSF.cantidad}</td>
                                <td class="texto-right">${formatearMoneda(devSF.USD, 'USD')}</td>
                                <td class="texto-right">${formatearMoneda(devSF.CUP, 'CUP')}</td>
                            </tr>
                            <tr>
                                <td>📝 Reducir deuda de fiado</td>
                                <td class="texto-center">${devRD.cantidad}</td>
                                <td class="texto-right">${formatearMoneda(devRD.USD, 'USD')}</td>
                                <td class="texto-right">${formatearMoneda(devRD.CUP, 'CUP')}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                ${datos.ventasAnuladasDia > 0 ? `
                    <div class="alerta alerta-advertencia">
                        <strong>ℹ ${datos.ventasAnuladasDia} venta(s) anulada(s) hoy</strong>
                        <span>No se incluyen en los totales del cierre.</span>
                    </div>
                ` : ''}

                <div class="cierre-totales-destacados">
                    <div class="cierre-total-card">
                        <span class="cierre-total-label">💵 Efectivo neto esperado USD</span>
                        <span class="cierre-total-valor ${datos.efectivoNetoUSD >= 0 ? 'texto-exito' : 'texto-peligro'}">${formatearMoneda(datos.efectivoNetoUSD, 'USD')}</span>
                        <span class="cierre-total-formula">= Ventas efectivo − Devoluciones efectivo + Cobros efectivo</span>
                    </div>
                    <div class="cierre-total-card">
                        <span class="cierre-total-label">💵 Efectivo neto esperado CUP</span>
                        <span class="cierre-total-valor ${datos.efectivoNetoCUP >= 0 ? 'texto-exito' : 'texto-peligro'}">${formatearMoneda(datos.efectivoNetoCUP, 'CUP')}</span>
                        <span class="cierre-total-formula">= Ventas efectivo − Devoluciones efectivo + Cobros efectivo</span>
                    </div>
                </div>

                <div class="form-group">
                    <label>Notas del cierre (opcional)</label>
                    <textarea id="cierre-notas" rows="2" placeholder="Observaciones del día, incidencias, diferencias detectadas..."></textarea>
                </div>

                <div class="detalle-info detalle-info-1col">
                    <div><span class="texto-suave">Usuario que cierra:</span> <strong>${escaparHtml(usuario)}</strong></div>
                    <div><span class="texto-suave">Fecha y hora:</span> ${formatearFechaHora(new Date())}</div>
                </div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="btn-confirmar-cierre">✅ Confirmar cierre de caja</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-confirmar-cierre').addEventListener('click', () => {
        const notas = document.getElementById('cierre-notas').value.trim();

        const nuevoCierre = {
            id: generarId(),
            fecha,
            fecha_cierre: new Date().toISOString(),
            usuario,
            ventas: {
                cantidad: datos.ventasDia.length,
                por_moneda: {
                    USD: { ...ventasUSD },
                    CUP: { ...ventasCUP }
                }
            },
            cobros_fiados: {
                cantidad: datos.cobros.cobros.length,
                por_metodo: {
                    efectivo: { ...cobEf },
                    transferencia: { ...cobTr }
                },
                total_USD: datos.cobros.totalUSD,
                total_CUP: datos.cobros.totalCUP
            },
            devoluciones: {
                cantidad: datos.devolucionesDia.length,
                por_metodo: {
                    efectivo: { ...devEf },
                    saldo_favor: { ...devSF },
                    reducir_deuda: { ...devRD }
                },
                total_USD: datos.devolucionesTotalUSD,
                total_CUP: datos.devolucionesTotalCUP
            },
            efectivo_neto: {
                USD: datos.efectivoNetoUSD,
                CUP: datos.efectivoNetoCUP
            },
            ventas_anuladas: datos.ventasAnuladasDia,
            notas,
            creado_en: new Date().toISOString()
        };

        agregarItem(COLECCIONES.CIERRES, nuevoCierre);
        cierresCache = obtenerLista(COLECCIONES.CIERRES);
        modal.remove();

        const container = document.getElementById('contenido');
        if (container) render(container);

        alert(`✅ Cierre de caja de ${formatearFecha(fecha)} registrado correctamente.`);
    });
}

/* ============================================================
   VER CIERRE
   ============================================================ */

function verCierre(id) {
    const cierre = cierresCache.find(c => c.id === id);
    if (!cierre) return;

    const vUSD = cierre.ventas?.por_moneda?.USD || {};
    const vCUP = cierre.ventas?.por_moneda?.CUP || {};
    const dEf = cierre.devoluciones?.por_metodo?.efectivo || { USD: 0, CUP: 0, cantidad: 0 };
    const dSF = cierre.devoluciones?.por_metodo?.saldo_favor || { USD: 0, CUP: 0, cantidad: 0 };
    const dRD = cierre.devoluciones?.por_metodo?.reducir_deuda || { USD: 0, CUP: 0, cantidad: 0 };
    const cEf = cierre.cobros_fiados?.por_metodo?.efectivo || { USD: 0, CUP: 0, cantidad: 0 };
    const cTr = cierre.cobros_fiados?.por_metodo?.transferencia || { USD: 0, CUP: 0, cantidad: 0 };
    const hayCobros = (cierre.cobros_fiados?.cantidad || 0) > 0;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>Cierre del ${formatearFecha(cierre.fecha)}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="detalle-info">
                    <div><span class="texto-suave">Usuario:</span> ${escaparHtml(cierre.usuario || '—')}</div>
                    <div><span class="texto-suave">Fecha cierre:</span> ${formatearFechaHora(cierre.fecha_cierre)}</div>
                </div>

                <h4 class="seccion-titulo mt-4">Ventas (${cierre.ventas?.cantidad || 0})</h4>
                <table class="tabla">
                    <thead><tr><th>Método</th><th class="texto-right">USD</th><th class="texto-right">CUP</th></tr></thead>
                    <tbody>
                        <tr><td>💵 Efectivo</td><td class="texto-right">${formatearMoneda(vUSD.efectivo || 0, 'USD')}</td><td class="texto-right">${formatearMoneda(vCUP.efectivo || 0, 'CUP')}</td></tr>
                        <tr><td>🏦 Transferencia</td><td class="texto-right">${formatearMoneda(vUSD.transferencia || 0, 'USD')}</td><td class="texto-right">${formatearMoneda(vCUP.transferencia || 0, 'CUP')}</td></tr>
                        <tr><td>📝 Fiado</td><td class="texto-right">${formatearMoneda(vUSD.fiado || 0, 'USD')}</td><td class="texto-right">${formatearMoneda(vCUP.fiado || 0, 'CUP')}</td></tr>
                        <tr style="border-top: 2px solid var(--color-borde-fuerte);">
                            <td><strong>TOTAL</strong></td>
                            <td class="texto-right negrita">${formatearMoneda(vUSD.total || 0, 'USD')}</td>
                            <td class="texto-right negrita">${formatearMoneda(vCUP.total || 0, 'CUP')}</td>
                        </tr>
                    </tbody>
                </table>

                ${hayCobros ? `
                    <h4 class="seccion-titulo mt-4">Cobros de fiados (${cierre.cobros_fiados.cantidad})</h4>
                    <table class="tabla">
                        <thead><tr><th>Método</th><th class="texto-center">Cant.</th><th class="texto-right">USD</th><th class="texto-right">CUP</th></tr></thead>
                        <tbody>
                            <tr><td>💵 Efectivo</td><td class="texto-center">${cEf.cantidad}</td><td class="texto-right">${formatearMoneda(cEf.USD, 'USD')}</td><td class="texto-right">${formatearMoneda(cEf.CUP, 'CUP')}</td></tr>
                            <tr><td>🏦 Transferencia</td><td class="texto-center">${cTr.cantidad}</td><td class="texto-right">${formatearMoneda(cTr.USD, 'USD')}</td><td class="texto-right">${formatearMoneda(cTr.CUP, 'CUP')}</td></tr>
                        </tbody>
                    </table>
                ` : ''}

                <h4 class="seccion-titulo mt-4">Devoluciones (${cierre.devoluciones?.cantidad || 0})</h4>
                <table class="tabla">
                    <thead><tr><th>Método</th><th class="texto-center">Cant.</th><th class="texto-right">USD</th><th class="texto-right">CUP</th></tr></thead>
                    <tbody>
                        <tr><td>💵 Efectivo</td><td class="texto-center">${dEf.cantidad}</td><td class="texto-right">${formatearMoneda(dEf.USD, 'USD')}</td><td class="texto-right">${formatearMoneda(dEf.CUP, 'CUP')}</td></tr>
                        <tr><td>📋 Saldo a favor</td><td class="texto-center">${dSF.cantidad}</td><td class="texto-right">${formatearMoneda(dSF.USD, 'USD')}</td><td class="texto-right">${formatearMoneda(dSF.CUP, 'CUP')}</td></tr>
                        <tr><td>📝 Reducir deuda</td><td class="texto-center">${dRD.cantidad}</td><td class="texto-right">${formatearMoneda(dRD.USD, 'USD')}</td><td class="texto-right">${formatearMoneda(dRD.CUP, 'CUP')}</td></tr>
                    </tbody>
                </table>

                <div class="cierre-totales-destacados mt-4">
                    <div class="cierre-total-card">
                        <span class="cierre-total-label">💵 Efectivo neto USD</span>
                        <span class="cierre-total-valor ${(cierre.efectivo_neto?.USD || 0) >= 0 ? 'texto-exito' : 'texto-peligro'}">${formatearMoneda(cierre.efectivo_neto?.USD || 0, 'USD')}</span>
                    </div>
                    <div class="cierre-total-card">
                        <span class="cierre-total-label">💵 Efectivo neto CUP</span>
                        <span class="cierre-total-valor ${(cierre.efectivo_neto?.CUP || 0) >= 0 ? 'texto-exito' : 'texto-peligro'}">${formatearMoneda(cierre.efectivo_neto?.CUP || 0, 'CUP')}</span>
                    </div>
                </div>

                ${cierre.notas ? `
                    <h4 class="seccion-titulo mt-4">Notas</h4>
                    <div class="alerta alerta-info">
                        <span>${escaparHtml(cierre.notas)}</span>
                    </div>
                ` : ''}

                ${cierre.ventas_anuladas > 0 ? `
                    <p class="texto-suave mt-4">ℹ ${cierre.ventas_anuladas} venta(s) anulada(s) ese día (no incluidas en totales).</p>
                ` : ''}
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" id="btn-imprimir-cierre">🖨 Imprimir Reporte Z</button>
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cerrar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-imprimir-cierre').addEventListener('click', () => {
        modal.remove();
        imprimirCierre(id);
    });
}

/* ============================================================
   REABRIR CIERRE
   ============================================================ */

function reabrirCierre(id) {
    const cierre = cierresCache.find(c => c.id === id);
    if (!cierre) return;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-sm">
            <div class="modal-header">
                <h3>Reabrir cierre</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <p>¿Reabrir el cierre del <strong>${formatearFecha(cierre.fecha)}</strong>?</p>
                <p class="texto-suave mt-2">El registro del cierre será eliminado. Las ventas y devoluciones <strong>no se borran</strong>, solo el registro de cierre.</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-danger" id="btn-confirmar-reabrir">Reabrir</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('btn-confirmar-reabrir').addEventListener('click', () => {
        eliminarItem(COLECCIONES.CIERRES, id);
        cierresCache = obtenerLista(COLECCIONES.CIERRES);
        modal.remove();
        const container = document.getElementById('contenido');
        if (container) render(container);
    });
}

/* ============================================================
   IMPRIMIR REPORTE Z
   ============================================================ */

function imprimirCierre(id) {
    const cierre = cierresCache.find(c => c.id === id);
    if (!cierre) return;

    const configFactura = obtener('factura_config', {});
    const nombreNegocio = configFactura.nombre_negocio || 'Mi Almacén';
    const direccion = configFactura.direccion || '';
    const telefono = configFactura.telefono || '';
    const email = configFactura.email || '';

    const vUSD = cierre.ventas?.por_moneda?.USD || {};
    const vCUP = cierre.ventas?.por_moneda?.CUP || {};
    const dEf = cierre.devoluciones?.por_metodo?.efectivo || { USD: 0, CUP: 0, cantidad: 0 };
    const dSF = cierre.devoluciones?.por_metodo?.saldo_favor || { USD: 0, CUP: 0, cantidad: 0 };
    const dRD = cierre.devoluciones?.por_metodo?.reducir_deuda || { USD: 0, CUP: 0, cantidad: 0 };
    const cEf = cierre.cobros_fiados?.por_metodo?.efectivo || { USD: 0, CUP: 0, cantidad: 0 };
    const cTr = cierre.cobros_fiados?.por_metodo?.transferencia || { USD: 0, CUP: 0, cantidad: 0 };
    const hayCobros = (cierre.cobros_fiados?.cantidad || 0) > 0;

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>Cierre ${cierre.fecha}</title>
    <style>
        @page { size: 80mm auto; margin: 3mm; }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Courier New', monospace;
            font-size: 9pt;
            color: #000;
            background: #fff;
            width: 74mm;
            padding: 3mm;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .header { text-align: center; margin-bottom: 6px; }
        .negocio { font-size: 12pt; font-weight: 900; letter-spacing: 0.02em; }
        .info { font-size: 8pt; line-height: 1.3; }
        .titulo { font-size: 11pt; font-weight: 900; letter-spacing: 0.05em; margin: 6px 0; text-align: center; }
        .sep { border-top: 1px dashed #000; margin: 6px 0; }
        .sep-solid { border-top: 1px solid #000; margin: 4px 0; }
        .linea { display: flex; justify-content: space-between; font-size: 9pt; padding: 1px 0; }
        .linea-titulo { font-weight: 700; font-size: 9pt; padding-top: 3px; }
        .linea-total { font-size: 11pt; font-weight: 900; padding-top: 4px; border-top: 1px solid #000; margin-top: 4px; }
        .linea-grande { font-size: 13pt; font-weight: 900; text-align: center; padding: 6px 0; }
        .subtitulo { font-size: 10pt; font-weight: 700; margin: 6px 0 3px; letter-spacing: 0.04em; }
        .notas { margin-top: 6px; padding: 4px; border: 1px dashed #000; font-size: 8pt; font-style: italic; }
        .footer { margin-top: 8px; text-align: center; font-size: 7pt; }
        .print-controls {
            position: fixed; top: 8px; right: 8px;
            background: #fff; border: 1px solid #ccc; padding: 8px; border-radius: 6px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        }
        .print-controls button {
            padding: 6px 12px; font-family: system-ui, sans-serif; font-size: 12px; font-weight: 600;
            background: #2563eb; color: #fff; border: none; border-radius: 4px; cursor: pointer;
        }
        @media print { .print-controls { display: none; } }
    </style>
</head>
<body>
    <div class="print-controls">
        <button onclick="window.print()">🖨 Imprimir</button>
    </div>

    <div class="header">
        <div class="negocio">${escaparHtml(nombreNegocio)}</div>
        ${direccion ? `<div class="info">${escaparHtml(direccion)}</div>` : ''}
        ${telefono ? `<div class="info">Tel: ${escaparHtml(telefono)}</div>` : ''}
        ${email ? `<div class="info">${escaparHtml(email)}</div>` : ''}
    </div>

    <div class="sep"></div>

    <div class="titulo">CIERRE DE CAJA</div>
    <div style="text-align:center; font-size: 10pt; font-weight: 700;">${formatearFecha(cierre.fecha)}</div>

    <div class="sep"></div>

    <div class="linea"><span>Usuario:</span><span>${escaparHtml(cierre.usuario || '—')}</span></div>
    <div class="linea"><span>Fecha cierre:</span><span>${formatearFechaHora(cierre.fecha_cierre)}</span></div>

    <div class="sep"></div>
    <div class="subtitulo">📊 VENTAS (${cierre.ventas?.cantidad || 0})</div>

    ${(vUSD.efectivo || 0) > 0 ? `<div class="linea"><span>Efectivo USD:</span><span>${formatearMoneda(vUSD.efectivo, 'USD')}</span></div>` : ''}
    ${(vUSD.transferencia || 0) > 0 ? `<div class="linea"><span>Transf. USD:</span><span>${formatearMoneda(vUSD.transferencia, 'USD')}</span></div>` : ''}
    ${(vUSD.fiado || 0) > 0 ? `<div class="linea"><span>Fiado USD:</span><span>${formatearMoneda(vUSD.fiado, 'USD')}</span></div>` : ''}
    ${(vUSD.total || 0) > 0 ? `<div class="linea linea-titulo"><span>Subtotal USD:</span><span>${formatearMoneda(vUSD.total, 'USD')}</span></div>` : ''}

    ${(vCUP.efectivo || 0) > 0 ? `<div class="linea"><span>Efectivo CUP:</span><span>${formatearMoneda(vCUP.efectivo, 'CUP')}</span></div>` : ''}
    ${(vCUP.transferencia || 0) > 0 ? `<div class="linea"><span>Transf. CUP:</span><span>${formatearMoneda(vCUP.transferencia, 'CUP')}</span></div>` : ''}
    ${(vCUP.fiado || 0) > 0 ? `<div class="linea"><span>Fiado CUP:</span><span>${formatearMoneda(vCUP.fiado, 'CUP')}</span></div>` : ''}
    ${(vCUP.total || 0) > 0 ? `<div class="linea linea-titulo"><span>Subtotal CUP:</span><span>${formatearMoneda(vCUP.total, 'CUP')}</span></div>` : ''}

    ${hayCobros ? `
        <div class="sep"></div>
        <div class="subtitulo">💵 COBROS DE FIADOS (${cierre.cobros_fiados.cantidad})</div>
        ${(cEf.USD || 0) > 0 ? `<div class="linea"><span>Efectivo USD:</span><span>${formatearMoneda(cEf.USD, 'USD')}</span></div>` : ''}
        ${(cEf.CUP || 0) > 0 ? `<div class="linea"><span>Efectivo CUP:</span><span>${formatearMoneda(cEf.CUP, 'CUP')}</span></div>` : ''}
        ${(cTr.USD || 0) > 0 ? `<div class="linea"><span>Transf. USD:</span><span>${formatearMoneda(cTr.USD, 'USD')}</span></div>` : ''}
        ${(cTr.CUP || 0) > 0 ? `<div class="linea"><span>Transf. CUP:</span><span>${formatearMoneda(cTr.CUP, 'CUP')}</span></div>` : ''}
    ` : ''}

    ${(cierre.devoluciones?.cantidad || 0) > 0 ? `
        <div class="sep"></div>
        <div class="subtitulo">↩ DEVOLUCIONES (${cierre.devoluciones?.cantidad || 0})</div>
        ${(dEf.USD || 0) > 0 ? `<div class="linea"><span>Efectivo USD:</span><span>${formatearMoneda(dEf.USD, 'USD')}</span></div>` : ''}
        ${(dEf.CUP || 0) > 0 ? `<div class="linea"><span>Efectivo CUP:</span><span>${formatearMoneda(dEf.CUP, 'CUP')}</span></div>` : ''}
        ${(dSF.USD || 0) > 0 ? `<div class="linea"><span>Saldo favor USD:</span><span>${formatearMoneda(dSF.USD, 'USD')}</span></div>` : ''}
        ${(dSF.CUP || 0) > 0 ? `<div class="linea"><span>Saldo favor CUP:</span><span>${formatearMoneda(dSF.CUP, 'CUP')}</span></div>` : ''}
        ${(dRD.USD || 0) > 0 ? `<div class="linea"><span>Reducir deuda USD:</span><span>${formatearMoneda(dRD.USD, 'USD')}</span></div>` : ''}
        ${(dRD.CUP || 0) > 0 ? `<div class="linea"><span>Reducir deuda CUP:</span><span>${formatearMoneda(dRD.CUP, 'CUP')}</span></div>` : ''}
    ` : ''}

    <div class="sep-solid"></div>
    <div class="subtitulo" style="text-align:center;">💵 EFECTIVO NETO EN CAJA</div>
    <div class="linea-grande">USD: ${formatearMoneda(cierre.efectivo_neto?.USD || 0, 'USD')}</div>
    <div class="linea-grande">CUP: ${formatearMoneda(cierre.efectivo_neto?.CUP || 0, 'CUP')}</div>

    ${cierre.notas ? `
        <div class="notas"><strong>Notas:</strong> ${escaparHtml(cierre.notas)}</div>
    ` : ''}

    ${(cierre.ventas_anuladas || 0) > 0 ? `
        <div class="info" style="text-align:center; margin-top: 6px;">
            ${cierre.ventas_anuladas} venta(s) anulada(s)
        </div>
    ` : ''}

    <div class="sep"></div>
    <div class="footer">
        Documento generado electrónicamente<br>
        ${formatearFechaHora(new Date())}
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
        alert('El navegador bloqueó la ventana. Permite ventanas emergentes para este sitio.');
        return;
    }
    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();
}