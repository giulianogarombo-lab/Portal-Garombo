// Pegá acá tu URL /exec de Google Apps Script para dejarla fija para toda la oficina:
const API_URL_FIJA = "";

const CLAVE_BORRADOR = "garombo_borrador_entrega_v1";
const CLAVE_URL_LOCAL = "garombo_gas_url";
const CAMPOS_TEXTO = ["ciudad", "domicilio", "locatario", "dni", "linkDrive", "contexto", "detalleFallas"];

let fotosBandeja = []; // Array de objetos { id, dataUrl }
let hayFirma = false;
let ultimoWordBlobUrl = null;
let ultimoWordNombre = "Relevamiento.docx";

document.addEventListener("DOMContentLoaded", () => {
  inicializarFechaHoy();
  restaurarBorradorTexto();
  inicializarCanvasFirma();
  verificarConfiguracionAPI();
  registrarEventos();
});

function obtenerUrlApi() {
  return (API_URL_FIJA && API_URL_FIJA.trim()) || localStorage.getItem(CLAVE_URL_LOCAL) || "";
}

function verificarConfiguracionAPI() {
  const alerta = document.getElementById("alertaConfig");
  if (!obtenerUrlApi()) {
    alerta.classList.remove("hidden");
  } else {
    alerta.classList.add("hidden");
  }
}

function inicializarFechaHoy() {
  const inputFecha = document.getElementById("fecha");
  const hoy = new Date();
  const offsetMs = hoy.getTimezoneOffset() * 60000;
  const fechaLocalISO = new Date(hoy.getTime() - offsetMs).toISOString().split("T")[0];
  inputFecha.value = fechaLocalISO;
}

/* --- AUTOGUARDADO DE TEXTO EN LOCALSTORAGE --- */
function guardarBorradorTexto() {
  const datos = {};
  CAMPOS_TEXTO.forEach((id) => {
    datos[id] = document.getElementById(id).value;
  });
  localStorage.setItem(CLAVE_BORRADOR, JSON.stringify(datos));
}

function restaurarBorradorTexto() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_BORRADOR) || "{}");
    CAMPOS_TEXTO.forEach((id) => {
      if (guardado[id] !== undefined && guardado[id] !== "") {
        document.getElementById(id).value = guardado[id];
      }
    });
  } catch (e) {}
}

/* --- COMPRESIÓN SECUENCIAL DE FOTOS EN EL PROCESADOR DEL CELULAR --- */
async function procesarArchivosSeleccionados(fileList) {
  if (!fileList || fileList.length === 0) return;

  const estado = document.getElementById("estadoCompresion");
  estado.classList.remove("hidden");

  const archivos = Array.from(fileList);
  for (let i = 0; i < archivos.length; i++) {
    estado.textContent = `Optimizando foto ${i + 1} de ${archivos.length}...`;
    try {
      const jpegDataUrl = await comprimirImagenEnNavegador(archivos[i], 1024, 0.78);
      fotosBandeja.push({
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
        dataUrl: jpegDataUrl
      });
      renderizarGrillaFotos();
    } catch (err) {
      mostrarMensaje(`No se pudo procesar "${archivos[i].name}". Probá sacando captura o JPG.`, "error");
    }
  }

  estado.classList.add("hidden");
  estado.textContent = "";
}

function comprimirImagenEnNavegador(file, maxLado, calidad) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl); // Libera RAM del teléfono de inmediato
      let ancho = img.width;
      let alto = img.height;

      if (ancho > maxLado || alto > maxLado) {
        if (ancho > alto) {
          alto = Math.round((alto * maxLado) / ancho);
          ancho = maxLado;
        } else {
          ancho = Math.round((ancho * maxLado) / alto);
          alto = maxLado;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = ancho;
      canvas.height = alto;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, ancho, alto);
      ctx.drawImage(img, 0, 0, ancho, alto);

      resolve(canvas.toDataURL("image/jpeg", calidad));
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Formato de imagen no soportado por el navegador."));
    };

    img.src = objectUrl;
  });
}

function renderizarGrillaFotos() {
  const grilla = document.getElementById("grillaFotos");
  const contador = document.getElementById("contadorFotos");
  grilla.innerHTML = "";
  contador.textContent = `${fotosBandeja.length} foto${fotosBandeja.length === 1 ? "" : "s"}`;

  fotosBandeja.forEach((item, index) => {
    const contenedor = document.createElement("div");
    contenedor.className = "relative rounded-xl overflow-hidden border border-[#B6C198] bg-white aspect-square shadow-sm";

    const img = document.createElement("img");
    img.src = item.dataUrl;
    img.className = "w-full h-full object-cover";
    img.alt = `Observación ${index + 1}`;

    const etiqueta = document.createElement("span");
    etiqueta.className = "absolute bottom-1 left-1 bg-black/65 text-white text-[10px] font-bold px-1.5 py-0.5 rounded";
    etiqueta.textContent = `#${index + 1}`;

    const btnBorrar = document.createElement("button");
    btnBorrar.type = "button";
    btnBorrar.className = "absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600 text-white text-xs font-bold flex items-center justify-center shadow";
    btnBorrar.textContent = "✕";
    btnBorrar.addEventListener("click", () => {
      fotosBandeja = fotosBandeja.filter((f) => f.id !== item.id);
      renderizarGrillaFotos();
    });

    contenedor.appendChild(img);
    contenedor.appendChild(etiqueta);
    contenedor.appendChild(btnBorrar);
    grilla.appendChild(contenedor);
  });
}

/* --- LIENZO DE FIRMA TÁCTIL DE ALTA NITIDEZ --- */
function inicializarCanvasFirma() {
  const canvas = document.getElementById("canvasFirma");
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  limpiarCanvasFirma();

  let dibujando = false;

  const obtenerPos = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    dibujando = true;
    const pos = obtenerPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!dibujando) return;
    e.preventDefault();
    const pos = obtenerPos(e);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111111";
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    hayFirma = true;
  });

  const finalizarTrazo = () => {
    dibujando = false;
  };

  canvas.addEventListener("pointerup", finalizarTrazo);
  canvas.addEventListener("pointercancel", finalizarTrazo);
}

function limpiarCanvasFirma() {
  const canvas = document.getElementById("canvasFirma");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
  hayFirma = false;
}

/* --- COMUNICACIÓN CON MOTOR GOOGLE APPS SCRIPT (SIN BLOQUEO CORS) --- */
async function llamarMotorGAS(payload) {
  const url = obtenerUrlApi();
  if (!url) {
    throw new Error("Falta configurar la URL del Motor de Google Apps Script (ícono ⚙️).");
  }

  // Enviamos text/plain para evitar el preflight OPTIONS de CORS en Google Apps Script
  const respuesta = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });

  if (!respuesta.ok) {
    throw new Error(`Error de red HTTP ${respuesta.status}`);
  }

  const data = await respuesta.json();
  if (!data.ok) {
    throw new Error(data.error || "Error desconocido en el servidor.");
  }
  return data;
}

/* --- ACCIONES PRINCIPALES --- */
async function ejecutarAnalisisIA() {
  if (fotosBandeja.length === 0) {
    mostrarMensaje("⚠️ Subí al menos una foto antes de pedir el análisis con IA.", "aviso");
    return;
  }

  const btn = document.getElementById("btnAnalizarIA");
  const textoOriginal = btn.textContent;
  btn.disabled = true;
  btn.textContent = `⏳ Analizando ${fotosBandeja.length} foto(s) con Gemini...`;
  ocultarMensaje();

  try {
    const res = await llamarMotorGAS({
      accion: "analizar_fotos",
      fotos: fotosBandeja.map((f) => f.dataUrl),
      contexto: document.getElementById("contexto").value
    });

    const campoDetalle = document.getElementById("detalleFallas");
    campoDetalle.value = res.detalle;
    guardarBorradorTexto();
    mostrarMensaje(`✅ Observaciones redactadas (${res.modelo}). Revisalas antes de que firme el locatario.`, "exito");
  } catch (err) {
    mostrarMensaje(`❌ Falló el análisis IA: ${err.message}`, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = textoOriginal;
  }
}

async function ejecutarGeneracionActa() {
  const domicilio = document.getElementById("domicilio").value.trim();
  const locatario = document.getElementById("locatario").value.trim();
  const dni = document.getElementById("dni").value.trim();
  const linkDrive = document.getElementById("linkDrive").value.trim();
  const detalleFallas = document.getElementById("detalleFallas").value.trim();

  if (!domicilio || !locatario || !dni) {
    mostrarMensaje("⚠️ Completá Domicilio, Nombre del Locatario y DNI.", "aviso");
    return;
  }
  if (fotosBandeja.length === 0 && !linkDrive && !detalleFallas) {
    mostrarMensaje("⚠️ Cargá fotos, escribí un detalle o pegá el link de Google Drive.", "aviso");
    return;
  }
  if (!hayFirma) {
    mostrarMensaje("⚠️ Falta la firma del locatario en el recuadro.", "aviso");
    return;
  }

  const btn = document.getElementById("btnGenerarActa");
  const textoOriginal = btn.textContent;
  btn.disabled = true;
  ocultarMensaje();
  document.getElementById("panelResultado").classList.add("hidden");

  try {
    // Si subieron fotos pero olvidaron tocar "Analizar con IA", lo resolvemos automáticamente
    let detalleFinal = detalleFallas;
    if (fotosBandeja.length > 0 && !detalleFinal) {
      btn.textContent = "⏳ Analizando fotos con IA...";
      const resIA = await llamarMotorGAS({
        accion: "analizar_fotos",
        fotos: fotosBandeja.map((f) => f.dataUrl),
        contexto: document.getElementById("contexto").value
      });
      detalleFinal = resIA.detalle;
      document.getElementById("detalleFallas").value = detalleFinal;
    }

    btn.textContent = "⏳ Archivando en Drive y generando Word...";
    const canvasFirma = document.getElementById("canvasFirma");

    const resActa = await llamarMotorGAS({
      accion: "generar_acta",
      fecha: document.getElementById("fecha").value,
      ciudad: document.getElementById("ciudad").value,
      domicilio: domicilio,
      locatario: locatario,
      dni: dni,
      linkDrive: linkDrive,
      detalleFallas: detalleFinal,
      fotos: fotosBandeja.map((f) => f.dataUrl),
      firma: canvasFirma.toDataURL("image/png")
    });

    // Configuramos panel persistente de descarga y enlaces a Drive
    document.getElementById("linkAbrirCarpeta").href = resActa.folderUrl;
    document.getElementById("linkAbrirDoc").href = resActa.docUrl;

    const btnWord = document.getElementById("btnDescargarWord");
    if (resActa.docxBase64) {
      if (ultimoWordBlobUrl) URL.revokeObjectURL(ultimoWordBlobUrl);
      const bytes = Uint8Array.from(atob(resActa.docxBase64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      });
      ultimoWordBlobUrl = URL.createObjectURL(blob);
      ultimoWordNombre = resActa.fileName || "Relevamiento.docx";
      btnWord.classList.remove("hidden");
      dispararDescargaWord(); // Descarga inmediata
    } else {
      btnWord.classList.add("hidden");
    }

    document.getElementById("panelResultado").classList.remove("hidden");
  } catch (err) {
    mostrarMensaje(`❌ No se pudo generar el acta: ${err.message}`, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = textoOriginal;
  }
}

function dispararDescargaWord() {
  if (!ultimoWordBlobUrl) return;
  const a = document.createElement("a");
  a.href = ultimoWordBlobUrl;
  a.download = ultimoWordNombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function reiniciarFormularioCompleto() {
  if (!confirm("¿Limpiar todos los datos, fotos y firma para iniciar una nueva entrega?")) return;
  localStorage.removeItem(CLAVE_BORRADOR);
  ["domicilio", "locatario", "dni", "linkDrive", "contexto", "detalleFallas"].forEach((id) => {
    document.getElementById(id).value = "";
  });
  document.getElementById("ciudad").value = "Río Cuarto";
  inicializarFechaHoy();
  fotosBandeja = [];
  renderizarGrillaFotos();
  limpiarCanvasFirma();
  ocultarMensaje();
  document.getElementById("panelResultado").classList.add("hidden");
}

/* --- EVENTOS DE INTERFAZ --- */
function registrarEventos() {
  CAMPOS_TEXTO.forEach((id) => {
    document.getElementById(id).addEventListener("input", guardarBorradorTexto);
  });

  const inGaleria = document.getElementById("inputGaleria");
  const inCamara = document.getElementById("inputCamara");

  document.getElementById("btnAbrirGaleria").addEventListener("click", () => inGaleria.click());
  document.getElementById("btnAbrirCamara").addEventListener("click", () => inCamara.click());

  inGaleria.addEventListener("change", (e) => {
    procesarArchivosSeleccionados(e.target.files);
    inGaleria.value = "";
  });

  inCamara.addEventListener("change", (e) => {
    procesarArchivosSeleccionados(e.target.files);
    inCamara.value = "";
  });

  document.getElementById("btnLimpiarFirma").addEventListener("click", limpiarCanvasFirma);
  document.getElementById("btnAnalizarIA").addEventListener("click", ejecutarAnalisisIA);
  document.getElementById("btnGenerarActa").addEventListener("click", ejecutarGeneracionActa);
  document.getElementById("btnDescargarWord").addEventListener("click", dispararDescargaWord);
  document.getElementById("btnNuevaActa").addEventListener("click", reiniciarFormularioCompleto);

  // Modal Configuración URL
  const modal = document.getElementById("modalConfig");
  document.getElementById("btnConfig").addEventListener("click", () => {
    document.getElementById("inputApiUrl").value = obtenerUrlApi();
    modal.classList.remove("hidden");
  });
  document.getElementById("btnCerrarModal").addEventListener("click", () => modal.classList.add("hidden"));
  document.getElementById("btnGuardarModal").addEventListener("click", async () => {
    const url = document.getElementById("inputApiUrl").value.trim();
    localStorage.setItem(CLAVE_URL_LOCAL, url);
    modal.classList.add("hidden");
    verificarConfiguracionAPI();
    if (url) {
      try {
        await llamarMotorGAS({ accion: "ping" });
        mostrarMensaje("✅ Conexión exitosa con el Motor Garombo en Google.", "exito");
      } catch (e) {
        mostrarMensaje(`⚠️ Se guardó la URL pero falló la prueba: ${e.message}`, "aviso");
      }
    }
  });
}

function mostrarMensaje(texto, tipo) {
  const caja = document.getElementById("mensajeEstado");
  caja.textContent = texto;
  caja.className = "p-3.5 rounded-xl text-sm font-medium ";
  if (tipo === "error") caja.className += "bg-red-100 text-red-900 border border-red-300";
  else if (tipo === "aviso") caja.className += "bg-amber-100 text-amber-950 border border-amber-300";
  else caja.className += "bg-emerald-100 text-emerald-950 border border-emerald-300";
  caja.classList.remove("hidden");
}

function ocultarMensaje() {
  document.getElementById("mensajeEstado").classList.add("hidden");
}
