/**
 * ============================================================================
 * Empresite Colombia - Backup Third-party Company Data Scraper
 * ============================================================================
 *
 * Extracts extended company information from Empresite
 * (empresite.eleconomistaamerica.co) as a backup data source.
 *
 * This module is used when Informa Colombia fails to return data.
 *
 * Data extracted:
 *   - Dirección
 *   - Teléfono (partial)
 *   - Localidad, Departamento
 *   - Actividad económica
 *   - Forma Jurídica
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
 * Base URL for Empresite Colombia company pages
 */
const EMPRESITE_BASE_URL = 'https://empresite.eleconomistaamerica.co';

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
 * Generates an Empresite-style slug from a company's razonSocial
 * Empresite uses UPPERCASE slugs with .html extension
 *
 * @param {string} razonSocial - Company name (e.g., "KOHETE S A S")
 * @returns {string} URL slug (e.g., "KOHETE-SAS.html")
 *
 * @example
 * generateSlug("KOHETE S A S")     // "KOHETE-SAS.html"
 * generateSlug("ESCALADN SAS")     // "ESCALADN-SAS.html"
 */
function generateSlug(razonSocial) {
    if (!razonSocial || typeof razonSocial !== 'string') {
        return '';
    }

    const slug = razonSocial
        .toUpperCase()
        // Normalize accented characters to ASCII equivalents
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        // Remove special characters except spaces and hyphens
        .replace(/[^A-Z0-9\s-]/g, '')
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

    return slug + '.html';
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
    const suffixPatterns = ['-SAS', '-S-A-S', '-SA', '-LTDA', '-LIMITADA'];
    for (const suffix of suffixPatterns) {
        const htmlSuffix = suffix + '.html';
        if (baseSlug.endsWith(htmlSuffix)) {
            variations.push(baseSlug.replace(htmlSuffix, '.html'));
        }
    }

    // Variation: Normalize "S-A-S" to "SAS"
    if (baseSlug.includes('-S-A-S')) {
        variations.push(baseSlug.replace('-S-A-S', '-SAS'));
    }

    // Variation: Remove hyphens between single letters
    const compactedSlug = baseSlug
        .replace('.html', '')
        .replace(/-([A-Z])-([A-Z])-([A-Z])/g, '$1$2$3') + '.html';
    if (compactedSlug !== baseSlug) {
        variations.push(compactedSlug);
    }

    return [...new Set(variations)]; // Remove duplicates
}

// ============================================================================
// DATA EXTRACTION
// ============================================================================

/**
 * Extracts company data from Empresite page using Puppeteer
 *
 * @param {string} slug - URL slug for the company (with .html)
 * @param {object} options - Optional configuration
 * @param {boolean} options.debug - Save debug files
 * @param {string} options.chromePath - Path to Chrome executable
 * @returns {Promise<object|null>} Extracted data or null if not found
 */
async function fetchEmpresiteData(slug, options = {}) {
    if (!slug) {
        return null;
    }

    const chromePath = options.chromePath || CHROME_PATH;
    const url = `${EMPRESITE_BASE_URL}/${slug}`;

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

        // Check if page exists
        if (!response || response.status() === 404) {
            return null;
        }

        // Check page title for 404 indication
        const title = await page.title();
        if (title.toLowerCase().includes('no encontrada') ||
            title.toLowerCase().includes('not found')) {
            return null;
        }

        // Wait for content to load
        await page.waitForSelector('body', { timeout: 5000 });

        // Extract data from page
        const data = await page.evaluate(() => {
            const result = {
                source: 'Empresite',
                ubicacion: {},
                actividadEconomica: {},
                formaJuridica: null
            };

            const pageText = document.body.innerText;

            // Look for address patterns - more strict patterns to avoid partial matches
            const direccionPatterns = [
                /Direcci[oó]n comercial[:\s]+([A-Z0-9][^\n]+)/i,
                /Direcci[oó]n[:\s]+([A-Z0-9][^\n]+)/i,
                /Domicilio[:\s]+([A-Z0-9][^\n]+)/i
            ];
            for (const pattern of direccionPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1] && match[1].length > 5 && match[1].length < 150) {
                    // Clean up common trailing text
                    let addr = match[1].trim()
                        .replace(/\s*(y contacto|Teléfono|Tel\.?|Fax|Email).*$/i, '')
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
                /Tel[:\s]+([0-9\s\-\+\(\)]+)/i
            ];
            for (const pattern of telefonoPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1]) {
                    const phone = match[1].trim().replace(/\s+/g, '');
                    if (phone.length >= 6 && phone.length <= 15) {
                        result.ubicacion.telefono = phone;
                        break;
                    }
                }
            }

            // Helper function to clean extracted text
            const cleanText = (text) => {
                if (!text) return '';
                return text
                    .replace(/[\n\t\r]+/g, ' ')  // Replace newlines/tabs with spaces
                    .replace(/\s+/g, ' ')         // Collapse multiple spaces
                    .trim();
            };

            // Look for locality - extract just the first word/name after the label
            const localidadPatterns = [
                /Localidad[\s\n\t:]+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑA-Z\s]{2,30})/i,
                /Ciudad[\s\n\t:]+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑA-Z\s]{2,30})/i,
                /Municipio[\s\n\t:]+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑA-Z\s]{2,30})/i
            ];
            for (const pattern of localidadPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1]) {
                    let city = cleanText(match[1])
                        .replace(/\s*(Departamento|Teléfono|Tel|CP|Código|Email|Actividad|BOGOTA\s+BOGOTA).*$/i, '')
                        .trim();
                    // Take only the first word if it looks like city name
                    if (city.includes('Departamento') || city.includes('BOGOTA BOGOTA')) {
                        city = city.split(/\s+/)[0];
                    }
                    if (city.length > 2 && city.length < 30) {
                        result.ubicacion.ciudad = city;
                        break;
                    }
                }
            }

            // Look for department
            const deptoPatterns = [
                /Departamento[\s\n\t:]+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑA-Z\s]{2,30})/i
            ];
            for (const pattern of deptoPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1]) {
                    let dept = cleanText(match[1])
                        .replace(/\s*(Teléfono|Tel|CP|Código|Email|Actividad|NIT).*$/i, '')
                        .trim();
                    // Take only the first word if there's noise
                    const words = dept.split(/\s+/);
                    if (words.length > 2) {
                        dept = words[0];
                    }
                    if (dept.length > 2 && dept.length < 30) {
                        result.ubicacion.departamento = dept;
                        break;
                    }
                }
            }

            // Look for economic activity
            const actividadPatterns = [
                /Actividad[:\s]+([^\n]+)/i,
                /Sector[:\s]+([^\n]+)/i
            ];
            for (const pattern of actividadPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1] && match[1].length < 200) {
                    result.actividadEconomica.descripcion = match[1].trim();
                    break;
                }
            }

            // Look for legal form
            const formaPatterns = [
                /Forma Jur[ií]dica[:\s]+([^\n]+)/i,
                /Tipo[:\s]+(S\.?A\.?S\.?|LTDA|LIMITADA|S\.?A\.?)/i
            ];
            for (const pattern of formaPatterns) {
                const match = pageText.match(pattern);
                if (match && match[1] && match[1].length < 100) {
                    result.formaJuridica = match[1].trim();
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
            if (!result.formaJuridica) {
                delete result.formaJuridica;
            }

            return result;
        });

        return data;

    } catch (error) {
        if (options.debug) {
            console.error(`[Empresite] Error fetching ${slug}: ${error.message}`);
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
            console.log(`[Empresite] Trying slug: ${slug}`);
        }

        const data = await fetchEmpresiteData(slug, options);

        if (data && data.ubicacion) {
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
    fetchEmpresiteData,
    fetchByCompanyName,
    EMPRESITE_BASE_URL
};
