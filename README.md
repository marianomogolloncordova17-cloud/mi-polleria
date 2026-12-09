# mi-polleria — Plataforma SaaS Multi-Restaurante Serverless (QR + WhatsApp + Caja Edge)

Sistema **100% serverless, multi-tenant y sin frameworks pesados** (Vanilla JS + Cloudflare Pages + Pages Functions + Cloudflare KV) para digitalizar cartas por QR en mesa, enviar pedidos estructurados por WhatsApp sin comisiones y gestionar la caja diaria con exportación a Excel (`.xlsx`) directamente desde el navegador del administrador.

**Producción en vivo:** `https://polleria-las-brasas.pages.dev`

---

## 1. Resumen Ejecutivo y Propuesta de Valor

En restaurantes y pollerías de alta rotación, los cuellos de botella en hora punta (espera al mozo, pedidos incompletos, adicionales no ofrecidos y cuadre manual al cierre) reducen el ticket promedio y generan fricción operativa.

**¿Qué resuelve esta plataforma?**
- **Carta QR ultrarrápida (Mobile-First):** Carga instantánea desde el Edge sin instalar apps ni registrar cuentas, con navegación sticky por categorías, temporizador real sincronizado con hora oficial de Perú (`America/Lima`, UTC-5), *Order Bumps* de 1 clic y persistencia temporal del carrito (`sessionStorage` por `local + mesa`, 45 min).
- **Pedidos estructurados por WhatsApp sin comisiones:** El cliente arma su pedido, elige método de pago (`Yape`, `Plin`, `Efectivo`) y envía el detalle exacto a Caja o Cocina vía `wa.me`, manteniendo la confirmación humana en mesa como control antifraude.
- **Gestión y Caja del Día en tiempo real desde el celular:** Cada pedido enviado se registra silenciosamente (`keepalive: true`) en Cloudflare KV. Desde `/admin.html`, el dueño confirma/anula ventas, edita precios o marca platos como `Agotado hoy` y descarga el **Cierre Diario en Excel (`.xlsx`)** sin depender de ninguna PC encendida ni bots locales.
- **Arquitectura SaaS Multi-Restaurante ("Concierge"):** Un único despliegue atiende múltiples locales aislados (`?local=<slug>`) con identidad visual propia, PIN de acceso independiente y control centralizado de suscripción (`activo: true/false`) para el Super-Admin.

---

## 2. Arquitectura Serverless "Costo Cero"

Toda la plataforma corre en la red Edge de Cloudflare (nodo local en Lima con latencia mínima) y en el navegador del usuario, eliminando servidores VPS, bases de datos tradicionales y procesos residentes en Windows.

```mermaid
flowchart LR
  C["Cliente en Mesa (QR ?local=slug&mesa=N)"] -->|"HTTPS"| P["Cloudflare Pages (CDN Estático)"]
  P -->|"GET /api/catalogo"| F["Pages Functions (Edge API)"]
  F -->|"Lee config y menú"| KV["Cloudflare KV (CATALOGO_KV)"]
  C -->|"POST /api/pedidos (keepalive)"| F
  F -->|"Guarda pedidos:local:YYYY-MM-DD (TTL 90d)"| KV
  C -->|"Abre pedido formateado"| WA["WhatsApp Nativo (wa.me)"]
  A["Dueño / Super-Admin (/admin.html)"] -->|"GET / PUT / PATCH con Bearer PIN"| F
  A -->|"Genera Cierre_Polleria_YYYY-MM-DD.xlsx"| XL["SheetJS en Navegador (Client-Side)"]
```

### Servicios Estratégicos y Ahorro Operativo

| Componente | Tecnología utilizada | Qué infraestructura / costo reemplaza |
|---|---|---|
| **Frontend y Assets** | Cloudflare Pages (HTML/CSS/Vanilla JS + WebP) | Hosting tradicional, VPS o servidores Node/Nginx; incluye SSL automático y CDN global gratuito. |
| **Backend Serverless** | Cloudflare Pages Functions (`/functions/api/**`) | Servidor backend 24/7 (EC2, Railway, Render) o scripts/bots locales corriendo en la laptop del local. |
| **Base de Datos Edge** | Cloudflare KV (`CATALOGO_KV`, TTL 90 días en pedidos) | Base de datos gestionada mensual; la retención automática de 90 días evita mantenimiento manual. |
| **Canal de Comanda** | WhatsApp nativo (`wa.me` / `web.whatsapp.com`) | APIs de mensajería de pago (WhatsApp Business API / Twilio) y comisiones por pedido de apps de terceros. |
| **Cierre Contable Excel** | SheetJS (`xlsx.full.min.js`) ejecutado en el navegador | Generación pesada en servidor o bots locales con `puppeteer` para emitir el reporte `.xlsx`. |

---

## 3. Estructura del Proyecto

```text
polleria-las-brasas-web/
├── index.html                      # SPA pública de la carta digital (mobile-first)
├── estilo.css                      # Sistema de diseño con variables dinámicas (--color-primario)
├── app.js                          # Motor de carta, carrito, promo, tracking silencioso y wa.me
├── admin.html                      # Panel móvil (Menú/WhatsApp, Caja del Día + Excel, Super-Admin)
├── menu.js                         # Respaldo offline (file://) del local demo
├── wrangler.toml                   # Configuración de Cloudflare Pages y binding CATALOGO_KV
├── optimizador-fotos.html          # Herramienta local: recorte 600x600 y conversión WebP (<80 KB)
├── validador.html                  # Linter offline de estructura de catálogos e imágenes
├── empaquetador.html               # Generador/empaquetador auxiliar WebP 500x500
├── clientes/
│   └── polleria-1.js               # Plantilla estática de ejemplo para modo offline
├── fotos/                          # Imágenes .webp servidas estáticamente
└── functions/
    └── api/
        ├── _utils.js               # Sanitize slug, hora America/Lima y verifyAdminRequest (2 niveles)
        ├── _default-demo.js        # Catálogo inicial por defecto si KV está vacío
        ├── catalogo.js             # GET /api/catalogo?local=<id>
        ├── pedidos.js              # POST /api/pedidos
        └── admin/
            ├── catalogo.js         # GET / PUT /api/admin/catalogo?local=<id>
            ├── pedidos.js          # GET / PATCH /api/admin/pedidos?local=<id>
            └── saas.js             # GET / POST / PATCH /api/admin/saas (solo Super-Admin)
```

---

## 4. Arquitectura SaaS Multi-Restaurante

### Aislamiento de Claves en `CATALOGO_KV`
Todos los identificadores de local se normalizan mediante `sanitizeLocalId()` (`^[a-z0-9-]{2,32}$`, valor por defecto `"demo"`):

| Clave en KV | Contenido | Retención |
|---|---|---|
| `catalogo:<local>` | Configuración comercial, `whatsappCaja`, `marketing` (`promoDia`, `recompensa`) y `menu`. *(Compatibilidad automática con la clave previa `local:demo` si `catalogo:demo` aún no existe).* | Permanente |
| `pedidos:<local>:<YYYY-MM-DD>` | Arreglo cronológico de pedidos del día (`id`, `hora`, `mesa`, `detalle`, `nota`, `bonus`, `metodoPago`, `total`, `estado`). | `expirationTtl: 7776000` (90 días) |
| `saas_config:<local>` | Metadatos SaaS privados: `{ local, nombre, activo, pin, colorPrimario, logo, createdAt }`. | Permanente |
| `saas:locales` | Índice maestro con el arreglo de slugs registrados (inicia con `["demo"]`). | Permanente |

### Modelo de Seguridad de 2 Niveles (`verifyAdminRequest`)
Todas las rutas `/api/admin/**` exigen `Authorization: Bearer <PIN>`:

1. **Super-Admin (`role: "superadmin"`):** El PIN coincide con la variable secreta `ADMIN_PIN` configurada en Cloudflare Pages. Tiene acceso total a cualquier `?local=<id>` y al módulo exclusivo `/api/admin/saas`.
2. **Dueño de Restaurante (`role: "owner"`):** El PIN coincide con el campo `pin` almacenado en `saas_config:<local>`. Tiene acceso restringido estrictamente a su propio restaurante (`Menú y WhatsApp` y `Caja del Día`), recibiendo `401`/`403` si intenta consultar otro local o el módulo Super-Admin.

### Control de Suscripción (`activo: true/false`)
Si el Super-Admin pausa un local (`activo: false`), `GET /api/catalogo?local=<id>` responde inmediatamente `{ activo: false, local, nombre, mensaje: "Esta carta digital está temporalmente pausada." }` sin exponer el menú ni el `pin`, y el frontend muestra una pantalla limpia de servicio pausado.

---

## 5. Referencia de Endpoints API

| Método | Ruta | Nivel de Acceso | Propósito |
|---|---|---|---|
| `GET` | `/api/catalogo?local=<id>` | Público | Devuelve estado `activo`, `colorPrimario`, `logo`, `serverTimeISO` (`-05:00`) y `catalogo`. Caché Edge `max-age=20, stale-while-revalidate=60` (`no-store` con `?fresh=1` o si está pausado). |
| `POST` | `/api/pedidos` | Público | Registra un nuevo pedido con `estado: "pendiente"` en `pedidos:<local>:<YYYY-MM-DD>` (TTL 90 días). |
| `GET` | `/api/admin/catalogo?local=<id>` | `owner` / `superadmin` | Obtiene el catálogo del local y su `saasConfig` pública (sin exponer `pin`). |
| `PUT` | `/api/admin/catalogo?local=<id>` | `owner` / `superadmin` | Valida estructura, sanitiza `whatsappCaja` (11–15 dígitos) y publica cambios en `catalogo:<local>`. |
| `GET` | `/api/admin/pedidos?local=<id>&fecha=YYYY-MM-DD` | `owner` / `superadmin` | Lista los pedidos del local para la fecha indicada (por defecto hoy en `America/Lima`). |
| `PATCH` | `/api/admin/pedidos?local=<id>` | `owner` / `superadmin` | Actualiza `estado` (`pendiente`, `confirmado`, `anulado`) y/o `metodoPago` de un pedido por `id`. |
| `GET` | `/api/admin/saas` | Solo `superadmin` | Lista todos los restaurantes de `saas:locales` con estado, color y si tienen PIN de dueño. |
| `POST` | `/api/admin/saas` | Solo `superadmin` | Da de alta un nuevo restaurante clonando la plantilla base en `catalogo:<local>` y creando `saas_config:<local>`. |
| `PATCH` | `/api/admin/saas` | Solo `superadmin` | Activa/pausa un restaurante (`activo`), cambia su `pin`, `nombre`, `colorPrimario` o `logo`. |

---

## 6. Guía Operativa (Uso Diario y Onboarding)

### Para el Super-Admin (Onboarding de nuevos locales)
1. Ingresa a `https://tu-proyecto.pages.dev/admin.html` con tu secreto `ADMIN_PIN`.
2. Abre la pestaña **`🏢 Super-Admin`**.
3. En **➕ Crear Nuevo Restaurante**, ingresa el slug (ej. `polleria-norte`), nombre, WhatsApp receptor (`51...`), PIN del dueño y color primario.
4. Entrega al dueño sus dos enlaces listos para imprimir en QR o guardar en su celular:
   - **Carta QR para mesas:** `https://tu-proyecto.pages.dev/?local=<slug>&mesa=1` (cambiando `mesa=N` por cada mesa).
   - **Panel de Administración:** `https://tu-proyecto.pages.dev/admin.html?local=<slug>`.
5. Desde la misma pestaña puedes **Pausar / Activar** el servicio en 1 clic o **Editar PIN** si el cliente olvida su clave.

### Para el Dueño de Restaurante (Operación diaria)
1. Abre `https://tu-proyecto.pages.dev/admin.html?local=<slug>` desde el teléfono e ingresa tu PIN.
2. **Pestaña `📋 Menú y WhatsApp`:**
   - Cambia el número receptor de WhatsApp en caliente.
   - Enciende o apaga la **Promo Relámpago**, configura los días activos (`Lun`–`Dom`), hora límite (`horaFin`) y precios.
   - Marca platos como **`Disponible / Agotado hoy`** y actualiza precios. Pulsa **Guardar y publicar cambios**.
3. **Pestaña `📊 Caja del Día`:**
   - Revisa los pedidos entrantes (llegan en estado `pendiente`), ajusta el método de pago si el cliente cambió de `Yape` a `Efectivo` y pulsa **`✅ Confirmar`** o **`❌ Anular`**.
   - Los totales en vivo (**Total del Día**, **Yape**, **Plin**, **Efectivo**) suman únicamente pedidos **confirmados**.
   - Al cierre de la jornada, pulsa **`📥 Descargar Cierre Excel (.xlsx)`** para bajar `Cierre_Polleria_YYYY-MM-DD.xlsx` con el detalle y las filas de resumen.

### Herramientas Auxiliares (Offline en Navegador)
- **`optimizador-fotos.html`:** Convierte fotos reales tomadas con celular (`JPG`/`PNG`/`HEIC`) a formato `.webp` cuadrado **`600×600 px` (`< 80 KB`)**, renombradas exactamente según `menu.js` para subirlas a `fotos/`.
- **`validador.html`:** Valida la integridad estructural del catálogo estático (`menu.js` y `clientes/*.js`) y verifica que todas las rutas de imágenes existan.
- **Modo Offline (`file://`):** Si la web se abre sin conexión o como archivo local, `app.js` cae automáticamente a `menu.js` (o `clientes/<local>.js`) como respaldo.

---

## 7. Despliegue, Variables y Hoja de Ruta de Escalamiento

### Requisitos y Comandos de Despliegue (Wrangler CLI)
El proyecto está vinculado mediante `wrangler.toml` al namespace `CATALOGO_KV`. Para desplegar cambios o configurar secretos desde tu terminal:

```bash
# 1. Iniciar sesión en Cloudflare (una sola vez)
npx wrangler login

# 2. Configurar el PIN secreto de Super-Admin en producción (nunca en código)
npx wrangler pages secret put ADMIN_PIN --project-name polleria-las-brasas

# 3. Probar localmente con KV simulado y funciones Edge
npx wrangler pages dev . --kv CATALOGO_KV --binding ADMIN_PIN=<TU_PIN_LOCAL>

# 4. Desplegar a producción en Cloudflare Pages
npx wrangler pages deploy . --project-name polleria-las-brasas --branch main
```

### Límites del Tier Gratuito y Hoja de Ruta de Escalamiento
El diseño actual está optimizado para operar con **costo cero** dentro del plan Free de Cloudflare:
- **Límites de Cloudflare KV (Free Tier):** **100,000 lecturas/día** y **1,000 escrituras/día**, con **consistencia eventual** (los cambios en KV tardan unos segundos en propagarse globalmente; además, `GET /api/catalogo` usa caché Edge de 20s). Para 1 a ~15 restaurantes operando en mesas locales, 1,000 escrituras diarias cubren sobradamente el flujo (`POST /api/pedidos` + `PATCH` de confirmación + ediciones de menú).
- **Evolución a Cloudflare D1 (SQLite Edge):** Cuando la red supere decenas de locales concurrentes o requiera reportes históricos multi-mes, inventario descontado por unidad y transacciones ACID sin riesgo de *race conditions* en escrituras simultáneas sobre el mismo arreglo diario, migrar la tabla `pedidos` a **Cloudflare D1**.
- **Evolución a Cloudflare R2:** Cuando los dueños necesiten subir fotografías reales de platos directamente desde `/admin.html` sin hacer commits en GitHub, conectar un bucket **Cloudflare R2** (sin costos de egress) detrás de un endpoint firmado `/api/admin/upload`.
