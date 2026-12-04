// Motor OBD2: adaptador ELM327 por Bluetooth LE (Web Bluetooth) + simulador de vehículo
(function () {
  // Servicios BLE más habituales de adaptadores ELM327 (Vgate iCar Pro, Veepeak BLE, OBDLink CX, clones)
  const PROFILES = [
    { svc: 0xfff0, notify: 0xfff1, write: 0xfff2 },
    { svc: 0xffe0, notify: 0xffe1, write: 0xffe1 },
    { svc: "e7810a71-73ae-499d-8c15-faa9aef0c3f2", notify: "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f", write: "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f" },
    { svc: 0x18f0, notify: 0x2af0, write: 0x2af1 }
  ];

  // ---------- Decodificación de PIDs (modo 01) ----------
  const PIDS = {
    "04": { k: "load", n: "Carga del motor", u: "%", f: b => b[0] * 100 / 255 },
    "05": { k: "coolant", n: "Temp. refrigerante", u: "°C", f: b => b[0] - 40 },
    "06": { k: "stft", n: "Corrección corta B1", u: "%", f: b => (b[0] - 128) * 100 / 128 },
    "07": { k: "ltft", n: "Corrección larga B1", u: "%", f: b => (b[0] - 128) * 100 / 128 },
    "0B": { k: "map", n: "Presión colector", u: "kPa", f: b => b[0] },
    "0C": { k: "rpm", n: "Revoluciones", u: "rpm", f: b => (b[0] * 256 + b[1]) / 4 },
    "0D": { k: "speed", n: "Velocidad", u: "km/h", f: b => b[0] },
    "0E": { k: "timing", n: "Avance encendido", u: "°", f: b => b[0] / 2 - 64 },
    "0F": { k: "iat", n: "Temp. aire admisión", u: "°C", f: b => b[0] - 40 },
    "10": { k: "maf", n: "Caudal de aire", u: "g/s", f: b => (b[0] * 256 + b[1]) / 100 },
    "11": { k: "throttle", n: "Acelerador", u: "%", f: b => b[0] * 100 / 255 },
    "1F": { k: "runtime", n: "Tiempo desde arranque", u: "s", f: b => b[0] * 256 + b[1] },
    "21": { k: "distMil", n: "Km con testigo encendido", u: "km", f: b => b[0] * 256 + b[1] },
    "2F": { k: "fuel", n: "Nivel de combustible", u: "%", f: b => b[0] * 100 / 255 },
    "30": { k: "warmups", n: "Calentamientos desde borrado", u: "", f: b => b[0] },
    "31": { k: "distClear", n: "Km desde borrado de códigos", u: "km", f: b => b[0] * 256 + b[1] },
    "33": { k: "baro", n: "Presión atmosférica", u: "kPa", f: b => b[0] },
    "42": { k: "volt", n: "Tensión de la batería", u: "V", f: b => (b[0] * 256 + b[1]) / 1000 },
    "46": { k: "ambient", n: "Temp. ambiente", u: "°C", f: b => b[0] - 40 },
    "5C": { k: "oil", n: "Temp. aceite", u: "°C", f: b => b[0] - 40 },
    // Filtro de partículas (SAE J1979, el byte A indica qué sensores existen)
    "78": { k: "egt", n: "Temp. gases de escape", u: "°C", f: b => b.length >= 3 && (b[0] & 1) ? (b[1] * 256 + b[2]) / 10 - 40 : null },
    "7A": { k: "dpfDp", n: "Presión diferencial DPF", u: "kPa", f: b => { if (b.length < 3 || !(b[0] & 1)) return null; let v = b[1] * 256 + b[2]; if (v > 32767) v -= 65536; return v / 100; } },
    "7C": { k: "dpfT", n: "Temp. entrada DPF", u: "°C", f: b => b.length >= 3 && (b[0] & 1) ? (b[1] * 256 + b[2]) / 10 - 40 : null },
    "A6": { k: "odo", n: "Cuentakilómetros", u: "km", f: b => ((b[0] << 24 >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3]) / 10 }
  };

  const MONITORS = [
    ["misfire", "Fallos de encendido"], ["fuel", "Sistema de combustible"], ["comp", "Componentes"],
    ["cat", "Catalizador"], ["heatcat", "Catalizador calefactado"], ["evap", "Sistema EVAP"],
    ["air2", "Aire secundario"], ["o2", "Sondas lambda"], ["o2h", "Calefactor sondas"], ["egr", "EGR / VVT"]
  ];
  const DIESEL_MONITORS = [
    ["misfire", "Fallos de encendido"], ["fuel", "Sistema de combustible"], ["comp", "Componentes"],
    ["nmhc", "Catalizador NMHC"], ["nox", "NOx / SCR"], ["boost", "Presión de sobrealimentación"],
    ["egs", "Sensor de gases de escape"], ["pm", "Filtro de partículas"], ["egr", "EGR / VVT"]
  ];

  function hexBytes(s) { const out = []; for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.substr(i, 2), 16)); return out; }

  function decodeDtc(b1, b2) {
    const sys = "PCBU"[b1 >> 6];
    return sys + ((b1 >> 4) & 3) + (b1 & 15).toString(16).toUpperCase() + b2.toString(16).toUpperCase().padStart(2, "0");
  }

  // Limpia la respuesta del ELM: quita eco, SEARCHING..., espacios y devuelve líneas útiles
  function cleanLines(raw) {
    return raw.replace(/>/g, "").split(/[\r\n]+/).map(l => l.replace(/\s+/g, "").toUpperCase())
      .filter(l => l && !/^(SEARCHING|BUSINIT|OK|\?|STOPPED)/.test(l) && !l.startsWith("AT"));
  }
  function isError(raw) { return /NODATA|UNABLETOCONNECT|CANERROR|BUSERROR|ERROR|\?/.test(raw.replace(/\s+/g, "").toUpperCase()); }

  function parseMode01(raw, pid) {
    if (isError(raw)) return null;
    for (const l of cleanLines(raw)) {
      const i = l.indexOf("41" + pid);
      if (i >= 0 && i % 2 === 0) return hexBytes(l.slice(i + 4));
    }
    return null;
  }

  // Modo 02 (imagen congelada): respuesta "42 PID TRAMA datos…"
  function parseMode02(raw, pid) {
    if (isError(raw)) return null;
    for (const l of cleanLines(raw)) {
      const i = l.indexOf("42" + pid);
      if (i >= 0 && i % 2 === 0) return hexBytes(l.slice(i + 6));
    }
    return null;
  }

  // isCan: en CAN el primer byte tras 43/47/4A es el número de códigos. Muchos adaptadores
  // muestran además los bytes de relleno de la trama (AA o 55): hay que ignorarlos usando ese número.
  function parseDtcs(raw, mode, isCan) {
    if (isError(raw)) return [];
    const head = { "03": "43", "07": "47", "0A": "4A" }[mode];
    const lines = cleanLines(raw);
    const multi = lines.filter(l => /^[0-9A-F]:/.test(l));
    const segs = multi.length ? [multi.map(l => l.slice(2)).join("")] : lines; // tramas ISO-TP "0:", "1:"…
    const codes = new Set();
    for (const s of segs) {
      let i = -1;
      for (let j = 0; j + 1 < s.length; j += 2) if (s.substr(j, 2) === head) { i = j; break; }
      if (i < 0) continue;
      const b = hexBytes(s.slice(i + 2));
      const can = isCan ?? (b.length % 2 === 1);
      const pairs = can ? b.slice(1, 1 + 2 * b[0]) : b.slice(0, 6);
      for (let k = 0; k + 1 < pairs.length; k += 2) {
        if (pairs[k] === 0 && pairs[k + 1] === 0) continue;
        codes.add(decodeDtc(pairs[k], pairs[k + 1]));
      }
    }
    return [...codes];
  }

  // Tramas CAN con cabecera (ATH1) -> Map(cabecera -> mensaje reensamblado ISO-TP).
  // ext = direccionamiento extendido (BMW): el primer byte de datos es la dirección y se descarta.
  function parseFrames(raw, hdrLen, ext) {
    const out = new Map(), st = new Map();
    for (const l of cleanLines(raw)) {
      if (!/^[0-9A-F]+$/.test(l) || l.length < hdrLen + 4) continue;
      const h = l.slice(0, hdrLen); let b = hexBytes(l.slice(hdrLen));
      if (ext) b = b.slice(1);
      const t = b[0] >> 4;
      if (t === 0) out.set(h, b.slice(1, 1 + (b[0] & 15)));
      else if (t === 1) st.set(h, { len: ((b[0] & 15) << 8) | b[1], d: b.slice(2) });
      else if (t === 2 && st.has(h)) { const x = st.get(h); x.d.push(...b.slice(1)); if (x.d.length >= x.len) { out.set(h, x.d.slice(0, x.len)); st.delete(h); } }
    }
    for (const [h, x] of st) if (!out.has(h)) out.set(h, x.d);
    return out;
  }

  function parseMonitors(bytes) {
    // bytes = A B C D del PID 0101
    if (!bytes || bytes.length < 4) return null;
    const [A, B, C, D] = bytes;
    const mil = !!(A & 0x80), count = A & 0x7f, diesel = !!(B & 0x08);
    const list = [];
    const cont = [["misfire", 0], ["fuel", 1], ["comp", 2]];
    cont.forEach(([k, bit]) => { if (B & (1 << bit)) list.push({ k, ready: !(B & (1 << (bit + 4)))}); });
    const set = diesel ? DIESEL_MONITORS.slice(3) : MONITORS.slice(3, 10);
    const bits = diesel ? [0, 1, 3, 5, 6, 7] : [0, 1, 2, 3, 4, 5, 6, 7];
    const names = diesel ? ["nmhc", "nox", "boost", "egs", "pm", "egr"] : ["cat", "heatcat", "evap", "air2", null, "o2", "o2h", "egr"];
    bits.forEach((bit, idx) => {
      const k = names[diesel ? idx : bit]; if (!k) return;
      if (C & (1 << bit)) list.push({ k, ready: !(D & (1 << bit)) });
    });
    const labels = Object.fromEntries([...MONITORS, ...DIESEL_MONITORS]);
    list.forEach(m => m.n = labels[m.k]);
    return { mil, count, diesel, list };
  }

  // ---------- Transporte BLE real ----------
  class BleElm {
    constructor() { this.buf = ""; this.waiter = null; this.queue = Promise.resolve(); this.dev = null; }
    async connect(onLog) {
      let framed = false; try { framed = window.top !== window.self; } catch (e) { framed = true; }
      if (framed) throw new Error("Esta copia de Motora se está viendo dentro del visor de Claude, que no permite usar Bluetooth. Para conectar el adaptador abre la app desde su propia web en Chrome para Android. Mientras tanto puedes probarlo todo con el modo demo.");
      if (!navigator.bluetooth) throw new Error("Este navegador no admite Bluetooth. Usa Chrome en Android o instala la app como PWA desde Chrome.");
      const dev = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: PROFILES.map(p => p.svc)
      });
      this.dev = dev;
      dev.addEventListener("gattserverdisconnected", () => this.onDisconnect && this.onDisconnect());
      onLog && onLog("Conectando con " + (dev.name || "adaptador") + "…");
      const gatt = await dev.gatt.connect();
      let found = null;
      for (const p of PROFILES) {
        try {
          const svc = await gatt.getPrimaryService(p.svc);
          const n = await svc.getCharacteristic(p.notify);
          const w = await svc.getCharacteristic(p.write);
          found = { n, w }; break;
        } catch (e) { /* probar siguiente perfil */ }
      }
      if (!found) throw new Error("El dispositivo no parece un adaptador OBD2 ELM327 compatible con Bluetooth LE.");
      this.tx = found.w;
      await found.n.startNotifications();
      found.n.addEventListener("characteristicvaluechanged", e => {
        this.buf += new TextDecoder().decode(e.target.value);
        if (this.buf.includes(">") && this.waiter) { const r = this.buf; this.buf = ""; const w = this.waiter; this.waiter = null; w(r); }
      });
      this.name = dev.name || "ELM327";
    }
    send(cmd, timeout = 4000) {
      const run = () => new Promise(resolve => {
        this.buf = "";
        const t = setTimeout(() => { this.waiter = null; resolve("NO DATA"); }, timeout);
        this.waiter = r => { clearTimeout(t); resolve(r); };
        const data = new TextEncoder().encode(cmd + "\r");
        (this.tx.writeValueWithoutResponse ? this.tx.writeValueWithoutResponse(data) : this.tx.writeValue(data)).catch(() => this.tx.writeValue(data));
      });
      const p = this.queue.then(run, run);
      this.queue = p.catch(() => {});
      return p;
    }
    disconnect() { try { this.dev && this.dev.gatt.disconnect(); } catch (e) {} }
  }

  // ---------- Simulador (modo demo) ----------
  class SimElm {
    constructor() {
      this.name = "Simulador · Renault Express 1.5 Blue dCi";
      this.t = 0; this.rpm = 800; this.speed = 0; this.dtcs = ["P2463", "P0299"]; this.pending = ["P0401"]; this.soot = 78; this.dpfT = 180; this.regenMode = false;
      this.hdr = "7DF"; this.h1 = false;
      // Centralitas simuladas (petición -> respuesta), como en una Renault Express
      this.ecus = {
        "7E0": { rx: "7E8", name: "ECM K9K DIESEL", engine: true, dtcs: [] },
        "740": { rx: "760", name: "UCH BCM", dtcs: [[0x91, 0x23, 0x13, 0x09]] },
        "743": { rx: "763", name: "TDB CLUSTER", dtcs: [] },
        "752": { rx: "772", name: "AIRBAG SRS", dtcs: [] },
        "7B0": { rx: "7B8", name: "ABS ESP", dtcs: [[0x50, 0x35, 0x29, 0x08]] }
      };
      this.cleared = false; this.coolant = 38; this.fuel = 62; this.distClear = 18420; this.warm = 255;
      this.timer = setInterval(() => this.step(), 200);
    }
    async connect(onLog) { onLog && onLog("Iniciando simulador…"); await new Promise(r => setTimeout(r, 600)); }
    step() {
      this.t += 0.2;
      const phase = (this.t % 60) / 60; // ciclo de conducción de 60 s
      const targetSpeed = this.regenMode ? 88 + 4 * Math.sin(this.t / 5) : phase < 0.1 ? 0 : phase < 0.45 ? 50 + 40 * Math.sin(phase * 9) : phase < 0.75 ? 112 : phase < 0.9 ? 35 : 0;
      this.speed += (targetSpeed - this.speed) * 0.08;
      const gear = this.speed < 18 ? 1 : this.speed < 35 ? 2 : this.speed < 55 ? 3 : this.speed < 80 ? 4 : this.speed < 100 ? 5 : 6;
      const ratio = [0, 120, 75, 52, 38, 30, 24][gear];
      const target = Math.max(780, this.speed * ratio + (Math.random() * 60));
      this.rpm += (target - this.rpm) * 0.25;
      this.coolant = Math.min(91 + Math.sin(this.t / 7) * 1.5, this.coolant + 0.35);
      this.fuel = Math.max(5, this.fuel - 0.0008 * (this.rpm / 1000));
      this.throttle = Math.max(0, Math.min(100, (targetSpeed - this.speed) * 3 + 12 + (this.speed / 4)));
      // Filtro de partículas: se calienta con carga y revoluciones; por encima de ~550 °C quema hollín
      const hot = this.rpm > 2300 && this.coolant > 70 ? (this.regenMode && this.soot > 5 ? 640 : 420) : 160 + this.rpm / 15;
      this.dpfT += (hot - this.dpfT) * 0.03;
      if (this.dpfT > 550) this.soot = Math.max(3, this.soot - (this.regenMode ? 0.6 : 0.09)); else this.soot = Math.min(100, this.soot + 0.0015);
      if (this.soot < 20) this.dtcs = this.dtcs.filter(c => c !== "P2463");
    }
    async send(cmd) {
      await new Promise(r => setTimeout(r, 25 + Math.random() * 30));
      const c = cmd.toUpperCase().replace(/\s/g, "");
      const h = (n, len = 1) => Math.round(Math.max(0, n)).toString(16).toUpperCase().padStart(len * 2, "0");
      if (c.startsWith("AT")) {
        if (c === "ATH1") this.h1 = true; else if (c === "ATH0") this.h1 = false;
        else if (c === "ATD" || c === "ATZ") { this.h1 = false; this.hdr = "7DF"; }
        else if (c.startsWith("ATSH")) this.hdr = c.slice(4);
      }
      if (c.startsWith("AT")) return c === "ATRV" ? (this.rpm > 900 ? "14.2V" : "12.6V") + "\r>" : c === "ATI" ? "ELM327 v2.2\r>" : c === "ATDPN" ? "A6\r>" : "OK\r>";
      if (this.hdr !== "7DF") return this.module(c);
      const load = Math.min(100, 18 + this.throttle * 0.7);
      const map = {
        "0100": "4100BE3FB813", "0120": "41208003A001", "0140": "414044000011", "0160": "416000000151", "0178": "417801" + h((this.dpfT + 30 + 40) * 10, 2), "017A": "417A01" + h((3 + this.soot * 0.22 + this.rpm / 900) * 100, 2) + "00000000", "017C": "417C01" + h((this.dpfT + 40) * 10, 2) + h((this.dpfT + 20 + 40) * 10, 2), "0180": "418000000001", "01A0": "41A004000000",
        "0104": "4104" + h(load * 2.55), "0105": "4105" + h(this.coolant + 40), "0106": "4106" + h(128 + 9 + Math.random() * 4),
        "0107": "4107" + h(128 + 14), "010B": "410B" + h(35 + this.throttle * 0.6), "010C": "410C" + h(this.rpm * 4, 2),
        "010D": "410D" + h(this.speed), "010E": "410E" + h((12 + this.throttle / 8 + 64) * 2), "010F": "410F" + h(31 + 40),
        "0110": "4110" + h((2 + this.rpm / 1000 * load / 12) * 100, 2), "0111": "4111" + h(this.throttle * 2.55),
        "011F": "411F" + h(this.t, 2), "0121": "4121" + h(this.dtcs.length ? 142 : 0, 2), "012F": "412F" + h(this.fuel * 2.55),
        "0130": "4130" + h(this.warm), "0131": "4131" + h(this.distClear, 2), "0133": "413362",
        "0142": "4142" + h((this.rpm > 900 ? 14.15 : 12.55) * 1000 + Math.random() * 80, 2), "0146": "414627",
        "015C": "415C" + h(Math.max(20, this.coolant - 6) + 40), "01A6": "41A6" + h(1874320, 4),
        "0101": this.cleared ? "4101000FEBEB" : "4101820FEB00"
      };
      if (c === "020200") return (this.dtcs.includes("P2463") ? "4202002463" : "4202000000") + "\r>";
      if (/^02[0-9A-F]{2}00$/.test(c)) { const m = map["01" + c.slice(2, 4)]; return (m ? "42" + c.slice(2, 4) + "00" + m.slice(4) : "NO DATA") + "\r>"; }
      if (c === "03") return this.dtcs.length ? "43" + h(this.dtcs.length) + this.dtcs.map(enc).join("") + "\r>" : "4300\r>";
      if (c === "07") return this.pending.length ? "47" + h(this.pending.length) + this.pending.map(enc).join("") + "\r>" : "4700\r>";
      if (c === "0A") return "4A00\r>";
      if (c === "04") { this.dtcs = []; this.pending = []; this.cleared = true; this.distClear = 0; this.warm = 0; return "44\r>"; }
      if (c === "0902") return "014\r0:490201564631\r1:4B574A303058\r2:5031323334353637\r>";
      return (map[c] || "NO DATA") + "\r>";
      function enc(code) {
        const sys = "PCBU".indexOf(code[0]);
        const b1 = (sys << 6) | (parseInt(code[1], 16) << 4) | parseInt(code[2], 16);
        return b1.toString(16).toUpperCase().padStart(2, "0") + code.slice(3);
      }
    }
    module(c) {
      const e = this.ecus[this.hdr]; if (!e || !this.h1) return "NO DATA\r>";
      const encB = code => [("PCBU".indexOf(code[0]) << 6) | (parseInt(code[1], 16) << 4) | parseInt(code[2], 16), parseInt(code.slice(3), 16)];
      if (e.engine) e.dtcs = [...this.dtcs.map(x => [...encB(x), 0x00, 0x09]), ...this.pending.filter(x => !this.dtcs.includes(x)).map(x => [...encB(x), 0x00, 0x04])];
      let r;
      if (c === "3E00") r = [0x7E, 0x00];
      else if (c === "22F197") r = [0x62, 0xF1, 0x97, ...[...e.name].map(ch => ch.charCodeAt(0))];
      else if (c === "1902FF") r = [0x59, 0x02, 0xFF, ...e.dtcs.flat()];
      else if (c === "14FFFFFF") { r = [0x54]; e.dtcs = []; if (e.engine) { this.dtcs = []; this.pending = []; } }
      else r = [0x7F, parseInt(c.slice(0, 2), 16), 0x11];
      return isoTp(e.rx, r) + "\r>";
    }
    disconnect() { clearInterval(this.timer); }
  }

  // Reproduce una grabación real: responde a cada comando con lo que contestó el coche (en orden, en bucle).
  // La clave incluye la cabecera activa (ATSH) para distinguir las peticiones a cada centralita.
  class ReplayElm {
    constructor(data) {
      this.name = "Grabación" + (data.car ? " · " + data.car : "");
      this.map = new Map(); this.idx = new Map(); this.hdr = "";
      let hdr = "";
      for (const [c0, r] of data.log || []) {
        const c = String(c0).toUpperCase().replace(/\s/g, "");
        if (c.startsWith("ATSH")) hdr = c.slice(4); else if (c === "ATD" || c === "ATZ") hdr = "";
        const k = c.startsWith("AT") ? c : hdr + "|" + c;
        if (!this.map.has(k)) this.map.set(k, []);
        this.map.get(k).push(String(r));
      }
    }
    async connect(onLog) { onLog && onLog("Cargando grabación…"); }
    async send(c0) {
      await new Promise(r => setTimeout(r, 15));
      const c = c0.toUpperCase().replace(/\s/g, "");
      if (c.startsWith("ATSH")) this.hdr = c.slice(4); else if (c === "ATD" || c === "ATZ") this.hdr = "";
      const k = c.startsWith("AT") ? c : this.hdr + "|" + c, arr = this.map.get(k);
      if (!arr) return c.startsWith("AT") ? "OK\r>" : "NO DATA\r>";
      const i = this.idx.get(k) || 0; this.idx.set(k, i + 1);
      return arr[i % arr.length];
    }
    disconnect() {}
  }

  // Formatea una respuesta como tramas CAN con cabecera y relleno AA (como hacen muchos adaptadores)
  function isoTp(rx, d) {
    const hx = a => a.map(x => x.toString(16).toUpperCase().padStart(2, "0")).join("");
    const pad = a => { while (a.length < 8) a.push(0xAA); return a; };
    if (d.length <= 7) return rx + hx(pad([d.length, ...d]));
    const out = [rx + hx([0x10 | (d.length >> 8), d.length & 255, ...d.slice(0, 6)])];
    for (let i = 6, n = 1; i < d.length; i += 7, n++) out.push(rx + hx(pad([0x20 | (n & 15), ...d.slice(i, i + 7)])));
    return out.join("\r");
  }

  // ---------- API de alto nivel ----------
  const OBD = {
    link: null, supported: new Set(), info: {},
    async connect(demo, onLog) {
      this.link = demo === true ? new SimElm() : demo ? new ReplayElm(demo) : new BleElm();
      await this.link.connect(onLog);
      // Grabación: guarda cada comando y la respuesta exacta del adaptador
      const raw = this.link.send.bind(this.link);
      this.link.send = async (c, t) => { const r = await raw(c, t); if (this.rec) this.rec.push([c, r]); return r; };
      const L = this.link;
      onLog && onLog("Inicializando adaptador…");
      await L.send("ATZ", 5000); await L.send("ATE0"); await L.send("ATL0"); await L.send("ATS0"); await L.send("ATH0");
      await L.send("ATAT1"); await L.send("ATSP0");
      onLog && onLog("Buscando protocolo del vehículo…");
      const r = await L.send("0100", 12000);
      if (isError(r) && !demo) throw new Error("El adaptador responde pero el coche no. Pon el contacto (o arranca el motor) y vuelve a intentarlo.");
      // PIDs soportados
      this.supported = new Set();
      for (const base of ["00", "20", "40", "60", "80", "A0"]) {
        const raw = base === "00" ? r : await L.send("01" + base);
        const b = parseMode01(raw, base);
        if (!b) break;
        for (let i = 0; i < 32; i++) if (b[i >> 3] & (0x80 >> (i & 7))) this.supported.add((parseInt(base, 16) + i + 1).toString(16).toUpperCase().padStart(2, "0"));
        if (!(b[3] & 1)) break;
      }
      const proto = await L.send("ATDPN");
      const pn = (cleanLines(proto)[0] || "").replace(/^A/, ""); this.pn = pn;
      this.isCan = /^[0-9A-F]$/.test(pn) ? /^[6-9ABC]$/.test(pn) : undefined;
      this.info = { adapter: L.name, protocol: (this.isCan ? "CAN" : "OBD") + (pn ? " (" + pn + ")" : "") };
      onLog && onLog("Conectado");
      return this.info;
    },
    has(pid) { return this.supported.size === 0 || this.supported.has(pid); },
    async read(pid) {
      if (!this.has(pid)) return null;
      const raw = await this.link.send("01" + pid);
      const b = parseMode01(raw, pid);
      if (!b || !PIDS[pid]) return null;
      try { return PIDS[pid].f(b); } catch (e) { return null; }
    },
    async voltage() {
      const v = await this.read("42");
      if (v != null) return v;
      const raw = await this.link.send("ATRV");
      const m = raw.match(/(\d+\.\d+)/); return m ? parseFloat(m[1]) : null;
    },
    async dtcs() {
      const stored = parseDtcs(await this.link.send("03", 8000), "03", this.isCan);
      const pending = parseDtcs(await this.link.send("07", 8000), "07", this.isCan);
      const permanent = parseDtcs(await this.link.send("0A", 8000), "0A", this.isCan);
      return { stored, pending, permanent };
    },
    // Devuelve { ok, nrc } — nrc es el código de rechazo de la centralita (p. ej. "22" = condiciones no correctas)
    async clear() {
      const raw = await this.link.send("04", 10000);
      // Varias centralitas pueden contestar a la vez. En CAN cada trama empieza por un byte
      // de longitud ("01 44 AA…" = respuesta positiva de 1 byte; el resto es relleno).
      const msgs = cleanLines(raw).map(l => {
        const b = hexBytes(l);
        if (this.isCan && b.length && b[0] > 0 && b[0] < 8) return b.slice(1, 1 + b[0]);
        return b;
      });
      const pos = msgs.some(m => m[0] === 0x44);
      const negs = msgs.filter(m => m[0] === 0x7F && m[1] === 0x04).map(m => (m[2] ?? 0).toString(16).toUpperCase().padStart(2, "0"));
      const txt = raw.replace(/[\r\n>]+/g, " ").trim();
      if (pos) return { ok: true, pending: negs.includes("78") };
      if (negs.length && negs.every(n => n === "78")) {
        // "78" = la centralita aún está trabajando: esperamos y comprobamos si quedan averías
        await new Promise(r => setTimeout(r, 3000));
        const left = parseDtcs(await this.link.send("03", 8000), "03", this.isCan);
        if (!left.length) return { ok: true };
      }
      const nrc = negs.find(n => n !== "78") || negs[0] || null;
      return { ok: false, nrc, raw: txt };
    },
    // Imagen congelada: qué leían los sensores cuando se guardó la avería
    async freezeFrame() {
      const b = parseMode02(await this.link.send("020200"), "02");
      if (!b || b.length < 2 || (b[0] === 0 && b[1] === 0)) return null;
      const vals = [];
      for (const pid of ["0C", "0D", "05", "04", "0B", "0F", "11", "06", "07", "42", "2F"]) {
        if (!this.has(pid)) continue;
        const d = parseMode02(await this.link.send("02" + pid + "00"), pid);
        if (!d) continue;
        try { const v = PIDS[pid].f(d); if (v != null && !isNaN(v)) vals.push({ pid, n: PIDS[pid].n, u: PIDS[pid].u, v }); } catch (e) {}
      }
      return { code: decodeDtc(b[0], b[1]), vals };
    },
    rec: null,
    async monitors() { return parseMonitors(parseMode01(await this.link.send("0101"), "01")); },
    async vin() {
      const raw = await this.link.send("0902", 8000);
      if (isError(raw)) return null;
      let hex = cleanLines(raw).map(l => l.replace(/^[0-9A-F]:/, "")).join("");
      hex = hex.replace(/^0?14/, "").replace(/490201|490202|490203|490204|490205/g, "").replace(/^4902(01)?/, "");
      let s = ""; for (const b of hexBytes(hex)) if (b >= 48 && b <= 90) s += String.fromCharCode(b);
      return s.length >= 17 ? s.slice(-17) : (s || null);
    },
    // ---------- Todas las centralitas (UDS ISO 14229 / KWP2000 sobre CAN) ----------
    // Modos: "11" = CAN 11 bits (la mayoría de marcas), "29" = CAN 29 bits (ISO 15765-4),
    // "bmw" = direccionamiento extendido de BMW por D-CAN (experimental, requiere un ELM327 que admita ATCEA).
    abort: false,
    async at(cmd) { const r = await this.link.send(cmd, 2000); return !/\?/.test(r); },
    async prepScan(mode, slow) {
      const L = this.link;
      if (this.isCan === false) throw new Error("Este coche no usa bus CAN (suele ser anterior a 2008). El escaneo de todas las centralitas solo funciona en coches con CAN.");
      const p = this.pn || "6", is250 = p === "8" || p === "9" || p === "B" || p === "C";
      await L.send(mode === "29" ? (is250 ? "ATSP9" : "ATSP7") : (is250 ? "ATSP8" : "ATSP6"));
      await L.send("ATH1"); await L.send("ATAT0"); await L.send(slow ? "ATST64" : "ATST19");
      if (mode === "29") { this.filterOk = await this.at("ATCF18DAF100") && await this.at("ATCM1FFFFF00"); }
      else if (mode === "bmw") { this.filterOk = await this.at("ATCF600") && await this.at("ATCM700"); }
      else { this.filterOk = await this.at("ATCF700") && await this.at("ATCM700"); }
    },
    // light = solo cambiar la cabecera (para sondear: la respuesta a 3E00 cabe en una trama y no hace falta control de flujo)
    async setTarget(m, light) {
      const L = this.link, hx = (n, l) => n.toString(16).toUpperCase().padStart(l, "0");
      if (light && m.mode === "11") { await L.send("ATSH" + hx(m.tx, 3)); if (!this.filterOk) await L.send("ATCRA" + hx(m.tx + 8, 3)); return; }
      if (light && m.mode === "29") { await L.send("ATSH18DA" + hx(m.addr, 2) + "F1"); return; }
      if (m.mode === "29") { const h = "18DA" + hx(m.addr, 2) + "F1"; await L.send("ATSH" + h); await L.send("ATFCSH" + h); await L.send("ATFCSD300000"); }
      else if (m.mode === "bmw") { await L.send("ATSH6F1"); m.ceaOk = await this.at("ATCEA" + hx(m.addr, 2)); await L.send("ATFCSH6F1"); await L.send("ATFCSD" + hx(m.addr, 2) + "300000"); }
      else { await L.send("ATSH" + hx(m.tx, 3)); await L.send("ATFCSH" + hx(m.tx, 3)); await L.send("ATFCSD300000"); if (!this.filterOk) await L.send("ATCRA" + hx(m.tx + 8, 3)); }
      await L.send("ATFCSM1");
    },
    // Envía una petición a la centralita activa y devuelve la respuesta ya reensamblada (bytes) o null
    async req(m, hex, timeout = 3000) {
      for (let tries = 0; tries < 3; tries++) {
        const raw = await this.link.send(hex, timeout);
        const fr = parseFrames(raw, m.mode === "29" ? 8 : 3, m.mode === "bmw");
        let p = null;
        if (m.rx && fr.has(m.rx)) p = fr.get(m.rx);
        else if (!m.rx && fr.size) { m.rx = fr.keys().next().value; p = fr.get(m.rx); }
        if (p && p[0] === 0x7F && p[2] === 0x78) { await new Promise(r => setTimeout(r, 1200)); continue; } // "respuesta pendiente"
        return p;
      }
      return null;
    },
    async restore() {
      const L = this.link;
      await L.send("ATD"); await L.send("ATE0"); await L.send("ATL0"); await L.send("ATS0"); await L.send("ATH0"); await L.send("ATAT1");
      await L.send("ATSP" + (this.pn || "0"));
      if (!this.pn) await L.send("0100", 12000);
    },
    async readModule(m) {
      // Nombre (UDS 22 F197), si la centralita lo da
      const n = await this.req(m, "22F197");
      if (n && n[0] === 0x62) m.ident = String.fromCharCode(...n.slice(3).filter(b => b >= 32 && b < 127)).trim();
      // Averías: UDS 19 02 FF; si no lo admite, KWP2000 18 02 FF 00
      m.dtcs = []; m.proto = "UDS";
      const r = await this.req(m, "1902FF", 4000);
      if (r && r[0] === 0x59) {
        for (let i = 3; i + 4 <= r.length; i += 4) {
          const [a, b, ftb, st] = r.slice(i, i + 4);
          if (!(st & 0x0D)) continue; // ni activa, ni pendiente, ni confirmada
          m.dtcs.push({ hex: [a, b, ftb].map(x => x.toString(16).toUpperCase().padStart(2, "0")).join(""), code: decodeDtc(a, b), ftb, st });
        }
      } else if (r && r[0] === 0x7F) {
        const k = await this.req(m, "1802FF00", 4000);
        if (k && k[0] === 0x58) {
          m.proto = "KWP2000";
          for (let i = 2; i + 3 <= k.length; i += 3) {
            const [a, b, st] = k.slice(i, i + 3);
            m.dtcs.push({ hex: [a, b].map(x => x.toString(16).toUpperCase().padStart(2, "0")).join(""), code: decodeDtc(a, b), ftb: null, st: st & 0x60 ? 0x09 : 0x04 });
          }
        } else m.noDtc = true;
      } else m.noDtc = true;
    },
    async scanAll(mode, onProgress) {
      this.abort = false;
      const found = [];
      const pass = async md => {
        await this.prepScan(md, false);
        const list = md === "29" ? [...Array(256).keys()].map(a => ({ addr: a }))
          : md === "bmw" ? [...Array(128).keys()].map(a => ({ addr: a }))
          : [...Array(248).keys()].map(i => ({ tx: 0x700 + i }));
        const rxSeen = new Set();
        for (let i = 0; i < list.length && !this.abort; i++) {
          const m = { mode: md, ...list[i] };
          if (m.tx && rxSeen.has(m.tx.toString(16).toUpperCase())) continue; // es la respuesta de otra centralita
          onProgress && onProgress({ phase: "buscar", mode: md, i, n: list.length, found: found.length });
          await this.setTarget(m, md !== "bmw" || i > 0);
          if (md === "bmw" && i === 0 && m.ceaOk === false) throw new Error("Tu adaptador no admite el direccionamiento extendido que usa BMW (comando ATCEA). Hace falta un ELM327 original v1.4b o superior, o un adaptador compatible con BMW.");
          const r = await this.req(m, "3E00", 1500);
          if (r && r.length) { found.push(m); rxSeen.add(m.rx); }
        }
        await this.prepScan(md, true);
        for (let j = 0; j < found.length && !this.abort; j++) {
          const m = found[j]; if (m.mode !== md) continue;
          onProgress && onProgress({ phase: "leer", mode: md, i: j, n: found.length, found: found.length, m });
          await this.setTarget(m); await this.readModule(m);
        }
      };
      try {
        if (mode === "bmw") await pass("bmw");
        else { await pass("11"); if (found.length <= 1 && !this.abort) await pass("29"); }
      } finally { await this.restore(); }
      return found;
    },
    // Borra las averías de una centralita: UDS 14 FFFFFF, o KWP2000 14 FF00
    async clearModule(m) {
      try {
        await this.prepScan(m.mode, true); await this.setTarget(m);
        let r = await this.req(m, "14FFFFFF", 6000);
        if (r && r[0] === 0x7F && (r[2] === 0x11 || r[2] === 0x12 || r[2] === 0x13)) r = await this.req(m, "14FF00", 6000);
        if (r && r[0] === 0x54) return { ok: true };
        return { ok: false, nrc: r && r[0] === 0x7F ? r[2].toString(16).toUpperCase().padStart(2, "0") : null };
      } finally { await this.restore(); }
    },
    disconnect() { this.link && this.link.disconnect(); this.link = null; },
    PIDS, decodeDtc, parseDtcs, parseMode01, parseFrames
  };
  window.OBD = OBD;
})();
