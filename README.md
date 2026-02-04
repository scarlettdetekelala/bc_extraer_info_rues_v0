# bc_extraer_info_rues_v0

🇨🇴 **Herramienta para extraer información de empresas colombianas desde el RUES**

Consulta datos de empresas en el Registro Único Empresarial y Social (RUES) de Colombia usando el NIT como identificador. Opcionalmente enriquece los datos con fuentes terceras (Informa Colombia, Empresite).

## 📋 Información que extrae

### Campos Básicos (siempre disponibles)

| Campo | Descripción |
|-------|-------------|
| Razón Social | Nombre legal de la empresa |
| NIT | Número de Identificación Tributaria con DV |
| Matrícula Mercantil | Número de registro en Cámara de Comercio |
| Cámara de Comercio | Cámara donde está registrada |
| Estado | ACTIVA / INACTIVA / CANCELADA |
| Tipo de Organización | S.A.S., Ltda., etc. |
| Último Año Renovado | Año de última renovación del registro |

### Campos Extendidos (cuando están disponibles en la fuente)

| Categoría | Campos |
|-----------|--------|
| Ubicación | Dirección, Ciudad, Departamento, Teléfono, Email |
| Actividad Económica | Códigos CIIU, Actividad Principal, Objeto Social |
| Información Legal | Representante Legal, Fecha Constitución, Duración |
| Información Financiera | Capital (Autorizado/Suscrito/Pagado), Empleados |
| Adicional | Establecimientos/Sucursales |

### Campos Adicionales con `--enrich`

| Categoría | Campos | Fuente |
|-----------|--------|--------|
| Financiera | Patrimonio Neto, Rango Ventas, Utilidad Neta | Informa Colombia |
| Ubicación | Dirección verificada, Teléfono completo | Informa Colombia, Empresite |
| Legal | Forma Jurídica | Informa Colombia, Empresite |

## 🚀 Instalación

```bash
# Clonar repositorio
git clone https://github.com/scarlettdetekelala/bc_extraer_info_rues_v0.git
cd bc_extraer_info_rues_v0

# Instalar dependencias
npm install
```

### Requisitos

- **Node.js** 18 o superior
- **Google Chrome** instalado
- **macOS, Windows o Linux**

## 💻 Uso

### Línea de comandos

```bash
# Formato básico
node rues-lookup.js <NIT> [DV] [opciones]

# Opciones disponibles
--json          # Salida JSON básica (compatible con v0.1)
--extended      # Mostrar todos los campos en consola
--json-extended # Salida JSON completa con estructura anidada
--debug         # Guardar HTML y screenshot para inspección
--enrich        # Enriquecer con fuentes terceras (Informa Colombia, Empresite)

# Ejemplos
node rues-lookup.js 900866449 4              # Consulta básica
node rues-lookup.js 900866449-4 --extended   # Todos los campos en pantalla
node rues-lookup.js 900866449 4 --json       # JSON básico
node rues-lookup.js 900866449 4 --json-extended  # JSON completo
node rues-lookup.js 900866449 4 --enrich     # Datos enriquecidos
node rues-lookup.js 900866449 4 --enrich --json-extended  # JSON enriquecido
```

### Como módulo de Node.js

```javascript
const { lookupNIT } = require('./rues-lookup');

async function consultar() {
    const result = await lookupNIT('900866449', '4');

    if (result.success) {
        console.log(result.company.razonSocial);  // "KOHETE S A S"
        console.log(result.company.estado);        // "ACTIVA"
    }
}

consultar();
```

## 📤 Salida

### Terminal
```
🔍 Consultando NIT: 900866449-4

📄 Cargando consulta RUES (CCB)...
🔎 Buscando...

✅ Empresa encontrada: KOHETE S A S
📋 Obteniendo detalles...

🔄 Enriqueciendo datos con fuentes terceras...
✅ Datos enriquecidos desde: Informa Colombia

═══════════════════════════════════════════════════════
📊 INFORMACIÓN DE LA EMPRESA
═══════════════════════════════════════════════════════
  Razón Social             KOHETE S A S
  NIT                      900866449-4
  Matrícula Mercantil      0002591109
  Cámara de Comercio       BOGOTA
  Estado                   ACTIVA
  Tipo de Organización     SOCIEDAD POR ACCIONES SIMPLIFICADA
  Último Año Renovado      2025
───────────────────────────────────────────────────────
📍 UBICACIÓN
───────────────────────────────────────────────────────
  Dirección                CARRERA 20 40 87
  Ciudad/Municipio         BOGOTA
  Teléfono                 6012456192
───────────────────────────────────────────────────────
💰 INFORMACIÓN FINANCIERA
───────────────────────────────────────────────────────
  Patrimonio Neto          37.637.293 COP
  Rango Ventas             Menor de 1.000.000.000 COP
───────────────────────────────────────────────────────
📚 FUENTES DE DATOS
───────────────────────────────────────────────────────
  • RUES/CCB
  • Informa Colombia
═══════════════════════════════════════════════════════
```

### JSON (con `--json`)
```json
{
  "success": true,
  "query": { "nit": "900866449", "dv": "4" },
  "company": {
    "camara": "BOGOTA",
    "matricula": "0002591109",
    "razonSocial": "KOHETE S A S",
    "tipoOrganizacion": "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
    "ultimoAnoRenovado": "2025",
    "estado": "ACTIVA",
    "identificacion": "00000900866449 - 4"
  },
  "error": null
}
```

### JSON Extendido con --enrich (con `--json-extended`)
```json
{
  "success": true,
  "query": { "nit": "900866449", "dv": "4" },
  "company": { ... },
  "ubicacion": {
    "direccion": "CARRERA 20 40 87",
    "ciudad": "BOGOTA",
    "departamento": "BOGOTA",
    "telefono": "6012456192"
  },
  "actividadEconomica": {
    "actividadPrincipal": "...",
    "codigosCIIU": [{ "codigo": "6201", "descripcion": "..." }],
    "descripcion": "Otras actividades profesionales...",
    "objetoSocial": "..."
  },
  "informacionFinanciera": {
    "capitalAutorizado": "...",
    "patrimonioNeto": "37.637.293 COP",
    "rangoVentas": "Menor de 1.000.000.000 COP",
    "utilidadNeta": "..."
  },
  "representacionLegal": { "nombre": "...", "documento": "..." },
  "establecimientos": [{ "matricula": "...", "nombre": "..." }],
  "sources": ["RUES/CCB", "Informa Colombia"],
  "metadata": { "fechaConsulta": "2026-02-04T...", "version": "0.3.0" },
  "error": null
}
```
*Nota: Los campos extendidos se llenan cuando están disponibles en las fuentes de datos.*

## 🔄 Flujo de datos con --enrich

```
┌─────────────────┐      ┌──────────────────┐      ┌─────────────────┐
│   NIT Input     │──────▶│   RUES/CCB       │──────▶│  Basic Data     │
│   900866449-4   │      │   (Primary)       │      │  razonSocial    │
└─────────────────┘      └──────────────────┘      └────────┬────────┘
                                                            │
                         ┌──────────────────┐               │
                         │  Slug Generator  │◀──────────────┘
                         │  "kohete-sas"    │
                         └────────┬─────────┘
                                  │
                    ┌─────────────┴─────────────┐
                    ▼                           ▼
         ┌──────────────────┐        ┌──────────────────┐
         │ Informa Colombia │        │    Empresite     │
         │   (Primary)      │        │   (Backup)       │
         └────────┬─────────┘        └────────┬─────────┘
                  │                           │
                  └─────────────┬─────────────┘
                                ▼
                    ┌──────────────────────┐
                    │   Merged Result      │
                    │   + sources array    │
                    └──────────────────────┘
```

## ⚙️ Configuración

Para sistemas diferentes a macOS, modificar la ruta de Chrome en `rues-lookup.js`:

```javascript
// macOS (default)
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Windows
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

// Linux
const CHROME_PATH = '/usr/bin/google-chrome';
```

## 🔧 Tecnologías

- **Node.js** - Runtime de JavaScript
- **Puppeteer** - Automatización de navegador
- **Cámara de Comercio de Bogotá** - Fuente de datos primaria (RUES)
- **Informa Colombia** - Fuente de datos secundaria (--enrich)
- **Empresite** - Fuente de datos de respaldo (--enrich)

## 📁 Estructura del proyecto

```
bc_extraer_info_rues_v0/
├── rues-lookup.js          # Módulo principal
├── sources/
│   ├── index.js            # Agregador de fuentes
│   ├── informa-colombia.js # Scraper Informa Colombia
│   └── empresite.js        # Scraper Empresite (backup)
├── package.json
└── README.md
```

## 📝 Notas

- La herramienta usa web scraping del portal de la CCB y fuentes terceras
- Respeta los términos de uso de los sitios
- Diseñada para consultas puntuales, no para scraping masivo
- Los datos primarios provienen del RUES (fuente oficial)
- Los datos enriquecidos provienen de agregadores públicos

## 🤝 Contribuciones

¡Las contribuciones son bienvenidas! Por favor:

1. Fork el repositorio
2. Crea una rama (`git checkout -b feature/nueva-funcionalidad`)
3. Commit tus cambios (`git commit -m 'Agregar nueva funcionalidad'`)
4. Push a la rama (`git push origin feature/nueva-funcionalidad`)
5. Abre un Pull Request

## 📄 Licencia

MIT License - Ver [LICENSE](LICENSE) para más detalles.

## 👤 Autor

**Business Cyborgs**
- GitHub: [@scarlettdetekelala](https://github.com/scarlettdetekelala)
- Proyecto: [bc_extraer_info_rues_v0](https://github.com/scarlettdetekelala/bc_extraer_info_rues_v0)

---

*Hecho con 🤖 por Business Cyborgs - Potenciando humanos con IA*
