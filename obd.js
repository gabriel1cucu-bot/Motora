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

  function parseDtcs(raw, mode) {
    if (isError(raw)) return [];
    const head = { "03": "43", "07": "47", "0A": "4A" }[mode];
    const codes = new Set();
    for (const l of cleanLines(raw)) {
      let s = l;
      if (/^[0-9A-F]:/.test(s)) s = s.slice(2); // tramas multilínea ISO-TP "0:..."
      const i = s.indexOf(head);
      let data = i >= 0 ? s.slice(i + 2) : s;
      let bytes = hexBytes(data);
      if (bytes.length % 2 === 1) bytes = bytes.slice(1); // CAN: primer byte = número de códigos
      for (let k = 0; k + 1 < bytes.length; k += 2) {
        if (bytes[k] === 0 && bytes[k + 1] === 0) continue;
        codes.add(decodeDtc(bytes[k], bytes[k + 1]));
      }
    }
    return [...codes];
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
      if (c.startsWith("AT")) return c === "ATRV" ? (this.rpm > 900 ? "14.2V" : "12.6V") + "\r>" : c === "ATI" ? "ELM327 v2.2\r>" : c === "ATDPN" ? "A6\r>" : "OK\r>";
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
    disconnect() { clearInterval(this.timer); }
  }

  // ---------- API de alto nivel ----------
  const OBD = {
    link: null, supported: new Set(), info: {},
    async connect(demo, onLog) {
      this.link = demo ? new SimElm() : new BleElm();
      await this.link.connect(onLog);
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
      this.info = { adapter: L.name, protocol: cleanLines(proto)[0] || "Auto" };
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
      const stored = parseDtcs(await this.link.send("03", 8000), "03");
      const pending = parseDtcs(await this.link.send("07", 8000), "07");
      const permanent = parseDtcs(await this.link.send("0A", 8000), "0A");
      return { stored, pending, permanent };
    },
    async clear() { const r = await this.link.send("04", 8000); return /44/.test(r.replace(/\s/g, "")); },
    async monitors() { return parseMonitors(parseMode01(await this.link.send("0101"), "01")); },
    async vin() {
      const raw = await this.link.send("0902", 8000);
      if (isError(raw)) return null;
      let hex = cleanLines(raw).map(l => l.replace(/^[0-9A-F]:/, "")).join("");
      hex = hex.replace(/^0?14/, "").replace(/490201|490202|490203|490204|490205/g, "").replace(/^4902(01)?/, "");
      let s = ""; for (const b of hexBytes(hex)) if (b >= 48 && b <= 90) s += String.fromCharCode(b);
      return s.length >= 17 ? s.slice(-17) : (s || null);
    },
    disconnect() { this.link && this.link.disconnect(); this.link = null; },
    PIDS, decodeDtc, parseDtcs, parseMode01
  };
  window.OBD = OBD;
})();
