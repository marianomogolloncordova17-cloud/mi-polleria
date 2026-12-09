// ===== REGLAS DE ORO PARA EDITAR ESTE ARCHIVO =====
// 1. Para agregar un producto: copia una línea de producto que ya exista,
//    pégala y cambia los valores. NUNCA la escribas de memoria.
// 2. NUNCA borres llaves, corchetes, dos puntos, comas ni comillas.
// 3. Los precios van en números, sin "S/" (ejemplo: 18).
// 4. Después de editar, abre validador.html y espera el mensaje OK.
// 5. Si la web se ve rara o en blanco, deshaz tu último cambio y avisa al proveedor.
// ===================================================

var LOCAL = {
  id: "demo",
  nombre: "Pollería Las Brasas",
  logoUrl: "fotos/logo.webp",
  colores: {
    primario: "#C8102E",
    fondo: "#FFF8F0",
    texto: "#222222"
  },
  whatsappCaja: "51972328216",
  whatsappCocina: "",
  marketing: {
    kicker: "Carta digital · Pide desde tu mesa",
    eslogan: "El auténtico pollo *a la brasa* de La Cruz",
    subeslogan: "Brasa de leña, receta de la casa. Arma tu pedido abajo y envíalo por WhatsApp. Tu pedido estará listo en minutos.",
    chips: ["⭐ 4.9 (500 reseñas)", "🔥 Brasa de leña", "🐓 Marinado 12 h"],

    // ÚNICA FUENTE DE VERDAD PARA LA PROMO RELÁMPAGO:
    // Controla tanto el banner superior como el ítem en el menú.
    // diasActivos: 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
    promoDia: {
      activa: true,
      diasActivos: [4, 5, 6, 0],
      titulo: "Promo Relámpago",
      detalle: "1/8 Pollo + Vaso de Chicha helada",
      precio: 12, // Precio de oferta
      precioAntes: 14, // Lo que costaría por separado
      itemId: "promo-relampago",
      horaFin: 23
    },

    recompensa: {
      meta: 45,
      premio: "Vaso de Chicha Morada o Maracuyá helado"
    },

    testimonios: [
      { nombre: "Carlos T.", zona: "Pescador del Puerto", texto: "Llegar del muelle y encontrar la chicha helada no tiene precio. Rapidísimo.", estrellas: 5 },
      { nombre: "Familia Mendoza", zona: "Mesa 4", texto: "El Banquete del Patrón nos rindió para toda la familia. Excelente sazón.", estrellas: 5 }
    ],

    club: { activo: true, titulo: "Club del Pescador 🐓", texto: "Por cada 10 pollos, el 11° es gratis. Pregunta en caja por tu tarjeta.", sellos: 10, sellosLlenos: 7 },
    direccion: "Av. Principal s/n, La Cruz — Tumbes",
    referencia: "A pocas cuadras del muelle.",
    telefono: "972 328 216",
    horarios: [
      { dias: "Lunes — Domingo", hora: "11:00 — 23:00" }
    ],
    zonas: [
      { nombre: "Local (Comer aquí)", tiempo: "15–25 min" },
      { nombre: "Para llevar", tiempo: "10–15 min" }
    ],
    footerEslogan: "El mejor sabor de Tumbes.",
    footerContacto: "Av. Principal s/n, La Cruz · 972 328 216",
    pagos: ["YAPE", "PLIN", "EFECTIVO"]
  },

  menu: [
    { categoria: "Listo en minutos", items: [
      // LA PROMO (FOMO): Se muestra/oculta automáticamente según promoDia (activa, diasActivos, horaFin)
      { id: "promo-relampago", nombre: "Promo Relámpago (1/8 + Chicha)", precio: 12, destacado: "OFERTA DEL DÍA", fotoUrl: "fotos/cuarto-pollo.webp", opciones: [], incluye: ["1/8 Pollo a la brasa", "Papas crujientes", "Ensalada", "Vaso de Chicha helada"] },
      { id: "combo-tumbes", nombre: "Combo Tumbes (1/4 Pollo)", precio: 21, destacado: "AHORRA S/ 2", fotoUrl: "fotos/combo-exp4.webp", opciones: [], incluye: ["1/4 Pollo a la brasa", "Gaseosa Inka Kola 1L"] },
      { id: "pollo8vo", nombre: "1/8 Pollo a la brasa", precio: 12, fotoUrl: "fotos/cuarto-pollo.webp", opciones: [], incluye: ["Papas crujientes a la brasa", "Ensalada"] }
    ] },

    { categoria: "Pollos a la brasa", items: [
      { id: "banquete-patron", nombre: "Banquete del Patrón", precio: 140, destacado: "PARA GRUPOS", fotoUrl: "fotos/banquete.webp", opciones: [ { tipo: "Bebidas", requerido: true, choices: [ { nombre: "2 Inca Kola 2L heladas" }, { nombre: "2 Jarras de chicha" }, { nombre: "1 Inca Kola 2L + 1 Jarra" } ] } ], incluye: ["2 Pollos enteros", "Porción de papas doradas", "Ensalada XL"] },
      { id: "pollo8", nombre: "1/2 Pollo a la brasa", precio: 32, fotoUrl: "fotos/medio-pollo.webp", opciones: [ { tipo: "Bebida", requerido: true, choices: [ { nombre: "Sin bebida", precio: 32 }, { nombre: "Jarra de chicha helada", precio: 42 }, { nombre: "Jarra de maracuyá helado", precio: 42 }, { nombre: "Gaseosa 1L helada", precio: 39 } ] }, { tipo: "Extra", requerido: true, choices: [ { nombre: "Sin extra", precio: 0 }, { nombre: "Porción extra de papas", precio: 6 } ] } ], incluye: ["Papas crujientes a la brasa", "Ensalada"] },
      { id: "pollo4", nombre: "1/4 Pollo a la brasa", precio: 16, fotoUrl: "fotos/cuarto-pollo.webp", opciones: [ { tipo: "Bebida", requerido: true, choices: [ { nombre: "Sin bebida", precio: 16 }, { nombre: "Vaso de chicha helada", precio: 20 }, { nombre: "Vaso de maracuyá helado", precio: 20 }, { nombre: "Gaseosa 1L helada", precio: 23 } ] } ], incluye: ["Papas crujientes a la brasa", "Ensalada"] },
      { id: "pollo-ent", nombre: "Pollo Entero", precio: 58, destacado: "EL MÁS PEDIDO", fotoUrl: "fotos/pollo-entero.webp", opciones: [ { tipo: "Bebida", requerido: true, choices: [ { nombre: "Sin bebida", precio: 58 }, { nombre: "Gaseosa 1.5L helada", precio: 68 }, { nombre: "Jarra de chicha helada", precio: 68 } ] } ], incluye: ["Papas crujientes a la brasa", "Ensalada"] }
    ] },

    { categoria: "Para picar y más", items: [
      { id: "mollejitas", nombre: "Mollejitas al ají", precio: 14, destacado: "PARA COMPARTIR", fotoUrl: "fotos/aguadito.webp", opciones: [ { tipo: "Bebida", requerido: true, choices: [ { nombre: "Sin bebida", precio: 14 }, { nombre: "Gaseosa 1L helada", precio: 21 } ] } ], incluye: ["Papas doradas", "Ensalada"] },
      { id: "anticuchos", nombre: "Anticuchos de corazón", precio: 15, fotoUrl: "fotos/aguadito.webp", opciones: [ { tipo: "Bebida", requerido: true, choices: [ { nombre: "Sin bebida", precio: 15 }, { nombre: "Gaseosa 1L helada", precio: 22 } ] } ], incluye: ["Papas doradas", "Ensalada"] },
      { id: "chuletas", nombre: "Chuletas a la brasa", precio: 15, fotoUrl: "fotos/medio-pollo.webp", opciones: [ { tipo: "Bebida", requerido: true, choices: [ { nombre: "Sin bebida", precio: 15 }, { nombre: "Gaseosa 1L helada", precio: 22 } ] } ], incluye: ["Papas doradas", "Ensalada"] }
    ] },

    { categoria: "Bebidas heladas", items: [
      { id: "chicha-jarra", nombre: "Jarra de Chicha Morada", precio: 10, destacado: "REFRESCANTE", fotoUrl: "fotos/chicha.webp" },
      { id: "maracuya-jarra", nombre: "Jarra de Maracuyá", precio: 10, destacado: "DE LA CASA", fotoUrl: "fotos/chicha.webp" },
      { id: "gaseosa-1l", nombre: "Inca Kola 1L (Helada)", precio: 7, fotoUrl: "fotos/inca.webp" },
      { id: "gaseosa-15", nombre: "Inca Kola 1.5L (Helada)", precio: 10, fotoUrl: "fotos/inca.webp" }
    ] }
  ]
};
