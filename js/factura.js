// Generador de facturas y tickets imprimibles
import { obtenerLista, guardar, obtener, COLECCIONES } from './storage.js';
import {
    formatearMoneda,
    formatearFechaHora,
    escaparHtml,
    escaparAtributo
} from './utils.js';
// Exponer obtenerConfiguracion globalmente para evitar ciclo de imports
import { obtenerConfiguracion } from './configuracion.js';
if (typeof window !== 'undefined') {
    window.__miAlmacenConfig = { obtenerConfiguracion };
}

const CLAVE_CONFIG = 'factura_config';

const CONFIG_DEFECTO = {
    nombre_negocio: 'Mi Almacén',
    eslogan: '',
    direccion: '',
    telefono: '',
    email: '',
    notas_pie: '¡Gracias por su compra!',
    formato: 'a4'
};

function obtenerConfig() {
    // Nueva fuente centralizada
    try {
        const { obtenerConfiguracion } = window.__miAlmacenConfig || {};
        if (obtenerConfiguracion) {
            const config = obtenerConfiguracion();
            return {
                nombre_negocio: config.negocio.nombre,
                eslogan: config.negocio.eslogan,
                direccion: config.negocio.direccion,
                telefono: config.negocio.telefono,
                email: config.negocio.email,
                notas_pie: config.negocio.notas_pie,
                formato: obtener(CLAVE_CONFIG, {})?.formato || 'a4'
            };
        }
    } catch { /* fallback */ }

    // Fallback: configuración antigua
    const guardada = obtener(CLAVE_CONFIG, null);
    if (!guardada || typeof guardada !== 'object') return { ...CONFIG_DEFECTO };
    return { ...CONFIG_DEFECTO, ...guardada };
}

function guardarConfig(config) {
    guardar(CLAVE_CONFIG, config);
}

export function abrirModalFactura(ventaId) {
    const ventas = obtenerLista(COLECCIONES.VENTAS);
    const venta = ventas.find(v => v.id === ventaId);
    if (!venta) {
        alert('Venta no encontrada.');
        return;
    }

    const config = obtenerConfig();

    // Si no hay datos del negocio configurados, forzar configuración primero
    if (!config.direccion && !config.telefono && !config.email) {
        abrirModalConfigFactura(() => abrirModalFactura(ventaId));
        return;
    }

    abrirModalPreview(venta, config);
}

function abrirModalPreview(venta, config) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>🖨 Imprimir factura ${escaparHtml(venta.numero)}</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div class="factura-opciones">
                    <div class="form-group">
                        <label>Formato de impresión</label>
                        <select id="fac-formato">
                            <option value="a4">Factura A4 (hoja completa)</option>
                            <option value="ticket">Ticket 80 mm (impresora térmica)</option>
                        </select>
                    </div>
                    <button type="button" class="btn btn-secondary-modal" id="fac-config">⚙ Configurar datos del negocio</button>
                </div>
                <div class="factura-preview-wrapper" id="fac-preview"></div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="fac-imprimir">🖨 Imprimir</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const selector = document.getElementById('fac-formato');
    selector.value = config.formato || 'a4';

    const renderPreview = () => {
        const preview = document.getElementById('fac-preview');
        preview.innerHTML = generarHTMLFactura(venta, config, selector.value);
    };

    selector.addEventListener('change', () => {
        config.formato = selector.value;
        guardarConfig(config);
        renderPreview();
    });

    document.getElementById('fac-config').addEventListener('click', () => {
        modal.remove();
        abrirModalConfigFactura(() => abrirModalFactura(venta.id));
    });

    document.getElementById('fac-imprimir').addEventListener('click', () => {
        imprimirFactura(venta, config, selector.value);
    });

    renderPreview();
}

function abrirModalConfigFactura(onGuardar) {
    const config = obtenerConfig();

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>⚙ Datos del negocio</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <form id="form-config-factura" class="modal-body">
                <p class="texto-suave" style="font-size:13px;">Esta información aparecerá en todas las facturas y tickets.</p>
                <div class="form-group">
                    <label>Nombre del negocio *</label>
                    <input type="text" name="nombre_negocio" required value="${escaparAtributo(config.nombre_negocio)}">
                </div>
                <div class="form-group">
                    <label>Eslogan (opcional)</label>
                    <input type="text" name="eslogan" value="${escaparAtributo(config.eslogan)}" placeholder="Ej: Distribución al por mayor">
                </div>
                <div class="form-group">
                    <label>Dirección</label>
                    <input type="text" name="direccion" value="${escaparAtributo(config.direccion)}" placeholder="Calle, número, ciudad">
                </div>
                <div class="form-fila">
                    <div class="form-group">
                        <label>Teléfono</label>
                        <input type="text" name="telefono" value="${escaparAtributo(config.telefono)}" placeholder="+53 5512 3456">
                    </div>
                    <div class="form-group">
                        <label>Email</label>
                        <input type="email" name="email" value="${escaparAtributo(config.email)}" placeholder="contacto@almacen.com">
                    </div>
                </div>
                <div class="form-group">
                    <label>Notas al pie</label>
                    <input type="text" name="notas_pie" value="${escaparAtributo(config.notas_pie)}">
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Guardar</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    document.getElementById('form-config-factura').addEventListener('submit', (e) => {
        e.preventDefault();
        const datos = Object.fromEntries(new FormData(e.target).entries());
        guardarConfig({ ...config, ...datos });
        modal.remove();
        if (typeof onGuardar === 'function') onGuardar();
    });
}

function generarHTMLFactura(venta, config, formato) {
    const esTicket = formato === 'ticket';

    const etiquetaPago = {
        efectivo: 'Efectivo',
        transferencia: 'Transferencia',
        fiado: 'Fiado'
    }[venta.metodo_pago] || venta.metodo_pago;

    if (esTicket) {
        return `
            <div class="ticket">
                <div class="ticket-header">
                    <div class="ticket-negocio">${escaparHtml(config.nombre_negocio)}</div>
                    ${config.eslogan ? `<div class="ticket-eslogan">${escaparHtml(config.eslogan)}</div>` : ''}
                    ${config.direccion ? `<div class="ticket-linea">${escaparHtml(config.direccion)}</div>` : ''}
                    ${config.telefono ? `<div class="ticket-linea">Tel: ${escaparHtml(config.telefono)}</div>` : ''}
                    ${config.email ? `<div class="ticket-linea">${escaparHtml(config.email)}</div>` : ''}
                </div>
                <div class="ticket-sep"></div>
                <div class="ticket-info">
                    <div><strong>Factura:</strong> ${escaparHtml(venta.numero)}</div>
                    <div><strong>Fecha:</strong> ${formatearFechaHora(venta.fecha)}</div>
                    <div><strong>Cliente:</strong> ${escaparHtml(venta.cliente || 'Mostrador')}</div>
                    <div><strong>Pago:</strong> ${etiquetaPago}</div>
                </div>
                <div class="ticket-sep"></div>
                <table class="ticket-tabla">
                    <thead>
                        <tr>
                            <th style="text-align:left;">Prod</th>
                            <th style="text-align:center;">Cant</th>
                            <th style="text-align:right;">Importe</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${venta.items.map(i => `
                            <tr>
                                <td>${escaparHtml(i.codigo)} - ${escaparHtml(i.nombre)}</td>
                                <td style="text-align:center;">${i.cantidad}</td>
                                <td style="text-align:right;">${formatearMoneda(i.subtotal, venta.moneda)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                <div class="ticket-sep"></div>
                <div class="ticket-totales">
                    <div><span>Subtotal:</span><span>${formatearMoneda(venta.subtotal, venta.moneda)}</span></div>
                    ${venta.descuento > 0 ? `<div><span>Descuento:</span><span>- ${formatearMoneda(venta.descuento, venta.moneda)}</span></div>` : ''}
                    <div class="ticket-total-final"><span>TOTAL:</span><span>${formatearMoneda(venta.total, venta.moneda)}</span></div>
                </div>
                ${config.notas_pie ? `<div class="ticket-sep"></div><div class="ticket-pie">${escaparHtml(config.notas_pie)}</div>` : ''}
            </div>
        `;
    }

    return `
        <div class="factura-a4">
            <div class="fac-header">
                <div class="fac-header-izq">
                    <div class="fac-negocio">${escaparHtml(config.nombre_negocio)}</div>
                    ${config.eslogan ? `<div class="fac-eslogan">${escaparHtml(config.eslogan)}</div>` : ''}
                    <div class="fac-datos">
                        ${config.direccion ? `<div>${escaparHtml(config.direccion)}</div>` : ''}
                        ${config.telefono ? `<div>Tel: ${escaparHtml(config.telefono)}</div>` : ''}
                        ${config.email ? `<div>${escaparHtml(config.email)}</div>` : ''}
                    </div>
                </div>
                <div class="fac-header-der">
                    <div class="fac-titulo">FACTURA</div>
                    <div class="fac-numero">${escaparHtml(venta.numero)}</div>
                    <div class="fac-fecha">${formatearFechaHora(venta.fecha)}</div>
                </div>
            </div>

            <div class="fac-cliente">
                <div class="fac-cliente-titulo">Cliente</div>
                <div class="fac-cliente-nombre">${escaparHtml(venta.cliente || 'Cliente mostrador')}</div>
                <div class="fac-cliente-info">
                    <div><span>Método de pago:</span> <strong>${etiquetaPago}</strong></div>
                    <div><span>Moneda:</span> <strong>${venta.moneda}</strong></div>
                </div>
            </div>

            <table class="fac-tabla">
                <thead>
                    <tr>
                        <th style="width:12%;">Código</th>
                        <th style="width:48%;">Producto</th>
                        <th style="width:10%; text-align:center;">Cant.</th>
                        <th style="width:15%; text-align:right;">Precio</th>
                        <th style="width:15%; text-align:right;">Subtotal</th>
                    </tr>
                </thead>
                <tbody>
                    ${venta.items.map(i => `
                        <tr>
                            <td>${escaparHtml(i.codigo)}</td>
                            <td>${escaparHtml(i.nombre)}</td>
                            <td style="text-align:center;">${i.cantidad}</td>
                            <td style="text-align:right;">${formatearMoneda(i.precio_unitario, venta.moneda)}</td>
                            <td style="text-align:right;">${formatearMoneda(i.subtotal, venta.moneda)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <div class="fac-totales">
                <div class="fac-totales-lista">
                    <div class="fac-total-linea">
                        <span>Subtotal:</span>
                        <span>${formatearMoneda(venta.subtotal, venta.moneda)}</span>
                    </div>
                    ${venta.descuento > 0 ? `
                        <div class="fac-total-linea">
                            <span>Descuento:</span>
                            <span>- ${formatearMoneda(venta.descuento, venta.moneda)}</span>
                        </div>
                    ` : ''}
                    <div class="fac-total-linea fac-total-final">
                        <span>TOTAL:</span>
                        <span>${formatearMoneda(venta.total, venta.moneda)}</span>
                    </div>
                </div>
            </div>

            ${config.notas_pie ? `<div class="fac-pie">${escaparHtml(config.notas_pie)}</div>` : ''}

            <div class="fac-footer-print">
                Documento generado electrónicamente · ${escaparHtml(config.nombre_negocio)}
            </div>
        </div>
    `;
}

function imprimirFactura(venta, config, formato) {
    const esTicket = formato === 'ticket';
    const contenido = generarHTMLFactura(venta, config, formato);

    const estilosBase = `
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
            color: #0f172a;
            background: #fff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
    `;

    const estilosA4 = `
        @page { size: A4; margin: 15mm; }
        body { font-size: 10pt; }
        .factura-a4 { max-width: 100%; }
        .fac-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            padding-bottom: 20px;
            border-bottom: 3px solid #1e3a8a;
            margin-bottom: 24px;
        }
        .fac-negocio {
            font-size: 22pt;
            font-weight: 800;
            color: #1e3a8a;
            letter-spacing: -0.02em;
            line-height: 1.1;
        }
        .fac-eslogan {
            font-size: 10pt;
            color: #64748b;
            margin-top: 4px;
        }
        .fac-datos {
            font-size: 9pt;
            color: #475569;
            margin-top: 10px;
            line-height: 1.5;
        }
        .fac-header-der { text-align: right; }
        .fac-titulo {
            font-size: 16pt;
            font-weight: 800;
            color: #1e3a8a;
            letter-spacing: 0.05em;
        }
        .fac-numero {
            font-size: 13pt;
            font-weight: 700;
            color: #0f172a;
            margin-top: 4px;
        }
        .fac-fecha {
            font-size: 9.5pt;
            color: #64748b;
            margin-top: 4px;
        }
        .fac-cliente {
            background: #f8fafc;
            border-left: 4px solid #1e3a8a;
            padding: 12px 16px;
            margin-bottom: 20px;
            border-radius: 4px;
        }
        .fac-cliente-titulo {
            font-size: 8pt;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #64748b;
            font-weight: 700;
            margin-bottom: 4px;
        }
        .fac-cliente-nombre {
            font-size: 12pt;
            font-weight: 700;
            color: #0f172a;
            margin-bottom: 6px;
        }
        .fac-cliente-info {
            display: flex;
            gap: 24px;
            font-size: 9pt;
            color: #475569;
        }
        .fac-cliente-info strong { color: #0f172a; }
        .fac-tabla {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 20px;
        }
        .fac-tabla th {
            background: #1e3a8a;
            color: #fff;
            font-size: 9pt;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            padding: 10px 8px;
            text-align: left;
        }
        .fac-tabla td {
            padding: 9px 8px;
            border-bottom: 1px solid #e2e8f0;
            font-size: 10pt;
            vertical-align: top;
        }
        .fac-tabla tbody tr:last-child td { border-bottom: 2px solid #1e3a8a; }
        .fac-totales {
            display: flex;
            justify-content: flex-end;
            margin-bottom: 24px;
        }
        .fac-totales-lista { min-width: 260px; }
        .fac-total-linea {
            display: flex;
            justify-content: space-between;
            padding: 6px 0;
            font-size: 10pt;
            color: #475569;
        }
        .fac-total-final {
            border-top: 2px solid #1e3a8a;
            margin-top: 6px;
            padding-top: 10px;
            font-size: 13pt;
            font-weight: 800;
            color: #1e3a8a;
        }
        .fac-pie {
            text-align: center;
            padding: 16px;
            background: #f8fafc;
            border-radius: 4px;
            font-size: 10pt;
            color: #475569;
            font-style: italic;
            margin-bottom: 16px;
        }
        .fac-footer-print {
            text-align: center;
            font-size: 8pt;
            color: #94a3b8;
            padding-top: 16px;
            border-top: 1px solid #e2e8f0;
        }
    `;

    const estilosTicket = `
        @page { size: 80mm auto; margin: 3mm; }
        body {
            font-family: 'Courier New', monospace;
            font-size: 9pt;
            width: 74mm;
        }
        .ticket { width: 100%; }
        .ticket-header { text-align: center; }
        .ticket-negocio {
            font-size: 13pt;
            font-weight: 900;
            letter-spacing: 0.03em;
            margin-bottom: 2px;
        }
        .ticket-eslogan {
            font-size: 8pt;
            font-style: italic;
            margin-bottom: 4px;
        }
        .ticket-linea {
            font-size: 8pt;
            line-height: 1.3;
        }
        .ticket-sep {
            border-top: 1px dashed #000;
            margin: 6px 0;
        }
        .ticket-info {
            font-size: 8pt;
            line-height: 1.5;
        }
        .ticket-tabla {
            width: 100%;
            border-collapse: collapse;
            font-size: 8pt;
        }
        .ticket-tabla th {
            font-weight: 700;
            border-bottom: 1px solid #000;
            padding: 2px 0;
            font-size: 7.5pt;
        }
        .ticket-tabla td {
            padding: 2px 0;
            vertical-align: top;
            font-size: 8pt;
        }
        .ticket-totales { font-size: 9pt; }
        .ticket-totales > div {
            display: flex;
            justify-content: space-between;
            padding: 1px 0;
        }
        .ticket-total-final {
            font-size: 11pt;
            font-weight: 900;
            border-top: 1px solid #000;
            padding-top: 4px !important;
            margin-top: 4px;
        }
        .ticket-pie {
            text-align: center;
            font-size: 8pt;
            font-style: italic;
            margin-top: 4px;
        }
    `;

    const estilos = esTicket ? estilosTicket : estilosA4;

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>${esTicket ? 'Ticket' : 'Factura'} ${escaparHtml(venta.numero)}</title>
    <style>${estilosBase}${estilos}
    .print-controls {
        position: fixed;
        top: 12px;
        right: 12px;
        z-index: 9999;
        background: #fff;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 8px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
        font-family: 'Inter', sans-serif;
    }
    .print-controls button {
        padding: 8px 16px;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        border: none;
        border-radius: 6px;
        background: #2563eb;
        color: #fff;
        cursor: pointer;
    }
    .print-controls button:hover { background: #1d4ed8; }
    @media print { .print-controls { display: none; } }
    </style>
</head>
<body>
    <div class="print-controls">
        <button onclick="window.print()">🖨 Imprimir de nuevo</button>
    </div>
    ${contenido}
    <script>
        window.addEventListener('load', function() {
            setTimeout(function() { window.print(); }, 300);
        });
    <\/script>
</body>
</html>`;

    const ventana = window.open('', '_blank');
    if (!ventana) {
        alert('El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para este sitio.');
        return;
    }
    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();
}