# bc_extraer_info_rues_v0

🇨🇴 **Herramienta para extraer información de empresas colombianas desde el RUES**

Consulta datos de empresas en el Registro Único Empresarial y Social (RUES) de Colombia usando el NIT como identificador.

## 📋 Información que extrae

| Campo | Descripción |
|-------|-------------|
| Razón Social | Nombre legal de la empresa |
| NIT | Número de Identificación Tributaria con DV |
| Matrícula Mercantil | Número de registro en Cámara de Comercio |
| Cámara de Comercio | Cámara donde está registrada |
| Estado | ACTIVA / INACTIVA / CANCELADA |
| Tipo de Organización | S.A.S., Ltda., etc. |
| Último Año Renovado | Año de última renovación del registro |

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
node rues-lookup.js <NIT> [DV]

# Ejemplos
node rues-lookup.js 900866449 4
node rues-lookup.js 900866449-4
node rues-lookup.js 900866449 4 --json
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
  Sigla                    (Sin sigla)
═══════════════════════════════════════════════════════
```

### JSON (con `--json`)
```json
{
  "success": true,
  "query": {
    "nit": "900866449",
    "dv": "4"
  },
  "company": {
    "camara": "BOGOTA",
    "matricula": "0002591109",
    "razonSocial": "KOHETE S A S",
    "tipoOrganizacion": "SOCIEDAD POR ACCIONES SIMPLIFICADA",
    "ultimoAnoRenovado": "2025",
    "estado": "ACTIVA"
  },
  "error": null
}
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
- **Cámara de Comercio de Bogotá** - Fuente de datos (RUES)

## 📝 Notas

- La herramienta usa web scraping del portal de la CCB
- Respeta los términos de uso del sitio
- Diseñada para consultas puntuales, no para scraping masivo
- Los datos provienen del RUES (fuente oficial)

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
