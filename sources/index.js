/**
 * ============================================================================
 * Third-party Data Sources - Index
 * ============================================================================
 *
 * Aggregates all third-party data sources for enriching RUES company data.
 * Provides a unified interface for fetching extended company information.
 *
 * Available sources:
 *   1. Informa Colombia (primary) - richest data including financial info
 *   2. Empresite (backup) - basic address and contact info
 *
 * Author: Business Cyborgs
 * License: MIT
 * ============================================================================
 */

const informaColombia = require('./informa-colombia');
const empresite = require('./empresite');

/**
 * Fetches extended company data from all available third-party sources
 * Tries primary source first, falls back to backup sources if needed.
 *
 * @param {string} razonSocial - Company name from RUES
 * @param {object} options - Configuration options
 * @param {boolean} options.debug - Enable debug logging
 * @param {string} options.chromePath - Path to Chrome executable
 * @returns {Promise<object>} Merged data from all successful sources
 */
async function fetchEnrichedData(razonSocial, options = {}) {
    const result = {
        ubicacion: {},
        actividadEconomica: {},
        informacionFinanciera: {},
        sources: ['RUES/CCB']
    };

    // Try Informa Colombia first (richest data source)
    if (options.debug) {
        console.log('\n🔄 Enriching data from third-party sources...');
        console.log('  → Trying Informa Colombia...');
    }

    const informaData = await informaColombia.fetchByCompanyName(razonSocial, options);

    if (informaData) {
        result.sources.push('Informa Colombia');

        // Merge ubicacion data
        if (informaData.ubicacion) {
            Object.assign(result.ubicacion, informaData.ubicacion);
        }

        // Merge actividad economica
        if (informaData.actividadEconomica) {
            Object.assign(result.actividadEconomica, informaData.actividadEconomica);
        }

        // Merge financial info
        if (informaData.informacionFinanciera) {
            Object.assign(result.informacionFinanciera, informaData.informacionFinanciera);
        }

        // Add forma juridica if available
        if (informaData.formaJuridica) {
            result.formaJuridica = informaData.formaJuridica;
        }

        if (options.debug) {
            console.log('  ✓ Informa Colombia: Data found');
        }
    } else if (options.debug) {
        console.log('  ✗ Informa Colombia: No data found');
    }

    // Try Empresite as backup if Informa Colombia didn't return location data
    if (!result.ubicacion.direccion && !result.ubicacion.telefono) {
        if (options.debug) {
            console.log('  → Trying Empresite (backup)...');
        }

        const empresiteData = await empresite.fetchByCompanyName(razonSocial, options);

        if (empresiteData) {
            result.sources.push('Empresite');

            // Merge ubicacion data (only fill gaps)
            if (empresiteData.ubicacion) {
                Object.keys(empresiteData.ubicacion).forEach(key => {
                    if (!result.ubicacion[key]) {
                        result.ubicacion[key] = empresiteData.ubicacion[key];
                    }
                });
            }

            // Merge actividad economica (only fill gaps)
            if (empresiteData.actividadEconomica) {
                Object.keys(empresiteData.actividadEconomica).forEach(key => {
                    if (!result.actividadEconomica[key]) {
                        result.actividadEconomica[key] = empresiteData.actividadEconomica[key];
                    }
                });
            }

            // Add forma juridica if not already set
            if (empresiteData.formaJuridica && !result.formaJuridica) {
                result.formaJuridica = empresiteData.formaJuridica;
            }

            if (options.debug) {
                console.log('  ✓ Empresite: Data found');
            }
        } else if (options.debug) {
            console.log('  ✗ Empresite: No data found');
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

    return result;
}

/**
 * Generates slugs for all sources from a company name
 * Useful for debugging and testing slug generation
 *
 * @param {string} razonSocial - Company name
 * @returns {object} Slugs for each source
 */
function generateAllSlugs(razonSocial) {
    return {
        informaColombia: informaColombia.generateSlugVariations(razonSocial),
        empresite: empresite.generateSlugVariations(razonSocial)
    };
}

// ============================================================================
// EXPORTS
// ============================================================================

module.exports = {
    // Main function for enriching data
    fetchEnrichedData,
    generateAllSlugs,

    // Individual source modules
    informaColombia,
    empresite
};
