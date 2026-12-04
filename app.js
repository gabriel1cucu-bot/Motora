(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const fmt = (n, d = 0) => n == null || isNaN(n) ? "—" : n.toLocaleString("es-ES", { maximumFractionDigits: d, minimumFractionDigits: d });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem("motora." + k)) ?? d; } catch (e) { return d; } },
    set(k, v) { localStorage.setItem("motora." + k, JSON.stringify(v)); }
  };
  const S = { connected: false, demo: false, last: store.get("last", {}), live: {}, hist: {}, polling: false, rec: null, trip: { dist: 0, t: 0, maxRpm: 0, fuelL: 0 } };

  // ---------- UI básica ----------
  function toast(msg, ms = 2600) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms); }
  function sheet(html) { $("#sheetBody").innerHTML = html; $("#sheet").classList.add("open"); $("#sheetBg").classList.add("open"); }
  function closeSheet() { $("#sheet").classList.remove("open"); $("#sheetBg").classList.remove("open"); }
  $("#sheetBg").onclick = closeSheet;
  function confirmSheet(title, text, okLabel, danger) {
    return new Promise(res => {
      sheet(`<h3>${title}</h3><p style="color:var(--mut);line-height:1.5">${text}</p><div class="row gap" style="margin-top:16px"><button class="btn ghost" id="cNo" style="flex:1">Cancelar</button><button class="btn ${danger ? "danger" : "primary"}" id="cYes" style="flex:1">${okLabel}</button></div>`);
      $("#cNo").onclick = () => { closeSheet(); res(false); };
      $("#cYes").onclick = () => { closeSheet(); res(true); };
    });
  }

  function go(view, sub) {
    $$(".view").forEach(v => v.classList.toggle("active", v.dataset.view === view));
    $$(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.go === view));
    if (sub) setSub(sub);
    window.scrollTo({ top: 0 });
    if (view === "live") startLive(); else stopLive();
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-go]"); if (!b) return;
    go(b.dataset.go, b.dataset.sub);
    if (b.dataset.run === "scan") scan();
  });
  function setSub(sub) {
    $$("#carSeg button").forEach(b => b.classList.toggle("on", b.dataset.sub === sub));
    $$(".sub").forEach(s => s.classList.toggle("on", s.dataset.sub === sub));
  }
  $$("#carSeg button").forEach(b => b.onclick = () => setSub(b.dataset.sub));

  // ---------- Conexión ----------
  function setChip(state, text) { const c = $("#connChip"); c.className = "chip " + state; c.querySelector("span").textContent = text; }
  async function connect(demo) {
    if (S.connected) return true;
    setChip("busy", "Conectando…");
    try {
      const info = await OBD.connect(demo, m => setChip("busy", m));
      S.connected = true; S.demo = demo; S.info = info;
      setChip("on", demo ? "Demo" : "Conectado");
      OBD.link.onDisconnect = () => { S.connected = false; setChip("off", "Desconectado"); toast("Se ha perdido la conexión con el adaptador"); renderHome(); };
      toast(demo ? "Modo demo: coche simulado con averías de ejemplo" : "Conectado a " + info.adapter);
      renderHome();
      quickCheck();
      return true;
    } catch (e) {
      setChip("off", "Sin conectar");
      if (e && e.name !== "NotFoundError") sheet(`<h3>No se pudo conectar</h3><p style="color:var(--mut);line-height:1.5">${esc(e.message || e)}</p><h4>Comprueba</h4><ul><li>El adaptador está bien enchufado y con la luz encendida.</li><li>El contacto está puesto (posición II) o el motor arrancado.</li><li>El Bluetooth y la ubicación del móvil están activados.</li><li>El adaptador es Bluetooth LE (los antiguos “Bluetooth clásico” no funcionan desde el navegador).</li></ul><button class="btn primary full" id="tryDemo" style="margin-top:16px">Probar el modo demo</button>`);
      const td = $("#tryDemo"); if (td) td.onclick = () => { closeSheet(); connect(true); };
      return false;
    }
  }
  async function ensure() { return S.connected || await connectFlow(); }
  async function connectFlow() {
    return new Promise(res => {
      sheet(`<h3>Conectar con el coche</h3><p style="color:var(--mut);line-height:1.5">1. Enchufa el adaptador OBD2 en la toma bajo el volante.<br>2. Pon el contacto o arranca el motor.<br>3. Pulsa conectar y elige tu adaptador de la lista.</p><button class="btn primary full" id="cBle">Buscar adaptador Bluetooth</button><button class="btn ghost full" id="cDemo">Usar coche de demostración</button>`);
      $("#cBle").onclick = async () => { closeSheet(); res(await connect(false)); };
      $("#cDemo").onclick = async () => { closeSheet(); res(await connect(true)); };
    });
  }
  $("#connChip").onclick = async () => {
    if (S.connected) { if (await confirmSheet("Desconectar", "¿Quieres desconectar el adaptador?", "Desconectar")) { stopLive(); OBD.disconnect(); S.connected = false; setChip("off", "Sin conectar"); renderHome(); } }
    else connectFlow();
  };
  $("#heroAction").onclick = () => S.connected ? (go("diag"), scan()) : connectFlow();
  $("#demoBtn").onclick = () => connect(true);

  // ---------- Inicio / salud ----------
  function healthScore(l) {
    if (!l.scanned) return null;
    let s = 100;
    (l.codes || []).forEach(c => s -= ({ 1: 6, 2: 14, 3: 26 })[info(c.code).sev] * (c.type === "pending" ? 0.5 : 1));
    if (l.volt != null && l.volt < 12.2) s -= 10;
    if (l.ready && l.ready.notReady > 0) s -= 4 * l.ready.notReady;
    if (l.mil) s -= 5;
    return Math.max(0, Math.round(s));
  }
  function renderHome() {
    const l = S.last, sc = healthScore(l);
    $("#carLabel").textContent = l.vinMake ? l.vinMake + (l.vinYear ? " · " + l.vinYear : "") : (S.connected ? S.info.adapter : "Tu coche");
    const ring = $("#ringFg");
    ring.style.strokeDashoffset = 314 - 314 * (sc ?? 0) / 100;
    ring.style.stroke = sc == null ? "var(--line)" : sc >= 80 ? "var(--ok)" : sc >= 55 ? "var(--warn)" : "var(--bad)";
    $("#scoreNum").textContent = sc ?? "—";
    const n = (l.codes || []).length;
    if (!S.connected && sc == null) { $("#homeTitle").textContent = "Conecta tu adaptador para empezar"; $("#scoreMsg").textContent = "Haz un escaneo para calcular el estado de salud del coche."; }
    else if (sc == null) { $("#homeTitle").textContent = "Listo para diagnosticar"; $("#scoreMsg").textContent = "Haz un escaneo completo para conocer el estado del coche."; }
    else { $("#homeTitle").textContent = sc >= 80 ? "Tu coche está en buena forma" : sc >= 55 ? "Hay cosas que revisar" : "Tu coche necesita atención";
      $("#scoreMsg").textContent = n ? `${n} avería${n > 1 ? "s" : ""} detectada${n > 1 ? "s" : ""}. Último escaneo: ${new Date(l.when).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}.` : "Sin averías en el último escaneo."; }
    $("#heroAction").textContent = S.connected ? "Escanear ahora" : "Conectar";
    $("#demoBtn").classList.toggle("hidden", S.connected);
    const st = (id, val, cls) => { const e = $(id); e.textContent = val; e.parentElement.className = "stat " + (cls || ""); };
    st("#stCodes", l.scanned ? n : "—", !l.scanned ? "" : n ? (l.codes.some(c => info(c.code).sev === 3) ? "bad" : "warn") : "ok");
    st("#stVolt", l.volt != null ? fmt(l.volt, 1) + "V" : "—", l.volt == null ? "" : l.volt < 12.2 ? "bad" : l.volt < 12.4 ? "warn" : "ok");
    st("#stTemp", l.coolant != null ? fmt(l.coolant) + "°" : "—", l.coolant == null ? "" : l.coolant > 105 ? "bad" : "ok");
    st("#stReady", l.ready ? (l.ready.notReady ? l.ready.notReady + " ✗" : "OK") : "—", !l.ready ? "" : l.ready.notReady ? "warn" : "ok");
    renderMaintHint();
  }
  async function quickCheck() {
    const v = await OBD.voltage(), c = await OBD.read("05");
    S.last.volt = v; S.last.coolant = c; store.set("last", S.last); renderHome();
  }

  // ---------- Averías ----------
  function info(code) {
    const e = DTC_DB[code];
    if (e) return { ...e, known: true };
    const manuf = code[0] === "P" ? (code[1] === "1" || code[1] === "3") : code[1] !== "0";
    return { d: DTC_FAMILY(code), sev: code[0] === "U" || code[0] === "B" ? 2 : 2, c: manuf ? ["Código propio del fabricante: consulta su documentación técnica"] : ["Consulta el diagnóstico guiado del sistema afectado"], cost: null, known: false };
  }
  const SEV = { 1: ["Leve", "Puedes seguir circulando. Revísalo en tu próximo mantenimiento."], 2: ["Revisar pronto", "Puedes circular con precaución, pero llévalo al taller en los próximos días para evitar daños mayores."], 3: ["Grave", "Evita circular. Puede dañar el motor, el catalizador o afectar a tu seguridad."] };
  const TYPE = { stored: "Confirmadas", pending: "Pendientes (aún no encienden el testigo)", permanent: "Permanentes (solo se borran al reparar)" };

  async function scan() {
    if (!await ensure()) return;
    const radar = $("#radar"); radar.classList.add("on"); $("#scanBtn").disabled = true;
    const steps = ["Leyendo motor…", "Pendientes…", "Monitores…", "Analizando…"];
    let i = 0; $("#radarTxt").textContent = steps[0];
    const tick = setInterval(() => $("#radarTxt").textContent = steps[Math.min(++i, 3)], 900);
    try {
      const d = await OBD.dtcs();
      const mon = await OBD.monitors();
      const volt = await OBD.voltage();
      const codes = [...d.stored.map(c => ({ code: c, type: "stored" })), ...d.pending.filter(c => !d.stored.includes(c)).map(c => ({ code: c, type: "pending" })), ...d.permanent.filter(c => !d.stored.includes(c)).map(c => ({ code: c, type: "permanent" }))];
      S.last = { ...S.last, scanned: true, when: Date.now(), codes, volt, mil: mon ? mon.mil : null, ready: mon ? { notReady: mon.list.filter(m => !m.ready).length, list: mon.list, diesel: mon.diesel } : S.last.ready };
      store.set("last", S.last);
      const h = store.get("history", []); h.unshift({ when: S.last.when, codes: codes.map(c => c.code), score: healthScore(S.last), demo: S.demo }); store.set("history", h.slice(0, 50));
      renderDtcs(); renderHistory(); renderHome();
      if ("vibrate" in navigator) navigator.vibrate(codes.length ? [60, 60, 60] : 40);
    } catch (e) { toast("Error durante el escaneo: " + (e.message || e)); }
    clearInterval(tick); radar.classList.remove("on"); $("#radarTxt").textContent = "Listo"; $("#scanBtn").disabled = false;
  }
  $("#scanBtn").onclick = scan;

  function renderDtcs() {
    const l = S.last, box = $("#dtcList");
    if (!l.scanned) { box.innerHTML = ""; $("#clearBtn").classList.add("hidden"); return; }
    $("#scanMsg").textContent = `Último escaneo: ${new Date(l.when).toLocaleString("es-ES")}${l.mil ? " · Testigo de motor ENCENDIDO" : ""}.`;
    if (!l.codes.length) { box.innerHTML = `<div class="card allgood"><b>✓</b><h3 style="margin:6px 0">Sin averías</h3><p>La centralita del motor no tiene códigos guardados ni pendientes.</p></div>`; $("#clearBtn").classList.add("hidden"); return; }
    let html = "";
    for (const t of ["stored", "pending", "permanent"]) {
      const g = l.codes.filter(c => c.type === t); if (!g.length) continue;
      html += `<div class="grp">${TYPE[t]} · ${g.length}</div>`;
      g.sort((a, b) => info(b.code).sev - info(a.code).sev).forEach(c => {
        const x = info(c.code);
        html += `<button class="dtc s${x.sev}" data-code="${c.code}" data-type="${t}"><span class="code">${c.code}</span><span class="d">${esc(x.d)}</span><span class="tag">${SEV[x.sev][0]}</span></button>`;
      });
    }
    box.innerHTML = html;
    $("#clearBtn").classList.remove("hidden");
    $$(".dtc").forEach(b => b.onclick = () => dtcDetail(b.dataset.code, b.dataset.type));
  }
  function dtcDetail(code, type) {
    const x = info(code);
    const cost = x.cost ? `${fmt(x.cost[0])} – ${fmt(x.cost[1])} €` : "Depende del diagnóstico";
    const sys = { P: "Motor y transmisión", C: "Chasis", B: "Carrocería", U: "Comunicación" }[code[0]];
    sheet(`<span class="pill p${x.sev}">${SEV[x.sev][0]}</span>
      <h3 style="margin-top:10px">${code}</h3><p style="margin:0 0 4px;font-size:16px;line-height:1.4">${esc(x.d)}</p>
      <small style="color:var(--mut)">${sys} · ${TYPE[type]}${x.known ? "" : " · descripción genérica"}</small>
      <h4>¿Puedo seguir conduciendo?</h4><p style="margin:0;line-height:1.5">${SEV[x.sev][1]}</p>
      <h4>Causas más probables (de más a menos frecuente)</h4><ul>${x.c.map(c => `<li>${esc(c)}</li>`).join("")}</ul>
      <h4>Coste orientativo en taller</h4><p style="margin:0;font-size:18px;font-weight:800">${cost}</p>
      <small style="color:var(--mut)">Rango típico en talleres independientes en España. Pide siempre presupuesto.</small>
      <div class="row gap" style="margin-top:18px"><a class="btn" style="flex:1;text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(code + " " + (S.last.vinMake || "") + " avería solución")}">Buscar soluciones</a><button class="btn primary" style="flex:1" id="shareDtc">Compartir con el taller</button></div>`);
    $("#shareDtc").onclick = () => shareText(`${code}: ${x.d}\nGravedad: ${SEV[x.sev][0]}\nCausas probables: ${x.c.join("; ")}\nVIN: ${S.last.vin || "—"}`);
  }
  async function shareText(t) {
    if (navigator.share) { try { await navigator.share({ title: "Diagnóstico Motora", text: t }); } catch (e) {} }
    else { try { await navigator.clipboard.writeText(t); toast("Copiado al portapapeles"); } catch (e) { toast("No se pudo copiar"); } }
  }
  $("#clearBtn").onclick = async () => {
    const sev3 = S.last.codes.some(c => info(c.code).sev === 3);
    const ok = await confirmSheet("¿Borrar los códigos?", `Se apagará el testigo del motor y se reiniciarán los monitores de emisiones (el coche no pasará la prueba de emisiones de la ITV hasta que conduzcas unos días).${sev3 ? "<br><br><b style='color:var(--bad)'>Hay averías graves: borrarlas no las repara y volverán a aparecer.</b>" : ""}<br><br>Hazlo con el motor parado y el contacto puesto.`, "Borrar códigos", true);
    if (!ok || !await ensure()) return;
    const done = await OBD.clear();
    toast(done ? "Códigos borrados" : "La centralita no ha confirmado el borrado");
    if (done) scan();
  };
  function renderHistory() {
    const h = store.get("history", []);
    $("#history").innerHTML = h.length ? h.slice(0, 15).map(x => `<div class="item"><div class="k">${new Date(x.when).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" })}${x.demo ? " · demo" : ""}<small>${x.codes.length ? x.codes.join(", ") : "Sin averías"}</small></div><span class="v" style="color:${x.score >= 80 ? "var(--ok)" : x.score >= 55 ? "var(--warn)" : "var(--bad)"}">${x.score ?? "—"}</span></div>`).join("") : `<p style="color:var(--mut);font-size:14px;margin:0 2px">Aún no hay escaneos.</p>`;
  }

  // ---------- En vivo ----------
  const FAST = ["0C", "0D"], SLOW = ["05", "04", "11", "10", "0B", "0F", "06", "07", "0E", "2F", "5C", "46", "33", "7C", "7A", "78"];
  let liveToken = 0;
  async function startLive() {
    if (S.polling) return;
    if (!S.connected) { $("#sensorList").innerHTML = `<div class="card"><p>Conecta el adaptador para ver los sensores en tiempo real.</p><button class="btn primary full" id="liveConn">Conectar</button></div>`; $("#liveConn").onclick = async () => { if (await ensure()) startLive(); }; return; }
    S.polling = true; const my = ++liveToken;
    const pids = [...FAST, ...SLOW].filter(p => OBD.has(p));
    buildSensorList(pids);
    let n = 0, cnt = 0, t0 = performance.now(), lastT = performance.now();
    while (S.polling && my === liveToken && S.connected) {
      const batch = [...FAST, SLOW[n % SLOW.length]].filter(p => OBD.has(p)); n++;
      for (const p of batch) { const v = await OBD.read(p); if (v != null) setLive(OBD.PIDS[p].k, v); cnt++; }
      if (n % 6 === 0) { const v = await OBD.voltage(); if (v != null) setLive("volt", v); }
      const now = performance.now(), dt = (now - lastT) / 1000; lastT = now;
      tripStep(dt);
      if (now - t0 > 2000) { $("#hz").textContent = fmt(cnt / ((now - t0) / 1000), 1) + " lecturas/s"; cnt = 0; t0 = now; }
      if (S.demo) await new Promise(r => setTimeout(r, 60));
    }
  }
  function stopLive() { S.polling = false; liveToken++; }
  function buildSensorList(pids) {
    const all = pids.filter(p => !["0C", "0D", "05"].includes(p));
    $("#sensorList").innerHTML = all.map(p => { const d = OBD.PIDS[p]; return `<div class="item" id="s-${d.k}"><div class="k">${d.n}<small>PID 01 ${p}</small></div><canvas width="140" height="52"></canvas><span class="v">—</span></div>`; }).join("");
  }
  function setLive(k, v) {
    S.live[k] = v;
    const h = S.hist[k] || (S.hist[k] = []); h.push(v); if (h.length > 60) h.shift();
    const g = document.querySelector(`.gauge[data-k="${k}"]`);
    if (g) { const max = +g.dataset.max; g.querySelector("b").textContent = fmt(v, k === "volt" ? 1 : 0); const f = g.querySelector(".g-fg"); f.style.strokeDashoffset = 200 - 200 * Math.min(1, Math.max(0, v / max)) * 0.94;
      f.style.stroke = (k === "coolant" && v > 105) || (k === "volt" && (v < 11.8 || v > 15)) || (k === "rpm" && v > 5500) ? "var(--bad)" : "var(--accent)"; }
    const row = document.getElementById("s-" + k);
    if (row) { const pid = Object.entries(OBD.PIDS).find(([, d]) => d.k === k)[1]; row.querySelector(".v").textContent = fmt(v, Math.abs(v) < 20 && pid.u !== "°C" ? 1 : 0) + " " + pid.u; spark(row.querySelector("canvas"), h); }
    if (k === "coolant") S.last.coolant = v;
    if (S.rec) S.rec.rows.push([Date.now(), k, v]);
  }
  function spark(c, h) {
    const x = c.getContext("2d"), w = c.width, hh = c.height; x.clearRect(0, 0, w, hh);
    if (h.length < 2) return; const mn = Math.min(...h), mx = Math.max(...h), r = mx - mn || 1;
    x.beginPath(); h.forEach((v, i) => { const px = i / (h.length - 1) * w, py = hh - 4 - (v - mn) / r * (hh - 8); i ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.strokeStyle = "#c6f432"; x.lineWidth = 3; x.lineJoin = "round"; x.stroke();
  }
  function tripStep(dt) {
    const T = S.trip, sp = S.live.speed || 0, maf = S.live.maf;
    T.dist += sp * dt / 3600; T.t += dt; T.maxRpm = Math.max(T.maxRpm, S.live.rpm || 0);
    let lh = null; if (maf != null) { lh = maf * 3600 / 14.7 / 745; T.fuelL += lh * dt / 3600; }
    $("#tDist").textContent = fmt(T.dist, 1) + " km";
    $("#tAvg").textContent = T.t > 5 ? fmt(T.dist / (T.t / 3600)) + " km/h" : "—";
    $("#tMax").textContent = fmt(T.maxRpm);
    $("#tFuel").textContent = lh == null ? "—" : sp > 5 ? fmt(lh / sp * 100, 1) + " L/100" : fmt(lh, 1) + " L/h";
  }
  $("#recBtn").onclick = () => {
    if (S.rec) { $("#recBtn").classList.remove("rec"); $("#recBtn").textContent = "● Grabar"; $("#csvBtn").disabled = !S.rec.rows.length; S.lastRec = S.rec; S.rec = null; toast(`Grabación guardada (${S.lastRec.rows.length} lecturas)`); }
    else { S.rec = { start: Date.now(), rows: [] }; $("#recBtn").classList.add("rec"); $("#recBtn").textContent = "■ Parar"; toast("Grabando datos del trayecto"); }
  };
  $("#csvBtn").onclick = () => { if (!S.lastRec) return; download("motora-trayecto-" + new Date(S.lastRec.start).toISOString().slice(0, 16).replace(":", "") + ".csv", "tiempo_iso;sensor;valor\n" + S.lastRec.rows.map(r => `${new Date(r[0]).toISOString()};${r[1]};${String(r[2]).replace(".", ",")}`).join("\n"), "text/csv"); };
  function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

  // ---------- Mantenimiento ----------
  const DEFAULT_MAINT = [
    { id: 1, n: "Aceite y filtro de aceite", km: 15000, mo: 12 }, { id: 2, n: "Filtro de aire", km: 30000, mo: 24 },
    { id: 3, n: "Filtro de habitáculo (polen)", km: 15000, mo: 12 }, { id: 4, n: "Bujías / calentadores", km: 60000, mo: 48 },
    { id: 5, n: "Líquido de frenos", km: 0, mo: 24 }, { id: 6, n: "Pastillas de freno (revisión)", km: 30000, mo: 0 },
    { id: 7, n: "Correa de distribución", km: 120000, mo: 96 }, { id: 8, n: "ITV", km: 0, mo: 12 }, { id: 9, n: "Neumáticos (revisión)", km: 10000, mo: 6 }
  ];
  function maint() { return store.get("maint", DEFAULT_MAINT.map(m => ({ ...m, lastKm: null, lastDate: null }))); }
  function maintStatus(m, odo) {
    let p = 0, parts = [];
    if (m.km && m.lastKm != null && odo) { const left = m.lastKm + m.km - odo; p = Math.max(p, (odo - m.lastKm) / m.km); parts.push(left >= 0 ? `en ${fmt(left)} km` : `pasado ${fmt(-left)} km`); }
    if (m.mo && m.lastDate) { const due = new Date(m.lastDate); due.setMonth(due.getMonth() + m.mo); const days = Math.round((due - Date.now()) / 864e5); p = Math.max(p, 1 - days / (m.mo * 30.4)); parts.push(days >= 0 ? `en ${days} días` : `vencido hace ${-days} días`); }
    if (m.lastKm == null && !m.lastDate) return { p: null, txt: "Sin registrar · toca para indicar la última vez" };
    return { p, txt: parts.join(" · ") || "Indica los km actuales" };
  }
  function renderMaint() {
    const odo = store.get("odo", null); $("#odoIn").value = odo ?? "";
    $("#maintList").innerHTML = maint().map(m => { const s = maintStatus(m, odo); const cls = s.p == null ? "" : s.p >= 1 ? "bad" : s.p >= .85 ? "warn" : "";
      return `<button class="item mt ${cls}" data-id="${m.id}"><div class="top2"><b>${esc(m.n)}</b><small>${[m.km ? fmt(m.km) + " km" : "", m.mo ? m.mo + " meses" : ""].filter(Boolean).join(" / ")}</small></div><small class="due">${s.txt}</small>${s.p != null ? `<div class="bar"><i style="width:${Math.min(100, Math.max(3, s.p * 100))}%"></i></div>` : ""}</button>`; }).join("");
    $$(".mt").forEach(b => b.onclick = () => editMaint(+b.dataset.id));
    renderMaintHint();
  }
  function renderMaintHint() {
    const odo = store.get("odo", null), due = maint().filter(m => { const s = maintStatus(m, odo); return s.p != null && s.p >= .85; });
    $("#maintHint").textContent = due.length ? `${due.length} tarea${due.length > 1 ? "s" : ""} próxima${due.length > 1 ? "s" : ""} o vencida${due.length > 1 ? "s" : ""}` : "Aceite, filtros, frenos e ITV";
  }
  function editMaint(id) {
    const list = maint(); const m = list.find(x => x.id === id) || { id: Date.now(), n: "", km: 10000, mo: 12, lastKm: null, lastDate: null, isNew: true };
    sheet(`<h3>${m.isNew ? "Nueva tarea" : esc(m.n)}</h3>
      <div class="field"><label>Nombre</label><input type="text" id="mN" value="${esc(m.n)}"></div>
      <div class="row gap"><div class="field" style="flex:1"><label>Cada (km, 0 = no)</label><input type="number" id="mKm" value="${m.km}"></div><div class="field" style="flex:1"><label>Cada (meses, 0 = no)</label><input type="number" id="mMo" value="${m.mo}"></div></div>
      <div class="row gap"><div class="field" style="flex:1"><label>Última vez (km)</label><input type="number" id="mLk" value="${m.lastKm ?? ""}"></div><div class="field" style="flex:1"><label>Última vez (fecha)</label><input type="date" id="mLd" value="${m.lastDate ?? ""}"></div></div>
      <button class="btn primary full" id="mDone">Hecho hoy</button><button class="btn full" id="mSave">Guardar</button>${m.isNew ? "" : `<button class="btn ghost full" id="mDel" style="color:var(--bad)">Eliminar tarea</button>`}`);
    const save = () => { m.n = $("#mN").value.trim() || "Tarea"; m.km = +$("#mKm").value || 0; m.mo = +$("#mMo").value || 0; m.lastKm = $("#mLk").value === "" ? null : +$("#mLk").value; m.lastDate = $("#mLd").value || null;
      delete m.isNew; const i = list.findIndex(x => x.id === m.id); i >= 0 ? list[i] = m : list.push(m); store.set("maint", list); closeSheet(); renderMaint(); };
    $("#mSave").onclick = save;
    $("#mDone").onclick = () => { $("#mLd").value = new Date().toISOString().slice(0, 10); const o = store.get("odo", null); if (o) $("#mLk").value = o; save(); toast("Registrado"); };
    const del = $("#mDel"); if (del) del.onclick = () => { store.set("maint", list.filter(x => x.id !== m.id)); closeSheet(); renderMaint(); };
  }
  $("#addMaint").onclick = () => editMaint(-1);
  $("#odoIn").onchange = e => { store.set("odo", e.target.value ? +e.target.value : null); renderMaint(); };
  $("#odoRead").onclick = async () => {
    if (!await ensure()) return;
    const v = await OBD.read("A6");
    if (v) { store.set("odo", Math.round(v)); renderMaint(); toast("Kilometraje leído del coche"); } else toast("Tu coche no envía el kilometraje por OBD. Escríbelo a mano.");
  };

  // ---------- Coche: informe de usado ----------
  function decodeVin(v) {
    if (!v || v.length !== 17) return {};
    const make = WMI[v.slice(0, 3)] || WMI[v.slice(0, 2) + "1"] || null;
    const yc = "ABCDEFGHJKLMNPRSTVWXY123456789", c = v[9], i = yc.indexOf(c);
    let year = null; if (i >= 0) { year = 2010 + i; if (year > new Date().getFullYear() + 1) year -= 30; }
    return { make, year: v.slice(3, 6) === "ZZZ" && i < 0 ? null : year };
  }
  $("#usedBtn").onclick = async () => {
    if (!await ensure()) return;
    const out = $("#usedOut"); out.innerHTML = `<div class="card"><p>Analizando el coche…</p></div>`;
    const vin = await OBD.vin(), vd = decodeVin(vin);
    const distClear = await OBD.read("31"), warm = await OBD.read("30"), distMil = await OBD.read("21");
    const mon = await OBD.monitors(), d = await OBD.dtcs(), volt = await OBD.voltage();
    Object.assign(S.last, { vin, vinMake: vd.make, vinYear: vd.year }); store.set("last", S.last); renderHome();
    const nr = mon ? mon.list.filter(m => !m.ready).length : null;
    const V = [];
    const add = (lvl, t, p) => V.push({ lvl, t, p });
    if (distClear != null && distClear < 200 || warm != null && warm < 10) add("bad", "Averías borradas recientemente", `Hace solo ${distClear != null ? fmt(distClear) + " km" : ""}${warm != null ? ` y ${warm} arranques en frío` : ""} que se borró la memoria de averías. Es una práctica habitual para ocultar problemas antes de una venta: pide explicaciones o vuelve a revisar tras unos días.`);
    else if (distClear != null) add("ok", "Sin borrados recientes", `La memoria de averías no se ha borrado en los últimos ${fmt(distClear)} km.`);
    if (nr) add("warn", `${nr} monitor${nr > 1 ? "es" : ""} de emisiones incompleto${nr > 1 ? "s" : ""}`, "Otro indicio de borrado reciente o de desconexión de batería. También puede impedir pasar la ITV.");
    else if (mon) add("ok", "Monitores de emisiones completos", "Los autodiagnósticos de emisiones han terminado correctamente.");
    if (distMil) add("bad", "El testigo de motor ha estado encendido", `Se han recorrido ${fmt(distMil)} km con el testigo de avería encendido.`);
    const all = [...new Set([...d.stored, ...d.pending, ...d.permanent])];
    if (all.length) add(all.some(c => info(c).sev === 3) ? "bad" : "warn", `${all.length} avería${all.length > 1 ? "s" : ""} presente${all.length > 1 ? "s" : ""}`, all.map(c => `${c} – ${info(c).d}`).join("<br>"));
    else add("ok", "Sin averías en el motor", "No hay códigos guardados, pendientes ni permanentes.");
    if (d.permanent.length) add("bad", "Averías permanentes", "Hay códigos que la centralita no deja borrar hasta comprobar que se han reparado.");
    if (volt != null) add(volt < 12.2 ? "warn" : "ok", "Batería " + fmt(volt, 2) + " V", volt < 12.2 ? "Tensión baja: la batería podría estar al final de su vida útil." : "Tensión correcta.");
    const score = V.reduce((s, v) => s - (v.lvl === "bad" ? 30 : v.lvl === "warn" ? 12 : 0), 100);
    const verdict = score >= 85 ? ["ok", "Sin señales de alerta"] : score >= 55 ? ["warn", "Revisar antes de comprar"] : ["bad", "Señales de alerta importantes"];
    const ico = { ok: "✓", warn: "!", bad: "✕" };
    S.usedReport = `Informe Motora – ${new Date().toLocaleString("es-ES")}\nVIN: ${vin || "no disponible"}${vd.make ? " (" + vd.make + (vd.year ? ", " + vd.year : "") + ")" : ""}\nResultado: ${verdict[1]}\n\n` + V.map(v => `[${ico[v.lvl]}] ${v.t}: ${v.p.replace(/<br>/g, "; ")}`).join("\n");
    out.innerHTML = `<div class="card verdict v-${verdict[0]}"><span class="dot">${ico[verdict[0]]}</span><div><b style="font-size:18px">${verdict[1]}</b><p>VIN ${vin ? `<b style="font-family:ui-monospace,monospace;color:var(--tx)">${esc(vin)}</b>` : "no disponible"}${vd.make ? ` · ${vd.make}${vd.year ? " · " + vd.year : ""}` : ""}</p></div></div>`
      + V.map(v => `<div class="card verdict v-${v.lvl}"><span class="dot">${ico[v.lvl]}</span><div><b>${v.t}</b><p>${v.p}</p></div></div>`).join("")
      + `<button class="btn primary full" id="shareUsed">Compartir informe</button><p style="color:var(--mut);font-size:12px;margin:10px 2px">Este informe revisa la electrónica del motor. No sustituye una inspección mecánica ni la consulta del historial del vehículo.</p>`;
    $("#shareUsed").onclick = () => shareText(S.usedReport);
  };

  // ---------- Coche: ITV / monitores ----------
  $("#readyBtn").onclick = async () => {
    if (!await ensure()) return;
    const m = await OBD.monitors();
    if (!m) { $("#readyOut").innerHTML = `<div class="card"><p>El coche no ha respondido a la consulta de monitores.</p></div>`; return; }
    const nr = m.list.filter(x => !x.ready).length;
    S.last.ready = { notReady: nr, list: m.list, diesel: m.diesel }; S.last.mil = m.mil; store.set("last", S.last); renderHome();
    $("#readyOut").innerHTML = `<div class="card verdict v-${nr ? "warn" : "ok"}"><span class="dot">${nr ? "!" : "✓"}</span><div><b>${nr ? "Aún no está listo para la prueba de emisiones" : "Listo para la prueba de emisiones"}</b><p>${nr ? "Conduce 2–3 días combinando ciudad y carretera (incluido un tramo de 15 min a velocidad constante) y vuelve a comprobarlo." : "Todos los monitores compatibles han terminado."} Motor ${m.diesel ? "diésel" : "gasolina"} · testigo ${m.mil ? "encendido" : "apagado"}.</p></div></div>`
      + m.list.map(x => `<div class="item"><div class="k">${x.n}</div><span class="v" style="color:${x.ready ? "var(--ok)" : "var(--warn)"}">${x.ready ? "Completo" : "Incompleto"}</span></div>`).join("");
  };

  // ---------- Coche: batería ----------
  async function battRead(kind) {
    if (!await ensure()) return;
    let v = 0; for (let i = 0; i < 3; i++) v += (await OBD.voltage()) || 0; v /= 3;
    $("#bVolt").textContent = fmt(v, 2);
    const b = store.get("batt", {}); b[kind] = v; b.when = Date.now(); store.set("batt", b);
    S.last.volt = kind === "rest" ? v : S.last.volt; store.set("last", S.last); renderHome();
    const lines = [];
    if (b.rest != null) lines.push(b.rest >= 12.6 ? ["ok", "Batería cargada", `${fmt(b.rest, 2)} V en reposo (≈100 %).`] : b.rest >= 12.4 ? ["ok", "Batería correcta", `${fmt(b.rest, 2)} V en reposo (≈75 %).`] : b.rest >= 12.2 ? ["warn", "Batería algo descargada", `${fmt(b.rest, 2)} V (≈50 %). Haz un trayecto largo o cárgala.`] : ["bad", "Batería baja", `${fmt(b.rest, 2)} V. Riesgo de que el coche no arranque; revisa o sustituye la batería.`]);
    if (b.run != null) lines.push(b.run >= 13.5 && b.run <= 14.8 ? ["ok", "Alternador cargando bien", `${fmt(b.run, 2)} V con el motor en marcha.`] : b.run < 13.2 ? ["bad", "El alternador no carga lo suficiente", `${fmt(b.run, 2)} V. Revisa alternador, correa y conexiones.`] : b.run > 15 ? ["bad", "Sobretensión de carga", `${fmt(b.run, 2)} V. El regulador del alternador puede estar averiado.`] : ["warn", "Carga algo justa", `${fmt(b.run, 2)} V. Algunos coches con gestión inteligente de carga bajan a este valor: vigílalo.`]);
    const ico = { ok: "✓", warn: "!", bad: "✕" };
    $("#bOut").innerHTML = lines.map(l => `<div class="verdict v-${l[0]}" style="margin-top:14px;text-align:left"><span class="dot">${ico[l[0]]}</span><div><b>${l[1]}</b><p style="text-align:left">${l[2]}</p></div></div>`).join("");
  }
  $("#bRest").onclick = () => battRead("rest");
  $("#bRun").onclick = () => battRead("run");

  // ---------- Filtro de partículas (DPF) ----------
  const ASH = ["P242F"], SOOT = ["P2002", "P2463", "P2459"], DPF_SENSOR = ["P2452", "P2453", "P2454", "P2455", "P244A", "P244B"];
  const ICO = { ok: "✓", warn: "!", bad: "✕", info: "i" };
  async function renderDpf(readNow) {
    const codes = (S.last.codes || []).map(c => c.code);
    let dp = null, t = null;
    if (readNow && S.connected) { dp = await OBD.read("7A"); t = await OBD.read("7C"); if (t == null) t = await OBD.read("78"); S.last.dpf = { dp, t, when: Date.now() }; store.set("last", S.last); }
    else if (S.last.dpf) ({ dp, t } = S.last.dpf);
    let v;
    if (codes.some(c => ASH.includes(c))) v = ["bad", "Filtro lleno de ceniza", "La ceniza no se quema al regenerar. Hace falta limpieza o sustitución del filtro en taller. No intentes regenerarlo."];
    else if (codes.some(c => DPF_SENSOR.includes(c))) v = ["bad", "Avería en el sensor del filtro", "Con el sensor de presión averiado la centralita no sabe cuánto hollín hay. Repara el sensor antes de regenerar."];
    else if (codes.some(c => SOOT.includes(c))) v = ["warn", "Filtro con hollín acumulado", "Haz una regeneración en marcha. Suele resolverlo en unos 20 minutos de autovía."];
    else if (!S.last.scanned) v = ["info", "Estado desconocido", "Haz un escaneo para comprobar si hay averías del filtro de partículas."];
    else v = ["ok", "Sin averías del filtro", "La centralita no indica exceso de hollín. Una regeneración preventiva no hace daño si haces muchos trayectos cortos."];
    const vals = (dp != null || t != null)
      ? `<div class="trip" style="margin-top:12px"><div><small>Presión dif.</small><b>${dp != null ? fmt(dp, 1) + " kPa" : "—"}</b></div><div><small>Temp. filtro</small><b>${t != null ? fmt(t) + " °C" : "—"}</b></div></div>`
      : `<p style="margin-top:10px;font-size:13px">${S.connected ? "Tu coche no envía la presión ni la temperatura del filtro por OBD estándar. La regeneración guiada funcionará igual, usando revoluciones, velocidad y tiempo." : "Conecta el adaptador para leer los sensores del filtro."}</p>`;
    $("#dpfStatus").innerHTML = `<div class="card"><div class="verdict v-${v[0] === "info" ? "warn" : v[0]}"><span class="dot">${ICO[v[0]]}</span><div><b>${v[1]}</b><p>${v[2]}</p></div></div>${vals}<button class="btn small ghost" id="dpfRefresh" style="margin-top:10px">${S.connected ? "Leer sensores" : "Conectar"}</button></div>`;
    $("#dpfRefresh").onclick = async () => { if (await ensure()) renderDpf(true); };
  }
  $$('#carSeg button[data-sub="dpf"]').forEach(b => b.addEventListener("click", () => renderDpf(S.connected)));

  function say(text) {
    if (!("speechSynthesis" in window) || store.get("mute", false)) return;
    speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = "es-ES"; u.rate = 1.02; speechSynthesis.speak(u);
  }

  $("#regenBtn").onclick = async () => {
    if (!await ensure()) return;
    const coolant = await OBD.read("05"), fuel = await OBD.read("2F");
    const codes = (S.last.codes || []).map(c => c.code);
    const ash = codes.some(c => ASH.includes(c) || DPF_SENSOR.includes(c));
    const auto = (ok, label, val) => `<div class="chk"><span style="width:22px;text-align:center;font-weight:900;color:${ok === null ? "var(--mut)" : ok ? "var(--ok)" : "var(--bad)"}">${ok === null ? "?" : ok ? "✓" : "✕"}</span><span>${label}</span><span class="auto" style="color:var(--mut)">${val}</span></div>`;
    const fuelOk = fuel == null ? null : fuel >= 25, blocked = ash || fuelOk === false;
    sheet(`<h3>Antes de empezar</h3>
      ${auto(coolant == null ? null : coolant >= 70, "Motor caliente (si está frío, la app te dirá cuándo empezar)", coolant == null ? "sin dato" : fmt(coolant) + " °C")}
      ${auto(fuelOk, "Al menos 1/4 de depósito", fuel == null ? "compruébalo tú" : fmt(fuel) + " %")}
      ${auto(S.last.scanned ? !ash : null, "Sin averías de ceniza ni del sensor del filtro", S.last.scanned ? (ash ? "hay avería" : "correcto") : "sin escanear")}
      <label class="chk"><input type="checkbox" class="must"> <span>Voy a circular unos 20 minutos por autovía o vía rápida donde puedo mantener una velocidad constante legalmente.</span></label>
      <label class="chk"><input type="checkbox" class="must"> <span>Llevaré el móvil en un soporte y solo atenderé a las instrucciones por voz.</span></label>
      ${blocked ? `<p style="color:var(--bad);margin-top:14px;line-height:1.45">${ash ? "Con averías de ceniza o del sensor del filtro no es seguro regenerar: llévalo al taller." : "Reposta antes de empezar: la regeneración consume más combustible."}</p>` : ""}
      <button class="btn primary full" id="goRegen" disabled style="margin-top:16px">Empezar</button>`);
    const musts = $$(".must"), go = $("#goRegen");
    musts.forEach(m => m.onchange = () => go.disabled = blocked || !musts.every(x => x.checked));
    go.onclick = () => { closeSheet(); runRegen(); };
  };

  async function runRegen() {
    stopLive();
    const R = { active: true, inBand: 0, burn: 0, total: 0, lastKey: "", lastSay: 0, peakT: 0, hasT: null };
    const speedUp = S.demo ? 25 : 1; // en demo el tiempo pasa más rápido para poder verlo
    if (S.demo) OBD.link.regenMode = true;
    let lock = null; try { lock = await navigator.wakeLock?.request("screen"); } catch (e) {}
    const ov = document.createElement("div"); ov.className = "regen";
    ov.innerHTML = `<div class="row" style="justify-content:space-between"><span class="phase" id="rPhase">Regeneración del filtro</span><button class="btn small ghost" id="rMute">${store.get("mute", false) ? "🔇" : "🔊"}</button></div>
      <div class="instr" id="rInstr">Preparando…</div>
      <div class="big"><b id="rMin">0</b><span id="rOf">/ 20 min</span></div>
      <div class="bar"><i id="rBar" style="width:0%"></i></div>
      <div class="vals"><div><small>rpm</small><b id="rRpm">—</b></div><div><small>km/h</small><b id="rSpd">—</b></div><div><small id="rTl">Temp. filtro</small><b id="rT">—</b></div></div>
      <p style="color:var(--mut);font-size:13px;line-height:1.45;margin-top:16px">Objetivo: entre 2.300 y 3.500 rpm de forma continua, normalmente en 4.ª o 5.ª a 80–100 km/h. Respeta siempre los límites de velocidad.</p>
      <div class="foot"><button class="btn danger full" id="rStop">Terminar</button></div>`;
    document.body.appendChild(ov);
    $("#rMute").onclick = () => { const m = !store.get("mute", false); store.set("mute", m); $("#rMute").textContent = m ? "🔇" : "🔊"; if (m) speechSynthesis?.cancel(); };
    const finish = async (done) => {
      R.active = false; if (S.demo && OBD.link) OBD.link.regenMode = false; try { lock && lock.release(); } catch (e) {}
      const h = store.get("regens", []); h.unshift({ when: Date.now(), min: Math.round(R.total / 60), done, peakT: R.peakT || null, demo: S.demo }); store.set("regens", h.slice(0, 30));
      ov.remove();
      if (done) sheet(`<h3>Regeneración completada</h3><p style="color:var(--mut);line-height:1.5">Sigue conduciendo con normalidad unos minutos antes de apagar el motor para que el filtro se enfríe poco a poco. Después haz un escaneo. Si el código del filtro sigue guardado, bórralo y vuelve a escanear tras unos días: si no reaparece, está resuelto.</p><button class="btn primary full" id="rScan">Escanear ahora</button>`);
      else toast("Regeneración interrumpida. Puedes repetirla cuando quieras.");
      const rs = $("#rScan"); if (rs) rs.onclick = () => { closeSheet(); go("diag"); scan(); };
    };
    $("#rStop").onclick = async () => { if (await confirmSheet("¿Terminar la regeneración?", "Si paras a medias, el hollín no se quema del todo. No pasa nada: puedes repetirla más adelante.", "Terminar", true)) finish(false); };
    const instr = (key, text, cls, speak) => {
      const e = $("#rInstr"); if (!e) return; e.textContent = text; e.className = "instr " + (cls || "");
      const now = Date.now();
      if (key !== R.lastKey || now - R.lastSay > 90000) { if (now - R.lastSay > 6000 || key !== R.lastKey) { say(speak || text); R.lastSay = now; } R.lastKey = key; }
    };
    say("Regeneración del filtro de partículas iniciada. Te iré indicando por voz.");
    let n = 0, last = performance.now(), coolant = await OBD.read("05"), t = null;
    while (R.active && S.connected) {
      const rpm = await OBD.read("0C"), spd = await OBD.read("0D");
      if (!R.active) break;
      if (n % 4 === 0) { coolant = (await OBD.read("05")) ?? coolant; t = await OBD.read("7C"); if (t == null) t = await OBD.read("78"); if (R.hasT === null) R.hasT = t != null; }
      if (!R.active) break;
      n++;
      const now = performance.now(), dt = Math.min(5, (now - last) / 1000) * speedUp; last = now; R.total += dt;
      if (t != null) R.peakT = Math.max(R.peakT, t);
      $("#rRpm").textContent = fmt(rpm); $("#rSpd").textContent = fmt(spd); $("#rT").textContent = t != null ? fmt(t) + "°" : "—";
      if (R.hasT === false) $("#rTl").textContent = "Motor", $("#rT").textContent = fmt(coolant) + "°";
      const inBand = rpm >= 2300 && rpm <= 3500 && spd >= 40;
      if (coolant != null && coolant < 70) { $("#rPhase").textContent = "Fase 1 · calentar motor"; instr("warm", `Conduce con normalidad hasta que el motor se caliente (${fmt(coolant)} °C)`, "warn", "Conduce con normalidad hasta que el motor se caliente."); }
      else if (spd < 40) instr("slow", "Busca una vía donde mantener velocidad constante", "warn");
      else if (rpm < 2300) instr("low", "Reduce una marcha: mantén unas 2.500 rpm", "warn", "Reduce una marcha y mantén unas dos mil quinientas revoluciones.");
      else if (rpm > 3500) instr("high", "Sube una marcha", "warn");
      else if (R.hasT && t < 550) instr("heat", "Bien. El filtro se está calentando", "good", "Bien. Mantén este ritmo, el filtro se está calentando.");
      else instr("burn", R.hasT ? "Regenerando. Mantén este ritmo" : "Bien. Mantén este ritmo", "good", R.hasT ? "El filtro está regenerando. Mantén este ritmo." : "Bien. Mantén este ritmo.");
      if (inBand && coolant >= 70) { R.inBand += dt; if (!R.hasT || t >= 550) R.burn += dt; }
      const target = R.hasT ? 12 * 60 : 20 * 60, prog = R.hasT ? R.burn : R.inBand;
      if (coolant >= 70) $("#rPhase").textContent = R.hasT ? "Fase 2 · quemando hollín (≥ 550 °C)" : "Fase 2 · revoluciones sostenidas";
      $("#rOf").textContent = `/ ${target / 60} min`; $("#rMin").textContent = Math.floor(prog / 60); $("#rBar").style.width = Math.min(100, prog / target * 100) + "%";
      if (prog >= target) { say("Regeneración completada. Sigue conduciendo con normalidad unos minutos."); finish(true); break; }
      if (S.demo) await new Promise(r => setTimeout(r, 120));
    }
    if (R.active) { R.active = false; ov.remove(); toast("Se ha perdido la conexión: regeneración interrumpida"); }
  }

  // ---------- Coche: datos ----------
  function renderInfo() {
    const l = S.last, rows = [["VIN", l.vin || "Genera el informe de coche usado para leerlo"], ["Marca", l.vinMake || "—"], ["Año", l.vinYear || "—"], ["Adaptador", S.info ? S.info.adapter : "—"], ["Protocolo", S.info ? S.info.protocol : "—"], ["Sensores compatibles", S.connected ? OBD.supported.size + " PIDs" : "—"]];
    $("#infoOut").innerHTML = rows.map(r => `<div class="item"><div class="k"><small>${r[0]}</small>${esc(r[1])}</div></div>`).join("");
  }
  $$('#carSeg button[data-sub="info"]').forEach(b => b.addEventListener("click", renderInfo));
  $("#exportAll").onclick = () => { const o = {}; Object.keys(localStorage).filter(k => k.startsWith("motora.")).forEach(k => o[k] = localStorage.getItem(k)); download("motora-copia.json", JSON.stringify(o, null, 2), "application/json"); };
  $("#wipeAll").onclick = async () => { if (await confirmSheet("Borrar todos los datos", "Se eliminarán del móvil el historial, el plan de mantenimiento y los informes. No se puede deshacer.", "Borrar todo", true)) { Object.keys(localStorage).filter(k => k.startsWith("motora.")).forEach(k => localStorage.removeItem(k)); location.reload(); } };

  // ---------- Inicio ----------
  renderHome(); renderDtcs(); renderHistory(); renderMaint(); renderInfo(); renderDpf(false);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (new URLSearchParams(location.search).has("demo")) connect(true);
})();
