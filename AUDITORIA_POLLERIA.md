# Auditoría Integral Frontend, UI/UX y CRO Gastronómico — Pollería Las Brasas

**Fecha de auditoría:** 08 de diciembre de 2026  
**Repositorio auditado:** `https://github.com/marianomogolloncordova17-cloud/mi-polleria.git` (rama `main`, commit `3f2a003`)  
**Ruta local sincronizada:** `C:\Proyectos\polleria-las-brasas-web`  
**Rol:** Arquitecto Frontend Senior · Especialista en CRO Gastronómico · Auditor UI/UX

---

## 0. Resumen de Sincronización y Estado del Repositorio (Tarea 1)

1. **Verificación de carpetas previas (respaldos intactos):**
   - `C:\Proyectos\mi-polleria`: No tenía `.git` y contenía archivos de otro proyecto (*AI Swarm Ecosystem*). Se dejó intacta.
   - `C:\Proyectos\prueba`: Contenía la copia local donde se había comentado manualmente la **Promoción Relámpago** en `menu.js` junto con notas `.txt` de encendido/apagado y `empaquetador.html`. Se dejó intacta.
2. **Clonación limpia y comparación (`git diff`):**
   - Se clonó el repositorio oficial en `C:\Proyectos\polleria-las-brasas-web`.
   - `index.html`, `estilo.css`, `app.js`, `validador.html` y `clientes/polleria-1.js` son **100% idénticos** en lógica y diseño respecto a `C:\Proyectos\prueba`.
   - En `C:\Proyectos\polleria-las-brasas-web\menu.js`, la **Promoción Relámpago** (`promoDia` y el ítem `promo-relampago` de S/ 12) se encuentra **activa e intacta**.
   - *Hallazgo menor de higiene en el repo:* Existe un archivo residual vacío de 2 bytes en `fotos/Fotos` (creado en el commit inicial `ad09cec`) y faltaba incluir `empaquetador.html` en el repo remoto aunque se menciona en `README.md`.

---

## 1. Arquitectura y Lógica Actual

### 1.1 Estructura de Archivos y Patrón de Carga
El sistema es una **SPA (Single Page Application) Vanilla JS Zero-Dependencies** diseñada bajo una restricción deliberada: funcionar incluso abriendo el archivo con doble clic (`file://`) sin servidor local y sin `localStorage`.

| Archivo | Peso | Rol Arquitectónico |
|---|---|---|
| `index.html` | 8.2 KB | Esqueleto único con 4 vistas (`#pantalla-lista`, `#pantalla-carrito`, `#pantalla-confirmacion`, `#pantalla-aviso`) controladas con el atributo nativo `hidden`, más header fijo y CTA flotante (`#boton-ver-pedido`). |
| `estilo.css` | 31.4 KB | Sistema de diseño mobile-first basado en CSS Custom Properties (`--color-primario`, `--color-fondo`, `--color-texto`) y derivación dinámica de tonos con `color-mix(in srgb, ...)`. |
| `app.js` | 40.0 KB | Motor en IIFE (`"use strict"`): enrutamiento por Query Params (`?local=X&mesa=N`), inyección de datos, motor de precios en centavos, carrito en RAM, temporizador y serializador de WhatsApp. |
| `menu.js` | 6.8 KB | Configuración activa (`?local=demo`) de **Pollería Las Brasas** (La Cruz, Tumbes), bloque `marketing` y catálogo de 14 ítems en 4 categorías. |
| `clientes/polleria-1.js` | 4.0 KB | Plantilla multi-tenant para otros locales (`?local=polleria-1`). |
| `validador.html` | 24.4 KB | Linter visual offline para dueños no técnicos: valida sintaxis del objeto `LOCAL`, precios, IDs duplicados y carga real de imágenes `.webp`. |

**¿Cómo carga los datos sin `fetch`?**  
`cargarDatos()` (líneas 132–173 de `app.js`) limpia `window.LOCAL` e inyecta dinámicamente una etiqueta `<script src="menu.js">` (o `clientes/<id>.js`) en el DOM. Al dispararse `script.onload`, lee la variable global `window.LOCAL`.
- **Ventaja:** Funciona en `file://` sin errores CORS.
- **Limitación crítica en producción:** Al no versionar la URL del script inyectado (ej. `menu.js?v=timestamp`), los navegadores móviles (especialmente Chrome en Android y Safari en iOS dentro del lector QR) **cachean agresivamente `menu.js`**. Cuando el dueño apaga o enciende la promo en GitHub Pages, clientes recurrentes pueden seguir viendo la promo apagada (o encendida) durante horas.

**Estado volátil del carrito:**  
El carrito vive exclusivamente en `var carrito = []` en memoria RAM (`app.js`, línea 72). Si el cliente en la mesa bloquea el celular para consultar a su familia, cambia de app o desliza hacia abajo por accidente (pull-to-refresh en móvil), **pierde todo el pedido armado**.

### 1.2 Armado y Envío del Mensaje hacia WhatsApp
El flujo vive en `generarMensajeWhatsApp()` y `enviarWhatsApp()` (`app.js`, líneas 883–986):

1. **Aritmética segura:** Todos los cálculos se ejecutan en **centavos enteros** (`Math.round(precio * 100)`), evitando errores clásicos de coma flotante en JavaScript (`0.1 + 0.2`).
2. **Agrupación de líneas:** `claveLinea(itemId, seleccion)` concatena el ID del producto y sus opciones ordenadas alfabéticamente (`pollo8|Bebida=Jarra de chicha helada|Extra=Sin extra`) para sumar cantidades sin duplicar filas.
3. **Plantilla generada:**
   ```text
   🛒 *NUEVO PEDIDO — Pollería Las Brasas*
   📌 *MESA 4*
   1x Promo Relámpago (1/8 + Chicha) — S/ 12.00 + 1/8 Pollo a la brasa, Papas crujientes, Ensalada, Vaso de Chicha helada
   1x 1/2 Pollo a la brasa (Jarra de chicha helada, Sin extra) — S/ 42.00 + Papas crujientes a la brasa, Ensalada
   💰 *TOTAL: S/ 54.00*
   📝 Nota: bien dorado por favor
   🎁 *BONUS*: Vaso de Chicha Morada o Maracuyá helado (Promo > S/ 45)
   ```
4. **Redirección:** Detecta móvil por `navigator.userAgent` para abrir `https://wa.me/<numero>?text=...` o `https://web.whatsapp.com/send?...` en escritorio, usando `window.location.href = url` (reemplaza la pestaña actual en lugar de `window.open`, lo que impide volver a editar si el usuario retrocede y el navegador recarga la SPA vacía).
5. **Seguridad / Integridad de precios:** Como WhatsApp abre un texto plano editable antes de pulsar "Enviar", un cliente malintencionado podría borrar o editar manualmente el número `S/ 54.00` o agregar texto en la línea `🎁 BONUS` antes de enviarlo. Caja **siempre** debe validar el total contra su comanda real.

### 1.3 Diagnóstico Exacto del Temporizador (`iniciarCountdownPromo`)
**Veredicto técnico:** **No es un contador aleatorio que se reinicie a "15:00" al recargar**, pero **sí es un contador "evergreen" perpetuo basado en la hora local del celular del cliente** que jamás apaga la oferta.

Así funciona exactamente (`app.js`, líneas 1299–1326):
```javascript
var ahora = new Date();
var fin = new Date();
fin.setHours(horaFin, 0, 0, 0); // En menu.js: horaFin = 23 (11:00 PM)

if (ahora >= fin) {
  fin.setDate(fin.getDate() + 1); // <-- AQUÍ ESTÁ LA TRAMPA LÓGICA
}
```
- **Qué ocurre al recargar (F5):** Si son las `21:40`, muestra `01 : 20 : 00`. Si el usuario recarga la página a las `21:41`, muestra `01 : 19 : 00`. En ese sentido es consistente durante el día.
- **Dónde falla la lógica de negocio:**
  1. **Rollover infinito a las 23:00:** Apenas el reloj marca las `23:00:01`, la condición `ahora >= fin` suma 1 día (`fin.getDate() + 1`) y el contador salta instantáneamente a **`23 : 59 : 59`** sin ocultar `#promo-dia` ni deshabilitar el botón `+ Agregar promo`.
  2. **Cero conciencia de días de semana:** El negocio opera la promo de **jueves a domingo** (según tus notas operativas), pero el código no evalúa `ahora.getDay()`. Si te olvidas de comentar `menu.js` el domingo por la noche, el lunes al mediodía la promo sigue activa y contando hacia las 23:00.
  3. **Manipulable por reloj del cliente:** Usa `new Date()` del teléfono del usuario, no hora servidor (`America/Lima`, UTC-5).
  4. **Doble fuente de verdad peligrosa:** Apagar la promo hoy exige editar `menu.js` en **dos lugares distintos** (`marketing.promoDia` en línea 28 y el objeto `promo-relampago` dentro de `menu[0].items` en línea 71). Si comentas el banner pero olvidas comentar el ítem del menú, el cliente igual compra la promo desde la lista; si comentas el ítem pero olvidas el banner, el banner aparece **sin botón de compra**.

### 1.4 Ruta de Migración a Esquema Dinámico (Sin tocar código para encender/apagar ofertas)

Para que el dueño o administrador encienda/apague la Promo Relámpago, cambie precios o marque "Agotado" en 5 segundos desde su celular sin editar código ni hacer commits en GitHub:

#### Arquitectura Recomendada: **Cloudflare Pages + Pages Functions (Workers) + Cloudflare KV**
Es 100% gratuita en el plan Free de Cloudflare (100,000 lecturas/día, latencia <30 ms en Perú gracias al nodo Edge en Lima) y mantiene la velocidad instantánea de tu web estática.

1. **Almacenamiento (Cloudflare KV o D1):**
   - Para 1 local (o hasta 10 locales), **Cloudflare KV** guardando un único JSON estructurado (`key: "menu:las-brasas"`) es superior a D1 por simplicidad y lectura ultrarrápida en caché Edge.
   - Si en el futuro quieres guardar historial de pedidos, métricas de clics por mesa o control de stock por unidades, usa **Cloudflare D1 (SQLite)**.
2. **Esquema de datos unificado para Promos y Menú:**
   - Eliminar la duplicidad `promoDia` vs `promo-relampago`. Cada producto en `menu` tiene flags operativos, y `promoDia` referencia el mismo flag:
     ```json
     "promoDia": {
       "activa": true,
       "diasActivos": [4, 5, 6, 0],
       "horaInicio": "18:00",
       "horaFin": "23:00",
       "expiraTimestamp": null,
       "titulo": "Promo Relámpago",
       "precio": 12,
       "precioAntes": 14,
       "itemId": "promo-relampago"
     }
     ```
   - Si `activa === false`, o el día/hora en `America/Lima` (calculado por el Worker con `serverNow`) está fuera de rango, **ni el banner ni el ítem del menú se renderizan**. Cero intervención manual los lunes.
3. **Endpoints del Worker (`/api/*`):**
   - `GET /api/catalogo?local=las-brasas` → Devuelve `{ serverTimeISO, localConfig }` con `Cache-Control: public, max-age=30, stale-while-revalidate=60`. El frontend calcula el temporizador usando `serverTimeISO` (inmune a relojes mal configurados).
   - `PUT /api/admin/catalogo` → Protegido por PIN/Token o **Cloudflare Access** (OTP gratuito al correo del dueño). Actualiza el KV al instante.
4. **Panel `/admin` ultraligero (orientado a celular):**
   - Una sola vista `/admin.html` con botones tipo switch (interruptor grande verde/gris):
     - Switch principal: **`⚡ Promo Relámpago (ON / OFF)`** + selector de días automáticos (`Jue-Dom`).
     - Lista rápida de productos con switch **`Disponible / Agotado`** (útil cuando a las 9:30 PM se acaban las mollejitas o el aguadito) e input numérico de precio.

---

## 2. Auditoría Visual, Colorimetría y UI

### 2.1 Evaluación de la Paleta de Colores Actual
A diferencia de una web blanca genérica, `estilo.css` utiliza una base cálida crema (`--color-fondo: #FFF8F0`) con tarjetas blancas (`#FFFFFF`), bordes arena (`#F0E0D0`) y una tríada de fuego muy intensa:
- **Rojo Carmesí (`#C8102E`)** → `--color-primario`
- **Naranja Brasa puro (`#FF4500`)** → `--color-naranja`
- **Amarillo Oro (`#FFB703`)** → `--color-oro`
- **Marrón Carbón (`#2A120B` / `#1D0B07`)** → `#banda-marca` y `#mk-footer`
- **Verde WhatsApp (`#25D366`)** → Solo aparece en la barra de recompensa al 100% y en el borde del radio `Caja/Cocina`.

**Aciertos cromáticos:**
-Psicológicamente, la combinación crema + carbón + rojo/ámbar despierta apetito y encaja con el arquetipo de pollería peruana a la leña (evita la frialdad clínica del fondo `#FFFFFF` puro).
- Excelente contraste de lectura en textos base (`#222222` sobre `#FFFFFF` supera ratio **15:1 WCAG AAA**).

### 2.2 Problemas de Saturación y Jerarquía Visual en Móviles

En una pantalla móvil estándar (`360×800 px` o `390×844 px`), **sí existe saturación térmica ("fatiga de rojo/naranja")** que diluye la jerarquía hacia el cierre del pedido:

1. **Competencia cromática de 5 elementos con el mismo gradiente Rojo→Naranja:**
   - Header fijo superior (`#encabezado`): gradiente rojo a naranja.
   - Banner `#promo-dia`: mismo gradiente rojo a naranja (`120deg`).
   - Badges flotantes `.badge-destacado` ("AHORRA S/ 2", "LIGERO Y RENDIDOR", "OFERTA DEL DÍA"): todos en naranja intenso. **En la primera categoría los 3 productos tienen badge**, anulando el efecto de destaque (cuando todo destaca, nada destaca).
   - Botones redondos `+` (`.boton-mas`) de cada tarjeta: gradiente rojo.
   - Botón flotante inferior (`#boton-ver-pedido`): **exactamente el mismo gradiente rojo a naranja** que el header y la promo.
2. **Falta de diferenciación semántica en el CTA de cierre (Checkout y WhatsApp):**
   - El botón `#boton-ver-pedido` sigue visible en `pantalla-lista` incluso cuando el carrito está vacío (`Ver pedido (0) — S/ 0.00`) e inicia **pulsando 3 veces en naranja brillante** (`animation: pulso-carrito 2s ease-in-out 3`). Un botón que pulsa cuando tiene `0` productos genera clics falsos sin respuesta (porque en `app.js` línea 992 `if (carrito.length > 0)` ignora el clic en silencio).
   - En `#pantalla-confirmacion`, el botón final **`Confirmar y enviar por WhatsApp`** usa `.boton-primario` (rojo `#C8102E`) en vez del **Verde WhatsApp (`#1EBEA5` / `#128C7E`)** con ícono oficial, perdiendo el disparador mental inmediato de "enviar mensaje".
3. **Presupuesto vertical (Above-the-Fold) en móviles:**
   - Aunque la v4.1 redujo paddings en móvil (`estilo.css` líneas 1239–1244), al sumar:
     - `#encabezado` (`58px`)
     - `#banda-marca` (`~185px` con kicker, título 2 líneas, párrafo de 3 líneas y 3 chips)
     - `#promo-dia` (`~175px` porque en `360px` de ancho `.pd-info`, `.pd-count` y `.boton-promo` hacen `flex-wrap` en 2 o 3 filas)
   - **Resultado:** Los primeros `~430–460 px` de la pantalla están ocupados por banners y recién asoma el título `"Listo en minutos"` y la mitad de la primera tarjeta. Además, **no existe una barra horizontal sticky de categorías (pills)** (`Listo en minutos` | `Pollos` | `Para picar` | `Bebidas`), obligando al usuario a hacer scroll largo a ciegas para saber si venden bebidas o anticuchos.
4. **Colisión sutil del `.badge-destacado`:**
   - Posicionado en `top: -9px; right: 12px`, sobresale por encima de cada tarjeta reduciendo visualmente la separación de `12px` (`margin-bottom: 12px`) a apenas `3px` contra la tarjeta superior, dando sensación de apiñamiento en pantallas pequeñas.

---

## 3. Revisión de Activos Visuales (Imágenes IA)

### 3.1 Auditoría Individual de las 12 Imágenes en `fotos/`

Todas las imágenes actuales tienen dimensiones reales de **`500×500 px`** en formato **WebP VP8** (entre `20.6 KB` y `49.7 KB`), pero **el 100% son generadas por IA** y presentan alucinaciones gastronómicas graves e incongruencias directas con lo que dice el texto del menú:

| Archivo | Usada en (`menu.js`) | Diagnóstico Visual / Evidencia IA | Nivel de Riesgo en Confianza |
|---|---|---|---|
| `inca.webp` | `Inca Kola 1L` y `Inca Kola 1.5L` | **CRÍTICO:** No es Inca Kola (que es amarillo brillante). Muestra una botella marrón oscuro con etiqueta vintage en inglés y **error ortográfico típico de IA**: *"CREAM SODA — CRAFTED WITH REFRESIING"* (doble `I`). | **Crítico (Destruye credibilidad al instante)** |
| `aguadito.webp` | **`Mollejitas al ají`** y **`Anticuchos de corazón`** | **CRÍTICO (Incongruencia total):** La foto es un tazón de sopa/caldo con choclo, papa hervida y vapor dibujado por IA, pero en `menu.js` (líneas 82–83) está asignada a **Mollejitas** y **Anticuchos** (platos secos de parrilla). | **Crítico (Confusión de producto)** |
| `combo-exp4.webp` | `Combo Tumbes (1/4 Pollo + Inka Kola 1L)` | Muestra una presa en plato metálico con una botella de vidrio oscura sin etiqueta (parece cerveza o refresco oscuro, **no Inca Kola amarilla de 1L**) y **no tiene la ensalada** que el cliente espera. | **Alto** |
| `cuarto-pollo.webp` | `1/4 Pollo`, **`1/8 Pollo`** y **`Promo Relámpago (1/8 + Chicha)`** | **Anatomía imposible de IA y engaño de porción:** El pollo tiene **dos piernas fusionadas en una misma pieza** (parece una rana o medio pollo mutante). Además, usar esta misma foto gigante para vender **1/8 de pollo** genera decepción severa cuando llega el plato real a la mesa, y en la Promo Relámpago no aparece el vaso de chicha prometido. | **Crítico (Reclamo en mesa por tamaño)** |
| `banquete.webp` | `Banquete del Patrón` (2 pollos + papas + ensalada XL) | Escena hiper-estilizada con luces bokeh navideñas, **dos platos grandes de arroz amarillo/chaufa** y múltiples cuencos de salsas rojas y tomates cherry enteros en la madera que **no están incluidos** en el combo. | **Alto (Falsa expectativa de guarniciones)** |
| `pollo-entero.webp` | `Pollo Entero` | Pollo diminuto hiper-brillante (textura plástica) sobre tabla de madera y fondo negro puro con humo artificial tipo CGI; **no muestra ni las papas ni la ensalada** incluidas. | **Medio-Alto** |
| `medio-pollo.webp` | `1/2 Pollo a la brasa` y **`Chuletas a la brasa`** | **Incongruencia:** Es medio pollo sobre tela de yute (arpillera) con humo IA, pero también se reutiliza en `menu.js` (línea 84) para **`Chuletas a la brasa`** (cerdo, no pollo). | **Crítico en Chuletas / Medio en 1/2 Pollo** |
| `chicha.webp` | `Jarra de Chicha Morada` y **`Jarra de Maracuyá`** | **Incongruencia:** La imagen es una jarra morada/roja con rodaja de limón y manzanas, pero se usa también para **`Jarra de Maracuyá`** (que es amarilla/naranja). | **Alto en Maracuyá** |
| `logo.webp` | Logo en `#encabezado` | Ilustración vectorial IA de la cabeza de un gallo. Es aceptable como isotipo temporal en `42×42 px`, aunque genérico si el local ya tiene letrero propio en La Cruz. | **Bajo** |
| `combo-exp-fam.webp` | *(Huérfana: no se usa en `menu.js`)* | IA evidente: muestra una botella de **Coca-Cola** con logotipo deformado junto a un pollo entero. No usar por marca registrada equivocada. | N/A (Eliminar) |
| `combo-exp8.webp` | *(Huérfana: no se usa en `menu.js`)* | IA: pollo entero sobre papel manteca con jarra roja en restaurante desenfocado europeo. | N/A |
| `cremas.webp` | *(Solo usada en `polleria-1.js`, no en `menu.js`)* | Tres pocillos (ají amarillo, mayonesa, huacatay). Textura aceptable, aunque de estética de banco/IA. | **Bajo** |

### 3.2 Impacto Psicológico en el Comensal Gastronómico
Cuando un cliente hambriento sentado en una pollería de barrio o puerto (La Cruz, Tumbes) ve una sopa en lugar de anticuchos, una botella que dice *"CREAM SODA REFRESIING"* en vez de Inca Kola, o un pollo con dos piernas pegadas:
1. **Efecto "Valle Inquietante" Culinario:** El cerebro detecta brillo plástico e iluminación irreal, apagando la respuesta sensorial de salivación (apetito).
2. **Fricción por desconfianza ("¿Esta página es real o es una plantilla sin terminar?"):** El cliente duda de si los precios están actualizados o si alguien realmente va a atender el WhatsApp, y termina levantando la mano para llamar al mozo (anulando el propósito del QR).
3. **Conflicto post-venta en mesa:** Pagar por una foto que muestra arroz chaufa (`banquete.webp`) o una pieza doble (`cuarto-pollo.webp`) cuando se pidió `1/8 de pollo` provoca reclamos directos al mozo: *"En tu carta digital salía el doble de grande y con arroz"*.

### 3.3 Especificaciones Técnicas para las Fotos Reales de Reemplazo
No se necesita cámara profesional; un smartphone gama media/alta de día junto a una ventana del local supera 10 a 1 a cualquier imagen IA si cumple estas reglas:

- **Resolución y Dimensiones:**
  - Tarjetas de producto: **`600×600 px`** (relación **`1:1` cuadrada**). Como `.foto-producto` mide `96×96 CSS px` (y en pantallas Retina 3x equivale a `288×288 px` físicos, o `600×600` si en el futuro agregas modal de zoom al tocar la foto), `600×600 px` da nitidez Retina perfecta.
  - Si se implementa foto destacada en el banner de Promo Relámpago: **`800×450 px` (`16:9`)**.
- **Formato y Compresión:**
  - Formato **`WebP`** (calidad `78–82%`, perfil de color **sRGB**).
  - Peso objetivo: **`35 KB – 75 KB`** por foto (máximo estricto `100 KB`). Todo el menú de 15 fotos cargará en menos de `700 KB` incluso con señal 4G débil cerca del muelle de La Cruz.
  - Mantener `loading="lazy"` y `decoding="async"` en las tarjetas debajo del primer pantallazo, pero usar `loading="eager"` en los primeros 3 productos visibles.
- **Encuadre, Luz y Dirección de Arte (Food Styling Real):**
  - **Ángulo de `45°` (el ángulo del comensal sentado):** Muestra simultáneamente el volumen dorado de la piel del pollo y la altura de las papas fritas. Evitar `90°` cenital plano salvo en banquetes con muchos platos.
  - **Fidelidad contractual 1:1:** En la foto debe aparecer **exactamente** lo que incluye el plato en la vajilla real del local (si el `1/8` va en plato blanco con papas y ensalada, fotografiar `1/8` real; para `Inca Kola`, fotografiar la botella real helada sobre la mesa del local).
  - **Iluminación lateral cálida (`4500K–5200K`):** Luz natural de ventana lateral + pincelada ligera de aceite/jugo de cocción con brocha sobre la piel del pollo recién salido del horno justo antes del disparo para capturar jugosidad real (nunca flash frontal del celular, que aplana y engrasa la comida).

---

## 4. Marketing Gastronómico y Conversión (CRO)

### 4.1 Diagnóstico de Copywriting y Estructura de Precios / Combos

1. **Paradoja de canibalización en `"Listo en minutos"` (`menu.js`, líneas 68–71):**
   - Tienes **dos tarjetas consecutivas a S/ 12.00**:
     - `1/8 Pollo a la brasa` (sin bebida) → **S/ 12.00**
     - `Promo Relámpago (1/8 + Chicha)` → **S/ 12.00**
   - **Problema:** Aunque la intención del comentario en `menu.js` es que `pollo8vo` sirva de "ancla" para que la Promo Relámpago parezca una ganga, ponerlas juntas con la misma foto (`cuarto-pollo.webp`) hace que el menú parezca tener un error de tipeo o hace que un cliente distraído toque el `+` del `1/8` normal y pague S/ 12 **sin recibir su chicha**, generando molestia al ver que la mesa de al lado pagó lo mismo con bebida.
   - **Solución CRO:** Cuando la Promo Relámpago esté activa, el ítem `promo-relampago` debe mostrar precio tachado `S/ 14.00` → **`S/ 12.00`** directamente en su tarjeta (o reemplazar visualmente al `1/8` regular con un tag `"VASO DE CHICHA GRATIS HOY"`).
2. **Orden subóptimo de anclaje de precios en `"Pollos a la brasa"`:**
   - Orden actual: `Banquete del Patrón (S/ 140)` → `1/2 Pollo (S/ 32)` → `1/4 Pollo (S/ 16)` → `Pollo Entero (S/ 58, "EL MÁS PEDIDO")`.
   - Esconder el **Pollo Entero ("EL MÁS PEDIDO")** al final de la categoría desperdicia el ancla de S/ 140. En ingeniería de menús, inmediatamente después del ancla alta (`S/ 140`) debe ir tu *best-seller* de alto margen (**`Pollo Entero — S/ 58`**), porque al lado de S/ 140, S/ 58 se percibe sumamente accesible para una familia de 3–4 personas (`140 → 58 → 32 → 16`).
3. **Fricción cognitiva en cómo se muestran los precios de las opciones (`app.js`, líneas 568–608):**
   - Actualmente, al abrir las opciones de `1/2 Pollo (desde S/ 32.00)`, los botones dicen solo:
     `[ Sin bebida ]` `[ Jarra de chicha helada ]` `[ Gaseosa 1L helada ]` — **¡sin indicar cuánto cuesta cada opción!** El cliente recién descubre que subió de `S/ 32` a `S/ 42` mirando el botón inferior `Agregar — S/ 42.00`.
   - **Mejora CRO directa:** Mostrar el diferencial en la píldora: **`Jarra de chicha (+S/ 10)`**, **`Gaseosa 1L (+S/ 7)`**, **`Papas extra (+S/ 6)`**. El cerebro procesa mucho más fácil sumar `+S/ 6` que recalcular `S/ 32 -> S/ 38`.
4. **Ausencia de "Pechuga vs. Pierna" y Cremas en `menu.js`:**
   - En `polleria-1.js` sí existe el selector `Pieza: Pechuga / Pierna`, pero en `menu.js` (Las Brasas) `1/4 Pollo` no permite elegir parte ni punto de papas/ensalada, lo que obliga al cliente a escribirlo en la nota de 80 caracteres o a que el mozo tenga que acercarse igual a preguntar *"¿Parte pecho o pierna?"*.
   - Tampoco existe categoría ni upsell de **Cremas extra / Porción de papas / Aguadito / Chaufa adicional** en `menu.js`, a pesar de que el `SPEC.md` identifica los adicionales no ofrecidos por el mozo como la principal fuga de ingresos.
5. **Copywriting local potente, pero mejorable en micro-descripciones:**
   - **Gran acierto:** *"El auténtico pollo a la brasa de La Cruz"*, *"Club del Pescador 🐓"* y el testimonio *"Llegar del muelle y encontrar la chicha helada..."* conectan emocionalmente con la identidad local de Tumbes.
   - **Oportunidad:** Cambiar descripciones secas (`Incluye: Papas doradas, Ensalada`) por copy sensorial corto: *"Con papas crocantes recién fritas, ensalada fresca y nuestras cremas de la casa"*. (Mencionar que incluye cremas elimina la primera duda de todo cliente de pollería peruana).

### 4.2 Análisis de Fricción en el Embudo hasta Enviar el WhatsApp

Actualmente el cliente atraviesa **4 pantallas / saltos** para pedir:
`1. Lista (tocar +)` → `2. Tocar "Ver pedido"` → `3. Pantalla Carrito (tocar "Confirmar pedido")` → `4. Pantalla Confirmación (nota + elegir Caja + tocar "Confirmar y enviar por WhatsApp")` → `5. App WhatsApp (tocar Enviar)`.

**Puntos de fuga detectados:**
1. **Un paso entero sobrante (`Pantalla Carrito` + `Pantalla Confirmación` separadas):** Para pedidos de mesa de 1 a 4 ítems, tener *dos* pantallas previas a WhatsApp duplica la fricción sin aportar valor. El campo de `Nota opcional (0/80)`, la `Barra de Recompensa` y el botón directo a WhatsApp pueden vivir dentro de **una sola pantalla unificada de "Tu Pedido"**, ahorrando un clic completo en el 100% de las órdenes.
2. **Selector `¿A quién le enviamos el pedido? [🧾 Caja]` redundante cuando Cocina está apagada:** En `menu.js`, `whatsappCocina` está vacío (`""`). Sin embargo, en `#pantalla-confirmacion` (`index.html`, líneas 136–154), aunque `#op-cocina` se oculta, **el título `"¿A quién le enviamos el pedido?"` y la tarjeta seleccionable de `"Caja"` siguen mostrándose como una pregunta de opción única**. Hacerle una pregunta al usuario donde solo hay 1 botón posible genera confusión innecesaria; si `whatsappCocina` está vacío, todo ese bloque `#etiqueta-destino` + `#selector-destino` debe ocultarse.
3. **La Barra de Recompensa (`meta: S/ 45`) aparece demasiado tarde y sin acción de 1 clic:**
   - Hoy la barra *"Te faltan S/ 9.00 para llevarte: Vaso de Chicha Morada o Maracuyá helado"* **solo es visible cuando el cliente ya entró al Carrito**, no mientras navega el menú.
   - Peor aún: cuando al cliente en el carrito le faltan `S/ 9.00` para llegar a `S/ 45.00`, **no hay botones de agregado rápido ahí mismo**; tiene que pulsar `"Seguir pidiendo"`, volver a toda la carta, buscar algo de ~S/ 10, agregarlo y volver a entrar al carrito.

### 4.3 Recomendaciones Concretas de Alto Impacto (Ticket Promedio y Tasa de Cierre)

| Prioridad | Acción Concreta CRO | Impacto Esperado |
|---|---|---|
| **P0 (Confianza)** | Reemplazar las 7 fotos críticas de IA (`inca.webp`, `aguadito.webp` en mollejitas/anticuchos, `medio-pollo.webp` en chuletas, `chicha.webp` en maracuyá y `cuarto-pollo.webp` en 1/8) por fotos reales `600×600` WebP. | Elimina el rechazo visual y reclamos en mesa; sube tasa de conversión del menú. |
| **P0 (Cierre)** | Fusionar `Pantalla Carrito` y `Pantalla Confirmación` en **un solo paso de Checkout**, ocultar el selector `Caja` cuando no exista `whatsappCocina`, y pintar el CTA final en **Verde WhatsApp (`#128C7E`)** con ícono de WhatsApp: `"📲 Enviar pedido a Caja (S/ XX.XX)"`. | Reduce 1 pantalla completa del embudo y alinea el CTA con la acción mental de WhatsApp (+15–25% en tasa de envío). |
| **P1 (Ticket Promedio)** | **Order Bumps de 1-clic debajo de la Barra de Recompensa en el Carrito:** Si `total < S/ 45`, mostrar 2 o 3 chips horizontales justo debajo de la barra: `[ + Porción de papas S/ 6 ]` `[ + Jarra Chicha S/ 10 ]` `[ + Mollejitas S/ 14 ]`. | Convierte el efecto *Goal Gradient* (`meta: S/ 45`) en ventas reales sin salir del carrito (+12–20% en ticket promedio). |
| **P1 (UX Móvil)** | Añadir **barra horizontal sticky de categorías** debajo del header fijo (`⚡ Ofertas` · `🍗 Pollos` · `🔥 Parrilla` · `🥤 Bebidas`) y ocultar `#boton-ver-pedido` mientras el carrito esté en `0` ítems (aparece con animación slide-up al agregar el 1er producto). | Despeja `70px` inferiores en la lectura inicial y permite saltar a Bebidas o Pollos en 1 toque. |
| **P1 (Persistencia)** | Guardar el carrito en `sessionStorage` indexado por `local + mesa` con expiración de `45 minutos` (ej. `timestamp`). | Evita pérdida total del pedido si el cliente refresca o bloquea el celular en la mesa, sin contaminar sesiones de días posteriores. |
| **P2 (Operación)** | Migrar `menu.js` a **Cloudflare Pages + Workers + KV** con mini-panel `/admin` protegido por PIN y horario automático (`Jue-Dom 18:00–23:00` con hora servidor `America/Lima`). | Cero edición manual de código, fin del contador falso post-23:00 y control de productos agotados en tiempo real. |
