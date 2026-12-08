// Importador inteligente desde Excel/CSV pegado
import {
    obtenerLista,
    agregarItem,
    COLECCIONES
} from './storage.js';
import {
    generarId,
    escaparHtml,
    escaparAtributo,
    exportarCSV
} from './utils.js';
import { registrarMovimiento, MOTIVOS, SIN_CONTENEDOR } from './movimientos.js';
import { obtenerMonedaPorDefecto, obtenerPrefijo } from './configuracion.js';

const PREFIJOS = {
    bateria: 'BAT', baterías: 'BAT', litio: 'BAT',
    motor: 'MOT', motores: 'MOT', bobinado: 'MOT',
    controlador: 'CTR', controladores: 'CTR', cdi: 'CTR',
    freno: 'FRE', frenos: 'FRE', bomba: 'FRE', disco: 'FRE',
    alarma: 'SEG', candado: 'SEG', llave: 'SEG', seguridad: 'SEG',
    llanta: 'LLA', rueda: 'LLA', neumatico: 'LLA', neumático: 'LLA',
    amortiguador: 'SUS', suspension: 'SUS', suspensión: 'SUS',
    luz: 'ILU', luces: 'ILU', farol: 'ILU', led: 'ILU', bombillo: 'ILU',
    correa: 'TRA', cadena: 'TRA', piñon: 'TRA', engranaje: 'TRA',
    cubre: 'CAR', guardafango: 'CAR', asiento: 'CAR', espejo: 'CAR',
    cable: 'CAB', arnes: 'CAB', arnés: 'CAB',
    cargador: 'CGA', fuente: 'CGA',
    accesorio: 'ACC', soporte: 'ACC', kit: 'ACC'
};

const MAX_FILAS = 500;

/* ============================================================
   API PÚBLICA
   ============================================================ */

export function abrirModalImportador(onComplete) {
    const state = {
        texto: '',
        analisis: null,
        motivo: MOTIVOS.entrada[0] || 'Entrada desde Panamá',
        contenedoresACrear: new Map()
    };

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal modal-xl">
            <div class="modal-header">
                <h3>📋 Pegar lista desde Excel/CSV</h3>
                <button class="btn-icono" data-cerrar type="button">✕</button>
            </div>
            <div class="modal-body">
                <div id="import-paso1">
                    <p class="texto-suave" style="font-size:13px;">
                        Pega aquí las filas copiadas desde Excel, Google Sheets o un archivo CSV. Detecta el separador automáticamente.
                    </p>

                    <div class="import-ayuda">
                        <strong>Formatos aceptados:</strong>
                        <ul>
                            <li><strong>Con encabezado</strong>: <code>codigo</code>, <code>nombre</code>, <code>cantidad</code>, <code>precio_compra</code>, <code>precio_venta</code>, <code>categoria</code>, <code>unidad</code>, <code>moneda</code>, <code>contenedor</code>.</li>
                            <li><strong>Productos sin código</strong>: se les genera uno automático.</li>
                            <li><strong>Productos ya existentes</strong> (coincidencia por nombre): se usa el <strong>código del almacén</strong> y se suma stock.</li>
                            <li><strong>Columna contenedor</strong>: se busca por código o nombre. Si no existe, se <strong>crea automáticamente</strong>.</li>
                        </ul>
                    </div>

                    <div class="form-group">
                        <label>Datos pegados</label>
                        <textarea id="import-texto" class="import-textarea" rows="12" placeholder="Pega aquí las filas...&#10;&#10;Ejemplo:&#10;codigo;nombre;cantidad;precio_compra;precio_venta;categoria;contenedor&#10;MOT-001;Motor 48V 500W;10;45;90;Motores;CONT-2026-001&#10;;Controlador 48V;25;25;50;Controladores;CONT-2026-001&#10;BAT-001;Batería litio 48V 20Ah;8;240;480;Baterías;Envío noviembre"></textarea>
                    </div>

                    <div class="import-acciones">
                        <button type="button" class="btn btn-secondary-modal" id="import-plantilla">⬇ Descargar plantilla CSV</button>
                        <button type="button" class="btn btn-primary" id="import-procesar">Procesar lista →</button>
                    </div>
                </div>

                <div id="import-paso2" style="display:none;">
                    <div id="import-resumen"></div>
                    <div class="import-opciones-motivo">
                        <div class="form-group">
                            <label>Motivo del movimiento (para stock sumado)</label>
                            <select id="import-motivo">
                                ${MOTIVOS.entrada.map(m => `<option value="${escaparAtributo(m)}">${escaparHtml(m)}</option>`).join('')}
                            </select>
                        </div>
                    </div>
                    <div id="import-preview"></div>
                </div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary-modal" data-cerrar>Cancelar</button>
                <button type="button" class="btn btn-secondary-modal" id="import-volver" style="display:none;">← Volver a editar</button>
                <button type="button" class="btn btn-primary" id="import-confirmar" style="display:none;" disabled>Importar</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.querySelectorAll('[data-cerrar]').forEach(btn => btn.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    const paso1 = document.getElementById('import-paso1');
    const paso2 = document.getElementById('import-paso2');
    const textarea = document.getElementById('import-texto');
    const btnProcesar = document.getElementById('import-procesar');
    const btnVolver = document.getElementById('import-volver');
    const btnConfirmar = document.getElementById('import-confirmar');
    const btnPlantilla = document.getElementById('import-plantilla');
    const motivoSelect = document.getElementById('import-motivo');

    motivoSelect.value = state.motivo;
    motivoSelect.addEventListener('change', (e) => { state.motivo = e.target.value; });

    btnPlantilla.addEventListener('click', () => {
        const filas = [
            { codigo: 'MOT-001', nombre: 'Motor 48V 500W', cantidad: 10, precio_compra: 45, precio_venta: 90, categoria: 'Motores', unidad: 'unidad', moneda: 'USD', contenedor: 'CONT-2026-001' },
            { codigo: '', nombre: 'Controlador 48V', cantidad: 25, precio_compra: 25, precio_venta: 50, categoria: 'Controladores', unidad: 'unidad', moneda: 'USD', contenedor: 'CONT-2026-001' },
            { codigo: 'BAT-001', nombre: 'Batería litio 48V 20Ah', cantidad: 8, precio_compra: 240, precio_venta: 480, categoria: 'Baterías', unidad: 'unidad', moneda: 'USD', contenedor: 'Envío noviembre' }
        ];
        exportarCSV(filas, [
            { key: 'codigo', label: 'codigo' },
            { key: 'nombre', label: 'nombre' },
            { key: 'cantidad', label: 'cantidad' },
            { key: 'precio_compra', label: 'precio_compra' },
            { key: 'precio_venta', label: 'precio_venta' },
            { key: 'categoria', label: 'categoria' },
            { key: 'unidad', label: 'unidad' },
            { key: 'moneda', label: 'moneda' },
            { key: 'contenedor', label: 'contenedor' }
        ], 'plantilla_importacion_productos');
    });

    btnProcesar.addEventListener('click', () => {
        const texto = textarea.value.trim();
        if (!texto) {
            alert('Pega primero los datos.');
            return;
        }

        state.texto = texto;

        let resultado;
        try {
            resultado = procesarTexto(texto);
        } catch (err) {
            alert('Error procesando la lista: ' + err.message);
            return;
        }

        if (resultado.filas.length === 0) {
            alert('No se detectaron filas válidas.');
            return;
        }
        if (resultado.filas.length > MAX_FILAS) {
            alert(`La lista tiene ${resultado.filas.length} filas. El máximo por importación es ${MAX_FILAS}. Divide la lista.`);
            return;
        }

        const productosActuales = obtenerLista(COLECCIONES.PRODUCTOS);
        const contenedoresActuales = obtenerLista(COLECCIONES.CONTENEDORES);
        state.contenedoresACrear = new Map();
        state.analisis = analizarFilas(resultado, productosActuales, contenedoresActuales, state.contenedoresACrear);

        paso1.style.display = 'none';
        paso2.style.display = 'block';
        btnVolver.style.display = 'inline-flex';
        btnConfirmar.style.display = 'inline-flex';
        renderPreview(state);
    });

    btnVolver.addEventListener('click', () => {
        paso2.style.display = 'none';
        paso1.style.display = 'block';
        btnVolver.style.display = 'none';
        btnConfirmar.style.display = 'none';
        btnConfirmar.disabled = true;
        state.analisis = null;
    });

    btnConfirmar.addEventListener('click', () => {
        if (!state.analisis) return;
        const validos = state.analisis.filter(a => a.estado === 'nuevo' || a.estado === 'existente');
        if (validos.length === 0) {
            alert('No hay productos válidos para importar.');
            return;
        }

        const resumen = ejecutarImportacion(validos, state.motivo, state.contenedoresACrear);
        modal.remove();

        const partes = [];
        if (resumen.contenedoresCreados > 0) partes.push(`${resumen.contenedoresCreados} contenedor(es) creado(s)`);
        if (resumen.creados > 0) partes.push(`${resumen.creados} producto(s) nuevo(s)`);
        if (resumen.actualizados > 0) partes.push(`${resumen.actualizados} producto(s) actualizado(s)`);
        if (resumen.unidadesSumadas > 0) partes.push(`${resumen.unidadesSumadas} unidad(es) sumadas`);
        alert('✅ Importación completada:\n' + partes.join('\n'));

        if (typeof onComplete === 'function') onComplete();
    });
}

/* ============================================================
   PARSER DE TEXTO
   ============================================================ */

function procesarTexto(texto) {
    const lineas = texto
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 0);

    if (lineas.length === 0) return { filas: [], encabezados: null };

    const primera = lineas[0];
    let separador = '\t';
    if (primera.includes('\t')) separador = '\t';
    else if (primera.includes(';')) separador = ';';
    else if (primera.includes(',')) separador = ',';

    const primeraCeldas = parsearLineaCSV(primera, separador);
    const esEncabezado = primeraCeldas.some(c =>
        /^(codigo|código|code|sku|nombre|name|descripcion|descripción|cantidad|cant|qty|stock|precio|costo|categoria|categoría|unidad|um|moneda|currency|contenedor|container|envio|envío)$/i.test(c.trim())
    );

    let encabezados = null;
    let lineasDatos;

    if (esEncabezado) {
        encabezados = primeraCeldas.map(c => c.toLowerCase().trim());
        lineasDatos = lineas.slice(1);
    } else {
        lineasDatos = lineas;
    }

    const filas = lineasDatos.map((linea, idx) => ({
        numero: idx + (esEncabezado ? 2 : 1),
        celdas: parsearLineaCSV(linea, separador),
        lineaOriginal: linea
    }));

    return { filas, encabezados };
}

function parsearLineaCSV(linea, separador) {
    const celdas = [];
    let actual = '';
    let enComillas = false;

    for (let i = 0; i < linea.length; i++) {
        const c = linea[i];
        if (c === '"') {
            if (enComillas && linea[i + 1] === '"') {
                actual += '"';
                i++;
            } else {
                enComillas = !enComillas;
            }
        } else if (c === separador && !enComillas) {
            celdas.push(actual.trim());
            actual = '';
        } else {
            actual += c;
        }
    }
    celdas.push(actual.trim());
    return celdas;
}

/* ============================================================
   RESOLVER CONTENEDOR (buscar o planificar creación)
   ============================================================ */

function resolverContenedor(valor, contenedoresCache, contenedoresACrear) {
    if (!valor || !valor.trim()) {
        return { id: SIN_CONTENEDOR, codigo: 'Sin contenedor', nombre: 'Sin contenedor', esNuevo: false };
    }

    const v = valor.trim();
    const vUpper = v.toUpperCase();

    let c = contenedoresCache.find(x => (x.codigo || '').toUpperCase() === vUpper);
    if (c) return { id: c.id, codigo: c.codigo, nombre: c.nombre, esNuevo: false };

    c = contenedoresCache.find(x => (x.nombre || '').toLowerCase() === v.toLowerCase());
    if (c) return { id: c.id, codigo: c.codigo, nombre: c.nombre, esNuevo: false };

    if (contenedoresACrear.has(vUpper)) {
        const tmp = contenedoresACrear.get(vUpper);
        return { id: tmp.id, codigo: tmp.codigo, nombre: tmp.nombre, esNuevo: true };
    }

    const pareceCodigo = /^[A-Z0-9][A-Z0-9\-_]{2,29}$/i.test(v) && /\d/.test(v);
    let codigo, nombre;
    if (pareceCodigo) {
        codigo = vUpper;
        nombre = v;
    } else {
        const año = new Date().getFullYear();
        const prefijo = obtenerPrefijo('contenedor') || 'CONT';
        const existentes = contenedoresCache.length + contenedoresACrear.size;
        codigo = `${prefijo}-${año}-${String(existentes + 1).padStart(3, '0')}`;
        nombre = v;
    }

    const id = generarId();
    const nuevo = {
        id,
        codigo,
        nombre,
        estado: 'activo',
        notas: 'Creado automáticamente desde importación',
        creado_en: new Date().toISOString()
    };
    contenedoresACrear.set(vUpper, nuevo);

    return { id, codigo, nombre, esNuevo: true };
}

/* ============================================================
   ANÁLISIS DE FILAS
   ============================================================ */

function analizarFilas(parsed, productosActuales, contenedoresActuales, contenedoresACrear) {
    const mapa = mapearColumnas(parsed.encabezados, parsed.filas);
    const monedaDefecto = obtenerMonedaPorDefecto();

    const productosPorNombre = new Map();
    productosActuales.forEach(p => {
        productosPorNombre.set(normalizarNombre(p.nombre), p);
    });

    const codigosExistentes = new Set(
        productosActuales.map(p => (p.codigo || '').toUpperCase())
    );

    const analisis = [];
    const codigosEnLote = new Map();

    for (const fila of parsed.filas) {
        const get = (campo) => {
            const idx = mapa[campo];
            return idx !== undefined ? (fila.celdas[idx] || '').trim() : '';
        };

        const codigoRaw = get('codigo').toUpperCase();
        const nombre = get('nombre');
        const cantidad = parsearNumero(get('cantidad'));
        const precioCompra = parsearNumero(get('precio_compra'));
        const precioVentaRaw = parsearNumero(get('precio_venta'));
        const categoria = get('categoria');
        const unidad = get('unidad_medida') || 'unidad';
        const moneda = (get('moneda') || monedaDefecto).toUpperCase();
        const contenedorRaw = get('contenedor');

        const item = {
            numero: fila.numero,
            codigoOriginal: codigoRaw,
            nombre,
            cantidad,
            precio_compra: precioCompra,
            precio_mayorista: precioVentaRaw,
            categoria,
            unidad_medida: unidad,
            moneda: ['CUP', 'USD'].includes(moneda) ? moneda : monedaDefecto,
            contenedorRaw,
            contenedor: null,
            estado: 'nuevo',
            codigoFinal: '',
            productoExistente: null,
            advertencias: [],
            errores: []
        };

        if (!nombre) {
            item.estado = 'error';
            item.errores.push('Nombre vacío');
            analisis.push(item);
            continue;
        }

        item.contenedor = resolverContenedor(contenedorRaw, contenedoresActuales, contenedoresACrear);
        if (item.contenedor.esNuevo) {
            item.advertencias.push(`Se creará el contenedor "${item.contenedor.codigo} — ${item.contenedor.nombre}"`);
        }

        const nombreNorm = normalizarNombre(nombre);
        const existente = productosPorNombre.get(nombreNorm);

        if (existente) {
            item.estado = 'existente';
            item.productoExistente = existente;
            item.codigoFinal = existente.codigo;
            if (codigoRaw && codigoRaw !== existente.codigo.toUpperCase()) {
                item.advertencias.push(`Se usa el código del almacén (${existente.codigo})`);
            }
            if (item.cantidad <= 0) {
                item.advertencias.push('Cantidad 0: no se sumará stock');
            }
            if (!item.precio_mayorista || item.precio_mayorista <= 0) {
                item.precio_mayorista = Number(existente.precio_mayorista) || 0;
            }
            if (!item.precio_compra || item.precio_compra <= 0) {
                item.precio_compra = Number(existente.precio_compra) || 0;
            }
        } else {
            item.estado = 'nuevo';

            if (!codigoRaw) {
                let prefijo = detectarPrefijo(categoria, nombre);
                if (prefijo === 'PROD') {
                    prefijo = obtenerPrefijo('producto') || 'PROD';
                }
                let codigoGen;
                let n = 1;
                do {
                    codigoGen = `${prefijo}-${String(n).padStart(3, '0')}`;
                    n++;
                } while (codigosExistentes.has(codigoGen) || codigosEnLote.has(codigoGen));
                item.codigoFinal = codigoGen;
                codigosEnLote.set(codigoGen, fila.numero);
                item.advertencias.push(`Código generado: ${codigoGen}`);
            } else if (codigosExistentes.has(codigoRaw)) {
                item.estado = 'error';
                item.errores.push(`El código ${codigoRaw} ya existe con otro nombre`);
                item.codigoFinal = codigoRaw;
            } else if (codigosEnLote.has(codigoRaw)) {
                item.estado = 'error';
                item.errores.push(`Código duplicado con fila #${codigosEnLote.get(codigoRaw)}`);
                item.codigoFinal = codigoRaw;
            } else {
                item.codigoFinal = codigoRaw;
                codigosEnLote.set(codigoRaw, fila.numero);
            }

            if (!item.precio_mayorista || item.precio_mayorista <= 0) {
                if (item.precio_compra > 0) {
                    item.precio_mayorista = Math.round(item.precio_compra * 1.5 * 100) / 100;
                    item.advertencias.push(`Precio venta calculado (50% margen): ${item.precio_mayorista}`);
                } else {
                    item.errores.push('Falta precio de venta y no hay costo para calcularlo');
                    item.estado = 'error';
                }
            }
        }

        analisis.push(item);
    }

    return analisis;
}

function mapearColumnas(encabezados, filas) {
    const mapa = {};

    if (encabezados) {
        encabezados.forEach((h, idx) => {
            const hLow = h.toLowerCase();
            if (/^(codigo|código|code|sku)$/.test(hLow)) mapa.codigo = idx;
            else if (/^(nombre|name|descripcion|descripción|producto)$/.test(hLow)) mapa.nombre = idx;
            else if (/^(cantidad|cant|qty|stock)$/.test(hLow)) mapa.cantidad = idx;
            else if (/^(costo|precio_compra|precio compra|costo_compra)$/.test(hLow)) mapa.precio_compra = idx;
            else if (/^(precio|precio_venta|precio venta|precio_mayorista|precio mayorista|venta)$/.test(hLow)) mapa.precio_venta = idx;
            else if (/^(categoria|categoría|category)$/.test(hLow)) mapa.categoria = idx;
            else if (/^(unidad|um|unidad_medida)$/.test(hLow)) mapa.unidad_medida = idx;
            else if (/^(moneda|currency)$/.test(hLow)) mapa.moneda = idx;
            else if (/^(contenedor|container|envio|envío|contenedor_codigo)$/.test(hLow)) mapa.contenedor = idx;
        });
        return mapa;
    }

    if (filas.length === 0) return mapa;
    const muestra = filas[0].celdas;
    const primera = (muestra[0] || '').trim();
    const pareceCodigo = /^[A-Za-z0-9\-_]+$/.test(primera) && /\d/.test(primera) && primera.length < 20;

    if (pareceCodigo) {
        mapa.codigo = 0;
        if (muestra.length >= 2) mapa.nombre = 1;
        if (muestra.length >= 3) mapa.cantidad = 2;
        if (muestra.length >= 4) mapa.precio_compra = 3;
        if (muestra.length >= 5) mapa.precio_venta = 4;
        if (muestra.length >= 6) mapa.categoria = 5;
        if (muestra.length >= 7) mapa.unidad_medida = 6;
        if (muestra.length >= 8) mapa.moneda = 7;
        if (muestra.length >= 9) mapa.contenedor = 8;
    } else {
        mapa.nombre = 0;
        if (muestra.length >= 2) mapa.cantidad = 1;
        if (muestra.length >= 3) mapa.precio_compra = 2;
        if (muestra.length >= 4) mapa.precio_venta = 3;
        if (muestra.length >= 5) mapa.categoria = 4;
        if (muestra.length >= 6) mapa.unidad_medida = 5;
        if (muestra.length >= 7) mapa.moneda = 6;
        if (muestra.length >= 8) mapa.contenedor = 7;
    }
    return mapa;
}

/* ============================================================
   HELPERS
   ============================================================ */

function normalizarNombre(nombre) {
    return String(nombre || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function detectarPrefijo(categoria, nombre) {
    const texto = normalizarNombre((categoria || '') + ' ' + (nombre || ''));
    for (const [clave, prefijo] of Object.entries(PREFIJOS)) {
        if (texto.includes(clave)) return prefijo;
    }
    return 'PROD';
}

function parsearNumero(str) {
    if (!str) return 0;
    if (typeof str === 'number') return str;
    let limpio = String(str).trim().replace(/[^\d.,\-]/g, '');
    if (!limpio) return 0;
    if (limpio.includes(',') && limpio.includes('.')) {
        return parseFloat(limpio.replace(/,/g, '')) || 0;
    }
    if (limpio.includes(',')) {
        const partes = limpio.split(',');
        if (partes.length === 2 && partes[1].length <= 2) {
            return parseFloat(limpio.replace(',', '.')) || 0;
        }
        return parseFloat(limpio.replace(/,/g, '')) || 0;
    }
    return parseFloat(limpio) || 0;
}

/* ============================================================
   PREVIEW
   ============================================================ */

function renderPreview(state) {
    const resumen = document.getElementById('import-resumen');
    const preview = document.getElementById('import-preview');
    const btnConfirmar = document.getElementById('import-confirmar');

    const analisis = state.analisis;
    const nuevos = analisis.filter(a => a.estado === 'nuevo').length;
    const existentes = analisis.filter(a => a.estado === 'existente').length;
    const errores = analisis.filter(a => a.estado === 'error').length;
    const validos = nuevos + existentes;

    const contenedoresNuevos = new Set();
    analisis.forEach(a => {
        if (a.contenedor && a.contenedor.esNuevo && a.estado !== 'error') {
            contenedoresNuevos.add(a.contenedor.id);
        }
    });

    resumen.innerHTML = `
        <div class="import-resumen-grid">
            <div class="import-stat import-stat-nuevo">
                <span class="import-stat-valor">${nuevos}</span>
                <span class="import-stat-label">Nuevos</span>
            </div>
            <div class="import-stat import-stat-existente">
                <span class="import-stat-valor">${existentes}</span>
                <span class="import-stat-label">Existentes</span>
            </div>
            <div class="import-stat import-stat-error">
                <span class="import-stat-valor">${errores}</span>
                <span class="import-stat-label">Con errores</span>
            </div>
        </div>
        ${contenedoresNuevos.size > 0 ? `
            <div class="alerta alerta-info">
                <strong>${contenedoresNuevos.size} contenedor(es) nuevo(s) se crearán automáticamente</strong>
                <span>Revisa la columna "Contenedor" en la tabla de abajo.</span>
            </div>
        ` : ''}
    `;

    if (validos === 0) {
        preview.innerHTML = `<div class="alerta alerta-advertencia"><strong>Sin productos válidos</strong><span>Corrige los errores y vuelve a procesar.</span></div>`;
        btnConfirmar.disabled = true;
        btnConfirmar.textContent = 'Importar';
        return;
    }

    const filas = analisis.map(a => {
        let claseFila = '';
        let estadoBadge = '';
        if (a.estado === 'nuevo') {
            claseFila = 'import-fila-nuevo';
            estadoBadge = '<span class="badge badge-exito">Nuevo</span>';
        } else if (a.estado === 'existente') {
            claseFila = 'import-fila-existente';
            estadoBadge = '<span class="badge badge-info">Existente</span>';
        } else {
            claseFila = 'import-fila-error';
            estadoBadge = '<span class="badge badge-peligro">Error</span>';
        }

        const notas = [
            ...a.advertencias.map(n => `<div class="import-nota import-nota-advertencia">💡 ${escaparHtml(n)}</div>`),
            ...a.errores.map(n => `<div class="import-nota import-nota-error">⚠ ${escaparHtml(n)}</div>`)
        ].join('');

        const precioTxt = a.precio_mayorista > 0
            ? `${a.precio_mayorista} ${a.moneda}`
            : '<span class="texto-suave">—</span>';

        const contHtml = a.contenedor
            ? (a.contenedor.id === SIN_CONTENEDOR
                ? '<span class="texto-suave" style="font-size:11px;">Sin contenedor</span>'
                : `<span class="contenedor-chip"><strong>${escaparHtml(a.contenedor.codigo)}</strong>${a.contenedor.esNuevo ? ' 🆕' : ''}</span>`)
            : '<span class="texto-suave">—</span>';

        return `
            <tr class="${claseFila}">
                <td class="texto-suave">${a.numero}</td>
                <td>${estadoBadge}</td>
                <td><strong>${escaparHtml(a.codigoFinal || '—')}</strong></td>
                <td>${escaparHtml(a.nombre)}</td>
                <td class="texto-center">${a.cantidad > 0 ? a.cantidad : '—'}</td>
                <td class="texto-right">${precioTxt}</td>
                <td>${contHtml}</td>
                <td>${notas || '<span class="texto-suave">—</span>'}</td>
            </tr>
        `;
    }).join('');

    preview.innerHTML = `
        <div class="tabla-historial-wrapper" style="max-height: 380px;">
            <table class="tabla import-tabla">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>Estado</th>
                        <th>Código</th>
                        <th>Nombre</th>
                        <th class="texto-center">Cant.</th>
                        <th class="texto-right">Precio</th>
                        <th>Contenedor</th>
                        <th>Notas</th>
                    </tr>
                </thead>
                <tbody>${filas}</tbody>
            </table>
        </div>
    `;

    btnConfirmar.disabled = false;
    btnConfirmar.textContent = `Importar ${validos} producto(s)`;
}

/* ============================================================
   EJECUCIÓN
   ============================================================ */

function ejecutarImportacion(analisisValidos, motivo, contenedoresACrear) {
    let creados = 0;
    let actualizados = 0;
    let unidadesSumadas = 0;
    let contenedoresCreados = 0;

    const ahora = new Date().toISOString();

    const mapaContenedores = new Map();
    if (contenedoresACrear && contenedoresACrear.size > 0) {
        contenedoresACrear.forEach((cont) => {
            agregarItem(COLECCIONES.CONTENEDORES, cont);
            mapaContenedores.set(cont.id, cont.id);
            contenedoresCreados++;
        });
    }

    analisisValidos.forEach(a => {
        const contenedorId = a.contenedor ? a.contenedor.id : SIN_CONTENEDOR;
        const contenedorFinal = mapaContenedores.has(contenedorId) ? mapaContenedores.get(contenedorId) : contenedorId;

        if (a.estado === 'existente' && a.productoExistente) {
            if (a.cantidad > 0) {
                try {
                    registrarMovimiento({
                        producto_id: a.productoExistente.id,
                        tipo: 'entrada',
                        cantidad: a.cantidad,
                        motivo,
                        nota: 'Importación desde lista pegada',
                        origen: 'manual',
                        contenedor_id: contenedorFinal
                    });
                    unidadesSumadas += a.cantidad;
                } catch (err) {
                    console.error('Error sumando stock:', err);
                }
            }

            const productos = obtenerLista(COLECCIONES.PRODUCTOS);
            const actual = productos.find(p => p.id === a.productoExistente.id);
            if (actual) {
                const cambios = {};
                if (a.precio_mayorista > 0 && a.precio_mayorista !== Number(actual.precio_mayorista)) {
                    cambios.precio_mayorista = a.precio_mayorista;
                }
                if (a.precio_compra > 0 && a.precio_compra !== Number(actual.precio_compra)) {
                    cambios.precio_compra = a.precio_compra;
                }
                if (Object.keys(cambios).length > 0) {
                    cambios.actualizado_en = ahora;
                    const listaActualizada = productos.map(p =>
                        p.id === actual.id ? { ...p, ...cambios } : p
                    );
                    localStorage.setItem('mi_almacen_productos', JSON.stringify(listaActualizada));
                }
            }
            actualizados++;
        } else if (a.estado === 'nuevo') {
            const nuevo = {
                id: generarId(),
                codigo: a.codigoFinal,
                nombre: a.nombre,
                descripcion: '',
                categoria: a.categoria || '',
                unidad_medida: a.unidad_medida,
                stock_actual: 0,
                stocks_por_contenedor: {},
                stock_minimo: 0,
                stock_en_transito: 0,
                precio_compra: a.precio_compra > 0 ? a.precio_compra : null,
                precio_mayorista: a.precio_mayorista || 0,
                moneda: a.moneda,
                activo: true,
                creado_en: ahora,
                actualizado_en: ahora
            };
            agregarItem(COLECCIONES.PRODUCTOS, nuevo);

            if (a.cantidad > 0) {
                try {
                    registrarMovimiento({
                        producto_id: nuevo.id,
                        tipo: 'entrada',
                        cantidad: a.cantidad,
                        motivo,
                        nota: 'Stock inicial al importar desde lista',
                        origen: 'manual',
                        contenedor_id: contenedorFinal
                    });
                    unidadesSumadas += a.cantidad;
                } catch (err) {
                    console.error('Error registrando stock inicial:', err);
                }
            }
            creados++;
        }
    });

    return { creados, actualizados, unidadesSumadas, contenedoresCreados };
}