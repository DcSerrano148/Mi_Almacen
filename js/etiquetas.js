// Módulo de etiquetas imprimibles
import { obtenerLista, guardar, obtener, COLECCIONES } from './storage.js';
import { formatearMoneda, escaparHtml, escaparAtributo } from './utils.js';
import { calcularMejorPrecio } from './modules/ofertas.js';

const CLAVE_CONFIG = 'etiquetas_config';

const CONFIG_DEFECTO = {
    tamano: 'mediana',
    campos: {
        codigo: true,
        nombre: true,
        precio: true,
        categoria: true,
        unidad: true
    },
    bordeCorte: true
};

function obtenerConfig() {
    const guardada = obtener(CLAVE_CONFIG, null);
    if (!guardada || typeof guardada !== 'object') return { ...CONFIG_DEFECTO };
    return {
        tamano: guardada.tamano || CONFIG_DEFECTO.tamano,
        campos: { ...CONFIG_DEFECTO.campos, ...(guardada.campos || {}) },
        bordeCorte: guardada.bordeCorte !== undefined ? guardada.bordeCorte : true
    };
}

function guardarConfig(config) {
    guardar(CLAVE_CONFIG, config);
}

export function abrirModalEtiquetas(productoIdInicial = null) {
    const productos = obtenerLista(COLECCIONES.PRODUCTOS);
    if (productos.length === 0) {
        alert('Primero debes registrar productos en el Inventario.');
        return;
    }

    const config = obtenerConfig();
    const state = {
        seleccionados: [],
        tamano: config.tamano,
        campos: { ...config.campos },
        bordeCorte: config.bordeCorte
    };

    if (productoIdInicial) {
        const existe = productos.find(p => p.id === productoIdInicial);
        if (existe) {
            state.seleccionados.push({ producto_id: productoIdInicial, cantidad: 1 });
        }
    }

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-lg">
            <div class="modal-header">
                <h3>🏷 Imprimir etiquetas</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">

                <div class="form-fila">
                    <div class="form-group">
                        <label>Tamaño de etiqueta</label>
                        <select id="etq-tamano">
                            <option value="pequeña">Pequeña · 45×28 mm</option>
                            <option value="mediana">Mediana · 65×38 mm</option>
                            <option value="grande">Grande · 95×55 mm</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Campos visibles</label>
                        <div class="etq-campos">
                            <label class="check-inline"><input type="checkbox" data-campo="codigo"> Código</label>
                            <label class="check-inline"><input type="checkbox" data-campo="nombre"> Nombre</label>
                            <label class="check-inline"><input type="checkbox" data-campo="precio"> Precio</label>
                            <label class="check-inline"><input type="checkbox" data-campo="categoria"> Categoría</label>
                            <label class="check-inline"><input type="checkbox" data-campo="unidad"> Unidad</label>
                        </div>
                    </div>
                </div>

                <div class="form-group">
                    <label class="checkbox-label">
                        <input type="checkbox" id="etq-borde">
                        Borde de corte punteado (para recortar)
                    </label>
                </div>

                <div>
                    <div class="encabezado-tabla" style="margin-top: 8px;">
                        <h4>Productos a etiquetar</h4>
                        <button type="button" class="btn btn-secondary-modal" id="etq-agregar">+ Agregar producto</button>
                    </div>

                    <div class="buscador-productos" id="etq-buscador-wrap" style="display:none; margin-bottom: 12px;">
                        <input type="text" id="etq-buscador" placeholder="Buscar por código o nombre..." class="busqueda-input" autocomplete="off">
                        <div id="etq-resultados" class="resultados-productos"></div>
                    </div>

                    <div id="etq-lista"></div>
                </div>

            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-primary" id="etq-generar">🖨 Generar e imprimir</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn =>
        btn.addEventListener('click', () => modal.remove())
    );
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    // -- Controles --
    const selectTamano = modal.querySelector('#etq-tamano');
    const checkBorde = modal.querySelector('#etq-borde');
    const checkCampos = modal.querySelectorAll('[data-campo]');
    const btnAgregar = modal.querySelector('#etq-agregar');
    const buscadorWrap = modal.querySelector('#etq-buscador-wrap');
    const buscadorInput = modal.querySelector('#etq-buscador');
    const resultadosBox = modal.querySelector('#etq-resultados');

    selectTamano.value = state.tamano;
    checkBorde.checked = state.bordeCorte;
    checkCampos.forEach(chk => { chk.checked = !!state.campos[chk.dataset.campo]; });

    selectTamano.addEventListener('change', (e) => { state.tamano = e.target.value; });
    checkBorde.addEventListener('change', (e) => { state.bordeCorte = e.target.checked; });
    checkCampos.forEach(chk => {
        chk.addEventListener('change', (e) => {
            state.campos[chk.dataset.campo] = e.target.checked;
        });
    });

    // -- Buscador de productos --
    btnAgregar.addEventListener('click', () => {
        const visible = buscadorWrap.style.display !== 'none';
        buscadorWrap.style.display = visible ? 'none' : 'block';
        if (!visible) {
            buscadorInput.value = '';
            resultadosBox.innerHTML = '';
            resultadosBox.classList.remove('visible');
            buscadorInput.focus();
        }
    });

    buscadorInput.addEventListener('input', () => {
        const q = buscadorInput.value.toLowerCase().trim();
        if (q.length < 2) {
            resultadosBox.innerHTML = '';
            resultadosBox.classList.remove('visible');
            return;
        }
        const matches = productos.filter(p =>
            (p.codigo || '').toLowerCase().includes(q) ||
            (p.nombre || '').toLowerCase().includes(q)
        ).slice(0, 8);

        if (matches.length === 0) {
            resultadosBox.innerHTML = '<div class="resultado-vacio">Sin resultados</div>';
        } else {
            resultadosBox.innerHTML = matches.map(p => `
                <div class="resultado-item" data-id="${escaparAtributo(p.id)}">
                    <div><strong>${escaparHtml(p.codigo)}</strong> — ${escaparHtml(p.nombre)}</div>
                    <div class="resultado-meta">
                        ${escaparHtml(p.categoria || 'Sin categoría')} · Stock: ${p.stock_actual}
                    </div>
                </div>
            `).join('');
        }
        resultadosBox.classList.add('visible');

        resultadosBox.querySelectorAll('.resultado-item').forEach(el => {
            el.addEventListener('click', () => {
                agregarProducto(el.dataset.id);
                buscadorInput.value = '';
                resultadosBox.innerHTML = '';
                resultadosBox.classList.remove('visible');
                buscadorInput.focus();
            });
        });
    });

    // -- Estado de la lista de seleccionados --
    function agregarProducto(productoId) {
        const existente = state.seleccionados.find(s => s.producto_id === productoId);
        if (existente) {
            existente.cantidad += 1;
        } else {
            state.seleccionados.push({ producto_id: productoId, cantidad: 1 });
        }
        renderLista();
    }

    function renderLista() {
        const cont = modal.querySelector('#etq-lista');
        if (state.seleccionados.length === 0) {
            cont.innerHTML = `
                <div class="tarjeta-vacia" style="padding: 28px 16px;">
                    <span>Agrega productos con el botón "+ Agregar producto".</span>
                </div>
            `;
            return;
        }

        const totalEtiquetas = state.seleccionados.reduce((s, x) => s + x.cantidad, 0);

        const filas = state.seleccionados.map((sel, idx) => {
            const p = productos.find(x => x.id === sel.producto_id);
            if (!p) return '';
            return `
                <tr>
                    <td>
                        <strong>${escaparHtml(p.codigo)}</strong><br>
                        <small class="texto-suave">${escaparHtml(p.nombre)}</small>
                    </td>
                    <td>
                        <input type="number" class="qty-input" min="1" value="${sel.cantidad}" data-idx="${idx}">
                    </td>
                    <td>${sel.cantidad}</td>
                    <td>
                        <button class="btn-icono btn-icono-peligro" data-remove="${idx}" type="button" title="Quitar">✕</button>
                    </td>
                </tr>
            `;
        }).join('');

        cont.innerHTML = `
            <table class="tabla">
                <thead><tr><th>Producto</th><th>Cantidad</th><th>Etiquetas</th><th></th></tr></thead>
                <tbody>${filas}</tbody>
            </table>
            <p class="texto-suave" style="text-align:right; font-size:13px; margin-top:10px;">
                Total: <strong style="color: var(--color-texto);">${totalEtiquetas}</strong> etiqueta(s)
            </p>
        `;

        cont.querySelectorAll('.qty-input').forEach(input => {
            input.addEventListener('change', (e) => {
                const idx = Number(e.target.dataset.idx);
                let v = Number(e.target.value);
                if (!v || v < 1) v = 1;
                state.seleccionados[idx].cantidad = v;
                renderLista();
            });
        });

        cont.querySelectorAll('[data-remove]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.seleccionados.splice(Number(btn.dataset.remove), 1);
                renderLista();
            });
        });
    }

    renderLista();

    // -- Generar impresión --
    modal.querySelector('#etq-generar').addEventListener('click', () => {
        if (state.seleccionados.length === 0) {
            alert('Agrega al menos un producto para imprimir.');
            return;
        }
        generarImpresion(state, productos);
    });
}

function generarImpresion(state, productos) {
    // Expandir la selección en etiquetas individuales
    const etiquetas = [];
    state.seleccionados.forEach(sel => {
        const p = productos.find(x => x.id === sel.producto_id);
        if (!p) return;

        let precioActual = Number(p.precio_mayorista) || 0;
        let precioOriginal = precioActual;
        let tieneOferta = false;
        try {
            const calc = calcularMejorPrecio(p, 1);
            precioActual = calc.precio_final;
            precioOriginal = calc.precio_original;
            tieneOferta = !!calc.oferta && precioActual < precioOriginal;
        } catch { /* ignorar */ }

        for (let i = 0; i < sel.cantidad; i++) {
            etiquetas.push({
                codigo: p.codigo || '',
                nombre: p.nombre || '',
                categoria: p.categoria || '',
                unidad: p.unidad_medida || 'u',
                precio_actual: precioActual,
                precio_original: precioOriginal,
                tiene_oferta: tieneOferta,
                moneda: p.moneda || 'CUP'
            });
        }
    });

    if (etiquetas.length === 0) {
        alert('No hay etiquetas para imprimir.');
        return;
    }

    const tamañoCSS = {
        pequeña: { w: '45mm', h: '28mm', nom: 8, precio: 11 },
        mediana: { w: '65mm', h: '38mm', nom: 9, precio: 13 },
        grande: { w: '95mm', h: '55mm', nom: 11, precio: 16 }
    }[state.tamano] || { w: '65mm', h: '38mm', nom: 9, precio: 13 };

    const campos = state.campos;
    const bordeCSS = state.bordeCorte ? 'border-color: #94a3b8;' : 'border-color: transparent;';

    const etiquetasHTML = etiquetas.map(l => {
        const partes = [];
        if (campos.codigo && l.codigo) {
            partes.push(`<div class="etq-cod">${escaparHtml(l.codigo)}</div>`);
        }
        if (campos.categoria && l.categoria) {
            partes.push(`<div class="etq-cat">${escaparHtml(l.categoria)}</div>`);
        }
        if (campos.nombre) {
            partes.push(`<div class="etq-nom">${escaparHtml(l.nombre)}</div>`);
        }
        if (campos.precio) {
            const precioUnit = campos.unidad ? `<span class="etq-uni">/${escaparHtml(l.unidad)}</span>` : '';
            let precioHTML;
            if (l.tiene_oferta) {
                precioHTML = `
                    <span class="etq-precio-orig">${formatearMoneda(l.precio_original, l.moneda)}</span>
                    <span class="etq-precio">${formatearMoneda(l.precio_actual, l.moneda)}</span>
                `;
            } else {
                precioHTML = `<span class="etq-precio">${formatearMoneda(l.precio_actual, l.moneda)}</span>`;
            }
            partes.push(`<div class="etq-precio-wrap">${precioHTML}${precioUnit}</div>`);
        }
        return `<div class="etq-etiqueta" style="${bordeCSS}">${partes.join('')}</div>`;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>Etiquetas — Mi Almacén</title>
    <style>
        @page { size: A4; margin: 8mm; }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
            background: #fff;
            color: #000;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .etq-hoja {
            display: grid;
            grid-template-columns: repeat(auto-fill, ${tamañoCSS.w});
            gap: 3mm;
            justify-content: start;
        }
        .etq-etiqueta {
            width: ${tamañoCSS.w};
            height: ${tamañoCSS.h};
            border: 1px dashed;
            padding: 2mm;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            overflow: hidden;
            break-inside: avoid;
            page-break-inside: avoid;
        }
        .etq-cod {
            font-size: 7pt;
            font-weight: 800;
            letter-spacing: 0.03em;
            color: #334155;
            text-transform: uppercase;
        }
        .etq-cat {
            font-size: 6pt;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #94a3b8;
            font-weight: 600;
        }
        .etq-nom {
            font-size: ${tamañoCSS.nom}pt;
            font-weight: 700;
            line-height: 1.15;
            overflow: hidden;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            flex: 1;
            margin: 1mm 0;
        }
        .etq-precio-wrap {
            display: flex;
            align-items: baseline;
            gap: 2mm;
            flex-wrap: wrap;
        }
        .etq-precio {
            font-size: ${tamañoCSS.precio}pt;
            font-weight: 800;
            color: #000;
            letter-spacing: -0.02em;
        }
        .etq-precio-orig {
            font-size: 7pt;
            text-decoration: line-through;
            color: #94a3b8;
        }
        .etq-uni {
            font-size: 7pt;
            color: #64748b;
            font-weight: 500;
        }
        .etq-controls {
            position: fixed;
            top: 12px;
            right: 12px;
            z-index: 9999;
            background: #fff;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 8px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
            display: flex;
            gap: 8px;
            align-items: center;
        }
        .etq-controls span {
            font-size: 12px;
            color: #64748b;
            font-family: inherit;
        }
        .etq-controls button {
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
        .etq-controls button:hover { background: #1d4ed8; }
        @media print {
            .etq-controls { display: none; }
        }
    </style>
</head>
<body>
    <div class="etq-controls">
        <span>${etiquetas.length} etiqueta(s)</span>
        <button onclick="window.print()">🖨 Imprimir de nuevo</button>
    </div>
    <div class="etq-hoja">${etiquetasHTML}</div>
    <script>
        window.addEventListener('load', function() {
            setTimeout(function() { window.print(); }, 250);
        });
    <\/script>
</body>
</html>`;

    const ventana = window.open('', '_blank');
    if (!ventana) {
        alert('El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes para este sitio.');
        return;
    }
    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();

    guardarConfig({
        tamano: state.tamano,
        campos: state.campos,
        bordeCorte: state.bordeCorte
    });
}