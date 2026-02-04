/**
 * ============================================================================
 * Informa Colombia - Third-party Company Data Scraper
 * ============================================================================
 *
 * Extracts extended company information from Informa Colombia
 * (einforma.co) including address, phone, financial data.
 *
 * This module is used as a secondary data source after RUES lookup
 * to enrich company information with fields not available in RUES.
 *
 * Data extracted:
 *   - Dirección completa
 *   - Teléfono
 *   - Ciudad, Departamento
 *   - Actividad económica (CIIU description)
 *   - Forma Jurídica
 *   - Patrimonio Neto
 *   - Rango Ventas, Utilidad Neta
 *
 * Author: Business Cyborgs
 * License: MIT
 * ============================================================================
 */

const puppeteer = require('puppeteer-core');

// ============================================================================
// CONFIGURACIÓN
// ============================================================================

/**
 * Base URL for Informa Colombia company pages
 */
const INFORMA_BASE_URL = 'https://www.einforma.co/informacion-empresa';

/**
 * Chrome executable path (same as main module)
 */
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/**
 * Timeout for page loads (ms)
 */
const PAGE_TIMEOUT = 15000;

// ============================================================================
// SLUG GENERATION
// ============================================================================

/**
 * Generates a URL-friendly slug from a company's razonSocial
 *
 * @param {string} razonSocial - Company name (e.g., "KOHETE S A S")
 * @returns {string} URL slug (e.g., "kohete-sas")
 *
 * @example
 * generateSlug("KOHETE S A S")     // "kohete-sas"
 * generateSlug("ESCALADN SAS")     // "escaladn-sas"
 * generateSlug("CAFÉ & CÍA LTDA")  // "cafe-cia-ltda"
 */
function generateSlug(razonSocial) {
    if (!razonSocial || typeof razonSocial !== 'string') {
        return '';
    }

    return razonSocial
        .toLowerCase()
        // Normalize accented characters to ASCII equivalents
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        // Remove special characters except spaces and hyphens
        .replace(/[^a-z0-9\s-]/g, '')
        // Replace multiple spaces with single space
        .replace(/\s+/g, ' ')
        // Trim whitespace
        .trim()
        // Replace spaces with hyphens
        .replace(/\s/g, '-')
        // Collapse multiple hyphens
        .replace(/-+/g, '-')
        // Remove leading/trailing hyphens
        .replace(/^-|-$/g, '');
}

/**
 * Generates alternative slug variations to try if main slug fails
 *
 * @param {string} razonSocial - Company name
 * @returns {string[]} Array of possible slugs to try
 */
function generateSlugVariations(razonSocial) {
    const baseSlug = generateSlug(razonSocial);
    const variations = [baseSlug];

    // Variation: Remove common suffixes
    const suffixPatterns = ['-sas', '-s-a-s', '-sa', '-ltda', '-limitada'];
    for (const suffix of suffixPatterns) {
        if (baseSlug.endsWith(suffix)) {
            variations.push(baseSlug.replace(new RegExp(suffix + '$'), ''));
        }
    }

    // Variation: Normalize "S A S" to "sas"
    if (baseSlug.includes('-s-a-s')) {
        variations.push(baseSlug.replace('-s-a-s', '-sas'));
    }

    // Variation: Remove hyphens between single letters
    const compactedSlug = baseSlug.replace(/-([a-z])-([a-z])-([a-z])/g, '$1$2$3');
    if (compactedSlug !== baseSlug) {
        variations.push(compactedSlug);
    }

    return [...new Set(variations)]; // Remove duplicates
}

// ============================================================================
// DATA EXTRACTION
// ============================================================================

/**
 * Extracts company data from Informa Colombia page using Puppeteer
 *
 * @param {string} slug - URL slug for the company
 * @param {object} options - Optional configuration
 * @param {boolean} options.debug - Save debug files
 * @param {string} options.chromePath - Path to Chrome executable
 * @returns {Promise<object|null>} Extracted data or null if not found
 */
async function fetchInformaData(slug, options = {}) {
    if (!slug) {
        return null;
    }

    const chromePath = options.chromePath || CHROME_PATH;
    const url = `${INFORMA_BASE_URL}/${slug}`;

    let browser = null;

    try {
        browser = await puppeteer.launch({
            executablePath: chromePath,
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });

        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36');

        // Navigate to company page
        const response = await page.goto(url, {
            waitUntil: 'domcontentloaded',
            timeout: PAGE_TIMEOUT
        });

        // Check if page exists (404 or redirect to search)
        if (!response || response.status() === 404) {
            return null;
        }

        // Check if we landed on a search page instead of company page
        const pageUrl = page.url();
        if (pageUrl.includes('/buscador') || pageUrl.includes('/search')) {
            return null;
        }

        // Wait for content to load
        await page.waitForSelector('body', { timeout: 5000 });

        // Extract data from page
        const data = await page.evaluate(() => {
            const result = {
                source: 'Informa Colombia',
                ubicacion: {},
                actividadEconomica: {},
                informacionFinanciera: {},
                formaJuridica: null
            };

            // Helper to get text from selector
            const getText = (selector) => {
                const el = document.querySelector(selector);
                return el ? el.innerText.trim() : null;
            };

            // Helper to get text by label in tables
            const getByLabel = (labelText) => {
                const labels = document.querySelectorAll('th, td, dt, .label, strong');
                for (const label of labels) {
                    if (label.innerText.toLowerCase().includes(labelText.toLowerCase())) {
                        // Try next sibling or next cell
                        const nextEl = label.nextElementSibling;
                        if (nextEl) {
                            return nextEl.innerText.trim();
                        }
                        // Try parent row, next cell
                        const row = label.closest('tr');
                        if (row) {
                            const cells = row.querySelectorAll('td');
                            if (cells.length > 1) {
                                return cells[cells.length - 1].innerText.trim();
                            }
                        }
                    }
                }
                return null;
            };

            // Extract company info from structured data or tables
            const pageText = document.body.innerText;

            // Look for address patterns - require address to start with common street patterns
            const direccionPatterns = [
                /Direcci[oó]n[:\s]+([A-Z0-9][^\n]+)/i,
                /Domicilio[:\s]+([A-Z0-9][^\n]+)/i,
                /Ubicaci[oó]n[:\s]+([A-Z0-9][^\n]+)/i
            ];
            for (const pattern of direccionPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1] && match[1].length > 5 && match[1].length < 150) {
                    // Clean up common trailing text
                    let addr = match[1].trim()
                        .replace(/\s*(y contacto|Teléfono|Tel\.?|Fax|Email|Ciudad|Municipio|CP|Código).*$/i, '')
                        .trim();
                    if (addr.length > 5) {
                        result.ubicacion.direccion = addr;
                        break;
                    }
                }
            }

            // Look for phone patterns
            const telefonoPatterns = [
                /Tel[eé]fono[:\s]+([0-9\s\-\+\(\)]+)/i,
                /Tel[:\s]+([0-9\s\-\+\(\)]+)/i,
                /Contacto[:\s]+([0-9\s\-\+\(\)]+)/i
            ];
            for (const pattern of telefonoPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1]) {
                    const phone = match[1].trim().replace(/\s+/g, '');
                    if (phone.length >= 7 && phone.length <= 15) {
                        result.ubicacion.telefono = phone;
                        break;
                    }
                }
            }

            // Look for city
            const ciudadPatterns = [
                /Ciudad[:\s]+([A-ZÁÉÍÓÚÑ][a-záéíóúñ\sÁÉÍÓÚ]+)/i,
                /Municipio[:\s]+([A-ZÁÉÍÓÚÑ][a-záéíóúñ\sÁÉÍÓÚ]+)/i
            ];
            for (const pattern of ciudadPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1] && match[1].length < 50) {
                    let city = match[1].trim()
                        .replace(/\s*(Departamento|Teléfono|Tel\.|CP|Código|Email|Actividad).*$/i, '')
                        .trim();
                    if (city.length > 2) {
                        result.ubicacion.ciudad = city;
                        break;
                    }
                }
            }

            // Look for department
            const deptoPatterns = [
                /Departamento[:\s]+([A-ZÁÉÍÓÚÑ][a-záéíóúñ\sÁÉÍÓÚ]+)/i
            ];
            for (const pattern of deptoPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1] && match[1].length < 50) {
                    let dept = match[1].trim()
                        .replace(/\s*(Teléfono|Tel\.|CP|Código|Email|Actividad|NIT).*$/i, '')
                        .trim();
                    if (dept.length > 2) {
                        result.ubicacion.departamento = dept;
                        break;
                    }
                }
            }

            // Look for economic activity
            const actividadPatterns = [
                /Actividad[:\s]+([^\n]+)/i,
                /CIIU[:\s]+(\d{4}[^\n]*)/i,
                /Objeto Social[:\s]+([^\n]{10,200})/i
            ];
            for (const pattern of actividadPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1]) {
                    result.actividadEconomica.descripcion = match[1].trim();
                    break;
                }
            }

            // Look for legal form
            const formaPatterns = [
                /Forma Jur[ií]dica[:\s]+([^\n]+)/i,
                /Tipo Sociedad[:\s]+([^\n]+)/i
            ];
            for (const pattern of formaPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1] && match[1].length < 100) {
                    result.formaJuridica = match[1].trim();
                    break;
                }
            }

            // Look for financial info - Patrimonio Neto
            const patrimonioPatterns = [
                /Patrimonio\s*(?:Neto)?[:\s]+([0-9.,]+(?:\s*COP)?)/i,
                /Capital[:\s]+([0-9.,]+(?:\s*COP)?)/i
            ];
            for (const pattern of patrimonioPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1]) {
                    result.informacionFinanciera.patrimonioNeto = match[1].trim();
                    break;
                }
            }

            // Look for sales range
            const ventasPatterns = [
                /(?:Rango\s*)?Ventas[:\s]+([^\n]+)/i,
                /Ingresos[:\s]+([0-9.,]+(?:\s*COP)?)/i
            ];
            for (const pattern of ventasPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1] && match[1].length < 100) {
                    result.informacionFinanciera.rangoVentas = match[1].trim();
                    break;
                }
            }

            // Look for net profit
            const utilidadPatterns = [
                /Utilidad\s*(?:Neta)?[:\s]+([0-9.,\-]+(?:\s*COP)?)/i,
                /Ganancia[:\s]+([0-9.,\-]+(?:\s*COP)?)/i
            ];
            for (const pattern of utilidadPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1]) {
                    result.informacionFinanciera.utilidadNeta = match[1].trim();
                    break;
                }
            }

            // Clean up empty objects
            if (Object.keys(result.ubicacion).length === 0) {
                delete result.ubicacion;
            }
            if (Object.keys(result.actividadEconomica).length === 0) {
                delete result.actividadEconomica;
            }
            if (Object.keys(result.informacionFinanciera).length === 0) {
                delete result.informacionFinanciera;
            }
            if (!result.formaJuridica) {
                delete result.formaJuridica;
            }

            return result;
        });

        return data;

    } catch (error) {
        // Log error but don't throw - return null to indicate failure
        if (options.debug) {
            console.error(`[Informa Colombia] Error fetching ${slug}: ${error.message}`);
        }
        return null;
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

/**
 * Attempts to fetch data using multiple slug variations
 *
 * @param {string} razonSocial - Company name
 * @param {object} options - Fetch options
 * @returns {Promise<object|null>} Extracted data or null
 */
async function fetchByCompanyName(razonSocial, options = {}) {
    const slugs = generateSlugVariations(razonSocial);

    for (const slug of slugs) {
        if (options.debug) {
            console.log(`[Informa Colombia] Trying slug: ${slug}`);
        }

        const data = await fetchInformaData(slug, options);

        if (data && (data.ubicacion || data.informacionFinanciera)) {
            return data;
        }
    }

    return null;
}

// ============================================================================
// EXPORTS
// ============================================================================

module.exports = {
    generateSlug,
    generateSlugVariations,
    fetchInformaData,
    fetchByCompanyName,
    INFORMA_BASE_URL
};
