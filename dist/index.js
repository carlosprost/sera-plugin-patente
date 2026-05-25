/**
 * Formateador de Patentes 🚗
 * Plugin Oficial de SERA v4
 *
 * Valida la integridad estructural de patentes de vehículos en Argentina.
 * Soporta formato tradicional (AAA 111) y el actual formato Mercosur (AA 111 AA).
 * Formatea estéticamente las celdas dibujando la chapa patente metálica 3D.
 */

(function () {
  'use strict';

  if (typeof window.SeraAPI === 'undefined') {
    console.error('[Formateador Patentes] window.SeraAPI no está disponible.');
    return;
  }

  const api = window.SeraAPI;
  const PLUGIN_ID = 'sera-plugin-patente';

  // Expresiones regulares de validación
  const REGEX_CLASSIC = /^[A-Z]{3}\d{3}$/;
  const REGEX_MERCOSUR = /^[A-Z]{2}\d{3}[A-Z]{2}$/;

  // Limpia y normaliza el string de la patente
  const normalizarPatente = (val) => {
    if (!val) return '';
    return String(val).toUpperCase().replace(/[^A-Z0-9]/g, '');
  };

  // Determina si una patente es formalmente válida y qué tipo es
  const clasificarPatente = (val) => {
    const limpia = normalizarPatente(val);
    if (REGEX_CLASSIC.test(limpia)) {
      return { valida: true, tipo: 'classic', limpia };
    }
    if (REGEX_MERCOSUR.test(limpia)) {
      return { valida: true, tipo: 'mercosur', limpia };
    }
    return { valida: false, tipo: null, limpia };
  };

  // Formatea estéticamente a patente clásica (AAA 111)
  const formatearClassic = (limpia) => {
    return `${limpia.substring(0, 3)} ${limpia.substring(3)}`;
  };

  // Formatea estéticamente a patente Mercosur (AA 111 AA)
  const formatearMercosur = (limpia) => {
    return `${limpia.substring(0, 2)} ${limpia.substring(2, 5)} ${limpia.substring(5)}`;
  };

  // 1. REGISTRAR CELL RENDERER PARA COLUMNAS RELACIONADAS A PATENTES / DOMINIOS
  const columnasPatente = ['patente', 'dominio', 'chapa', 'patente_vehiculo', 'matricula', 'patente_id'];

  columnasPatente.forEach((colName) => {
    api.ui.registerCellRenderer(colName, (value) => {
      if (!value) return '<span style="opacity:0.3">—</span>';

      const { valida, tipo, limpia } = clasificarPatente(value);

      if (valida) {
        if (tipo === 'classic') {
          return `
            <div class="patente-celda-wrapper" title="Patente Tradicional Argentina Validada">
              <div class="patente-plate patente-classic">
                ${formatearClassic(limpia)}
              </div>
            </div>
          `;
        } else {
          return `
            <div class="patente-celda-wrapper" title="Patente Mercosur Argentina Validada">
              <div class="patente-plate patente-mercosur">
                <div class="patente-mercosur-header">
                  <div class="patente-mercosur-flag"></div>
                  <span class="patente-mercosur-title">ARGENTINA</span>
                  <span class="patente-mercosur-emblem">🇦🇷</span>
                </div>
                <div class="patente-mercosur-body">
                  ${formatearMercosur(limpia)}
                </div>
              </div>
            </div>
          `;
        }
      } else {
        // Formato no válido
        return `
          <div class="patente-celda-wrapper">
            <span class="patente-badge-invalida" title="Formato inválido (Ej: AAA 111 o AA 111 AA)">
              ⚠️ Patente Inválida: ${value}
            </span>
          </div>
        `;
      }
    });
  });

  // 2. REGISTRAR INTERCEPTOR ANTES DE INSERTAR / ACTUALIZAR
  const inicializarInterceptores = async () => {
    try {
      const tablas = await api.data.getTablas();
      const listaTablas = Array.isArray(tablas) ? tablas : [];

      for (const t of listaTablas) {
        const nombreTabla = t.nombre_tabla || t;
        const campos = await api.data.getCampos(nombreTabla);
        const campoClave = campos.find(c => columnasPatente.includes((c.Field || c.nombre || '').toLowerCase()));

        if (campoClave) {
          const colNameReal = campoClave.Field || campoClave.nombre;

          api.data.onBeforeInsert(nombreTabla, async (record) => {
            const valor = record[colNameReal];
            if (valor) {
              const { valida, limpia } = clasificarPatente(valor);
              if (!valida) {
                throw new Error(`[Formateador Patentes] El dominio "${valor}" no tiene un formato oficial válido de Argentina (AAA 111 o AA 111 AA).`);
              }
              // Normalizar a mayúsculas y sin espacios antes de ir a SQLite
              record[colNameReal] = limpia;
            }
            return record;
          });
          console.log(`[Formateador Patentes] Interceptor de integridad activado para la columna "${colNameReal}" en la tabla "${nombreTabla}"`);
        }
      }
    } catch (e) {
      console.warn('[Formateador Patentes] Error al registrar interceptores de patentes:', e);
    }
  };

  inicializarInterceptores();

  // 3. REGISTRAR BOTÓN EN EL RIBBON (AUDITORÍA DE PARQUE VEHICULAR)
  api.ui.registerRibbonButton({
    id: `${PLUGIN_ID}-audit-btn`,
    label: 'Auditar Patentes',
    icon: 'directions_car',
    tooltip: 'Busca y valida la estructura de todos los dominios de la tabla abierta',
    action: async () => {
      const activeTab = document.querySelector('.desktop-tab-group .mdc-tab--active .tab-title');
      if (!activeTab) {
        api.env.showNotification('Por favor, abrí una tabla para auditar sus patentes.', 'info');
        return;
      }

      const rawName = activeTab.textContent.trim().toLowerCase().split(' ').join('_');
      if (rawName.startsWith('res:')) {
        api.env.showNotification('Pestaña de búsqueda activa. Por favor abrí una tabla real.', 'info');
        return;
      }

      try {
        const campos = await api.data.getCampos(rawName);
        const campoPatente = campos.find(c => columnasPatente.includes((c.Field || c.nombre || '').toLowerCase()));

        if (!campoPatente) {
          api.env.showNotification(`La tabla "${activeTab.textContent.trim()}" no posee columnas de patentes o dominios reconocidos.`, 'warning');
          return;
        }

        const colNameReal = campoPatente.Field || campoPatente.nombre;
        const registros = await api.data.getContenido(rawName);
        let total = 0;
        let incorrectos = 0;

        registros.forEach((r) => {
          const val = r[colNameReal];
          if (val) {
            total++;
            const { valida } = clasificarPatente(val);
            if (!valida) incorrectos++;
          }
        });

        if (incorrectos > 0) {
          api.env.showNotification(`Auditoría de Patentes: Se detectaron ${incorrectos} patentes inválidas de ${total} registros analizados.`, 'error');
        } else {
          api.env.showNotification(`Auditoría de Patentes: Excelente! Todos los registros (${total}) tienen patentes válidas.`, 'success');
        }
      } catch (err) {
        api.env.showNotification('Ocurrió un error al intentar auditar las patentes de la tabla.', 'error');
      }
    }
  });

  // Notificación de carga exitosa
  api.env.showNotification('🧩 Formateador de Patentes 🚗 cargado correctamente', 'info');
  console.log('[Formateador Patentes] Plugin inicializado correctamente ✅');

})();
