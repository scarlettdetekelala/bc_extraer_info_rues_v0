#!/usr/bin/env node
/**
 * ============================================================================
 * RUES Colombia - Herramienta de Consulta de Empresas por NIT
 * ============================================================================
 *
 * Extrae información de empresas colombianas desde el Registro Único
 * Empresarial y Social (RUES) a través de la Cámara de Comercio de Bogotá.
 *
 * Información extraída:
 *   BÁSICA:
 *   - Razón Social, NIT, Matrícula Mercantil
 *   - Cámara de Comercio, Estado, Tipo de Organización
 *   - Último año de renovación, Sigla
 *
 *   UBICACIÓN (--extended):
 *   - Dirección, Ciudad, Departamento
 *   - Teléfono, Email
 *
 *   ACTIVIDAD ECONÓMICA (--extended):
 *   - Códigos CIIU con descripción
 *   - Actividad Principal
 *
 *   INFORMACIÓN LEGAL (--extended):
 *   - Representante Legal, Documento RL
 *   - Fecha de Constitución, Fecha de Matrícula
 *   - Duración de la sociedad
 *
 *   INFORMACIÓN FINANCIERA (--extended):
 *   - Capital Autorizado, Suscrito, Pagado
 *   - Número de Empleados
 *
 *   ESTABLECIMIENTOS (--extended):
 *   - Lista de establecimientos/sucursales
 *
 * Uso:
 *   node rues-lookup.js <NIT> [DV] [opciones]
 *
 * Opciones:
 *   --json          Salida JSON básica
 *   --extended      Mostrar todos los campos disponibles
 *   --json-extended Salida JSON completa con estructura anidada
 *   --debug         Guardar HTML y screenshot para inspección
 *   --enrich        Enriquecer datos con fuentes terceras (Informa Colombia, Empresite)
 *
 * Ejemplos:
 *   node rues-lookup.js 900866449 4
 *   node rues-lookup.js 900866449-4 --extended
 *   node rues-lookup.js 900866449 4 --json-extended
 *   node rues-lookup.js 900866449 4 --debug
 *   node rues-lookup.js 900866449 4 --enrich
 *
 * Requisitos:
 *   - Node.js 18+
 *   - Google Chrome instalado en /Applications/Google Chrome.app (macOS)
 *   - puppeteer-core (npm install puppeteer-core)
 *
 * Autor: Business Cyborgs (https://github.com/scarlettdetekelala)
 * Licencia: MIT
 * Versión: 0.3.0
 * ============================================================================
 */

const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const sources = require('./sources');

// ============================================================================
// CONFIGURACIÓN
// ============================================================================

/**
 * Ruta al ejecutable de Chrome
 * Modificar según el sistema operativo:
 *   - macOS: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
 *   - Windows: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
 *   - Linux: '/usr/bin/google-chrome'
 */
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/**
 * URL de consulta de la Cámara de Comercio de Bogotá (RUES)
 */
const RUES_URL = 'https://linea.ccb.org.co/ccbconsultasrue/consultas/rue/consulta_empresa.aspx';

/**
 * Tiempo de espera entre operaciones (ms)
 */
const DELAY_MS = 3000;

/**
 * Opciones de línea de comandos
 */
const CLI_OPTIONS = {
    DEBUG: process.argv.includes('--debug'),
    JSON: process.argv.includes('--json'),
    EXTENDED: process.argv.includes('--extended'),
    JSON_EXTENDED: process.argv.includes('--json-extended'),
    ENRICH: process.argv.includes('--enrich')
};

// ============================================================================
// UTILIDADES
// ============================================================================

/**
 * Pausa la ejecución por un tiempo determinado
 * @param {number} ms - Milisegundos a esperar
 * @returns {Promise<void>}
 */
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// ============================================================================
// FUNCIÓN PRINCIPAL
// ============================================================================

/**
 * Consulta información de una empresa por su NIT en el RUES
 *
 * @param {string} nit - Número de Identificación Tributaria (sin DV)
 * @param {string} dv - Dígito de verificación (opcional)
 * @returns {Promise<Object>} Objeto con la información de la empresa
 *
 * @example
 * const result = await lookupNIT('900866449', '4');
 * console.log(result.company.razonSocial); // "KOHETE S A S"
 */
async function lookupNIT(nit, dv = '') {
    // Estructura del resultado expandida
    const result = {
        success: false,
        query: { nit, dv },
        company: null,
        ubicacion: null,
        actividadEconomica: null,
        informacionFinanciera: null,
        representacionLegal: null,
        establecimientos: [],
        sources: ['RUES/CCB'],
        metadata: {
            fechaConsulta: new Date().toISOString(),
            version: '0.3.0'
        },
        error: null
    };
    
    console.log(`\n🔍 Consultando NIT: ${nit}${dv ? '-' + dv : ''}\n`);
    
    // Inicializar navegador headless
    const browser = await puppeteer.launch({
        executablePath: CHROME_PATH,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    
    // Configurar User-Agent para evitar bloqueos
    await page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36');
    
    try {
        // ====================================================================
        // PASO 1: Cargar página de consulta
        // ====================================================================
        console.log('📄 Cargando consulta RUES (CCB)...');
        await page.goto(RUES_URL, { 
            waitUntil: 'networkidle2',
            timeout: 30000 
        });
        
        await delay(2000);
        
        // ====================================================================
        // PASO 2: Llenar formulario de búsqueda
        // ====================================================================
        
        // Seleccionar tipo de documento: NIT (valor "02")
        await page.select('#ddlTipId', '02');
        await delay(300);
        
        // Limpiar y llenar campo de NIT
        await page.$eval('#txtNumId', el => el.value = '');
        await page.type('#txtNumId', nit);
        
        // Llenar dígito de verificación si se proporciona
        if (dv) {
            await page.$eval('#txtDV', el => el.value = '');
            await page.type('#txtDV', dv);
        }
        
        // ====================================================================
        // PASO 3: Ejecutar búsqueda
        // ====================================================================
        console.log('🔎 Buscando...');
        
        // Clic en botón de búsqueda y esperar navegación
        await Promise.all([
            page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
            page.click('#btnIr')
        ]);
        
        await delay(DELAY_MS);
        
        // ====================================================================
        // PASO 4: Extraer resultados de la tabla
        // ====================================================================
        const searchResults = await page.evaluate(() => {
            const rows = document.querySelectorAll('table tr');
            let companyData = null;
            
            // Buscar fila con datos de empresa
            for (const row of rows) {
                const cells = row.querySelectorAll('td');
                if (cells.length >= 6) {
                    const rowText = Array.from(cells).map(c => c.innerText.trim());
                    // Verificar si es una fila de datos (matrícula es numérica)
                    if (rowText[1] && /^\d+$/.test(rowText[1].replace(/\s/g, ''))) {
                        companyData = {
                            camara: rowText[0],           // Cámara de Comercio
                            matricula: rowText[1],        // Número de matrícula
                            razonSocial: rowText[2],      // Nombre de la empresa
                            tipoOrganizacion: rowText[3], // Tipo de organización
                            ultimoAnoRenovado: rowText[4],// Último año renovado
                            estado: rowText[5]            // Estado (ACTIVA/INACTIVA)
                        };
                        break;
                    }
                }
            }
            
            // Buscar enlace a página de detalle
            const detailLink = document.querySelector('a[href*="consulta_resultado"]');
            return { company: companyData, detailUrl: detailLink ? detailLink.href : null };
        });
        
        // Verificar si se encontró la empresa
        if (!searchResults.company) {
            console.log('\n❌ No se encontró empresa con ese NIT');
            result.error = 'No se encontró empresa con ese NIT';
            return result;
        }
        
        result.company = searchResults.company;
        console.log(`\n✅ Empresa encontrada: ${searchResults.company.razonSocial}`);
        
        // ====================================================================
        // PASO 5: Obtener información detallada (opcional)
        // ====================================================================
        if (searchResults.detailUrl) {
            console.log('📋 Obteniendo detalles...');

            await page.goto(searchResults.detailUrl, {
                waitUntil: 'networkidle2',
                timeout: 30000
            });
            await delay(DELAY_MS);

            // Debug mode: save HTML and screenshot
            if (CLI_OPTIONS.DEBUG) {
                const debugDir = path.join(process.cwd(), 'debug');
                if (!fs.existsSync(debugDir)) {
                    fs.mkdirSync(debugDir, { recursive: true });
                }
                const timestamp = Date.now();
                await page.screenshot({
                    path: path.join(debugDir, `rues-debug-${timestamp}.png`),
                    fullPage: true
                });
                const html = await page.content();
                fs.writeFileSync(
                    path.join(debugDir, `rues-debug-${timestamp}.html`),
                    html
                );
                console.log(`🐛 Debug files saved to ./debug/`);
            }

            // Extraer información completa de la página de detalle
            const detailInfo = await page.evaluate(() => {
                const info = {
                    basico: {},
                    ubicacion: {},
                    actividadEconomica: { codigosCIIU: [] },
                    informacionFinanciera: {},
                    representacionLegal: {},
                    establecimientos: []
                };

                // ============================================================
                // ESTRATEGIA 1: Extraer de spans con IDs conocidos (CCB format)
                // ============================================================
                const spanMappings = {
                    'lblNombre': 'razonSocial',
                    'lblMatricula': 'matricula',
                    'lblIdentificacion': 'identificacion',
                    'lblEstado': 'estado',
                    'lblOrganizacion': 'tipoOrganizacion',
                    'lblRenovado': 'ultimoAnoRenovado',
                    'lblSigla': 'sigla',
                    // Extended fields (may exist on some pages)
                    'lblDireccion': 'direccion',
                    'lblTelefono': 'telefono',
                    'lblEmail': 'email',
                    'lblCiudad': 'ciudad',
                    'lblDepartamento': 'departamento',
                    'lblRepresentante': 'representanteLegal',
                    'lblCapitalAutorizado': 'capitalAutorizado',
                    'lblCapitalSuscrito': 'capitalSuscrito',
                    'lblCapitalPagado': 'capitalPagado',
                    'lblFechaConstitucion': 'fechaConstitucion',
                    'lblFechaMatricula': 'fechaMatricula',
                    'lblDuracion': 'duracion',
                    'lblObjeto': 'objetoSocial',
                    'lblActividad': 'actividadPrincipal'
                };

                Object.entries(spanMappings).forEach(([id, key]) => {
                    const el = document.getElementById(id);
                    if (el && el.innerText && el.innerText.trim()) {
                        const value = el.innerText.trim();
                        // Store in appropriate category
                        if (['direccion', 'telefono', 'email', 'ciudad', 'departamento'].includes(key)) {
                            info.ubicacion[key] = value;
                        } else if (['capitalAutorizado', 'capitalSuscrito', 'capitalPagado'].includes(key)) {
                            info.informacionFinanciera[key] = value;
                        } else if (key === 'representanteLegal') {
                            info.representacionLegal.nombre = value;
                        } else if (key === 'actividadPrincipal' || key === 'objetoSocial') {
                            info.actividadEconomica[key] = value;
                        } else {
                            info.basico[key] = value;
                        }
                    }
                });

                // ============================================================
                // ESTRATEGIA 2: Extraer de tablas con formato label/value
                // Only extract from the main data table, not footer/navigation
                // ============================================================
                const mainTable = document.querySelector('table.texto');
                if (mainTable) {
                    const rows = mainTable.querySelectorAll('tr');
                    rows.forEach(row => {
                        const cells = row.querySelectorAll('td');
                        if (cells.length >= 2) {
                            const labelCell = cells[0];
                            const valueCell = cells[1];
                            const label = (labelCell.innerText || '').toLowerCase().trim();
                            // Get value from span inside the cell, or the cell text itself
                            const valueSpan = valueCell.querySelector('span');
                            const value = valueSpan ? valueSpan.innerText.trim() :
                                         (valueCell.innerText || '').trim();

                            if (value && value.length > 0 && value.length < 300) {
                                // Map known labels
                                if (label.includes('nombre') || label.includes('razón social')) {
                                    if (!info.basico.razonSocial) info.basico.razonSocial = value;
                                } else if (label.includes('matrícula') && !label.includes('fecha')) {
                                    if (!info.basico.matricula) info.basico.matricula = value;
                                } else if (label.includes('identificación') || label.includes('nit')) {
                                    if (!info.basico.identificacion) info.basico.identificacion = value;
                                } else if (label.includes('estado') && !label.includes('unidos')) {
                                    if (!info.basico.estado) info.basico.estado = value;
                                } else if (label.includes('organización') || label.includes('organizacion')) {
                                    if (!info.basico.tipoOrganizacion) info.basico.tipoOrganizacion = value;
                                } else if (label.includes('año renovado') || label.includes('ultimo año')) {
                                    if (!info.basico.ultimoAnoRenovado) info.basico.ultimoAnoRenovado = value;
                                } else if (label.includes('sigla')) {
                                    if (!info.basico.sigla && value.length < 50) info.basico.sigla = value;
                                } else if (label.includes('dirección') && !label.includes('sedes') && !label.includes('horario')) {
                                    if (!info.ubicacion.direccion) info.ubicacion.direccion = value;
                                } else if (label.includes('teléfono') || label.includes('telefono')) {
                                    if (!info.ubicacion.telefono) info.ubicacion.telefono = value;
                                } else if (label.includes('email') || label.includes('correo')) {
                                    if (!info.ubicacion.email && value.includes('@')) info.ubicacion.email = value;
                                } else if (label.includes('ciudad') || label.includes('municipio')) {
                                    if (!info.ubicacion.ciudad) info.ubicacion.ciudad = value;
                                } else if (label.includes('departamento')) {
                                    if (!info.ubicacion.departamento) info.ubicacion.departamento = value;
                                } else if (label.includes('capital autorizado')) {
                                    info.informacionFinanciera.capitalAutorizado = value;
                                } else if (label.includes('capital suscrito')) {
                                    info.informacionFinanciera.capitalSuscrito = value;
                                } else if (label.includes('capital pagado')) {
                                    info.informacionFinanciera.capitalPagado = value;
                                } else if (label.includes('representante')) {
                                    if (!info.representacionLegal.nombre) info.representacionLegal.nombre = value;
                                } else if (label.includes('fecha') && label.includes('constitución')) {
                                    if (!info.basico.fechaConstitucion) info.basico.fechaConstitucion = value;
                                } else if (label.includes('fecha') && label.includes('matrícula')) {
                                    if (!info.basico.fechaMatricula) info.basico.fechaMatricula = value;
                                } else if (label.includes('duración') || label.includes('duracion')) {
                                    if (!info.basico.duracion) info.basico.duracion = value;
                                } else if (label.includes('actividad') && label.includes('económica')) {
                                    info.actividadEconomica.actividadPrincipal = value;
                                } else if (label.includes('objeto social')) {
                                    let obj = value;
                                    if (obj.length > 500) obj = obj.substring(0, 497) + '...';
                                    info.actividadEconomica.objetoSocial = obj;
                                }
                            }
                        }
                    });
                }

                // ============================================================
                // ESTRATEGIA 3: Extraer códigos CIIU si están presentes
                // ============================================================
                const pageText = document.body.innerText;

                // Look for CIIU codes in format "1234 - Description"
                const ciuuPattern = /\b(\d{4})\s*[-–:]\s*([A-ZÁÉÍÓÚ][^\n\d]{10,100})/g;
                let match;
                while ((match = ciuuPattern.exec(pageText)) !== null) {
                    const codigo = match[1];
                    const descripcion = match[2].trim();
                    // Avoid false positives (years, phone numbers, etc.)
                    if (!descripcion.includes('Renovado') &&
                        !descripcion.includes('Sedes') &&
                        !descripcion.includes('CCB') &&
                        !info.actividadEconomica.codigosCIIU.find(c => c.codigo === codigo)) {
                        info.actividadEconomica.codigosCIIU.push({ codigo, descripcion });
                    }
                }

                // Set primary activity from first CIIU if not already set
                if (!info.actividadEconomica.actividadPrincipal &&
                    info.actividadEconomica.codigosCIIU.length > 0) {
                    const first = info.actividadEconomica.codigosCIIU[0];
                    info.actividadEconomica.actividadPrincipal = `${first.codigo} - ${first.descripcion}`;
                }

                // ============================================================
                // ESTRATEGIA 4: Extraer establecimientos si están presentes
                // ============================================================
                const estTables = document.querySelectorAll('table');
                estTables.forEach(table => {
                    const tableText = table.innerText.toLowerCase();
                    // Only process tables that look like establishment listings
                    if (tableText.includes('establecimiento') ||
                        tableText.includes('sucursal') ||
                        tableText.includes('agencia')) {
                        const rows = Array.from(table.querySelectorAll('tr'));
                        rows.forEach(row => {
                            const cells = row.querySelectorAll('td');
                            if (cells.length >= 2) {
                                const firstCell = (cells[0].innerText || '').trim();
                                const secondCell = (cells[1].innerText || '').trim();
                                // Look for matricula pattern
                                if (/^\d{6,}$/.test(firstCell.replace(/\s/g, '')) && secondCell.length > 3) {
                                    info.establecimientos.push({
                                        matricula: firstCell,
                                        nombre: secondCell
                                    });
                                }
                            }
                        });
                    }
                });

                return info;
            });

            // Combinar información básica con detalles
            Object.entries(detailInfo.basico).forEach(([key, value]) => {
                if (value && (!result.company[key] || result.company[key].includes('SOCIEDAD'))) {
                    result.company[key] = value;
                }
            });

            // Asignar secciones expandidas
            if (Object.keys(detailInfo.ubicacion).length > 0) {
                result.ubicacion = detailInfo.ubicacion;
            }
            if (detailInfo.actividadEconomica.codigosCIIU.length > 0 ||
                detailInfo.actividadEconomica.actividadPrincipal ||
                detailInfo.actividadEconomica.objetoSocial) {
                result.actividadEconomica = detailInfo.actividadEconomica;
            }
            if (Object.keys(detailInfo.informacionFinanciera).length > 0) {
                result.informacionFinanciera = detailInfo.informacionFinanciera;
            }
            if (Object.keys(detailInfo.representacionLegal).length > 0) {
                result.representacionLegal = detailInfo.representacionLegal;
            }
            if (detailInfo.establecimientos.length > 0) {
                result.establecimientos = detailInfo.establecimientos;
            }
        }
        
        result.success = true;

        // ====================================================================
        // PASO 6: Enriquecer datos con fuentes terceras (opcional)
        // ====================================================================
        if (CLI_OPTIONS.ENRICH && result.company && result.company.razonSocial) {
            console.log('\n🔄 Enriqueciendo datos con fuentes terceras...');

            try {
                const enrichedData = await sources.fetchEnrichedData(
                    result.company.razonSocial,
                    {
                        debug: CLI_OPTIONS.DEBUG,
                        chromePath: CHROME_PATH
                    }
                );

                // Merge enriched ubicacion data (fill gaps, don't overwrite)
                if (enrichedData.ubicacion) {
                    if (!result.ubicacion) {
                        result.ubicacion = {};
                    }
                    Object.keys(enrichedData.ubicacion).forEach(key => {
                        if (!result.ubicacion[key]) {
                            result.ubicacion[key] = enrichedData.ubicacion[key];
                        }
                    });
                }

                // Merge enriched actividad economica (fill gaps)
                if (enrichedData.actividadEconomica) {
                    if (!result.actividadEconomica) {
                        result.actividadEconomica = { codigosCIIU: [] };
                    }
                    if (enrichedData.actividadEconomica.descripcion && !result.actividadEconomica.descripcion) {
                        result.actividadEconomica.descripcion = enrichedData.actividadEconomica.descripcion;
                    }
                }

                // Merge enriched financial data (fill gaps)
                if (enrichedData.informacionFinanciera) {
                    if (!result.informacionFinanciera) {
                        result.informacionFinanciera = {};
                    }
                    Object.keys(enrichedData.informacionFinanciera).forEach(key => {
                        if (!result.informacionFinanciera[key]) {
                            result.informacionFinanciera[key] = enrichedData.informacionFinanciera[key];
                        }
                    });
                }

                // Add forma juridica if available and not set
                if (enrichedData.formaJuridica && !result.company.formaJuridica) {
                    result.company.formaJuridica = enrichedData.formaJuridica;
                }

                // Update sources list
                if (enrichedData.sources && enrichedData.sources.length > 1) {
                    result.sources = enrichedData.sources;
                }

                const extraSources = enrichedData.sources.filter(s => s !== 'RUES/CCB');
                if (extraSources.length > 0) {
                    console.log(`✅ Datos enriquecidos desde: ${extraSources.join(', ')}`);
                } else {
                    console.log('⚠️  No se encontraron datos adicionales en fuentes terceras');
                }
            } catch (enrichError) {
                console.log(`⚠️  Error al enriquecer datos: ${enrichError.message}`);
                // Continue without enriched data
            }
        }

        // ====================================================================
        // PASO 7: Mostrar resultados formateados
        // ====================================================================
        console.log('\n' + '═'.repeat(60));
        console.log('📊 INFORMACIÓN DE LA EMPRESA');
        console.log('═'.repeat(60));

        const c = result.company;
        const displayFields = [
            ['Razón Social', c.razonSocial],
            ['NIT', `${nit}${dv ? '-' + dv : ''}`],
            ['Matrícula Mercantil', c.matricula],
            ['Cámara de Comercio', c.camara],
            ['Estado', c.estado],
            ['Tipo de Organización', c.tipoOrganizacion?.replace(/ó/g, 'ó')],
            ['Último Año Renovado', c.ultimoAnoRenovado],
            ['Sigla', c.sigla && !c.sigla.includes('Sedes') ? c.sigla : null]
        ];

        displayFields.forEach(([label, value]) => {
            if (value) console.log(`  ${label.padEnd(24)} ${value}`);
        });

        // Mostrar campos extendidos si se solicita
        if (CLI_OPTIONS.EXTENDED || CLI_OPTIONS.JSON_EXTENDED) {
            // Ubicación
            if (result.ubicacion && Object.keys(result.ubicacion).length > 0) {
                console.log('\n' + '─'.repeat(60));
                console.log('📍 UBICACIÓN');
                console.log('─'.repeat(60));
                const u = result.ubicacion;
                const ubicacionFields = [
                    ['Dirección', u.direccion || u.direccionComercial],
                    ['Ciudad/Municipio', u.ciudad || u.municipio],
                    ['Departamento', u.departamento],
                    ['Barrio', u.barrio],
                    ['Código Postal', u.codigoPostal],
                    ['Teléfono', u.telefono],
                    ['Email', u.email]
                ];
                ubicacionFields.forEach(([label, value]) => {
                    if (value) console.log(`  ${label.padEnd(24)} ${value}`);
                });
            }

            // Actividad Económica
            if (result.actividadEconomica) {
                console.log('\n' + '─'.repeat(60));
                console.log('🏭 ACTIVIDAD ECONÓMICA');
                console.log('─'.repeat(60));
                const ae = result.actividadEconomica;
                if (ae.actividadPrincipal) {
                    console.log(`  ${'Actividad Principal'.padEnd(24)} ${ae.actividadPrincipal}`);
                }
                if (ae.codigosCIIU && ae.codigosCIIU.length > 0) {
                    console.log(`  ${'Códigos CIIU'.padEnd(24)}`);
                    ae.codigosCIIU.forEach(ciiu => {
                        console.log(`    • ${ciiu.codigo}: ${ciiu.descripcion.substring(0, 50)}${ciiu.descripcion.length > 50 ? '...' : ''}`);
                    });
                }
                if (ae.objetoSocial) {
                    const obj = ae.objetoSocial.substring(0, 100);
                    console.log(`  ${'Objeto Social'.padEnd(24)} ${obj}${ae.objetoSocial.length > 100 ? '...' : ''}`);
                }
            }

            // Representante Legal
            if (result.representacionLegal && Object.keys(result.representacionLegal).length > 0) {
                console.log('\n' + '─'.repeat(60));
                console.log('👤 REPRESENTACIÓN LEGAL');
                console.log('─'.repeat(60));
                const rl = result.representacionLegal;
                const rlFields = [
                    ['Representante Legal', rl.nombre],
                    ['Documento', rl.documento],
                    ['Gerente', rl.gerente],
                    ['Suplente', rl.suplente]
                ];
                rlFields.forEach(([label, value]) => {
                    if (value) console.log(`  ${label.padEnd(24)} ${value}`);
                });
            }

            // Información Financiera
            if (result.informacionFinanciera && Object.keys(result.informacionFinanciera).length > 0) {
                console.log('\n' + '─'.repeat(60));
                console.log('💰 INFORMACIÓN FINANCIERA');
                console.log('─'.repeat(60));
                const fin = result.informacionFinanciera;
                const finFields = [
                    ['Capital Autorizado', fin.capitalAutorizado ? `$${fin.capitalAutorizado}` : null],
                    ['Capital Suscrito', fin.capitalSuscrito ? `$${fin.capitalSuscrito}` : null],
                    ['Capital Pagado', fin.capitalPagado ? `$${fin.capitalPagado}` : null],
                    ['Total Activos', fin.totalActivos ? `$${fin.totalActivos}` : null],
                    ['Total Ventas', fin.totalVentas ? `$${fin.totalVentas}` : null],
                    ['Patrimonio Neto', fin.patrimonioNeto],
                    ['Rango Ventas', fin.rangoVentas],
                    ['Utilidad Neta', fin.utilidadNeta],
                    ['Empleados', fin.empleados]
                ];
                finFields.forEach(([label, value]) => {
                    if (value) console.log(`  ${label.padEnd(24)} ${value}`);
                });
            }

            // Fechas importantes
            if (c.fechaConstitucion || c.fechaMatricula || c.duracion) {
                console.log('\n' + '─'.repeat(60));
                console.log('📅 FECHAS');
                console.log('─'.repeat(60));
                const fechaFields = [
                    ['Fecha Constitución', c.fechaConstitucion],
                    ['Fecha Matrícula', c.fechaMatricula],
                    ['Duración', c.duracion]
                ];
                fechaFields.forEach(([label, value]) => {
                    if (value) console.log(`  ${label.padEnd(24)} ${value}`);
                });
            }

            // Establecimientos
            if (result.establecimientos && result.establecimientos.length > 0) {
                console.log('\n' + '─'.repeat(60));
                console.log('🏢 ESTABLECIMIENTOS');
                console.log('─'.repeat(60));
                result.establecimientos.forEach((est, i) => {
                    console.log(`  ${(i + 1).toString().padEnd(3)} Mat. ${est.matricula}: ${est.nombre}`);
                });
            }

            // Fuentes de datos (when enriched)
            if (result.sources && result.sources.length > 1) {
                console.log('\n' + '─'.repeat(60));
                console.log('📚 FUENTES DE DATOS');
                console.log('─'.repeat(60));
                result.sources.forEach(source => {
                    console.log(`  • ${source}`);
                });
            }
        }

        console.log('═'.repeat(60) + '\n');
        
    } catch (error) {
        console.error('\n❌ Error:', error.message);
        result.error = error.message;
    } finally {
        // Cerrar navegador
        await browser.close();
    }

    // Mostrar JSON si se solicita
    if (CLI_OPTIONS.JSON_EXTENDED) {
        // JSON completo con estructura anidada
        console.log('📦 JSON Output (Extended):');
        console.log(JSON.stringify(result, null, 2));
    } else if (CLI_OPTIONS.JSON) {
        // JSON básico (backwards compatible)
        const basicResult = {
            success: result.success,
            query: result.query,
            company: result.company,
            error: result.error
        };
        console.log('📦 JSON Output:');
        console.log(JSON.stringify(basicResult, null, 2));
    }

    return result;
}

// ============================================================================
// INTERFAZ DE LÍNEA DE COMANDOS (CLI)
// ============================================================================

/**
 * Procesa argumentos de línea de comandos y ejecuta la consulta
 */
function main() {
    const args = process.argv.slice(2).filter(a => !a.startsWith('--'));

    // Mostrar ayuda si no hay argumentos
    if (args.length < 1) {
        console.log(`
╔═══════════════════════════════════════════════════════════════╗
║  RUES Colombia - Consulta de Empresas por NIT v0.3.0          ║
║  Business Cyborgs - bc_extraer_info_rues_v0                   ║
╚═══════════════════════════════════════════════════════════════╝

Uso: node rues-lookup.js <NIT> [DV] [opciones]

Argumentos:
  NIT             Número de Identificación Tributaria (obligatorio)
  DV              Dígito de verificación (opcional)

Opciones:
  --json          Salida JSON básica (compatible con v0.1)
  --extended      Mostrar todos los campos en consola
  --json-extended Salida JSON completa con estructura anidada
  --debug         Guardar HTML y screenshot para inspección
  --enrich        Enriquecer con fuentes terceras (Informa Colombia, Empresite)

Campos extraídos:
  Básicos:        Razón Social, NIT, Matrícula, Cámara, Estado
  Ubicación:      Dirección, Ciudad, Departamento, Teléfono, Email
  Actividad:      Códigos CIIU, Actividad Principal, Objeto Social
  Legal:          Representante Legal, Fecha Constitución
  Financiero:     Capital (Autorizado/Suscrito/Pagado), Empleados
  Adicional:      Establecimientos/Sucursales

Campos adicionales con --enrich:
  Financiero:     Patrimonio Neto, Rango Ventas, Utilidad Neta
  Ubicación:      Datos verificados desde fuentes múltiples

Ejemplos:
  node rues-lookup.js 900866449 4              # Consulta básica
  node rues-lookup.js 900866449-4 --extended   # Todos los campos
  node rues-lookup.js 900866449 4 --json-extended  # JSON completo
  node rues-lookup.js 900866449 4 --debug      # Modo depuración
  node rues-lookup.js 900866449 4 --enrich     # Datos enriquecidos

Fuente de datos: Cámara de Comercio de Bogotá (RUES)
Fuentes adicionales (--enrich): Informa Colombia, Empresite
Más info: https://github.com/scarlettdetekelala/bc_extraer_info_rues_v0
`);
        process.exit(1);
    }

    let nit = args[0];
    let dv = args[1] || '';

    // Manejar formato NIT-DV (ej: 900866449-4)
    if (nit.includes('-')) {
        [nit, dv] = nit.split('-');
    }

    // Limpiar NIT de caracteres no numéricos
    nit = nit.replace(/[.-]/g, '');

    // Ejecutar consulta
    lookupNIT(nit, dv);
}

// Ejecutar si es el módulo principal
main();

// Exportar función para uso como módulo
module.exports = { lookupNIT };
