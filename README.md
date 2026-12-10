# mi-polleria — Plataforma SaaS Multi-Restaurante Serverless (QR + WhatsApp + D1)

Sistema **100% serverless, multi-tenant y sin frameworks pesados** (Vanilla JS + Cloudflare Pages + Pages Functions + **Arquitectura Híbrida KV + D1**) para digitalizar cartas por QR en mesa, enviar pedidos estructurados por WhatsApp sin comisiones y gestionar la caja diaria con exportación a Excel (`.xlsx`) directamente desde el navegador del administrador.

**Producción en vivo:** `https://polleria-las-brasas.pages.dev`

---

## 1. Resumen Ejecutivo y Propuesta de Valor

En restaurantes y pollerías de alta rotación, los cuellos de botella en hora punta (espera al mozo, pedidos incompletos, adicionales no ofrecidos y cuadre manual al cierre) reducen el ticket promedio y generan fricción operativa.

**¿Qué resuelve esta plataforma?**
- **Carta QR ultrarrápida (Mobile-First):** Carga instantánea desde el Edge sin instalar apps ni registrar cuentas, con navegación sticky por categorías, temporizador real sincronizado con hora oficial de Perú (`America/Lima`, UTC-5), *Order Bumps* de 1 clic y persistencia temporal del carrito (`sessionStorage` por `local + mesa`, 45 min).
- **Pedidos estructurados por WhatsApp sin comisiones:** El cliente arma su pedido, elige método de pago (`Yape`, `Plin`, `Efectivo`) y envía el detalle exacto a Caja o Cocina vía `wa.me`, manteniendo la confirmación humana en mesa como control antifraude.
- **Caja del Día transaccional y Cierre Excel en tiempo real:** Cada pedido enviado se guarda atómicamente en **Cloudflare D1 (`PEDIDOS_DB`)** mediante `fetch(..., { keepalive: true })`. Desde `/admin.html`, el dueño confirma/anula ventas, edita precios o marca platos como `Agotado hoy` y descarga el **Cierre Diario en Excel (`.xlsx`)** sin depender de PCs encendidas ni bots locales.
- **Arquitectura SaaS Multi-Restaurante ("Concierge"):** Un único despliegue atiende múltiples locales aislados (`?local=<slug>`) con identidad visual propia, PIN de acceso independiente y control centralizado de suscripción (`activo: true/false`) para el Super-Admin.

---

## 2. Arquitectura Híbrida Serverless "Costo Cero" (KV + D1)

Separamos las cargas de trabajo según su patrón de acceso:
- **Cloudflare KV (`CATALOGO_KV`):** Almacena catálogos, precios, WhatsApp y configuración SaaS (lecturas masivas de ultra baja latencia desde la caché Edge).
- **Cloudflare D1 (`PEDIDOS_DB`):** Base de datos SQLite transaccional en el Edge para los pedidos diarios (hasta **100,000 escrituras/día** en capa gratuita, cero colisiones por concurrencia en horas pico y limpieza automática de retención a 90 días vía SQL sin cron jobs).

```mermaid
flowchart LR
  C["Cliente en Mesa (QR ?local=slug&mesa=N)"] -->|"HTTPS"| P["Cloudflare Pages (CDN Estático)"]
  P -->|"GET /api/catalogo"| F["Pages Functions (Edge API)"]
  F -->|"Lectura rápida de menú y config SaaS"| KV["Cloudflare KV (CATALOGO_KV)"]
  C -->|"POST /api/pedidos (keepalive)"| F
  F -->|"INSERT atómico por local_id"| D1["Cloudflare D1 SQLite (PEDIDOS_DB)"]
  C -->|"Abre pedido formateado"| WA["WhatsApp Nativo (wa.me)"]
  A["Dueño / Super-Admin (/admin.html)"] -->|"GET / PUT menú y SaaS"| KV
  A -->|"GET / PATCH pedidos + limpieza 90d"| D1
  A -->|"Genera Cierre_Polleria_YYYY-MM-DD.xlsx"| XL["SheetJS en Navegador (Client-Side)"]
```

### Servicios Estratégicos y Ahorro Operativo

| Componente | Tecnología utilizada | Qué infraestructura / costo reemplaza |
|---|---|---|
| **Frontend y Assets** | Cloudflare Pages (HTML/CSS/Vanilla JS + WebP) | Hosting tradicional, VPS o servidores Node/Nginx; incluye SSL automático y CDN global gratuito. |
| **Backend Serverless** | Cloudflare Pages Functions (`/functions/api/**`) | Servidor backend 24/7 (EC2, Railway, Render) o bots locales corriendo en la laptop del local. |
| **Catálogos y Config SaaS** | Cloudflare KV (`CATALOGO_KV`) | Caché distribuida (Redis) para lecturas ultrarrápidas de cartas y configuración multi-local. |
| **Pedidos Transaccionales** | Cloudflare D1 (`PEDIDOS_DB`, SQLite Edge) | Base de datos relacional administrada; soporta 100,000 escrituras/día gratis, evita *race conditions* y ejecuta retención SQL a 90 días. |
| **Canal de Comanda** | WhatsApp nativo (`wa.me` / `web.whatsapp.com`) | APIs de mensajería de pago (WhatsApp Business API / Twilio) y comisiones por pedido de apps de terceros. |
| **Cierre Contable Excel** | SheetJS (`xlsx.full.min.js`) en el navegador | Generación pesada en servidor o scripts locales con `puppeteer` para emitir el reporte `.xlsx`. |

---

## 3. Estructura del Proyecto

```text
polleria-las-brasas-web/
├── index.html                      # SPA pública de la carta digital (mobile-first)
├── estilo.css                      # Sistema de diseño con variables dinámicas (--color-primario)
├── app.js                          # Motor de carta, carrito, promo, tracking silencioso y wa.me
├── admin.html                      # Panel móvil (Menú/WhatsApp, Caja del Día + Excel, Super-Admin)
├── menu.js                         # Respaldo offline (file://) del local demo
├── wrangler.toml                   # Bindings CATALOGO_KV y PEDIDOS_DB para Cloudflare Pages
├── migrations/
│   ├── 0001_init_pedidos.sql       # Esquema SQL e índice (local_id, fecha) para D1
│   ├── 0002_init_resenas.sql       # Tabla resenas (ventana 30 opiniones + anti-spam)
│   └── 0003_add_items_json_pedidos.sql # Columna items_json para interoperabilidad semántica
├── optimizador-fotos.html          # Herramienta local: recorte 600x600 y conversión WebP (<80 KB)
├── validador.html                  # Linter offline de estructura de catálogos e imágenes
├── empaquetador.html               # Generador/empaquetador auxiliar WebP 500x500
├── clientes/
│   └── polleria-1.js               # Plantilla estática de ejemplo para modo offline
├── fotos/                          # Imágenes .webp servidas estáticamente
└── functions/
    └── api/
        ├── _utils.js               # Sanitize slug, hora America/Lima (.sss) y verifyAdminRequest
        ├── _default-demo.js        # Catálogo inicial por defecto si KV está vacío
        ├── catalogo.js             # GET /api/catalogo?local=<id> (KV)
        ├── pedidos.js              # POST /api/pedidos (D1 INSERT atómico con items_json)
        ├── resenas.js              # GET / POST /api/resenas (D1, anti-spam + poda a 30)
        └── admin/
            ├── catalogo.js         # GET / PUT /api/admin/catalogo?local=<id> (KV)
            ├── pedidos.js          # GET / PATCH /api/admin/pedidos?local=<id> (D1 + limpieza 90d)
            ├── resenas.js          # GET / DELETE /api/admin/resenas?local=<id> (moderación D1)
            └── saas.js             # GET / POST / PATCH /api/admin/saas (KV, solo Super-Admin)
```

---

## 4. Arquitectura SaaS Multi-Restaurante

### Aislamiento de Datos (KV + D1)
Todos los identificadores de local se normalizan mediante `sanitizeLocalId()` (`^[a-z0-9-]{2,32}$`, valor por defecto `"demo"`):

- **En `CATALOGO_KV`:**
  - `catalogo:<local>`: Menú, precios, WhatsApp y marketing *(con fallback a `local:demo` para compatibilidad)*.
  - `saas_config:<local>`: Metadatos privados `{ local, nombre, activo, pin, colorPrimario, logo, createdAt }`.
  - `saas:locales`: Índice maestro con el arreglo de slugs registrados.
- **En `PEDIDOS_DB` (D1 SQLite):**
  - **Tabla `pedidos`:** Índice `idx_pedidos_local_fecha (local_id, fecha)` y columna semántica `items_json` (arreglo estructurado de ítems con `cantidad`, `subtotal`, `variante`, `extra`, `categoria` y `equivalentePollo`). Cada `GET /api/admin/pedidos?local=<id>` purga automáticamente registros mayores a **90 días**.
  - **Tabla `resenas`:** Opiniones reales por local (`idx_resenas_local_created`) con protección anti-spam multicapa (honeypot, `ip_hash` con tope de 5/hora para permitir Wi-Fi compartido, `fingerprint` cada 10 min y bloqueo de duplicados en 24h) y poda automática a las **últimas 30 reseñas** por restaurante.

### Modelo de Seguridad de 2 Niveles (`verifyAdminRequest`)
Todas las rutas `/api/admin/**` exigen `Authorization: Bearer <PIN>`:

1. **Super-Admin (`role: "superadmin"`):** El PIN coincide con la variable secreta `ADMIN_PIN` configurada en Cloudflare Pages. Tiene acceso total a cualquier `?local=<id>` y al módulo exclusivo `/api/admin/saas`.
2. **Dueño de Restaurante (`role: "owner"`):** El PIN coincide con el campo `pin` almacenado en `saas_config:<local>`. Tiene acceso restringido estrictamente a su propio restaurante (`Menú y WhatsApp` y `Caja del Día`), recibiendo `401`/`403` si intenta consultar otro local o el módulo Super-Admin.

### Control de Suscripción (`activo: true/false`)
Si el Super-Admin pausa un local (`activo: false`), `GET /api/catalogo?local=<id>` responde inmediatamente `{ activo: false, local, nombre, mensaje: "Esta carta digital está temporalmente pausada." }` sin exponer el menú ni el `pin`, y el frontend muestra una pantalla limpia de servicio pausado.

---

## 5. Referencia de Endpoints API

| Método | Ruta | Almacén | Nivel de Acceso | Propósito |
|---|---|---|---|---|
| `GET` | `/api/catalogo?local=<id>` | KV | Público | Devuelve `activo`, `colorPrimario`, `logo`, `serverTimeISO` (`-05:00`) y `catalogo`. Caché Edge `max-age=20, stale-while-revalidate=60` (`no-store` con `?fresh=1`). |
| `POST` | `/api/pedidos` | D1 + KV | Público | Valida existencia/estado activo del local e inserta atómicamente en `PEDIDOS_DB` (`detalle` + `items_json`). |
| `GET` / `POST` | `/api/resenas?local=<id>` | D1 + KV | Público | Lista últimas 30 opiniones reales y publica nuevas reseñas con anti-spam multicapa y poda deslizante. |
| `GET` / `DELETE` | `/api/admin/resenas?local=<id>` | D1 | `owner` / `superadmin` | Moderación de opiniones del local (borrado en 1 clic aislado por `local_id`). |
| `GET` | `/api/admin/catalogo?local=<id>` | KV | `owner` / `superadmin` | Obtiene el catálogo del local y su `saasConfig` pública (sin exponer `pin`). |
| `PUT` | `/api/admin/catalogo?local=<id>` | KV | `owner` / `superadmin` | Valida estructura, sanitiza `whatsappCaja` (11–15 dígitos) y publica cambios en `catalogo:<local>`. |
| `GET` | `/api/admin/pedidos?local=<id>&fecha=YYYY-MM-DD` | D1 | `owner` / `superadmin` | Ejecuta limpieza de >90 días para el local y lista los pedidos de esa fecha (`ORDER BY created_at DESC`). |
| `PATCH` | `/api/admin/pedidos?local=<id>` | D1 | `owner` / `superadmin` | Actualiza atómicamente `estado` y/o `metodo_pago` filtrando por `id` y `local_id` (`404` si pertenece a otro local). |
| `GET` | `/api/admin/saas` | KV | Solo `superadmin` | Lista todos los restaurantes de `saas:locales` con estado, color y si tienen PIN de dueño. |
| `POST` | `/api/admin/saas` | KV | Solo `superadmin` | Da de alta un nuevo restaurante clonando la plantilla base en `catalogo:<local>` y creando `saas_config:<local>`. |
| `PATCH` | `/api/admin/saas` | KV | Solo `superadmin` | Activa/pausa un restaurante (`activo`), cambia su `pin`, `nombre`, `colorPrimario` o `logo`. |

---

## 6. Guía Operativa (Uso Diario y Onboarding)

### Para el Super-Admin (Onboarding de nuevos locales)
1. Ingresa a `https://tu-proyecto.pages.dev/admin.html` con tu secreto `ADMIN_PIN`.
2. Abre la pestaña **`🏢 Super-Admin`**.
3. En **➕ Crear Nuevo Restaurante**, ingresa el slug (ej. `polleria-norte`), nombre, WhatsApp receptor (`51...`), PIN del dueño y color primario.
4. Entrega al dueño sus enlaces listos para imprimir en QR o abrir en su celular:
   - **Carta QR para mesas:** `https://tu-proyecto.pages.dev/?local=<slug>&mesa=1` (cambiando `mesa=N` por cada mesa).
   - **Panel de Administración:** `https://tu-proyecto.pages.dev/admin.html?local=<slug>`.
5. Desde la misma pestaña puedes **Pausar / Activar** el servicio en 1 clic, **Editar PIN** o descargar un **`💾 Respaldo JSON`** del catálogo (`backup_catalogo_<slug>_YYYY-MM-DD.json`).

### Para el Dueño de Restaurante (Operación diaria)
1. Abre `https://tu-proyecto.pages.dev/admin.html?local=<slug>` desde el teléfono e ingresa tu PIN.
2. **Pestaña `📋 Menú`:** Cambia el WhatsApp receptor, enciende/apaga la **Promo Relámpago**, marca platos como **`Disponible / Agotado hoy`** y actualiza precios. Pulsa **Guardar y publicar cambios**.
3. **Pestaña `📊 Caja del Día`:** Revisa los pedidos entrantes (`pendiente`), ajusta el método de pago (`Yape`, `Plin`, `Efectivo`, `Tarjeta`) y pulsa **`✅ Confirmar`** o **`❌ Anular`**. Los totales en vivo suman solo pedidos **confirmados**. Al cierre, el único botón **`📥 Descargar Cierre Excel (.xlsx)`** genera `Cierre_<local>_YYYY-MM-DD.xlsx` con **3 hojas interoperables con fórmulas vivas**:
   - **`Cierre_Caja`:** Detalle de pedidos confirmados y resumen por método de pago.
   - **`Resumen_Productos`:** Ranking de unidades vendidas, subtotal web y **Total de Pollos Equivalentes** (`SUM(...)`).
   - **`Cuadre_Total`:** Cruce automático con fórmulas vivas (`Cierre_Caja` + `Resumen_Productos`) y 4 campos editables al cierre (ventas de salón/llamada, egresos en efectivo, pollos horneados y merma física).
4. **Pestaña `⭐ Reseñas`:** Consulta el promedio real de opiniones y elimina reseñas spam/malintencionadas en 1 clic.
5. **Bloque Logístico para Delivery (`?modalidad=delivery`):** Cuando un pedido incluye entrega a domicilio, el mensaje de WhatsApp agrega al final `--- 📍 DATOS PARA REPARTO ---` con dirección e instrucción exacta de cobro listo para reenviar al mototaxista.

### Herramientas Auxiliares (Offline en Navegador)
- **`optimizador-fotos.html`:** Convierte fotos reales tomadas con celular (`JPG`/`PNG`/`HEIC`) a formato `.webp` cuadrado **`600×600 px` (`< 80 KB`)**, renombradas exactamente según `menu.js` para subirlas a `fotos/`.
- **`validador.html`:** Valida la integridad estructural del catálogo estático (`menu.js` y `clientes/*.js`) y verifica que todas las rutas de imágenes existan.
- **Modo Offline (`file://`):** Si la web se abre sin conexión o como archivo local, `app.js` cae automáticamente a `menu.js` (o `clientes/<local>.js`) como respaldo.

---

## 7. Despliegue, Variables y Hoja de Ruta de Escalamiento

### Comandos de Despliegue (Wrangler CLI)
El proyecto está vinculado mediante `wrangler.toml` a `CATALOGO_KV` y `PEDIDOS_DB`:

```bash
# 1. Iniciar sesión en Cloudflare (una sola vez)
npx wrangler login

# 2. Aplicar migraciones SQL en D1 producción
npx wrangler d1 execute polleria-pedidos-db --remote --file=migrations/0001_init_pedidos.sql
npx wrangler d1 execute polleria-pedidos-db --remote --file=migrations/0002_init_resenas.sql
npx wrangler d1 execute polleria-pedidos-db --remote --file=migrations/0003_add_items_json_pedidos.sql

# 3. Configurar el PIN secreto de Super-Admin en producción (nunca en código)
npx wrangler pages secret put ADMIN_PIN --project-name polleria-las-brasas

# 4. Probar localmente con KV y D1 simulados
npx wrangler pages dev . --kv CATALOGO_KV --d1 PEDIDOS_DB=polleria-pedidos-db --binding ADMIN_PIN=<TU_PIN_LOCAL>

# 5. Desplegar a producción en Cloudflare Pages
npx wrangler pages deploy . --project-name polleria-las-brasas --branch main
```

### Hoja de Ruta y Proyección SaaS *(Próximos pasos, aún no implementados)*
1. **Cloudflare R2 para gestión autónoma de fotos:**
   - Subida directa desde `/admin.html` con compresión obligatoria a `.webp` en cliente (`~80 KB/foto`), cuota compartida gratuita de **10 GB** (~2,900 restaurantes), tope por plan y borrado automático al reemplazar imágenes.
2. **Interoperabilidad Empresarial Avanzada (Locales de alto volumen):**
   - Exportación `.csv` contable plano y **Webhooks** de eventos de venta.
   - Integración con **PSE/OSE SUNAT** para facturación electrónica automatizada.
   - Soporte de **impresión térmica** (comandas de cocina/caja en red local).
3. **Plan Workers Paid ($5 USD/mes):**
   - Válvula de crecimiento sin cambios de código cuando el volumen comercial supere las cuotas gratuitas de Cloudflare.
