// ============================================================
// mi-polleria — app.js (v4 — Fusión Marketing)
// SPA de pedidos en mesa con envío por WhatsApp a Caja o Cocina.
// Reglas: secciones 3, 5, 7, 8, 10, 11, 12, 16 del SPEC.md
// Carrito SOLO en memoria. Carga por inyección de script.
//
// NUEVO en v4 (aditivo, no rompe nada del SPEC):
//  - Destino del pedido: Caja (por defecto) o Cocina, usando
//    LOCAL.whatsappCaja y LOCAL.whatsappCocina (opcional).
//  - Marketing opcional via LOCAL.marketing (banda de marca,
//    promo del día con cuenta regresiva, testimonios, club,
//    ubicación/horarios, footer). Si no existe, nada se muestra.
//  - Toast de feedback al agregar + rebote del botón flotante.
//  - Monograma si el local no definió logoUrl.
//  - Animación de aparición (respeta prefers-reduced-motion).
// ============================================================

(function () {
  "use strict";

  // ---------- Utilidades base ----------

  function $(id) {
    return document.getElementById(id);
  }

  function mostrarPantalla(nombre) {
    // Solo una pantalla visible a la vez
    var pantallas = [
      "pantalla-lista",
      "pantalla-carrito",
      "pantalla-aviso"
    ];

    pantallas.forEach(function (p) {
      $(p).hidden = (p !== nombre);
    });

    // El botón flotante solo se muestra en la pantalla de lista cuando hay ítems
    if (nombre !== "pantalla-lista") {
      $("boton-ver-pedido").hidden = true;
      $("boton-ver-pedido").classList.remove("visible");
    } else {
      $("boton-ver-pedido").hidden = false;
      actualizarBotonFlotante();
    }
  }

  function mostrarAviso(texto, emoji) {
    // Pantalla de cortesía (sección 12): jamás pantalla en blanco
    $("aviso-texto").textContent = texto;
    $("aviso-emoji").textContent = emoji || "🐓";
    $("aviso-mesa-selector").hidden = true;
    mostrarPantalla("pantalla-aviso");
  }

  // ---------- Toast (nuevo v4) ----------

  var toastTimer = null;

  function mostrarToast(texto) {
    var t = $("toast");

    t.textContent = texto;
    t.classList.add("visible");

    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove("visible");
    }, 2200);
  }

  // ---------- Estado global y persistencia temporal (45 min) ----------

  var LOCAL = null;
  var mesaActual = null;
  var modalidadActual = "mesa"; // "mesa" | "delivery"
  var carrito = [];
  var destinoWhatsApp = "caja"; // "caja" | "cocina"
  var metodoPago = "Yape";
  var STORAGE_TTL_MS = 45 * 60 * 1000;
  var serverClockOffsetMs = 0;
  var usaHoraServidor = false;

  function claveStorage() {
    var idLocal = (LOCAL && LOCAL.id) ? LOCAL.id : "demo";
    return "mi_polleria_carrito_" + idLocal + "_mesa_" + String(mesaActual || "0");
  }

  function guardarCarritoStorage() {
    if (!LOCAL || mesaActual === null) {
      return;
    }
    try {
      var notaEl = $("nota-pedido");
      var datos = {
        timestamp: Date.now(),
        items: carrito,
        nota: notaEl ? notaEl.value : "",
        pago: metodoPago
      };
      window.sessionStorage.setItem(claveStorage(), JSON.stringify(datos));
    } catch (e) {
      // Ignorar si sessionStorage no está disponible
    }
  }

  function cargarCarritoStorage() {
    if (!LOCAL || mesaActual === null) {
      return;
    }
    try {
      var raw = window.sessionStorage.getItem(claveStorage());
      if (!raw) {
        return;
      }
      var datos = JSON.parse(raw);
      if (!datos || typeof datos.timestamp !== "number" || (Date.now() - datos.timestamp) > STORAGE_TTL_MS) {
        window.sessionStorage.removeItem(claveStorage());
        return;
      }
      if (Array.isArray(datos.items)) {
        carrito = datos.items;
      }
      if (typeof datos.nota === "string" && $("nota-pedido")) {
        $("nota-pedido").value = datos.nota;
        $("contador-nota").textContent = datos.nota.length + "/80";
      }
      if (datos.pago === "Yape" || datos.pago === "Plin" || datos.pago === "Efectivo" || datos.pago === "Tarjeta") {
        metodoPago = datos.pago;
        var radioPago = $("pago-" + datos.pago.toLowerCase());
        if (radioPago) radioPago.checked = true;
      }
    } catch (e) {
      // Ignorar si sessionStorage falla o está corrupto
    }
  }

  // ---------- Lectura de la URL (sección 3) ----------

  function leerParametros() {
    var params = new URLSearchParams(window.location.search);

    return {
      local: params.get("local"),
      mesa: params.get("mesa"),
      modalidad: params.get("modalidad"),
      delivery: params.get("delivery"),
      direccion: params.get("direccion")
    };
  }

  // ---------- Selector de mesa cuando falta (sección 3 y 12) ----------

  function mostrarSelectorMesa() {
    var cont = $("aviso-mesa-selector");

    cont.innerHTML = "";
    cont.hidden = false;

    $("aviso-texto").textContent =
      "Elige tu mesa para continuar:";
    $("aviso-emoji").textContent = "🪑";

    var select = document.createElement("select");
    select.id = "selector-mesa";

    var opcionVacia = document.createElement("option");
    opcionVacia.value = "";
    opcionVacia.textContent = "— Elige tu mesa —";
    select.appendChild(opcionVacia);

    for (var i = 1; i <= 30; i++) {
      var op = document.createElement("option");

      op.value = String(i);
      op.textContent = "Mesa " + i;

      select.appendChild(op);
    }

    select.addEventListener("change", function () {
      if (select.value !== "") {
        mesaActual = parseInt(select.value, 10);

        $("mesa-numero").textContent = String(mesaActual);
        $("badge-mesa").hidden = false;

        cargarCarritoStorage();
        renderMenu();
      }
    });

    cont.appendChild(select);
  }

  // ---------- Carga del archivo de datos (API Edge + fallback script) ----------

  function cargarDatosScript(localId, alCargarBien, alFallar) {
    var ruta = (localId === "demo")
      ? "menu.js"
      : "clientes/" + localId + ".js";

    var script = document.createElement("script");
    script.src = ruta + "?v=" + Date.now();

    // Caso a): el archivo no se encuentra o no se puede cargar.
    script.onerror = function () {
      alFallar(
        "Local no válido. Escanea el QR de tu mesa."
      );
    };

    // Caso b): el archivo se carga, pero LOCAL no es válido,
    // el menú está vacío o falta su estructura principal.
    script.onload = function () {
      if (
        typeof window.LOCAL === "undefined" ||
        !window.LOCAL ||
        !window.LOCAL.menu ||
        window.LOCAL.menu.length === 0
      ) {
        alFallar();
        return;
      }

      LOCAL = window.LOCAL;
      alCargarBien();
    };

    // Limpiar cualquier resto de una carga anterior (robustez 16.2)
    try {
      delete window.LOCAL;
    } catch (e) {
      window.LOCAL = undefined;
    }

    document.body.appendChild(script);
  }

  function cargarDatos(localId, alCargarBien, alFallar) {
    var esWeb = window.location.protocol === "http:" || window.location.protocol === "https:";

    if (!esWeb || typeof window.fetch !== "function") {
      cargarDatosScript(localId, alCargarBien, alFallar);
      return;
    }

    window.fetch("/api/catalogo?local=" + encodeURIComponent(localId))
      .then(function (resp) {
        if (!resp.ok) {
          throw new Error("HTTP " + resp.status);
        }
        return resp.json();
      })
      .then(function (data) {
        if (data && data.activo === false) {
          $("local-nombre").textContent = data.nombre || localId;
          document.title = (data.nombre || localId) + " — Carta pausada";
          mostrarAviso(data.mensaje || "Esta carta digital está temporalmente pausada.", "⏸️");
          return;
        }
        if (!data || !data.catalogo || !Array.isArray(data.catalogo.menu) || data.catalogo.menu.length === 0) {
          throw new Error("Catálogo API inválido");
        }
        if (data.serverTimeISO) {
          var parsed = Date.parse(data.serverTimeISO);
          if (!isNaN(parsed)) {
            serverClockOffsetMs = parsed - Date.now();
            usaHoraServidor = true;
          }
        }
        LOCAL = data.catalogo;
        if (data.colorPrimario) {
          if (!LOCAL.colores) LOCAL.colores = {};
          LOCAL.colores.primario = data.colorPrimario;
          document.documentElement.style.setProperty("--color-primario", data.colorPrimario);
        }
        if (typeof data.logo === "string" && data.logo !== "") {
          LOCAL.logoUrl = data.logo;
        }
        alCargarBien();
      })
      .catch(function () {
        // Fallback automático a menu.js / clientes/<id>.js
        cargarDatosScript(localId, alCargarBien, alFallar);
      });
  }

  // ---------- Aplicar configuración del local (sección 4 y 11) ----------

  function aplicarConfiguracionLocal() {
    // Colores desde LOCAL.colores a las variables CSS.
    // Los colores llegan desde el archivo de datos del local.
    var raiz = document.documentElement.style;

    if (LOCAL.colores) {
      if (LOCAL.colores.primario) {
        raiz.setProperty(
          "--color-primario",
          LOCAL.colores.primario
        );
      }

      if (LOCAL.colores.fondo) {
        raiz.setProperty(
          "--color-fondo",
          LOCAL.colores.fondo
        );
      }

      if (LOCAL.colores.texto) {
        raiz.setProperty(
          "--color-texto",
          LOCAL.colores.texto
        );
      }
    }

    // Nombre y logo del local en el encabezado.
    $("local-nombre").textContent = LOCAL.nombre || "";
    if (LOCAL.nombre) {
      document.title = LOCAL.nombre + " — Carta digital";
    }

    if (LOCAL.logoUrl) {
      $("local-logo").src = LOCAL.logoUrl;
      $("local-logo").hidden = false;
      $("local-monograma").style.display = "none";

      // Si el logo falla al cargar: monograma, jamás imagen rota.
      $("local-logo").onerror = function () {
        $("local-logo").hidden = true;
        activarMonograma();
      };
    } else {
      activarMonograma();
    }

    // Etiqueta DEMO (sección 16.3).
    if (LOCAL.id === "demo") {
      $("etiqueta-demo").hidden = false;
    }

    // Indicador de mesa o modalidad delivery
    if (modalidadActual === "delivery") {
      $("badge-mesa").textContent = "🛵 DELIVERY";
      $("badge-mesa").hidden = false;
    } else if (mesaActual !== null) {
      $("mesa-numero").textContent = String(mesaActual);
      $("badge-mesa").hidden = false;
    }
  }

  function activarMonograma() {
    var m = $("local-monograma");
    var inicial = (LOCAL && LOCAL.nombre ? LOCAL.nombre : "?")
      .trim()
      .charAt(0)
      .toUpperCase();

    m.textContent = inicial;
    m.style.display = "flex";
  }

  // ============================================================
  // MOTOR: MENÚ, CARRITO, CONFIRMACIÓN Y WHATSAPP
  // Secciones 5, 7, 8 y 10 del SPEC.md
  // ============================================================

  // ---------- Lógica de precios (sección 8): TODO en centavos ----------

  function aCentavos(precio) {
    return Math.round(precio * 100);
  }

  function formatearSoles(centavos) {
    return "S/ " + (centavos / 100).toFixed(2);
  }

  // Precio más bajo de un producto con opciones,
  // para mostrar "desde S/ X.XX".
  function precioBaseItem(item) {
    if (item.opciones && item.opciones.length > 0) {
      var total = 0;
      var algunGrupoConPrecio = false;
      item.opciones.forEach(function (op) {
        var minGrupo = null;
        (op.choices || []).forEach(function (ch) {
          if (typeof ch.precio === "number") {
            if (minGrupo === null || ch.precio < minGrupo) {
              minGrupo = ch.precio;
            }
          }
        });
        if (minGrupo !== null) {
          total += minGrupo;
          algunGrupoConPrecio = true;
        }
      });
      if (algunGrupoConPrecio) {
        return aCentavos(total);
      }
    }
    return aCentavos(item.precio);
  }

  // Precio de una selección: procede de los datos.
  // Si varios grupos tienen precios definidos, se suman.
  function precioDeSeleccion(item, seleccion) {
    var precio = 0;
    var tienePrecio = false;

    (item.opciones || []).forEach(function (op) {
      var elegida = (
        seleccion &&
        seleccion[op.tipo] !== undefined
      )
        ? seleccion[op.tipo]
        : op.choices[0].nombre;

      (op.choices || []).forEach(function (ch) {
        if (
          ch.nombre === elegida &&
          typeof ch.precio === "number"
        ) {
          precio += aCentavos(ch.precio);
          tienePrecio = true;
        }
      });
    });

    if (!tienePrecio) {
      return aCentavos(item.precio);
    }

    return precio;
  }

  // ---------- Carrito en memoria (prohibido localStorage, sección 7) ----------

  function claveLinea(itemId, seleccion) {
    // Mismo producto + mismas opciones = una sola línea.
    var partes = [itemId];

    Object.keys(seleccion || {}).sort().forEach(function (k) {
      partes.push(k + "=" + seleccion[k]);
    });

    return partes.join("|");
  }

  function calcularEquivalentePollo(nombre) {
    var txt = String(nombre || "").toLowerCase();
    if (/1\s*\/\s*8|\boctavo\b/.test(txt)) return 0.125;
    if (/1\s*\/\s*4|\bcuarto\b|\bmostrito\b/.test(txt)) return 0.25;
    if (/1\s*\/\s*2|\bmedio\b/.test(txt)) return 0.5;
    if (/\b1\s+pollo\b|pollo\s+entero|\bentero\b/.test(txt)) return 1.0;
    return 0;
  }

  function buscarCategoriaItem(itemId) {
    if (!LOCAL || !Array.isArray(LOCAL.menu)) return "";
    for (var c = 0; c < LOCAL.menu.length; c++) {
      var items = LOCAL.menu[c].items || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].id === itemId) return LOCAL.menu[c].categoria || "";
      }
    }
    return "";
  }

  function agregarAlCarrito(item, seleccion, precioCentavos) {
    var clave = claveLinea(item.id, seleccion);

    for (var i = 0; i < carrito.length; i++) {
      if (carrito[i].clave === clave) {
        carrito[i].cantidad++;

        renderCarrito();
        guardarCarritoStorage();
        actualizarBotonFlotante();
        feedbackAgregado(item.nombre, carrito[i].cantidad);

        return;
      }
    }

    var sel = seleccion || {};
    var clavesSel = Object.keys(sel);
    var etiquetaOpciones = clavesSel
      .map(function (k) {
        return sel[k];
      })
      .join(", ");

    var extraVal = "";
    var variantes = [];
    clavesSel.forEach(function (k) {
      if (k.toLowerCase().indexOf("extra") !== -1) {
        extraVal = sel[k];
      } else {
        variantes.push(sel[k]);
      }
    });

    carrito.push({
      clave: clave,
      itemId: item.id,
      nombre: item.nombre,
      opcionesLabel: etiquetaOpciones,
      variante: variantes.join(", "),
      extra: extraVal,
      categoria: buscarCategoriaItem(item.id),
      incluye: item.incluye || null,
      precioCentavos: precioCentavos,
      cantidad: 1
    });

    renderCarrito();
    guardarCarritoStorage();
    actualizarBotonFlotante();
    feedbackAgregado(item.nombre, 1);
  }

  // Nuevo v4: feedback visual al agregar (toast + rebote).
  function feedbackAgregado(nombre, cantidad) {
    mostrarToast("✓ " + nombre + " agregado (" + cantidad + " en tu pedido)");

    var boton = $("boton-ver-pedido");
    boton.classList.remove("rebote");
    // Reinicia la animación
    void boton.offsetWidth;
    boton.classList.add("rebote");
  }

  function totalCarritoCentavos() {
    var total = 0;

    carrito.forEach(function (l) {
      total += l.precioCentavos * l.cantidad;
    });

    return total;
  }

  function cantidadCarrito() {
    var n = 0;

    carrito.forEach(function (l) {
      n += l.cantidad;
    });

    return n;
  }

  function actualizarBotonFlotante() {
    var boton = $("boton-ver-pedido");
    var cant = cantidadCarrito();
    var totalCent = totalCarritoCentavos();

    boton.textContent =
      "Ver pedido (" +
      cant +
      ") — " +
      formatearSoles(totalCent);

    if (cant > 0 && !$("pantalla-lista").hidden) {
      boton.hidden = false;
      boton.classList.add("visible");
    } else {
      boton.classList.remove("visible");
    }

    renderRecompensa(totalCent, "lista-");
  }

  // ---------- Validación de vigencia de Promo Relámpago ----------

  function obtenerPartesTiempoActual() {
    if (usaHoraServidor) {
      var limaMs = Date.now() + serverClockOffsetMs - 5 * 60 * 60 * 1000;
      var d = new Date(limaMs);
      return {
        dia: d.getUTCDay(),
        horas: d.getUTCHours(),
        minutos: d.getUTCMinutes(),
        segundos: d.getUTCSeconds()
      };
    }
    var local = new Date();
    return {
      dia: local.getDay(),
      horas: local.getHours(),
      minutos: local.getMinutes(),
      segundos: local.getSeconds()
    };
  }

  function horaFinASegundos(horaFin) {
    if (typeof horaFin === "string") {
      var limpio = horaFin.trim();
      var m = limpio.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
      if (m) {
        return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60;
      }
      if (/^\d{1,2}$/.test(limpio)) {
        var hStr = parseInt(limpio, 10);
        if (hStr >= 0 && hStr <= 23) {
          return hStr * 3600;
        }
      }
    }
    if (typeof horaFin === "number" && isFinite(horaFin) && horaFin >= 0 && horaFin < 24) {
      return Math.round(horaFin * 3600);
    }
    return 22 * 3600;
  }

  function segundosRestantesHasta(horaFin) {
    var t = obtenerPartesTiempoActual();
    var actuales = t.horas * 3600 + t.minutos * 60 + t.segundos;
    return horaFinASegundos(horaFin) - actuales;
  }

  function esPromoVigente(promo) {
    if (!promo || promo.activa === false) {
      return false;
    }

    var t = obtenerPartesTiempoActual();

    if (
      Array.isArray(promo.diasActivos) &&
      promo.diasActivos.indexOf(t.dia) === -1
    ) {
      return false;
    }

    if (segundosRestantesHasta(promo.horaFin) <= 0) {
      return false;
    }

    return true;
  }

  function etiquetaCortaCategoria(nombre) {
    var lower = String(nombre || "").toLowerCase();
    if (lower.indexOf("minuto") !== -1 || lower.indexOf("oferta") !== -1) {
      return "⚡ Ofertas";
    }
    if (lower.indexOf("pollo") !== -1) {
      return "🍗 Pollos";
    }
    if (lower.indexOf("picar") !== -1 || lower.indexOf("adicional") !== -1) {
      return "🔥 Para picar";
    }
    if (lower.indexOf("bebida") !== -1) {
      return "🥤 Bebidas";
    }
    return nombre;
  }

  // ---------- Renderizado del menú (secciones 5 y 7) ----------

  function renderMenu() {
    var cont = $("lista-menu");
    var nav = $("nav-categorias");
    var promo = (LOCAL.marketing && LOCAL.marketing.promoDia) || null;
    var promoActiva = esPromoVigente(promo);
    var bannerPromoActivo = !!(promo && promo.titulo && promoActiva);

    cont.innerHTML = "";
    if (nav) {
      nav.innerHTML = "";
    }

    var categoriasVisibles = 0;

    LOCAL.menu.forEach(function (categoria, indiceCat) {
      var itemsVisibles = (categoria.items || []).filter(function (item) {
        if (promo && promo.itemId && item.id === promo.itemId) {
          // Evita duplicar la Promo Relámpago en "Listo en minutos" cuando el banner superior está activo.
          return promoActiva && !bannerPromoActivo;
        }
        return true;
      });

      if (itemsVisibles.length === 0) {
        return;
      }

      categoriasVisibles++;
      var catId = "cat-" + indiceCat;

      var h = document.createElement("h2");
      h.id = catId;
      h.className = "titulo-pantalla titulo-categoria";
      h.textContent = categoria.categoria;
      cont.appendChild(h);

      if (nav) {
        var pill = document.createElement("button");
        pill.type = "button";
        pill.className = "cat-pill" + (categoriasVisibles === 1 ? " activa" : "");
        pill.textContent = etiquetaCortaCategoria(categoria.categoria);
        pill.addEventListener("click", function () {
          var todas = nav.querySelectorAll(".cat-pill");
          todas.forEach(function (p) { p.classList.remove("activa"); });
          pill.classList.add("activa");
          var target = $(catId);
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
        nav.appendChild(pill);
      }

      var badgeUsadoEnCategoria = false;

      itemsVisibles.forEach(function (item) {
        var esItemPromo = !!(promo && promo.itemId && item.id === promo.itemId);
        var permitirBadge = !!(item.destacado && !badgeUsadoEnCategoria);
        if (permitirBadge) {
          badgeUsadoEnCategoria = true;
        }
        var precioAntes = (esItemPromo && promo.precioAntes > item.precio)
          ? promo.precioAntes
          : null;

        cont.appendChild(crearTarjeta(item, permitirBadge, precioAntes, esItemPromo));
      });
    });

    if (nav) {
      nav.hidden = (categoriasVisibles <= 1);
    }

    // Marketing opcional (v4) y Reseñas reales D1
    renderMarketing();
    cargarResenasReales();
    observarReveals();

    mostrarPantalla("pantalla-lista");
    observarPromoSpider();
    observarLokiPalabras();
    inicializarBrasita();
    actualizarBotonFlotante();
  }

  function activarSinFoto(contFoto, nombre) {
    // Variante sin foto: jamás mostrar una imagen rota.
    contFoto.classList.add("sin-foto");
    contFoto.textContent = nombre.charAt(0).toUpperCase();
  }

  function crearTarjeta(item, permitirBadge, precioAntes, esItemPromo) {
    var tieneOpciones =
      item.opciones &&
      item.opciones.length > 0;
    var agotado = item.disponible === false;

    var tarjeta = document.createElement("div");
    tarjeta.className = "tarjeta-producto" + (esItemPromo ? " tarjeta-promo" : "") + (agotado ? " tarjeta-agotada" : "");
    if (esItemPromo) {
      tarjeta.id = "tarjeta-promo-dia";
    }

    // Máximo 1 badge destacado por categoría para conservar jerarquía visual.
    if (!agotado && permitirBadge && item.destacado) {
      var badge = document.createElement("span");
      badge.className = "badge-destacado";
      renderTextoBadgeConLoki(badge, item.destacado);
      tarjeta.appendChild(badge);
    }

    // Foto opcional, carga diferida y texto alternativo.
    var contFoto = document.createElement("div");
    contFoto.className = "foto-producto";

    if (item.fotoUrl) {
      var img = document.createElement("img");

      img.src = item.fotoUrl;
      img.alt = item.nombre;
      img.loading = "lazy";
      img.width = 500;
      img.height = 500;

      img.onerror = function () {
        img.remove();
        activarSinFoto(contFoto, item.nombre);
      };

      contFoto.appendChild(img);
    } else {
      activarSinFoto(contFoto, item.nombre);
    }

    tarjeta.appendChild(contFoto);

    // Textos del producto.
    var info = document.createElement("div");
    info.className = "info-producto";

    var nombre = document.createElement("p");

    nombre.className = "nombre-producto";
    nombre.textContent = item.nombre;

    info.appendChild(nombre);

    if (item.incluye && item.incluye.length > 0) {
      var inc = document.createElement("p");

      inc.className = "incluye-producto";
      inc.textContent =
        "Incluye: " +
        item.incluye.join(", ");

      info.appendChild(inc);
    }

    var precio = document.createElement("p");
    precio.className = "precio-producto";

    if (precioAntes && precioAntes > item.precio) {
      var tachado = document.createElement("s");
      tachado.className = "precio-antes";
      tachado.textContent = formatearSoles(aCentavos(precioAntes));
      precio.appendChild(tachado);
      precio.appendChild(document.createTextNode(" "));
    }

    var textoPrecio = tieneOpciones
      ? "desde " + formatearSoles(precioBaseItem(item))
      : formatearSoles(aCentavos(item.precio));
    precio.appendChild(document.createTextNode(textoPrecio));

    info.appendChild(precio);

    if (agotado) {
      var tagAgotado = document.createElement("span");
      tagAgotado.className = "badge-agotado";
      tagAgotado.textContent = "Agotado hoy";
      info.appendChild(tagAgotado);
    }

    tarjeta.appendChild(info);

    // Botón para añadir productos.
    var boton = document.createElement("button");

    boton.type = "button";
    boton.className = "boton-mas";
    if (agotado) {
      boton.disabled = true;
      boton.textContent = "—";
      boton.setAttribute("aria-label", item.nombre + " agotado hoy");
      tarjeta.appendChild(boton);
      return tarjeta;
    }

    boton.textContent = "+";
    boton.setAttribute("aria-label", "Agregar " + item.nombre + " al pedido");

    tarjeta.appendChild(boton);

    // Producto sin opciones: agregar directamente.
    if (!tieneOpciones) {
      boton.addEventListener("click", function () {
        agregarAlCarrito(
          item,
          {},
          aCentavos(item.precio)
        );
      });

      return tarjeta;
    }

    // Producto con opciones: mostrar panel de selección.
    boton.addEventListener("click", function () {
      var existente = tarjeta.querySelector(".opciones-inline");

      if (existente) {
        existente.remove();
        boton.textContent = "+";
        return;
      }

      var panel = document.createElement("div");
      panel.className = "opciones-inline";

      var seleccion = {};

      item.opciones.forEach(function (op, indiceOp) {
        var titulo = document.createElement("span");
        titulo.className = "opcion-tipo";
        titulo.textContent = op.tipo;
        panel.appendChild(titulo);

        var nombreUnico =
          "op-" +
          item.id +
          "-" +
          indiceOp +
          "-" +
          Date.now();

        var minGrupo = null;
        (op.choices || []).forEach(function (c) {
          if (typeof c.precio === "number" && (minGrupo === null || c.precio < minGrupo)) {
            minGrupo = c.precio;
          }
        });

        op.choices.forEach(function (ch, indiceCh) {
          var wrap = document.createElement("span");
          wrap.className = "opcion";

          var radio = document.createElement("input");

          radio.type = "radio";
          radio.name = nombreUnico;
          radio.value = ch.nombre;
          radio.id =
            nombreUnico +
            "-" +
            indiceCh;

          // Primera opción seleccionada por defecto.
          if (indiceCh === 0) {
            radio.checked = true;
            seleccion[op.tipo] = ch.nombre;
          }

          var label = document.createElement("label");

          label.htmlFor = radio.id;
          if (typeof ch.precio === "number" && minGrupo !== null && ch.precio > minGrupo) {
            var diff = ch.precio - minGrupo;
            var diffTxt = (diff % 1 === 0) ? ("+S/ " + diff) : ("+S/ " + diff.toFixed(2));
            label.textContent = ch.nombre + " (" + diffTxt + ")";
          } else {
            label.textContent = ch.nombre;
          }

          radio.addEventListener("change", function () {
            seleccion[op.tipo] = ch.nombre;

            botonAgregar.textContent =
              "Agregar — " +
              formatearSoles(
                precioDeSeleccion(item, seleccion)
              );
          });

          wrap.appendChild(radio);
          wrap.appendChild(label);

          panel.appendChild(wrap);
        });
      });

      var botonAgregar = document.createElement("button");

      botonAgregar.type = "button";
      botonAgregar.className = "boton-agregar";

      botonAgregar.textContent =
        "Agregar — " +
        formatearSoles(
          precioDeSeleccion(item, seleccion)
        );

      botonAgregar.addEventListener("click", function () {
        agregarAlCarrito(
          item,
          seleccion,
          precioDeSeleccion(item, seleccion)
        );

        panel.remove();
        boton.textContent = "+";
      });

      panel.appendChild(botonAgregar);
      tarjeta.appendChild(panel);

      boton.textContent = "×";
    });

    return tarjeta;
  }

  // ---------- Renderizado del carrito (sección 7) ----------

  // Barra de Recompensa (nuevo v4.1 — Efecto Gradiente de Meta):
  // es SOLO informativa (no inventa precios). Si el pedido supera
  // la meta, el cliente ve "¡Felicidades!" y el mensaje de WhatsApp
  // lleva la línea del bono; el cajero decide si la aplica, igual
  // que la confirmación humana del SPEC. Si el dueño borra el
  // objeto 'recompensa' de menu.js, la barra desaparece sola.
  function renderRecompensa(totalCentavos, prefijo) {
    var barra = $(prefijo + "barra-recompensa");
    var texto = $(prefijo + "texto-recompensa");
    var progreso = $(prefijo + "progreso-barra");

    // Sin recompensa configurada o pedido vacío: la barra se oculta.
    if (
      !LOCAL ||
      !LOCAL.marketing ||
      !LOCAL.marketing.recompensa ||
      totalCentavos === 0 ||
      !barra ||
      !texto ||
      !progreso
    ) {
      if (barra) {
        barra.hidden = true;
      }
      return;
    }

    var meta = LOCAL.marketing.recompensa.meta * 100;
    var premio = LOCAL.marketing.recompensa.premio || "";
    var pct = Math.min(100, Math.round((totalCentavos / meta) * 100));

    barra.hidden = false;

    if (totalCentavos >= meta) {
      texto.textContent = "🎁 ¡Bonus desbloqueado! " + premio + " — Incluido gratis en tu pedido";
      progreso.style.width = "100%";
      progreso.classList.add("completa");
      barra.classList.add("desbloqueada");
    } else {
      texto.textContent =
        "Te faltan " +
        formatearSoles(meta - totalCentavos) +
        " para desbloquear tu bonus gratis (" +
        premio +
        ")";
      progreso.style.width = pct + "%";
      progreso.classList.remove("completa");
      barra.classList.remove("desbloqueada");
    }
  }

  function renderOrderBumps(totalCentavos) {
    var cont = $("order-bumps");
    var lista = $("order-bumps-lista");

    if (
      !cont ||
      !lista ||
      !LOCAL ||
      !LOCAL.marketing ||
      !LOCAL.marketing.recompensa ||
      totalCentavos === 0
    ) {
      if (cont) cont.hidden = true;
      return;
    }

    var meta = LOCAL.marketing.recompensa.meta * 100;
    if (totalCentavos >= meta) {
      cont.hidden = true;
      return;
    }

    var promo = LOCAL.marketing.promoDia || null;
    var promoActiva = esPromoVigente(promo);
    var idsEnCarrito = Object.create(null);
    carrito.forEach(function (l) { idsEnCarrito[l.itemId] = true; });

    var candidatos = [];
    (LOCAL.menu || []).forEach(function (cat) {
      (cat.items || []).forEach(function (item) {
        if (item.disponible === false) return;
        if (item.opciones && item.opciones.length > 0) return;
        if (promo && promo.itemId && item.id === promo.itemId && !promoActiva) return;
        if (item.precio > 15) return;
        candidatos.push(item);
      });
    });

    // Priorizar ítems que aún no están en el carrito y de menor a mayor precio
    candidatos.sort(function (a, b) {
      var enA = idsEnCarrito[a.id] ? 1 : 0;
      var enB = idsEnCarrito[b.id] ? 1 : 0;
      if (enA !== enB) return enA - enB;
      return a.precio - b.precio;
    });

    var seleccionados = candidatos.slice(0, 3);
    if (seleccionados.length === 0) {
      cont.hidden = true;
      return;
    }

    lista.innerHTML = "";
    seleccionados.forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ob-chip";
      btn.textContent = "+ " + item.nombre + " (" + formatearSoles(aCentavos(item.precio)) + ")";
      btn.addEventListener("click", function () {
        agregarAlCarrito(item, {}, aCentavos(item.precio));
      });
      lista.appendChild(btn);
    });

    cont.hidden = false;
  }

  function actualizarTextoBotonWhatsApp() {
    var boton = $("boton-enviar-whatsapp");
    if (!boton) return;
    boton.textContent =
      "📲 Enviar pedido a cocina — " +
      formatearSoles(totalCarritoCentavos());
  }

  function renderCarrito() {
    var cont = $("lineas-carrito");
    var mesaEl = $("checkout-mesa");
    var detallesEl = $("checkout-detalles");
    var totalEl = $("total-carrito");

    cont.innerHTML = "";

    if (mesaEl) {
      if (modalidadActual === "delivery") {
        mesaEl.textContent = "🛵 DELIVERY";
        mesaEl.hidden = false;
      } else if (mesaActual !== null) {
        mesaEl.textContent = "📍 MESA " + mesaActual;
        mesaEl.hidden = false;
      } else {
        mesaEl.hidden = true;
      }
    }

    var bloqueDel = $("bloque-delivery");
    if (bloqueDel) {
      bloqueDel.hidden = (modalidadActual !== "delivery");
    }

    if (carrito.length === 0) {
      cont.innerHTML =
        "<p class='carrito-vacio'>Tu pedido está vacío. Agrega productos desde el menú.</p>";
      if (detallesEl) detallesEl.hidden = true;
      if (totalEl) totalEl.hidden = true;
      renderRecompensa(0, "");
      renderOrderBumps(0);
      return;
    }

    if (detallesEl) detallesEl.hidden = false;
    if (totalEl) totalEl.hidden = false;

    carrito.forEach(function (linea, indice) {
      var fila = document.createElement("div");
      fila.className = "linea-carrito";

      var nombre = document.createElement("span");

      nombre.className = "nombre-linea";
      nombre.textContent =
        linea.cantidad +
        "x " +
        linea.nombre;

      fila.appendChild(nombre);

      if (linea.opcionesLabel) {
        var ops = document.createElement("span");

        ops.className = "opciones-linea";
        ops.textContent =
          "(" +
          linea.opcionesLabel +
          ")";

        fila.appendChild(ops);
      }

      var controles = document.createElement("div");
      controles.className = "controles-cantidad";

      var menos = document.createElement("button");

      menos.type = "button";
      menos.className = "boton-cantidad";
      menos.textContent = "−";
      menos.setAttribute("aria-label", "Quitar uno: " + linea.nombre);

      menos.addEventListener("click", function () {
        if (linea.cantidad > 1) {
          linea.cantidad--;
        } else {
          carrito.splice(indice, 1);
        }

        renderCarrito();
        guardarCarritoStorage();
        actualizarBotonFlotante();
      });

      var cant = document.createElement("span");

      cant.className = "cantidad";
      cant.textContent = String(linea.cantidad);

      var mas = document.createElement("button");

      mas.type = "button";
      mas.className = "boton-cantidad";
      mas.textContent = "+";
      mas.setAttribute("aria-label", "Agregar uno: " + linea.nombre);

      mas.addEventListener("click", function () {
        linea.cantidad++;

        renderCarrito();
        guardarCarritoStorage();
        actualizarBotonFlotante();
      });

      controles.appendChild(menos);
      controles.appendChild(cant);
      controles.appendChild(mas);

      fila.appendChild(controles);

      var precioLinea = document.createElement("span");

      precioLinea.className = "precio-linea";
      precioLinea.textContent =
        formatearSoles(
          linea.precioCentavos *
          linea.cantidad
        );

      fila.appendChild(precioLinea);

      var quitar = document.createElement("button");

      quitar.type = "button";
      quitar.className = "boton-quitar";
      quitar.textContent = "quitar";

      quitar.addEventListener("click", function () {
        carrito.splice(indice, 1);

        renderCarrito();
        guardarCarritoStorage();
        actualizarBotonFlotante();
      });

      fila.appendChild(quitar);
      cont.appendChild(fila);
    });

    var totalCentavos = totalCarritoCentavos();

    totalEl.textContent =
      "TOTAL: " +
      formatearSoles(totalCentavos);

    // Barra de Recompensa y Order Bumps
    renderRecompensa(totalCentavos, "");
    renderOrderBumps(totalCentavos);

    // Ocultar selector de destino cuando whatsappCocina está vacío
    var tieneCocina = !!(LOCAL && LOCAL.whatsappCocina && String(LOCAL.whatsappCocina).trim() !== "");
    var bloqueDestino = $("bloque-destino");
    if (bloqueDestino) {
      bloqueDestino.hidden = !tieneCocina;
    }
    $("op-cocina").hidden = !tieneCocina;
    if (!tieneCocina) {
      destinoWhatsApp = "caja";
      $("dest-caja").checked = true;
    }

    $("aviso-destino").textContent = tieneCocina
      ? "Se abre WhatsApp con el pedido listo. Tú presionas Enviar."
      : "Se abre WhatsApp con el pedido listo para enviar a caja. Tú presionas Enviar.";

    actualizarTextoBotonWhatsApp();
  }

  // ---------- Mensaje de WhatsApp (sección 10) ----------
  // La plantilla es EXACTAMENTE la del SPEC; lo único que cambia
  // según el destino (caja/cocina) es el NÚMERO al que llega.

  function generarMensajeWhatsApp() {
    var lineas = [];

    lineas.push(
      "🛒 *NUEVO PEDIDO — " +
      LOCAL.nombre +
      "*"
    );

    if (modalidadActual === "delivery") {
      lineas.push("🛵 *DELIVERY*");
    } else {
      lineas.push(
        "📌 *MESA " +
        mesaActual +
        "*"
      );
    }

    carrito.forEach(function (linea) {
      var texto =
        linea.cantidad +
        "x " +
        linea.nombre;

      if (linea.opcionesLabel) {
        texto +=
          " (" +
          linea.opcionesLabel +
          ")";
      }

      texto +=
        " — " +
        formatearSoles(
          linea.precioCentavos *
          linea.cantidad
        );

      if (linea.incluye) {
        texto +=
          " + " +
          linea.incluye.join(", ");
      }

      lineas.push(texto);
    });

    var totalTexto = formatearSoles(totalCarritoCentavos());

    lineas.push(
      "💰 *TOTAL: " +
      totalTexto +
      "*"
    );

    lineas.push("💳 *Pago:* " + metodoPago);

    var nota = $("nota-pedido").value.trim();

    if (nota !== "") {
      lineas.push("📝 Nota: " + nota);
    }

    if (LOCAL.marketing && LOCAL.marketing.recompensa) {
      var meta = LOCAL.marketing.recompensa.meta * 100;

      if (totalCarritoCentavos() >= meta) {
        lineas.push("🎁 *BONUS*: " + LOCAL.marketing.recompensa.premio + " (Promo > S/ " + LOCAL.marketing.recompensa.meta + ")");
      }
    }

    var dirEl = $("direccion-delivery");
    var dirTexto = dirEl ? dirEl.value.trim() : "";
    if (modalidadActual === "delivery" || dirTexto !== "") {
      var cobroTxt;
      if (metodoPago === "Efectivo") {
        cobroTxt = "EFECTIVO POR COBRAR: " + totalTexto;
      } else if (metodoPago === "Yape" || metodoPago === "Plin") {
        cobroTxt = "YAPE/PLIN (Verificar abono antes de despachar) — " + totalTexto;
      } else if (metodoPago === "Tarjeta") {
        cobroTxt = "TARJETA — " + totalTexto;
      } else {
        cobroTxt = metodoPago + " — " + totalTexto;
      }
      lineas.push("");
      lineas.push("--- 📍 DATOS PARA REPARTO ---");
      lineas.push("Dirección / Ref.: " + (dirTexto || "Por confirmar por WhatsApp"));
      lineas.push("Cobro: " + cobroTxt);
    }

    return lineas.join("\n");
  }

  function registrarPedidoSilencioso() {
    var esWeb = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (!esWeb || typeof window.fetch !== "function") {
      return;
    }

    try {
      var totalCentavos = totalCarritoCentavos();
      var notaEl = $("nota-pedido");
      var nota = notaEl ? notaEl.value.trim() : "";
      var bonus = "";

      if (LOCAL.marketing && LOCAL.marketing.recompensa) {
        var meta = LOCAL.marketing.recompensa.meta * 100;
        if (totalCentavos >= meta) {
          bonus = LOCAL.marketing.recompensa.premio || "";
        }
      }

      var itemsEstructurados = carrito.map(function (l) {
        var pu = Number((l.precioCentavos / 100).toFixed(2));
        var sub = Number(((l.precioCentavos * l.cantidad) / 100).toFixed(2));
        return {
          id: l.itemId || "",
          nombre: l.nombre,
          cantidad: l.cantidad,
          precioUnitario: pu,
          subtotal: sub,
          variante: l.variante !== undefined ? l.variante : (l.opcionesLabel || ""),
          extra: l.extra || "",
          categoria: l.categoria || buscarCategoriaItem(l.itemId),
          equivalentePollo: calcularEquivalentePollo(l.nombre)
        };
      });

      var detalleLegible = carrito.map(function (l) {
        var ops = l.opcionesLabel ? (" (" + l.opcionesLabel + ")") : "";
        return l.cantidad + "x " + l.nombre + ops + " — " + formatearSoles(l.precioCentavos * l.cantidad);
      }).join(" | ");

      var mesaLabel = modalidadActual === "delivery"
        ? "DELIVERY"
        : (mesaActual !== null ? ("MESA " + mesaActual) : "Sin mesa");

      var payload = {
        local: (LOCAL && LOCAL.id) ? LOCAL.id : (leerParametros().local || "demo"),
        mesa: mesaLabel,
        detalle: detalleLegible,
        items: itemsEstructurados,
        nota: nota,
        bonus: bonus,
        metodoPago: metodoPago,
        total: Number((totalCentavos / 100).toFixed(2))
      };

      window.fetch("/api/pedidos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(function () {});
    } catch (e) {
      // No bloquear nunca la apertura de WhatsApp
    }
  }

  function enviarWhatsApp() {
    var mensaje = generarMensajeWhatsApp();
    var codificado = encodeURIComponent(mensaje);

    // El destino lo elige el cliente si Cocina está habilitado; siempre solo dígitos.
    var numero = String(
      (destinoWhatsApp === "cocina" && LOCAL.whatsappCocina)
        ? LOCAL.whatsappCocina
        : LOCAL.whatsappCaja
    ).replace(/\D/g, "");

    // Móvil: wa.me | Escritorio: WhatsApp Web.
    var esMovil =
      /Android|iPhone|iPad|iPod|Mobile/i.test(
        navigator.userAgent
      );

    var url;

    if (esMovil) {
      url =
        "https://wa.me/" +
        numero +
        "?text=" +
        codificado;
    } else {
      url =
        "https://web.whatsapp.com/send?phone=" +
        numero +
        "&text=" +
        codificado;
    }

    // Registro silencioso en KV sin bloquear la apertura de WhatsApp
    registrarPedidoSilencioso();

    // El cliente presiona Enviar manualmente.
    window.location.href = url;
  }

  // ---------- Conexión de botones (pantallas 7) ----------

  document.addEventListener("DOMContentLoaded", function () {
    $("boton-ver-pedido").addEventListener("click", function () {
      if (carrito.length > 0) {
        renderCarrito();
        mostrarPantalla("pantalla-carrito");
      }
    });

    $("boton-volver-lista").addEventListener("click", function () {
      mostrarPantalla("pantalla-lista");
    });

    var notaInput = $("nota-pedido");
    if (notaInput) {
      notaInput.addEventListener("input", function () {
        $("contador-nota").textContent = notaInput.value.length + "/80";
        guardarCarritoStorage();
      });
    }

    ["pago-yape", "pago-plin", "pago-efectivo", "pago-tarjeta"].forEach(function (id) {
      var radio = $(id);
      if (radio) {
        radio.addEventListener("change", function () {
          metodoPago = radio.value;
          guardarCarritoStorage();
        });
      }
    });

    inicializarFormularioResenas();

    $("boton-enviar-whatsapp").addEventListener(
      "click",
      enviarWhatsApp
    );

    // Destino del pedido (caja / cocina).
    ["dest-caja", "dest-cocina"].forEach(function (id) {
      var radio = $(id);

      if (radio) {
        radio.addEventListener("change", function () {
          destinoWhatsApp = radio.value;

          $("aviso-destino").textContent = (radio.value === "cocina")
            ? "👨‍🍳 El pedido irá directo al chat de cocina (la caja lo ve al cobrar)."
            : "🧾 El pedido irá al chat de caja (cocina lo recibe por el mozo).";

          actualizarTextoBotonWhatsApp();
        });
      }
    });
  });

  // ============================================================
  // MARKETING OPCIONAL (v4) — LOCAL.marketing
  // Todo es aditivo: si LOCAL.marketing no existe, no se muestra
  // nada y la web queda exactamente como el SPEC v3.
  // ============================================================

  function renderMarketing() {
    var mk = (LOCAL && LOCAL.marketing) || null;

    if (!mk) {
      return; // sin marketing: web idéntica al SPEC v3
    }

    // --- Banda de marca ---
    if (mk.eslogan) {
      $("bm-kicker-txt").textContent = mk.kicker || "Carta digital · Pide desde tu mesa";
      $("bm-titulo").innerHTML = "";
      // El eslogan admite resaltar una palabra entre asteriscos: "texto *brasa* texto"
      var partes = String(mk.eslogan).split("*");
      var h = $("bm-titulo");

      partes.forEach(function (parte, i) {
        if (i % 2 === 1) {
          var b = document.createElement("span");
          b.className = "brasa";
          b.textContent = parte;
          h.appendChild(b);
        } else {
          h.appendChild(document.createTextNode(parte));
        }
      });

      $("bm-sub").textContent = mk.subeslogan || "";

      var chips = $("bm-chips");
      chips.innerHTML = "";

      (mk.chips || []).forEach(function (chip) {
        var c = document.createElement("span");
        c.className = "bm-chip";
        c.textContent = chip;
        chips.appendChild(c);
      });

      $("banda-marca").hidden = false;
    }

    // --- Promo del día ---
    var promo = mk.promoDia;

    if (promo && promo.titulo && esPromoVigente(promo)) {
      $("pd-titulo").textContent = promo.titulo;
      $("pd-detalle").textContent = promo.detalle || "";
      $("pd-precio").textContent = formatearSoles(aCentavos(promo.precio));

      if (promo.precioAntes) {
        $("pd-antes").textContent = formatearSoles(aCentavos(promo.precioAntes));
        $("pd-antes").hidden = false;
      } else {
        $("pd-antes").hidden = true;
      }

      iniciarCountdownPromo(promo);

      // Agregar promo: busca el ítem real del menú (mismo flujo del SPEC).
      var itemPromo = promo.itemId ? buscarItem(promo.itemId) : null;

      if (itemPromo && itemPromo.disponible !== false) {
        $("pd-boton").hidden = false;
        $("pd-boton").onclick = function () {
          if (itemPromo.opciones && itemPromo.opciones.length > 0) {
            // Con opciones: bajar hasta la tarjeta y abrir su panel.
            agregarConPrimeraOpcion(itemPromo);
          } else {
            agregarAlCarrito(itemPromo, {}, aCentavos(itemPromo.precio));
          }
        };
      } else {
        $("pd-boton").hidden = true;
      }

      $("promo-dia").hidden = false;
    } else {
      $("promo-dia").hidden = true;
    }

    // --- Club ---
    if (mk.club && mk.club.activo) {
      $("club-titulo").textContent = mk.club.titulo || "Club de la casa 🐔";
      $("club-texto").textContent = mk.club.texto || "";

      var sellos = $("club-sellos");
      sellos.innerHTML = "";

      var total = mk.club.sellos || 10;
      var llenos = Math.min(mk.club.sellosLlenos || 0, total);

      for (var s = 0; s < total; s++) {
        var sello = document.createElement("span");
        sello.className = "club-sello" + (s < llenos ? " on" : "");
        sello.textContent = "🐓";
        sellos.appendChild(sello);
      }

      $("mk-club").hidden = false;
    }

    // --- Ubicación y horarios ---
    if (mk.direccion || (mk.horarios && mk.horarios.length > 0)) {
      $("ubi-direccion").textContent = mk.direccion || "";
      $("ubi-referencia").textContent = mk.referencia || "";

      if (mk.telefono) {
        $("ubi-telefono").innerHTML = "";
        $("ubi-telefono").textContent = mk.telefono;
        $("ubi-telefono-fila").hidden = false;
      } else {
        $("ubi-telefono-fila").hidden = true;
      }

      var tabla = $("ubi-horarios");
      tabla.innerHTML = "";

      (mk.horarios || []).forEach(function (h) {
        var tr = document.createElement("tr");
        var td1 = document.createElement("td");
        var td2 = document.createElement("td");

        td1.textContent = h.dias || "";
        td2.textContent = h.hora || "";

        tr.appendChild(td1);
        tr.appendChild(td2);
        tabla.appendChild(tr);
      });

      var zonas = $("ubi-zonas");
      zonas.innerHTML = "";

      (mk.zonas || []).forEach(function (z) {
        var div = document.createElement("div");
        div.className = "ubi-zona";

        var n = document.createElement("span");
        n.textContent = z.nombre || "";

        var t = document.createElement("b");
        t.textContent = z.tiempo || "";

        div.appendChild(n);
        div.appendChild(t);
        zonas.appendChild(div);
      });

      $("mk-ubicacion").hidden = false;
    }

    // --- Footer ---
    $("mf-nombre").textContent = LOCAL.nombre || "";
    $("mf-eslogan").textContent = mk.footerEslogan || "";
    $("mf-contacto").textContent = mk.footerContacto || "";

    var pagos = $("mf-pagos");
    pagos.innerHTML = "";

    (mk.pagos || []).forEach(function (p) {
      var chip = document.createElement("span");
      chip.className = "mf-pago";
      chip.textContent = p;
      pagos.appendChild(chip);
    });

    $("mk-footer").hidden = false;

    // FIX v4.1 (bug crítico): los hijos de #zona-marketing se
    // desocultan arriba, pero el PADRE seguía oculto y, por la
    // regla [hidden] { display:none !important; } de estilo.css,
    // toda la zona inferior (testimonios, club, ubicación) era
    // invisible. Si al menos una sección tiene contenido, el
    // contenedor se muestra.
    if (
      !$("mk-club").hidden ||
      !$("mk-ubicacion").hidden
    ) {
      $("zona-marketing").hidden = false;
    }
  }

  // ============================================================
  // RESEÑAS REALES EN D1 (/api/resenas) + COOLDOWN 12H
  // ============================================================

  var estrellasSeleccionadas = 5;
  var COOLDOWN_RESENA_MS = 12 * 60 * 60 * 1000;

  function claveCooldownResena() {
    var loc = (LOCAL && LOCAL.id) ? LOCAL.id : (leerParametros().local || "demo");
    return "resena_last_" + String(loc).toLowerCase();
  }

  function estaEnCooldownResena() {
    try {
      var ts = Number(window.localStorage.getItem(claveCooldownResena()));
      return Number.isFinite(ts) && (Date.now() - ts) < COOLDOWN_RESENA_MS;
    } catch (e) {
      return false;
    }
  }

  function formatearFechaCorta(isoStr) {
    if (!isoStr) return "";
    var t = Date.parse(isoStr);
    if (isNaN(t)) return String(isoStr).slice(0, 10);
    var diffDias = Math.floor((Date.now() - t) / 86400000);
    if (diffDias <= 0) return "Hoy";
    if (diffDias === 1) return "Ayer";
    if (diffDias < 7) return "Hace " + diffDias + " días";
    return String(isoStr).slice(0, 10);
  }

  function inicialesAutor(nombre) {
    var partes = String(nombre || "C").trim().split(/\s+/);
    if (partes.length >= 2) {
      return (partes[0].charAt(0) + partes[1].charAt(0)).toUpperCase();
    }
    return partes[0].slice(0, 2).toUpperCase() || "CL";
  }

  function renderResenasReales(data) {
    var resumenEl = $("resenas-resumen");
    var listaEl = $("resenas-lista");
    if (!resumenEl || !listaEl) return;

    var resenas = (data && Array.isArray(data.resenas)) ? data.resenas : [];
    var total = (data && typeof data.total === "number") ? data.total : resenas.length;
    var promedio = (data && typeof data.promedio === "number") ? data.promedio : 0;

    if (total === 0) {
      resumenEl.textContent = "Aún sin opiniones · ¡Sé el primero!";
      listaEl.innerHTML = "<div class='resena-vacio'>Todavía no hay opiniones registradas. Cuéntanos qué te pareció tu pedido.</div>";
      return;
    }

    resumenEl.textContent = "⭐ " + promedio.toFixed(1) + " · " + total + (total === 1 ? " opinión" : " opiniones");
    listaEl.innerHTML = "";

    resenas.forEach(function (r) {
      var card = document.createElement("div");
      card.className = "testi-card";

      var est = Math.max(1, Math.min(5, Number(r.estrellas) || 5));
      var estrellas = document.createElement("div");
      estrellas.className = "testi-estrellas";
      estrellas.textContent = "★★★★★".slice(0, est) + "☆☆☆☆☆".slice(0, 5 - est);
      estrellas.setAttribute("aria-label", est + " de 5 estrellas");
      card.appendChild(estrellas);

      var texto = document.createElement("p");
      texto.className = "testi-texto";
      texto.textContent = "“" + (r.comentario || "") + "”";
      card.appendChild(texto);

      var pie = document.createElement("div");
      pie.className = "testi-pie";

      var avatar = document.createElement("span");
      avatar.className = "testi-avatar";
      avatar.textContent = inicialesAutor(r.autor);
      pie.appendChild(avatar);

      var quien = document.createElement("span");
      var spNom = document.createElement("span");
      spNom.className = "testi-nombre";
      spNom.textContent = r.autor || "Cliente verificado";
      var spFecha = document.createElement("span");
      spFecha.className = "testi-zona";
      spFecha.textContent = formatearFechaCorta(r.created_at);
      quien.appendChild(spNom);
      quien.appendChild(document.createElement("br"));
      quien.appendChild(spFecha);
      pie.appendChild(quien);

      card.appendChild(pie);
      listaEl.appendChild(card);
    });
  }

  function cargarResenasReales(fresh) {
    var seccion = $("seccion-resenas");
    if (!seccion) return;

    var esWeb = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (!esWeb || typeof window.fetch !== "function") {
      renderResenasReales({ total: 0, promedio: 0, resenas: [] });
      return;
    }

    var localId = (LOCAL && LOCAL.id) ? LOCAL.id : (leerParametros().local || "demo");
    var url = "/api/resenas?local=" + encodeURIComponent(localId) + (fresh ? "&fresh=1" : "");

    window.fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        renderResenasReales(data);
      })
      .catch(function () {
        renderResenasReales({ total: 0, promedio: 0, resenas: [] });
      });
  }

  function pintarEstrellasPicker(valor) {
    estrellasSeleccionadas = valor;
    var botones = document.querySelectorAll(".star-btn");
    botones.forEach(function (b) {
      var n = Number(b.getAttribute("data-star"));
      if (n <= valor) b.classList.add("on");
      else b.classList.remove("on");
    });
  }

  function inicializarFormularioResenas() {
    var btnAbrir = $("btn-abrir-resena");
    var form = $("form-resena");
    var cooldownEl = $("resena-cooldown");
    var txtArea = $("resena-comentario");
    var contador = $("resena-contador");
    var msgEl = $("resena-msg");

    if (!btnAbrir || !form) return;

    btnAbrir.addEventListener("click", function () {
      if (estaEnCooldownResena()) {
        cooldownEl.hidden = false;
        form.hidden = true;
        return;
      }
      cooldownEl.hidden = true;
      form.hidden = !form.hidden;
    });

    document.querySelectorAll(".star-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        pintarEstrellasPicker(Number(btn.getAttribute("data-star")) || 5);
      });
    });

    if (txtArea && contador) {
      txtArea.addEventListener("input", function () {
        contador.textContent = txtArea.value.length + "/180";
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (estaEnCooldownResena()) {
        cooldownEl.hidden = false;
        form.hidden = true;
        return;
      }

      var comentario = txtArea ? txtArea.value.trim() : "";
      if (comentario.length < 5) {
        msgEl.textContent = "Escribe al menos 5 caracteres para publicar tu opinión.";
        msgEl.hidden = false;
        return;
      }

      var btnEnviar = $("btn-enviar-resena");
      btnEnviar.disabled = true;
      msgEl.hidden = true;

      var localId = (LOCAL && LOCAL.id) ? LOCAL.id : (leerParametros().local || "demo");
      var payload = {
        local: localId,
        estrellas: estrellasSeleccionadas,
        autor: $("resena-autor") ? $("resena-autor").value.trim() : "",
        comentario: comentario,
        website: $("resena-hp") ? $("resena-hp").value : ""
      };

      window.fetch("/api/resenas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          return r.json().then(function (d) { return { ok: r.ok, data: d }; });
        })
        .then(function (res) {
          if (!res.ok || !res.data.ok) {
            msgEl.textContent = (res.data && res.data.error) || "No se pudo publicar tu opinión.";
            msgEl.hidden = false;
            return;
          }
          try {
            window.localStorage.setItem(claveCooldownResena(), String(Date.now()));
          } catch (err) {}
          form.reset();
          if (contador) contador.textContent = "0/180";
          pintarEstrellasPicker(5);
          form.hidden = true;
          cooldownEl.hidden = false;
          mostrarToast("⭐ ¡Gracias por tu opinión!");
          celebrarBrasita();
          cargarResenasReales(true);
        })
        .catch(function () {
          msgEl.textContent = "Error de conexión. Intenta nuevamente.";
          msgEl.hidden = false;
        })
        .finally(function () {
          btnEnviar.disabled = false;
        });
    });
  }

  function buscarItem(itemId) {
    var encontrado = null;

    LOCAL.menu.forEach(function (cat) {
      cat.items.forEach(function (item) {
        if (item.id === itemId) {
          encontrado = item;
        }
      });
    });

    return encontrado;
  }

  function agregarConPrimeraOpcion(item) {
    // Agrega el producto con la primera opción de cada grupo
    // (el panel completo siempre está disponible en su tarjeta).
    var seleccion = {};

    (item.opciones || []).forEach(function (op) {
      seleccion[op.tipo] = op.choices[0].nombre;
    });

    agregarAlCarrito(item, seleccion, precioDeSeleccion(item, seleccion));

    if (typeof mostrarToast === "function") {
      mostrarToast("✓ " + item.nombre + " agregado — elige opciones en la carta si quieres");
    }
  }

  // ---------- Cuenta regresiva de la promo ----------

  var countdownTimer = null;

  function iniciarCountdownPromo(promo) {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }

    var horaFin = promo ? promo.horaFin : undefined;

    function expirarPromoUI() {
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      $("promo-dia").hidden = true;
      var tarjetaPromo = $("tarjeta-promo-dia");
      if (tarjetaPromo) {
        tarjetaPromo.hidden = true;
      }
    }

    function tick() {
      if (!esPromoVigente(promo)) {
        expirarPromoUI();
        return;
      }

      var diff = segundosRestantesHasta(horaFin);
      if (diff <= 0) {
        expirarPromoUI();
        return;
      }

      var h = Math.floor(diff / 3600);
      var m = Math.floor((diff % 3600) / 60);
      var s = diff % 60;

      $("pd-h").textContent = (h < 10 ? "0" : "") + h;
      $("pd-m").textContent = (m < 10 ? "0" : "") + m;
      $("pd-s").textContent = (s < 10 ? "0" : "") + s;
    }

    tick();
    if (esPromoVigente(promo)) {
      countdownTimer = setInterval(tick, 1000);
    }
  }

  // ---------- Animación de aparición (respeta reduced-motion) ----------

  var revealObs = null;

  function observarReveals() {
    var elementos = document.querySelectorAll(".reveal");

    if (!elementos.length) {
      return;
    }

    var reducido = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducido || !("IntersectionObserver" in window)) {
      elementos.forEach(function (el) {
        el.classList.add("visible");
      });
      return;
    }

    if (!revealObs) {
      revealObs = new IntersectionObserver(function (entradas) {
        entradas.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add("visible");
            revealObs.unobserve(en.target);
          }
        });
      }, { threshold: 0.15, rootMargin: "0px 0px -30px 0px" });
    }

    elementos.forEach(function (el) {
      revealObs.observe(el);
    });
  }

  // ---------- Pulso perceptible Spider-Verse en banner de Promoción Relámpago ----------

  var promoSpiderObs = null;
  var promoSpiderInitTimer = null;
  var promoSpiderInterval = null;
  var promoSpiderVisible = false;
  var promoSpiderYaMostro = false;
  var promoSpiderListenerListo = false;

  function limpiarTimersPromoSpider() {
    if (promoSpiderInitTimer) {
      clearTimeout(promoSpiderInitTimer);
      promoSpiderInitTimer = null;
    }
    if (promoSpiderInterval) {
      clearInterval(promoSpiderInterval);
      promoSpiderInterval = null;
    }
  }

  function dispararRafagaPromoSpider(banner) {
    if (!banner || banner.hidden || document.hidden) {
      return;
    }
    banner.classList.remove("promo-spider-burst");
    void banner.offsetWidth;
    banner.classList.add("promo-spider-burst");
  }

  function iniciarPulsoPromoSpider(banner) {
    limpiarTimersPromoSpider();
    if (!banner || banner.hidden || document.hidden) {
      return;
    }

    var reducido = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducido) {
      return;
    }

    if (!promoSpiderYaMostro) {
      promoSpiderYaMostro = true;
      promoSpiderInitTimer = setTimeout(function () {
        promoSpiderInitTimer = null;
        if (promoSpiderVisible && !document.hidden && !banner.hidden) {
          dispararRafagaPromoSpider(banner);
        }
      }, 350);
    } else {
      dispararRafagaPromoSpider(banner);
    }

    promoSpiderInterval = setInterval(function () {
      if (promoSpiderVisible && !document.hidden && !banner.hidden) {
        dispararRafagaPromoSpider(banner);
      } else {
        limpiarTimersPromoSpider();
      }
    }, 6000);
  }

  function observarPromoSpider() {
    var banner = $("promo-dia");

    limpiarTimersPromoSpider();
    if (promoSpiderObs) {
      promoSpiderObs.disconnect();
      promoSpiderObs = null;
    }

    if (!banner || banner.hidden) {
      promoSpiderVisible = false;
      return;
    }

    var reducido = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducido) {
      banner.classList.remove("promo-spider-burst");
      return;
    }

    if (!promoSpiderListenerListo) {
      promoSpiderListenerListo = true;

      document.addEventListener("visibilitychange", function () {
        var b = $("promo-dia");
        if (document.hidden) {
          limpiarTimersPromoSpider();
        } else if (promoSpiderVisible && b && !b.hidden) {
          iniciarPulsoPromoSpider(b);
        }
      });

      banner.addEventListener("click", function (ev) {
        if (ev.target && typeof ev.target.closest === "function" && ev.target.closest("#pd-boton")) {
          return;
        }
        var red = window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (red || banner.hidden) {
          return;
        }
        dispararRafagaPromoSpider(banner);
        if (promoSpiderVisible && !document.hidden) {
          limpiarTimersPromoSpider();
          promoSpiderInterval = setInterval(function () {
            if (promoSpiderVisible && !document.hidden && !banner.hidden) {
              dispararRafagaPromoSpider(banner);
            } else {
              limpiarTimersPromoSpider();
            }
          }, 6000);
        }
      });
    }

    if (!("IntersectionObserver" in window)) {
      promoSpiderVisible = true;
      iniciarPulsoPromoSpider(banner);
      return;
    }

    promoSpiderObs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        if (en.isIntersecting) {
          promoSpiderVisible = true;
          iniciarPulsoPromoSpider(en.target);
        } else {
          promoSpiderVisible = false;
          limpiarTimersPromoSpider();
        }
      });
    }, { threshold: 0.25 });

    promoSpiderObs.observe(banner);
  }

  // ---------- Efecto stop-motion "Loki" en las 4 etiquetas de tarjetas ----------

  var LOKI_DELAYS_MS = [0, 90, 170, 50, 140, 210, 80, 160];
  var LOKI_DURS_S = ["0.54s", "0.64s", "0.58s", "0.68s", "0.56s", "0.62s", "0.60s", "0.66s"];
  var lokiObs = null;
  var lokiEstados = [];
  var lokiVisListenerListo = false;

  function crearPalabraLoki(texto, claseExtra) {
    var wrap = document.createElement("span");
    wrap.className = "loki-word" + (claseExtra ? " " + claseExtra : "");
    wrap.setAttribute("aria-hidden", "true");

    var str = String(texto || "");
    var idxChar = 0;

    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i);
      if (ch === " ") {
        var sp = document.createElement("span");
        sp.className = "loki-space";
        sp.textContent = "\u00A0";
        wrap.appendChild(sp);
        continue;
      }
      var cel = document.createElement("span");
      var esAngosto = (ch === "/" || ch === "." || ch === "I" || ch === "1");
      cel.className = "loki-char" + (esAngosto ? " loki-char--narrow" : "");
      cel.textContent = ch;
      cel.style.setProperty("--loki-delay", LOKI_DELAYS_MS[idxChar % LOKI_DELAYS_MS.length] + "ms");
      cel.style.setProperty("--loki-dur", LOKI_DURS_S[idxChar % LOKI_DURS_S.length]);
      wrap.appendChild(cel);
      idxChar++;
    }

    return wrap;
  }

  function renderTextoBadgeConLoki(badgeEl, texto) {
    var str = String(texto || "").trim();
    var prefijo = "";
    var palabra = "";

    var mAhorra = str.match(/^(AHORRA\s+)(S\/\s*\d+(?:[.,]\d{1,2})?)$/i);
    var mPara = str.match(/^(PARA\s+)(GRUPOS|COMPARTIR)$/i);
    var mRefr = str.match(/^(REFRESCANTE)$/i);

    if (mAhorra) {
      prefijo = mAhorra[1];
      palabra = mAhorra[2];
    } else if (mPara) {
      prefijo = mPara[1];
      palabra = mPara[2];
    } else if (mRefr) {
      palabra = mRefr[1];
    } else {
      badgeEl.textContent = str;
      return;
    }

    badgeEl.innerHTML = "";
    badgeEl.setAttribute("aria-label", str);

    if (prefijo) {
      var sPref = document.createElement("span");
      sPref.setAttribute("aria-hidden", "true");
      sPref.textContent = prefijo;
      badgeEl.appendChild(sPref);
    }

    badgeEl.appendChild(crearPalabraLoki(palabra, "loki-scroll"));
  }

  function limpiarTimersEstadoLoki(st) {
    if (st.initTimer) {
      clearTimeout(st.initTimer);
      st.initTimer = null;
    }
    if (st.interval) {
      clearInterval(st.interval);
      st.interval = null;
    }
  }

  function dispararRafagaLoki(el) {
    if (!el || document.hidden) {
      return;
    }
    el.classList.remove("loki-active");
    void el.offsetWidth;
    el.classList.add("loki-active");
  }

  function iniciarPulsoLokiEstado(st) {
    limpiarTimersEstadoLoki(st);
    if (!st || !st.el || document.hidden) {
      return;
    }

    var reducido = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducido) {
      return;
    }

    if (!st.yaMostro) {
      st.yaMostro = true;
      st.initTimer = setTimeout(function () {
        st.initTimer = null;
        if (st.visible && !document.hidden) {
          dispararRafagaLoki(st.el);
        }
      }, 350);
    } else {
      dispararRafagaLoki(st.el);
    }

    st.interval = setInterval(function () {
      if (st.visible && !document.hidden) {
        dispararRafagaLoki(st.el);
      } else {
        limpiarTimersEstadoLoki(st);
      }
    }, 6000);
  }

  function observarLokiPalabras() {
    lokiEstados.forEach(limpiarTimersEstadoLoki);
    lokiEstados = [];

    if (lokiObs) {
      lokiObs.disconnect();
      lokiObs = null;
    }

    var palabras = document.querySelectorAll(".loki-word.loki-scroll");
    if (!palabras.length) {
      return;
    }

    var reducido = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducido) {
      palabras.forEach(function (el) {
        el.classList.remove("loki-active");
      });
      return;
    }

    var mapaEstados = typeof WeakMap === "function" ? new WeakMap() : null;

    palabras.forEach(function (el) {
      var badge = el.parentElement;
      var st = {
        el: el,
        visible: false,
        yaMostro: false,
        initTimer: null,
        interval: null
      };
      lokiEstados.push(st);
      if (mapaEstados) {
        mapaEstados.set(el, st);
      }

      if (badge) {
        badge.addEventListener("click", function (ev) {
          ev.stopPropagation();
          var red = window.matchMedia &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          if (red || document.hidden) {
            return;
          }
          dispararRafagaLoki(st.el);
          if (st.visible) {
            limpiarTimersEstadoLoki(st);
            st.interval = setInterval(function () {
              if (st.visible && !document.hidden) {
                dispararRafagaLoki(st.el);
              } else {
                limpiarTimersEstadoLoki(st);
              }
            }, 6000);
          }
        });
      }
    });

    if (!lokiVisListenerListo) {
      lokiVisListenerListo = true;
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) {
          lokiEstados.forEach(limpiarTimersEstadoLoki);
        } else {
          lokiEstados.forEach(function (st) {
            if (st.visible) {
              iniciarPulsoLokiEstado(st);
            }
          });
        }
      });
    }

    if (!("IntersectionObserver" in window)) {
      lokiEstados.forEach(function (st) {
        st.visible = true;
        iniciarPulsoLokiEstado(st);
      });
      return;
    }

    lokiObs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        var st = mapaEstados
          ? mapaEstados.get(en.target)
          : lokiEstados.filter(function (x) { return x.el === en.target; })[0];
        if (!st) return;

        if (en.isIntersecting) {
          st.visible = true;
          iniciarPulsoLokiEstado(st);
        } else {
          st.visible = false;
          limpiarTimersEstadoLoki(st);
        }
      });
    }, { threshold: 0.25 });

    lokiEstados.forEach(function (st) {
      lokiObs.observe(st.el);
    });
  }

  // ---------- Mascota "Brasita" en cabecera de opiniones (Módulo 2) ----------

  var brasitaLazyObs = null;
  var brasitaVisObs = null;
  var brasitaInitTimer = null;
  var brasitaInterval = null;
  var brasitaVisible = false;
  var brasitaYaMostro = false;
  var brasitaUltimoDisparo = 0;
  var brasitaListenersListos = false;

  function limpiarTimersBrasita() {
    if (brasitaInitTimer) {
      clearTimeout(brasitaInitTimer);
      brasitaInitTimer = null;
    }
    if (brasitaInterval) {
      clearInterval(brasitaInterval);
      brasitaInterval = null;
    }
  }

  function dispararRafagaBrasita(forzar) {
    var btn = $("brasita-mascota");
    if (!btn || btn.hidden || document.hidden) {
      return;
    }
    var reducido = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducido) {
      return;
    }
    var ahora = Date.now();
    if (!forzar && (ahora - brasitaUltimoDisparo) < 700) {
      return;
    }
    brasitaUltimoDisparo = ahora;
    btn.classList.add("brasita-cargada");
    btn.classList.remove("brasita-burst");
    void btn.offsetWidth;
    btn.classList.add("brasita-burst");
  }

  function celebrarBrasita() {
    var btn = $("brasita-mascota");
    if (!btn || btn.hidden) {
      return;
    }
    dispararRafagaBrasita(true);
  }

  function iniciarPulsoBrasita() {
    limpiarTimersBrasita();
    var btn = $("brasita-mascota");
    if (!btn || btn.hidden || document.hidden) {
      return;
    }
    var reducido = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducido) {
      return;
    }

    if (!brasitaYaMostro) {
      brasitaYaMostro = true;
      brasitaInitTimer = setTimeout(function () {
        brasitaInitTimer = null;
        if (brasitaVisible && !document.hidden && !btn.hidden) {
          dispararRafagaBrasita(true);
        }
      }, 350);
    } else {
      dispararRafagaBrasita(false);
    }

    brasitaInterval = setInterval(function () {
      if (brasitaVisible && !document.hidden && !btn.hidden) {
        dispararRafagaBrasita(true);
      } else {
        limpiarTimersBrasita();
      }
    }, 6000);
  }

  function inicializarBrasita() {
    var btn = $("brasita-mascota");
    var seccion = $("seccion-resenas");
    if (!btn || !seccion) {
      return;
    }

    limpiarTimersBrasita();
    if (brasitaLazyObs) {
      brasitaLazyObs.disconnect();
      brasitaLazyObs = null;
    }
    if (brasitaVisObs) {
      brasitaVisObs.disconnect();
      brasitaVisObs = null;
    }

    var localId = (LOCAL && LOCAL.id) ? String(LOCAL.id).toLowerCase() : (leerParametros().local || "demo");
    var mk = (LOCAL && LOCAL.marketing) || {};
    var mostrar = (mk.mascota === false) ? false : (localId === "demo" || mk.mascota === true);

    if (!mostrar) {
      btn.hidden = true;
      brasitaVisible = false;
      return;
    }

    btn.hidden = false;

    if (!brasitaListenersListos) {
      brasitaListenersListos = true;

      btn.addEventListener("click", function () {
        dispararRafagaBrasita(false);
        if (brasitaVisible && !document.hidden) {
          limpiarTimersBrasita();
          brasitaInterval = setInterval(function () {
            if (brasitaVisible && !document.hidden && !btn.hidden) {
              dispararRafagaBrasita(true);
            } else {
              limpiarTimersBrasita();
            }
          }, 6000);
        }
      });

      document.addEventListener("visibilitychange", function () {
        if (document.hidden) {
          limpiarTimersBrasita();
        } else if (brasitaVisible && !btn.hidden) {
          iniciarPulsoBrasita();
        }
      });
    }

    if (!("IntersectionObserver" in window)) {
      btn.classList.add("brasita-cargada");
      brasitaVisible = true;
      iniciarPulsoBrasita();
      return;
    }

    // Carga diferida del spritesheet al acercarse al viewport (con fallback inmediato si ya está cerca)
    var rectSeccion = typeof seccion.getBoundingClientRect === "function"
      ? seccion.getBoundingClientRect()
      : null;
    var limiteCarga = (window.innerHeight || 800) + 300;
    if (rectSeccion && rectSeccion.top <= limiteCarga) {
      btn.classList.add("brasita-cargada");
    } else {
      try {
        brasitaLazyObs = new IntersectionObserver(function (entradas) {
          entradas.forEach(function (en) {
            if (en.isIntersecting) {
              btn.classList.add("brasita-cargada");
              if (brasitaLazyObs) {
                brasitaLazyObs.unobserve(en.target);
              }
            }
          });
        }, { rootMargin: "300px 0px" });
        brasitaLazyObs.observe(seccion);
      } catch (errLazy) {
        btn.classList.add("brasita-cargada");
      }
    }

    var reducido = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducido) {
      btn.classList.remove("brasita-burst");
      return;
    }

    // Pulso periódico cada 6s solo mientras la sección de opiniones está en pantalla
    brasitaVisObs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        if (en.isIntersecting) {
          brasitaVisible = true;
          iniciarPulsoBrasita();
        } else {
          brasitaVisible = false;
          limpiarTimersBrasita();
        }
      });
    }, { threshold: 0.25 });
    brasitaVisObs.observe(seccion);
  }

  // ---------- Arranque (Orden 3a) ----------

  function iniciar() {
    var params = leerParametros();

    // 1) Sin identificador del local: mostrar aviso correspondiente.
    if (!params.local) {
      mostrarAviso(
        "Local no válido. Escanea el QR de tu mesa."
      );
      return;
    }

    // 2) Modalidad delivery o mesa entera 1..30
    var esDeliveryUrl =
      String(params.modalidad || "").toLowerCase() === "delivery" ||
      params.delivery === "1" ||
      String(params.mesa || "").toLowerCase() === "delivery";

    if (esDeliveryUrl) {
      modalidadActual = "delivery";
      mesaActual = "DELIVERY";
      if (params.direccion && $("direccion-delivery")) {
        $("direccion-delivery").value = params.direccion.trim();
      }
    } else {
      var mesaUrl = Number(params.mesa);

      if (
        params.mesa !== null &&
        Number.isInteger(mesaUrl) &&
        mesaUrl >= 1 &&
        mesaUrl <= 30
      ) {
        mesaActual = mesaUrl;
      }
    }

    // 3) Cargar los datos y distinguir los tipos de fallo.
    cargarDatos(
      params.local,

      function alCargarBien() {
        // Si los datos están mal estructurados y el menú falla
        // durante el arranque, mostrar la pantalla de cortesía.
        try {
          aplicarConfiguracionLocal();

          if (mesaActual === null) {
            mostrarSelectorMesa();
          } else {
            cargarCarritoStorage();
            renderMenu();
          }
        } catch (e) {
          mostrarAviso(
            "El menú no está disponible en este momento. Pide la carta al mozo."
          );
        }
      },

      function alFallar(mensaje) {
        // Si no se proporciona un mensaje específico, se considera
        // que el archivo existe, pero el menú no es válido.
        mostrarAviso(
          mensaje ||
          "El menú no está disponible en este momento. Pide la carta al mozo."
        );
      }
    );
  }

  document.addEventListener("DOMContentLoaded", iniciar);

})();
