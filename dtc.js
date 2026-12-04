// Base de datos de averías OBD2 (códigos genéricos SAE J2012) en español.
// sev: 1 = leve (puedes circular), 2 = revisar pronto, 3 = grave (detén el coche / taller ya)
// cost: rango orientativo de reparación en taller independiente en España (EUR)
window.DTC_DB = {
  P0010: { d: "Actuador de distribución variable (árbol de levas A, banco 1): circuito", sev: 2, c: ["Electroválvula VVT defectuosa", "Cableado o conector dañado", "Aceite sucio o nivel bajo"], cost: [90, 350] },
  P0011: { d: "Distribución variable: avance excesivo o rendimiento (levas A, banco 1)", sev: 2, c: ["Aceite incorrecto o degradado", "Electroválvula VVT atascada", "Cadena de distribución estirada"], cost: [80, 900] },
  P0016: { d: "Correlación cigüeñal / árbol de levas (banco 1, sensor A)", sev: 3, c: ["Cadena o correa de distribución saltada o estirada", "Sensor de cigüeñal o levas", "Tensor de cadena"], cost: [150, 1400] },
  P0087: { d: "Presión del raíl de combustible demasiado baja", sev: 3, c: ["Filtro de combustible obstruido", "Bomba de alta presión", "Sensor de presión del raíl", "Fuga en el circuito"], cost: [60, 1200] },
  P0100: { d: "Caudalímetro (MAF): fallo de circuito", sev: 2, c: ["Caudalímetro sucio o averiado", "Conector oxidado", "Toma de aire suelta"], cost: [40, 250] },
  P0101: { d: "Caudalímetro (MAF): rango o rendimiento", sev: 2, c: ["Caudalímetro sucio", "Filtro de aire muy sucio", "Fuga de vacío tras el caudalímetro"], cost: [15, 250] },
  P0102: { d: "Caudalímetro (MAF): señal baja", sev: 2, c: ["Sensor averiado", "Cable cortado o a masa"], cost: [40, 250] },
  P0106: { d: "Sensor de presión del colector (MAP): rango o rendimiento", sev: 2, c: ["Sensor MAP sucio o averiado", "Manguito de vacío roto"], cost: [40, 200] },
  P0110: { d: "Sensor de temperatura del aire de admisión: circuito", sev: 1, c: ["Sensor IAT averiado", "Conector suelto"], cost: [25, 120] },
  P0115: { d: "Sensor de temperatura del refrigerante: circuito", sev: 2, c: ["Sensor averiado", "Cableado dañado"], cost: [30, 150] },
  P0117: { d: "Sensor de temperatura del refrigerante: señal baja", sev: 2, c: ["Sensor en cortocircuito", "Cable pelado a masa"], cost: [30, 150] },
  P0118: { d: "Sensor de temperatura del refrigerante: señal alta", sev: 2, c: ["Sensor abierto", "Conector desconectado"], cost: [30, 150] },
  P0121: { d: "Sensor de posición del acelerador A: rango o rendimiento", sev: 2, c: ["Cuerpo de mariposa sucio", "Sensor TPS desgastado"], cost: [40, 400] },
  P0128: { d: "Termostato: el refrigerante no alcanza la temperatura de trabajo", sev: 1, c: ["Termostato abierto o atascado", "Sensor de temperatura"], cost: [60, 250] },
  P0130: { d: "Sonda lambda (banco 1, sensor 1): circuito", sev: 2, c: ["Sonda lambda averiada", "Cableado quemado por el escape"], cost: [60, 250] },
  P0133: { d: "Sonda lambda (banco 1, sensor 1): respuesta lenta", sev: 1, c: ["Sonda envejecida", "Fuga en el escape"], cost: [60, 250] },
  P0135: { d: "Calefactor de la sonda lambda (banco 1, sensor 1): circuito", sev: 1, c: ["Resistencia de la sonda rota", "Fusible del calefactor"], cost: [60, 250] },
  P0141: { d: "Calefactor de la sonda lambda (banco 1, sensor 2): circuito", sev: 1, c: ["Sonda posterior averiada", "Fusible"], cost: [60, 220] },
  P0171: { d: "Mezcla demasiado pobre (banco 1)", sev: 2, c: ["Toma de aire / fuga de vacío", "Caudalímetro sucio", "Presión de combustible baja", "Inyectores sucios"], cost: [20, 450] },
  P0172: { d: "Mezcla demasiado rica (banco 1)", sev: 2, c: ["Inyector que gotea", "Regulador de presión", "Caudalímetro con lectura errónea", "Filtro de aire obstruido"], cost: [20, 500] },
  P0174: { d: "Mezcla demasiado pobre (banco 2)", sev: 2, c: ["Fuga de vacío", "Caudalímetro", "Presión de combustible baja"], cost: [20, 450] },
  P0201: { d: "Inyector cilindro 1: circuito", sev: 3, c: ["Inyector averiado", "Cableado del inyector"], cost: [80, 450] },
  P0234: { d: "Sobrepresión del turbo", sev: 3, c: ["Válvula wastegate atascada", "Electroválvula de presión de soplado", "Geometría variable agarrotada"], cost: [80, 1500] },
  P0299: { d: "Presión del turbo insuficiente", sev: 2, c: ["Manguito del intercooler roto", "Geometría variable agarrotada", "Turbo desgastado", "Electroválvula N75"], cost: [40, 1500] },
  P0300: { d: "Fallos de encendido aleatorios / múltiples cilindros", sev: 3, c: ["Bujías gastadas", "Bobinas de encendido", "Fuga de vacío", "Baja compresión"], cost: [60, 800] },
  P0301: { d: "Fallo de encendido detectado en el cilindro 1", sev: 3, c: ["Bujía del cilindro 1", "Bobina del cilindro 1", "Inyector del cilindro 1", "Compresión baja"], cost: [40, 450] },
  P0302: { d: "Fallo de encendido detectado en el cilindro 2", sev: 3, c: ["Bujía del cilindro 2", "Bobina del cilindro 2", "Inyector del cilindro 2"], cost: [40, 450] },
  P0303: { d: "Fallo de encendido detectado en el cilindro 3", sev: 3, c: ["Bujía del cilindro 3", "Bobina del cilindro 3", "Inyector del cilindro 3"], cost: [40, 450] },
  P0304: { d: "Fallo de encendido detectado en el cilindro 4", sev: 3, c: ["Bujía del cilindro 4", "Bobina del cilindro 4", "Inyector del cilindro 4"], cost: [40, 450] },
  P0325: { d: "Sensor de picado 1 (banco 1): circuito", sev: 2, c: ["Sensor de picado", "Cableado", "Par de apriete incorrecto"], cost: [60, 300] },
  P0335: { d: "Sensor de posición del cigüeñal: circuito", sev: 3, c: ["Sensor CKP averiado", "Rueda fónica dañada", "Cableado"], cost: [60, 250] },
  P0340: { d: "Sensor de posición del árbol de levas: circuito", sev: 3, c: ["Sensor CMP averiado", "Cableado", "Distribución desfasada"], cost: [50, 250] },
  P0380: { d: "Bujías de precalentamiento (diésel): circuito", sev: 2, c: ["Calentador fundido", "Relé / centralita de precalentamiento"], cost: [40, 300] },
  P0401: { d: "Recirculación de gases (EGR): caudal insuficiente", sev: 2, c: ["Válvula EGR carbonizada", "Conductos EGR obstruidos", "Electroválvula de vacío"], cost: [80, 600] },
  P0402: { d: "Recirculación de gases (EGR): caudal excesivo", sev: 2, c: ["Válvula EGR abierta / atascada", "Sensor de posición EGR"], cost: [80, 600] },
  P0420: { d: "Eficiencia del catalizador por debajo del umbral (banco 1)", sev: 1, c: ["Catalizador agotado", "Sonda lambda posterior", "Fuga en el escape", "Fallos de encendido previos"], cost: [100, 1400] },
  P0430: { d: "Eficiencia del catalizador por debajo del umbral (banco 2)", sev: 1, c: ["Catalizador agotado", "Sonda lambda posterior"], cost: [100, 1400] },
  P0440: { d: "Sistema de evaporación (EVAP): mal funcionamiento", sev: 1, c: ["Tapón del depósito mal cerrado", "Válvula de purga", "Fuga en el canister"], cost: [0, 300] },
  P0442: { d: "Sistema EVAP: pequeña fuga detectada", sev: 1, c: ["Tapón del depósito", "Manguito agrietado"], cost: [0, 250] },
  P0455: { d: "Sistema EVAP: fuga grande detectada", sev: 1, c: ["Tapón del depósito ausente o suelto", "Manguito desconectado"], cost: [0, 250] },
  P0456: { d: "Sistema EVAP: fuga muy pequeña detectada", sev: 1, c: ["Junta del tapón del depósito", "Válvula de purga"], cost: [0, 200] },
  P0500: { d: "Sensor de velocidad del vehículo: mal funcionamiento", sev: 2, c: ["Sensor de velocidad / ABS", "Cableado"], cost: [40, 220] },
  P0505: { d: "Control del ralentí: mal funcionamiento", sev: 1, c: ["Cuerpo de mariposa sucio", "Válvula de ralentí", "Fuga de vacío"], cost: [20, 300] },
  P0507: { d: "Ralentí más alto de lo esperado", sev: 1, c: ["Toma de aire", "Mariposa sucia"], cost: [20, 300] },
  P0562: { d: "Tensión del sistema baja", sev: 2, c: ["Batería agotada", "Alternador", "Correa auxiliar floja", "Mala masa"], cost: [0, 450] },
  P0563: { d: "Tensión del sistema alta", sev: 2, c: ["Regulador del alternador averiado"], cost: [150, 450] },
  P0600: { d: "Fallo de comunicación serie de la centralita", sev: 3, c: ["Centralita (ECU)", "Cableado de comunicación"], cost: [100, 1200] },
  P0606: { d: "Procesador de la centralita (ECU): fallo interno", sev: 3, c: ["ECU averiada", "Software desactualizado", "Alimentación inestable"], cost: [100, 1500] },
  P0700: { d: "Sistema de control de la transmisión: fallo (ver centralita del cambio)", sev: 2, c: ["Avería registrada en la caja de cambios automática"], cost: [50, 2000] },
  P0715: { d: "Sensor de velocidad de turbina (cambio automático): circuito", sev: 2, c: ["Sensor de entrada", "Cableado"], cost: [80, 400] },
  P0741: { d: "Embrague del convertidor de par: rendimiento o atascado en abierto", sev: 2, c: ["Aceite del cambio degradado", "Electroválvula del convertidor"], cost: [150, 1800] },
  P2002: { d: "Filtro de partículas (DPF): eficiencia por debajo del umbral", sev: 2, c: ["Filtro saturado o dañado", "Sensor de presión diferencial"], cost: [60, 1500] },
  P2015: { d: "Sensor de posición de las trampillas de admisión (banco 1)", sev: 2, c: ["Trampillas del colector de admisión rotas", "Sensor de posición"], cost: [100, 700] },
  P242F: { d: "Filtro de partículas: restricción por acumulación de ceniza", sev: 2, c: ["DPF al final de su vida útil", "Consumo de aceite"], cost: [200, 1500] },
  P2452: { d: "Sensor de presión diferencial del filtro de partículas: circuito", sev: 2, c: ["Sensor de presión diferencial averiado", "Tubos del sensor rotos, obstruidos o invertidos", "Cableado"], cost: [60, 250] },
  P2453: { d: "Sensor de presión diferencial del filtro de partículas: rango o rendimiento", sev: 2, c: ["Tubos del sensor obstruidos u holgados", "Sensor averiado", "Filtro muy saturado"], cost: [40, 250] },
  P2459: { d: "Filtro de partículas: regeneraciones demasiado frecuentes", sev: 2, c: ["Muchos trayectos cortos", "Inyectores con exceso de humo", "EGR sucia", "Sensor de presión diferencial"], cost: [0, 600] },
  P244A: { d: "Filtro de partículas: presión diferencial demasiado baja", sev: 2, c: ["Filtro roto o vaciado", "Tubo del sensor suelto", "Sensor averiado"], cost: [40, 1500] },
  P244B: { d: "Filtro de partículas: presión diferencial demasiado alta", sev: 2, c: ["Filtro saturado de hollín", "Regeneraciones interrumpidas", "Sensor averiado"], cost: [0, 1500] },
  P2463: { d: "Filtro de partículas: acumulación de hollín", sev: 2, c: ["Trayectos cortos sin regenerar", "Sensor de presión diferencial", "EGR"], cost: [60, 1500] },
  U0100: { d: "Pérdida de comunicación con la centralita del motor (ECM/PCM)", sev: 3, c: ["Bus CAN dañado", "Alimentación de la centralita", "Batería baja"], cost: [50, 900] },
  U0101: { d: "Pérdida de comunicación con la centralita del cambio (TCM)", sev: 2, c: ["Bus CAN", "Alimentación de la TCM"], cost: [50, 900] },
  U0121: { d: "Pérdida de comunicación con el módulo ABS", sev: 3, c: ["Módulo ABS", "Fusible", "Bus CAN"], cost: [50, 900] },
  C0035: { d: "Sensor de velocidad de rueda delantera izquierda: circuito", sev: 2, c: ["Sensor ABS", "Anillo magnético sucio o roto"], cost: [40, 200] },
  B0001: { d: "Airbag del conductor, etapa 1: circuito", sev: 3, c: ["Muelle de reloj (clockspring)", "Conector del airbag"], cost: [80, 400] }
};

// Descripción genérica por familia de código cuando no está en la base
window.DTC_FAMILY = function (code) {
  const sys = code[0];
  const sub = code.slice(1, 3);
  if (sys === "P") {
    if (code[1] !== "0" && code[1] !== "2") return "Código específico del fabricante (motor/transmisión)";
    const f = code[2];
    return ({
      "0": "Control de aire/combustible y emisiones auxiliares",
      "1": "Medición de aire y combustible",
      "2": "Medición de aire y combustible (circuito de inyectores)",
      "3": "Sistema de encendido o fallos de encendido",
      "4": "Control auxiliar de emisiones",
      "5": "Velocidad, ralentí y entradas auxiliares",
      "6": "Centralita y salidas auxiliares",
      "7": "Transmisión", "8": "Transmisión", "9": "Transmisión",
      "A": "Propulsión híbrida", "B": "Propulsión híbrida", "C": "Propulsión híbrida"
    })[f] || "Tren motriz";
  }
  if (sys === "C") return "Chasis (frenos, ABS, dirección, suspensión)";
  if (sys === "B") return "Carrocería (airbags, confort, iluminación)";
  if (sys === "U") return "Red de comunicación entre centralitas";
  return "Sistema desconocido";
};

// Fabricantes por WMI (3 primeros caracteres del VIN)
window.WMI = {
  VSS: "SEAT", VF1: "Renault", VF3: "Peugeot", VF7: "Citroën", VR3: "Peugeot", VR7: "Citroën",
  WVW: "Volkswagen", WV1: "Volkswagen Comerciales", WV2: "Volkswagen Comerciales", WAU: "Audi", WBA: "BMW",
  WBS: "BMW M", WDD: "Mercedes-Benz", WDB: "Mercedes-Benz", W0L: "Opel", WF0: "Ford Alemania", TMB: "Škoda",
  ZFA: "Fiat", ZAR: "Alfa Romeo", JTD: "Toyota", JTN: "Toyota", SB1: "Toyota (UK)", VNK: "Toyota (Francia)",
  KMH: "Hyundai", TMA: "Hyundai (Chequia)", KNA: "Kia", U5Y: "Kia (Eslovaquia)", JN1: "Nissan", SJN: "Nissan (UK)",
  VSK: "Nissan (España)", JMZ: "Mazda", JHM: "Honda", SHH: "Honda (UK)", YV1: "Volvo", WP0: "Porsche",
  VF6: "Renault Trucks", UU1: "Dacia", "5YJ": "Tesla", LRW: "Tesla (China)", "1FA": "Ford EE. UU.", WMW: "MINI",
  SAL: "Land Rover", SAJ: "Jaguar", ZHW: "Lamborghini", ZFF: "Ferrari", TSM: "Suzuki (Hungría)", JS2: "Suzuki",
  MAL: "Hyundai (India)", LSJ: "MG (SAIC)", VXK: "Opel/DS (Stellantis)"
};

// Subtipo de fallo (FTB, tercer byte de los códigos UDS) según SAE J2012 / ISO 15031-6
window.FTB = {
  0x00: "", 0x01: "fallo eléctrico general", 0x02: "fallo de señal general", 0x04: "fallo interno del sistema", 0x07: "fallo mecánico",
  0x11: "cortocircuito a masa", 0x12: "cortocircuito a positivo", 0x13: "circuito abierto", 0x14: "cortocircuito a masa o circuito abierto",
  0x15: "cortocircuito a positivo o circuito abierto", 0x16: "tensión por debajo del umbral", 0x17: "tensión por encima del umbral",
  0x1C: "tensión fuera de rango", 0x29: "señal no válida", 0x31: "sin señal", 0x42: "fallo de memoria", 0x44: "fallo de memoria de datos",
  0x45: "fallo de memoria de programa", 0x46: "fallo de memoria de calibración", 0x47: "fallo del vigilante interno (watchdog)",
  0x49: "fallo electrónico interno", 0x51: "sin programar", 0x54: "falta calibración", 0x55: "sin configurar",
  0x62: "señales que no coinciden", 0x64: "señal poco plausible", 0x71: "actuador atascado", 0x72: "actuador atascado abierto",
  0x73: "actuador atascado cerrado", 0x81: "datos recibidos no válidos", 0x82: "contador de mensajes incorrecto",
  0x83: "valor de protección del mensaje incorrecto", 0x87: "mensaje ausente", 0x88: "bus de comunicación desactivado (bus off)",
  0x92: "rendimiento o respuesta incorrectos", 0x94: "funcionamiento inesperado", 0x96: "fallo interno del componente",
  0x98: "temperatura del componente por encima del umbral"
};

// Nombres orientativos de centralitas cuando no dicen el suyo
window.ECU_NAMES = {
  std: { 0x7E0: "Motor", 0x7E1: "Cambio automático", 0x7E2: "Sistema híbrido / batería", 0x7E4: "Batería de alta tensión" },
  // Direcciones habituales en BMW serie F (2009–2018); pueden variar según modelo
  bmw: { 0x01: "Airbag", 0x10: "Pasarela central", 0x12: "Motor", 0x18: "Cambio automático", 0x29: "Frenos ABS / DSC",
    0x30: "Dirección asistida", 0x40: "Acceso y arranque", 0x60: "Cuadro de instrumentos", 0x63: "Multimedia",
    0x72: "Luces y carrocería", 0x78: "Climatización" }
};
