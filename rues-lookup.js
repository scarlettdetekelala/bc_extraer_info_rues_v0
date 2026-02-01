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
 *   - Razón Social
 *   - NIT con dígito de verificación
 *   - Matrícula Mercantil
 *   - Cámara de Comercio
 *   - Estado (Activa/Inactiva)
 *   - Tipo de Organización Jurídica
 *   - Último año de renovación
 * 
 * Uso:
 *   node rues-lookup.js <NIT> [DV] [--json]
 * 
 * Ejemplos:
 *   node rues-lookup.js 900866449 4
 *   node rues-lookup.js 900866449-4
 *   node rues-lookup.js 900866449 4 --json
 * 
 * Requisitos:
 *   - Node.js 18+
 *   - Google Chrome instalado en /Applications/Google Chrome.app (macOS)
 *   - puppeteer-core (npm install puppeteer-core)
 * 
 * Autor: Business Cyborgs (https://github.com/scarlettdetekelala)
 * Licencia: MIT
 * Versión: 0.1.0
 * ============================================================================
 */

const puppeteer = require('puppeteer-core');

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
    // Estructura del resultado
    const result = {
        success: false,
        query: { nit, dv },
        company: null,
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
            
            // Extraer información adicional de la página de detalle
            const detailInfo = await page.evaluate(() => {
                const text = document.body.innerText;
                const info = {};
                
                // Patrones para extraer datos específicos
                const patterns = [
                    [/Nombre o Razón Social:\s*(.+)/i, 'razonSocial'],
                    [/Matrícula\s+(\d+)/i, 'matricula'],
                    [/Identificación\s+(\d+\s*-?\s*\d*)/i, 'identificacion'],
                    [/Estado\s+([A-Z]+)/i, 'estado'],
                    [/Organización Jurídica\s+(.+?)(?=\n|Ultimo)/i, 'tipoOrganizacion'],
                    [/Ultimo Año Renovado\s+(\d{4})/i, 'ultimoAnoRenovado'],
                    [/Sigla\s+([A-Z0-9\s]+)(?=\n)/i, 'sigla']
                ];
                
                patterns.forEach(([pattern, key]) => {
                    const match = text.match(pattern);
                    if (match && match[1]) {
                        const value = match[1].trim();
                        // Filtrar valores incorrectos (contenido de página)
                        if (!value.includes('Sedes') && !value.includes('Direcciones') && value.length < 100) {
                            info[key] = value;
                        }
                    }
                });
                
                return info;
            });
            
            // Combinar información básica con detalles
            Object.entries(detailInfo).forEach(([key, value]) => {
                if (value && (!result.company[key] || result.company[key].includes('SOCIEDAD'))) {
                    result.company[key] = value;
                }
            });
        }
        
        result.success = true;
        
        // ====================================================================
        // PASO 6: Mostrar resultados formateados
        // ====================================================================
        console.log('\n' + '═'.repeat(55));
        console.log('📊 INFORMACIÓN DE LA EMPRESA');
        console.log('═'.repeat(55));
        
        const c = result.company;
        const displayFields = [
            ['Razón Social', c.razonSocial],
            ['NIT', `${nit}${dv ? '-' + dv : ''}`],
            ['Matrícula Mercantil', c.matricula],
            ['Cámara de Comercio', c.camara],
            ['Estado', c.estado],
            ['Tipo de Organización', c.tipoOrganizacion?.replace(/ó/g, 'ó')],
            ['Último Año Renovado', c.ultimoAnoRenovado],
            ['Sigla', c.sigla && !c.sigla.includes('Sedes') ? c.sigla : '(Sin sigla)']
        ];
        
        displayFields.forEach(([label, value]) => {
            if (value) console.log(`  ${label.padEnd(24)} ${value}`);
        });
        
        console.log('═'.repeat(55) + '\n');
        
    } catch (error) {
        console.error('\n❌ Error:', error.message);
        result.error = error.message;
    } finally {
        // Cerrar navegador
        await browser.close();
    }
    
    // Mostrar JSON si se solicita
    if (process.argv.includes('--json')) {
        console.log('📦 JSON Output:');
        console.log(JSON.stringify(result, null, 2));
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
║  RUES Colombia - Consulta de Empresas por NIT                 ║
║  Business Cyborgs - bc_extraer_info_rues_v0                   ║
╚═══════════════════════════════════════════════════════════════╝

Uso: node rues-lookup.js <NIT> [DV] [--json]

Argumentos:
  NIT       Número de Identificación Tributaria (obligatorio)
  DV        Dígito de verificación (opcional)
  --json    Mostrar resultado en formato JSON

Ejemplos:
  node rues-lookup.js 900866449 4
  node rues-lookup.js 900866449-4
  node rues-lookup.js 900866449 4 --json

Fuente de datos: Cámara de Comercio de Bogotá (RUES)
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
