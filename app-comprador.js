
"use strict";

/*
 * EXCAVADORA-ARMO
 * Práctica 4.1 - CONTROL IoT
 *
 * Login JWT, API REST, WebSocket,
 * dos joysticks, Extras, DETENER y DEMO.
 *
 * IMPORTANTE:
 * El control REST inicia deshabilitado.
 * No conectar el ESP8266 ni los motores.
 */

const CONFIG = Object.freeze({
    API_URL: "https://vehiculo-iot.duckdns.org",
    WS_URL: "wss://vehiculo-iot.duckdns.org/ws/vehiculo/1",
    VEHICULO: 1,
    TIMEOUT: 10000,
    API_INTERVALO: 30000
});

const $ = id => document.getElementById(id);

const UI = {
    login: $("pantallaLogin"),
    panel: $("pantallaControl"),
    form: $("formLogin"),
    usuario: $("usuario"),
    clave: $("contrasena"),
    btnLogin: $("btnLogin"),
    mensajeLogin: $("mensajeLogin"),
    salir: $("btnSalir"),
    api: $("estadoAPI"),
    ws: $("estadoWS"),
    rds: $("estadoRDS"),
    jwt: $("estadoJWT"),
    seguridad: $("mensajeSeguridad"),
    monitor: $("monitor"),
    btnDetener: $("btnDetener"),
    btnDemo: $("btnEjecutarDemo"),
    btnCancelar: $("btnCancelarDemo")
};

const COLOR = {
    ok: "#22c55e",
    espera: "#facc15",
    error: "#f87171",
    neutro: "#cbd5e1"
};

const MAPA_DIRECCIONES = {
    direccion: {
        arriba: "AVANZAR",
        abajo: "RETROCEDER",
        izquierda: "GIRAR_IZQUIERDA",
        derecha: "GIRAR_DERECHA"
    },
    brazo: {
        arriba: "DESCARGAR_PALA",
        abajo: "EXCAVAR",
        izquierda: "GIRAR_VEHICULO_IZQUIERDA",
        derecha: "GIRAR_VEHICULO_DERECHA"
    }
};

const NOMBRES_EXTRAS = [
    "MUSICA",
    "CAMBIAR_VELOCIDAD",
    "LUZ_LED",
    "DEMO"
];

let token = null;
let vence = 0;

let ws = null;
let timerAPI = null;
let timerSesion = null;
let timerWS = null;
let timerConexion = null;

let reintentos = 0;
let apiDisponible = false;
let consultaAPIPendiente = false;
let finalizando = false;

let versionSesion = 0;
let versionDemo = 0;

let modulos = null;
let coordinador = null;

let catalogo = [];
let demos = [];

let demoValida = false;
let demoActiva = false;
let operacionDemo = false;

let armado = false;
let v20Disponible = false, v20Consultando = false;
let v20EstadoUI = null, v20Refrescar = null;
let extraEnCurso = false;
let controlJoystick = null;
let gemeloPanel = null;
let vozPanel = null;
let demoVirtual = null;
let demoObserver = null;
let demoBank = null;
let demoVirtualUI = null;
let bloqueoVozIncierto = false;
let sensorDock = null;
const gemeloActivo = () => Boolean(gemeloPanel?.activo);
const gemeloListo = () => Boolean(!sensorDock?.active && !demoBank?.blocked && !demoObserver?.busy && !demoVirtual?.busy && gemeloPanel?.activo && gemeloPanel?.listo && sesionActiva() && !armado && !coordinador?.detencionEnCurso && !coordinador?.enviando && !demoActiva && !operacionDemo);
const gemeloVirtual = () => gemeloActivo() && !armado;
// La entrada virtual no depende de la cola REST. La activación REAL sí.
const entradaVirtualLista = () => Boolean(!sensorDock?.active && !demoBank?.blocked && !demoObserver?.busy && !demoVirtual?.busy && gemeloVirtual() && gemeloPanel.listo && sesionActiva() && !demoActiva && !operacionDemo);
let paradaJoystickReal = null;
function solicitarParadaJoystick(){return coordinador.detener({forzar:true});}
function estadoParadaJoystick(){return coordinador?.detencionEnCurso?'espera':'listo';}
function esperarParadaJoystick({vigente,estado,ejecutar,avisar,reloj=()=>performance.now(),programar=(fn,ms)=>setTimeout(fn,ms),limite=700}) {
    const hasta=reloj()+limite;
    function revisar(){
        if(!vigente()) return;
        const e=estado();
        if(e==='fallo'||reloj()>=hasta){avisar();return;}
        if(e==='listo'){ejecutar();return;}
        programar(revisar,20);
    }
    revisar();
}
let espejoEsperado = null, espejoDesde = 0, espejoUltimo = 0;
function limpiarEspejo(){ try { demoObserver?.cancel(); demoVirtual?.cancel(); } finally { espejoEsperado = null; gemeloPanel?.stop(); } }
function reflejarWSS(datos){
    if (vozPanel?.bank) { vozPanel.event(datos); return; }
    if (!gemeloActivo() || !gemeloPanel.listo || !armado || !sesionActiva() || Number(datos.id_vehiculo) !== CONFIG.VEHICULO) return;
    const m = datos.movimiento || {}, code = Number(m.codigo);
    const t = Date.parse(datos.fecha_hora || '');
    if (!Number.isFinite(t) || t < espejoDesde || t <= espejoUltimo || Math.abs(Date.now()-t)>10000) return;
    if (code === 13 || m.comando === 'DETENER') { espejoUltimo=t; if(paradaJoystickReal) paradaJoystickReal.visto=true; limpiarEspejo(); return; }
    if (!espejoEsperado || String(m.comando) !== espejoEsperado || ![1,2,3,4,5,6,7,9,10,11,12].includes(code)) return;
    if ([1,2,3,4,9,10,11,12].includes(code) && !controlJoystick) return;
    espejoUltimo=t;
    espejoEsperado=null;
    gemeloPanel.send([5,6,7].includes(code)?'extra':'real-move',code);
}

let botonArmar = null;
let franjaSegura = null;

const controlAviso =
    document.querySelector(".control-aviso");

let selectDemo = null;
let mensajeDemo = null;
let resumenDemo = null;
let detalleDemo = null;

/* ==========================================
   INDICADORES Y EVENTOS
   ========================================== */

function indicador(elemento, texto, color = COLOR.neutro) {
    if (!elemento) return;

    elemento.textContent = texto;
    elemento.style.color = color;
}

function registrar(texto) {
    if (!UI.monitor) return;

    const p = document.createElement("p");

    p.textContent =
        `[${new Date().toLocaleTimeString("es-MX")}] ${texto}`;

    UI.monitor.appendChild(p);

    while (UI.monitor.children.length > 50) {
        UI.monitor.firstElementChild.remove();
    }

    UI.monitor.scrollTop = UI.monitor.scrollHeight;
}

function sesionActiva() {
    return Boolean(token && Date.now() < vence);
}

/* ==========================================
   FETCH CON TIMEOUT
   ========================================== */

async function fetchConTiempo(ruta,opciones={}) {if((opciones.method||'GET')!=='GET')throw Error('Escrituras bloqueadas');if(ruta==='/')return new Response(JSON.stringify(await compradorGET('/salud')),{headers:{'Content-Type':'application/json'}});throw Error('Ruta fuera del adaptador comprador');}

function listar(datos) {
    if (Array.isArray(datos)) {
        return datos;
    }

    if (datos && Array.isArray(datos.value)) {
        return datos.value;
    }

    if (datos === null) {
        return [];
    }

    throw new Error(
        "La API devolvió un listado no reconocido."
    );
}

async function consultarLista(ruta){if(ruta==='/comandos/vehiculo/1')return ARMO45C.catalog(await compradorGET('/usuario/vehiculos/1/comandos-permitidos'));if(ruta==='/demos/vehiculo/1')return ARMO45C.demos(await compradorGET('/usuario/vehiculos/1/demos'));const m=/^\/demos\/(\d+)\/movimientos$/.exec(ruta);if(m&&demos.some(d=>Number(d.id_demo)===Number(m[1])))return ARMO45C.steps(await compradorGET('/usuario/vehiculos/1/demos/'+m[1]+'/movimientos'),catalogo);throw Error('Consulta no autorizada');}

/* ==========================================
   NAVEGACIÓN ENTRE PESTAÑAS
   ========================================== */

function configurarNavegacion() {
    const paneles = [
        ...UI.panel.querySelectorAll(
            ":scope > section.panel"
        )
    ];

    if (paneles.length < 7) {
        throw new Error(
            "No coinciden los paneles del index.html."
        );
    }

    paneles[1].classList.add("seguridad-armo");
    for (const i of [3,4]) { paneles[i].dataset.vista = "redundante"; paneles[i].hidden = true; }

    franjaSegura = document.createElement("div");
    franjaSegura.className = "aviso-seguro";

    paneles[1].insertAdjacentElement(
        "afterend",
        franjaSegura
    );

    const navegacion = document.createElement("nav");

    navegacion.className = "navegacion-armo";

    navegacion.setAttribute(
        "aria-label",
        "Secciones de control"
    );

    const vistas = [
        ["Dirección", 2],
        // Brazo y extras permanecen en los joysticks de Dirección.

        
        ["Demo", 5],
        ["Monitor", 6]
    ];

    const botones = vistas.map(
        ([nombre, indice], posicion) => {
            const boton = document.createElement("button");

            boton.type = "button";
            boton.textContent = nombre;

            paneles[indice].dataset.vista = nombre;

            boton.addEventListener("click", () => {
                if(armado && posicion!==0)desarmar("Cambio de pestaña");
                vistas.forEach(([, i], j) => {
                    paneles[i].classList.toggle(
                        "vista-activa",
                        j === posicion
                    );

                    navegacion.children[j].classList.toggle(
                        "activo",
                        j === posicion
                    );

                    navegacion.children[j].setAttribute(
                        "aria-current",
                        j === posicion ? "page" : "false"
                    );
                });
            });

            navegacion.appendChild(boton);

            return boton;
        }
    );

    franjaSegura.insertAdjacentElement(
        "afterend",
        navegacion
    );

    botones[0].click();

    /* Botón de activación manual */

    botonArmar = document.createElement("button");

    botonArmar.type = "button";
    botonArmar.id = "btnArmarAPI";
    botonArmar.textContent = "Habilitar control API";

    botonArmar.style.cssText =
        "border-radius:9px;" +
        "padding:6px 12px;" +
        "font-weight:700;" +
        "background:#facc15;" +
        "color:#111827;" +
        "margin-left:8px;" +
        "min-height:36px;";

    franjaSegura.style.display = "flex";
    franjaSegura.style.justifyContent = "center";
    franjaSegura.style.alignItems = "center";
    franjaSegura.style.flexWrap = "wrap";
    franjaSegura.style.gap = "4px";

    const leyenda = document.createElement("span");

    leyenda.textContent =
        "CONTROL REST · Deshabilitado";

    leyenda.id = "leyendaControl";

    const revisarFisico = document.createElement('button');
    revisarFisico.type = 'button';
    revisarFisico.className = 'armo-back45c';
    revisarFisico.textContent = 'Consultar autorización';
    const estadoFisico = document.createElement('span');
    estadoFisico.className = 'armo-comprador-note';
    estadoFisico.setAttribute('role','status');
    estadoFisico.textContent = 'REAL pendiente · sin órdenes REST';
    v20EstadoUI = estadoFisico;
    v20Refrescar = async () => {
        if (!sesionActiva() || finalizando || armado || v20Consultando || document.hidden) return;
        const sesion = token;
        v20Consultando = true;
        v20Disponible = false;
        revisarFisico.disabled = true;
        pintarControles();
        estadoFisico.textContent = 'Consultando estado V20…';
        try {
            const d = await compradorGET('/usuario/vehiculos/1/control-continuo/estado');
            if (sesion !== token || !sesionActiva()) return;
            if (d?.version !== 'V20' || Number(d.id_vehiculo) !== 1 ||
                !['habilitado','vigilancia_activa','sesion_autorizada','bloqueado','disponible'].every(k => typeof d[k] === 'boolean')) throw Error('Respuesta V20 no válida');
            v20Disponible = d.disponible === true && d.habilitado === true && d.vigilancia_activa === true && d.sesion_autorizada === true && d.bloqueado === false && d.estado_control?.estado === 'INACTIVO';
            const razones = [];
            if (!d.habilitado) razones.push('control continuo deshabilitado');
            if (!d.vigilancia_activa) razones.push('vigilancia inactiva');
            if (!d.sesion_autorizada) razones.push('sesión no autorizada');
            if (d.bloqueado) razones.push('bloqueo de seguridad');
            if (!d.disponible && !razones.length) razones.push('no disponible');
            estadoFisico.textContent = razones.length ? 'V20: '+razones.join(' · ') : 'V20 disponible según servidor · requiere activación manual';
            registrar(estadoFisico.textContent);
        } catch (e) {
            v20Disponible = false;
            if (sesion === token && sesionActiva()) estadoFisico.textContent = 'V20 sin verificar: '+e.message;
        } finally { v20Consultando = false; revisarFisico.disabled = false; pintarControles(); }
    };
    revisarFisico.addEventListener('click', () => void v20Refrescar());
    // Parada real independiente de la autorización de movimiento V20.
    // Sólo código 13; nunca habilita ni transmite movimientos.
    const pararReal = document.createElement('button');
    pararReal.type = 'button';
    pararReal.textContent = 'DETENER REAL (STOP)';
    pararReal.style.cssText = 'border-radius:9px;padding:6px 12px;font-weight:700;background:#b91c1c;color:white;min-height:36px;';
    const estadoParadaReal = document.createElement('span');
    estadoParadaReal.className = 'armo-comprador-note';
    estadoParadaReal.setAttribute('role','status');
    estadoParadaReal.textContent = 'Parada lógica por red; no sustituye el corte eléctrico.';
    pararReal.addEventListener('click', async () => {
        if (pararReal.disabled) return;
        if (armado) { desarmar('STOP solicitado desde el panel'); estadoParadaReal.textContent='STOP solicitado; revisa el monitor de eventos y usa el corte físico si no se confirma.'; return; }
        if (!sesionActiva()) {
            estadoParadaReal.textContent = 'STOP no enviado: sesión vencida. Usa el corte físico.';
            return;
        }
        const sesion = token;
        pararReal.disabled = true;
        estadoParadaReal.textContent = 'Solicitando DETENER al ESP8266…';
        const ac = new AbortController();
        const timeout = setTimeout(() => ac.abort(), 6000);
        try {
            const r = await fetch('https://vehiculo-iot.duckdns.org/v43/usuario/vehiculos/1/ejecutar-comando', {
                method:'POST', headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Bearer '+sesion},
                body:JSON.stringify({codigo_comando:13,duracion_ms:1}),
                cache:'no-store',redirect:'error',signal:ac.signal
            });
            if (!r.ok) throw Error('HTTP '+r.status);
            const d = await r.json();
            if (d?.ejecutado !== true || d?.acuse_esp8266 !== true ||
                d?.confirmacion_fisica !== false || d?.resultado?.id_vehiculo !== 1 ||
                d?.resultado?.codigo !== 13 || d?.resultado?.acuse_esp8266 !== true ||
                d?.resultado?.salidas_ordenadas_apagadas !== true ||
                d?.resultado?.confirmacion_fisica !== false) throw Error('ACK incompleto');
            estadoParadaReal.textContent = 'STOP ACK recibido: salidas ordenadas apagadas; parada eléctrica no confirmada.';
        } catch (e) {
            estadoParadaReal.textContent = 'STOP no confirmado. Usa el corte físico; no se autoriza movimiento.';
        } finally {
            clearTimeout(timeout);
            pararReal.disabled = false;
        }
    });
    franjaSegura.append(leyenda, botonArmar, revisarFisico, estadoFisico, pararReal, estadoParadaReal);

    botonArmar.addEventListener(
        "click",
        () => void alternarControl()
    );
}

/* ==========================================
   SELECTOR DE DEMO
   ========================================== */

function construirSelectorDemo() {
    const panel = UI.panel.querySelectorAll(
        ":scope > section.panel"
    )[5];

    const contenedor = document.createElement("div");

    contenedor.className = "demo-catalogo";
    contenedor.style.cssText =
        "display:grid;gap:6px;min-height:0;";

    const etiqueta = document.createElement("label");

    etiqueta.htmlFor = "selectDemo";
    etiqueta.textContent = "DEMO almacenada";

    selectDemo = document.createElement("select");

    selectDemo.id = "selectDemo";
    selectDemo.disabled = true;

    selectDemo.style.cssText =
        "background:#12233b;" +
        "color:#fff;" +
        "border:1px solid #64748b;" +
        "border-radius:9px;" +
        "padding:8px;" +
        "min-height:40px;" +
        "width:100%;";

    mensajeDemo = document.createElement("p");
    resumenDemo = document.createElement("p");
    detalleDemo = document.createElement("p");

    for (const p of [
        mensajeDemo,
        resumenDemo,
        detalleDemo
    ]) {
        p.style.cssText =
            "margin:0;" +
            "font-size:clamp(11px,1.4vw,14px);" +
            "line-height:1.25;";
    }

    detalleDemo.style.cssText +=
        "overflow:hidden;" +
        "display:-webkit-box;" +
        "-webkit-line-clamp:2;" +
        "-webkit-box-orient:vertical;" +
        "color:#facc15;";

    mensajeDemo.setAttribute("role", "status");

    mensajeDemo.textContent =
        "Inicia sesión para consultar DEMO.";

    contenedor.append(
        etiqueta,
        selectDemo,
        mensajeDemo,
        resumenDemo,
        detalleDemo
    );

    panel.insertBefore(
        contenedor,
        panel.querySelector(".cuadricula-controles")
    );

    selectDemo.addEventListener(
        "change",
        () => void consultarPasos()
    );
}

/* ==========================================
   CONTROLAR BOTONES HABILITADOS
   ========================================== */

function pintarControles() {
    const enSesion = sesionActiva();

    const listo = Boolean(
        enSesion &&
        apiDisponible &&
        modulos &&
        coordinador?.catalogoListo
    );

    const habilitados = Boolean(
        armado &&
        listo &&
        !demoActiva &&
        !operacionDemo &&
        !extraEnCurso
    );

    const extras = [
        ...document.querySelectorAll(
            ".extras-mini-grid .btn-extra-mini"
        )
    ];

    extras.forEach((boton, i) => {
        boton.disabled = !habilitados;
        boton.dataset.nombre = NOMBRES_EXTRAS[i];
    });

    document.querySelectorAll(
        "[data-funcion]"
    ).forEach(boton => {
        boton.disabled = true;
    });

    UI.btnDetener.disabled = !(
        enSesion &&
        coordinador?.catalogoListo &&
        (armado || demoActiva)
    );

    UI.btnDemo.disabled = !(
        habilitados &&
        demoValida &&
        !coordinador.enviando
    );

    UI.btnCancelar.disabled = !(
        enSesion && demoActiva
    );

    if (botonArmar) {
        botonArmar.disabled = !(
            enSesion &&
            listo &&
            !demoActiva &&
            !operacionDemo
        );

        botonArmar.textContent = armado
            ? "Bloquear control API"
            : "Habilitar control API";
    }

    const leyenda = $("leyendaControl");

    if (leyenda) {
        leyenda.textContent = armado
            ? "CONTROL REST · Habilitado"
            : "CONTROL REST · Deshabilitado";
    }

    if (UI.seguridad) {
        UI.seguridad.textContent = armado
            ? "Control REST habilitado para pruebas, sin conexión física del ESP8266."
            : "MODO SEGURO. Controles REST deshabilitados hasta activación manual.";
    }

    if (controlAviso) {
        controlAviso.textContent = armado
            ? "Control REST activo · SIN ESP8266"
            : "Modo seguro · Sin órdenes REST";
    }
    if (gemeloActivo()) gemeloPanel.setMode?.(armado ? "real" : "virtual");
    if (gemeloVirtual()) {
        extras.forEach(b => { b.disabled = !gemeloListo(); });
        UI.btnDetener.disabled = false;
        UI.btnDemo.disabled = true;
        UI.btnCancelar.disabled = true;
        if (botonArmar) { botonArmar.disabled = !(listo && gemeloPanel.listo && typeof gemeloPanel.setMode === "function" && ws?.readyState === WebSocket.OPEN && !demoActiva && !operacionDemo && !coordinador?.detencionEnCurso && !coordinador?.enviando); botonArmar.textContent = "Habilitar REAL + gemelo"; }
        if (leyenda) leyenda.textContent = "GEMELO VIRTUAL · Sin órdenes REST";
        if (controlAviso) controlAviso.textContent = "Simulación local · Sin movimiento físico";
        if (UI.seguridad) UI.seguridad.textContent = "Simulación local; REST bloqueado.";
    } else if (gemeloActivo() && armado) {
        if (extras[3]) extras[3].disabled = true;
        if (leyenda) leyenda.textContent = "REAL + GEMELO · Pose estimada por ACK";
        if (controlAviso) controlAviso.textContent = "V20 activo · ACK no confirma movimiento físico";
        if (UI.seguridad) UI.seguridad.textContent = "Control V20 autorizado por servidor; pose estimada por ACK, no telemetría.";
    }
    if (vozPanel?.activo) {
        extras.forEach(b => { b.disabled = true; });
        if (botonArmar) botonArmar.disabled = true;
        UI.btnDemo.disabled = true;
    }
    if (vozPanel?.bank) {
        if (leyenda) leyenda.textContent = "BANCO VOZ · REST/WSS · SIN HARDWARE";
        if (controlAviso) controlAviso.textContent = "Solo banco de comunicaciones";
        if (UI.seguridad) UI.seguridad.textContent = "Batería, actuadores y ESP8266 físicamente desconectados.";
    }
    if (bloqueoVozIncierto && botonArmar) { botonArmar.disabled = true; if (leyenda) leyenda.textContent = "STOP INCIERTO · REST bloqueado en esta sesión"; }
    if (demoVirtual?.busy || demoObserver?.busy) { extras.forEach(b=>b.disabled=true); if(botonArmar)botonArmar.disabled=true; UI.btnDemo.disabled=true; UI.btnDetener.disabled=false; }
    if (demoBank?.blocked) {
        extras.forEach(b=>b.disabled=true); if(botonArmar)botonArmar.disabled=true;
        UI.btnDemo.disabled=true; UI.btnDetener.disabled=false;
        if(leyenda)leyenda.textContent=demoBank.uncertain?'BANCO DEMO INCIERTO · REST manual bloqueado':(demoBank.run?.mode==='shadow'?'BANCO DEMO AWS · SOMBRA DECLARADA · REST manual bloqueado':'BANCO DEMO AWS · REST manual bloqueado · SIN HARDWARE');
        if(controlAviso)controlAviso.textContent='Solo banco de comunicaciones; pose estimada';
    }
    if (armado) { extras.forEach(b=>b.disabled=true); UI.btnDemo.disabled=true; UI.btnCancelar.disabled=true; }
    if(botonArmar){
        botonArmar.hidden=false;
        botonArmar.disabled=v20Consultando || (!armado && !(v20Disponible && puedeArmarV20()));
        botonArmar.textContent=armado?"Bloquear REAL + gemelo":"Habilitar REAL + gemelo";
        botonArmar.title=armado?"Desarmar y solicitar STOP":"Disponible solo si AWS autoriza V20";
    }
    demoVirtualUI?.paint();
    vozPanel?.sync();
    sensorDock?.sync();
}

function desarmar(motivo = "") {
    sensorDock?.close(motivo || 'Control desarmado');
    if(demoBank?.busy)void demoBank.cancel(motivo||"Control desarmado");
    const eraBancoVoz = Boolean(vozPanel?.bank);
    void vozPanel?.close("Control desarmado");
    paradaJoystickReal = null;
    limpiarEspejo();
    const estabaArmado = armado && !eraBancoVoz;

    armado = false;
    v20Disponible = false;
    extraEnCurso = false;
    controlJoystick = null;

    coordinador?.bloquear();
    if (estabaArmado && coordinador && sesionActiva()) {
        void coordinador.detener({forzar:true}).then(ok=>{ if(!ok) registrar("STOP no confirmado: corta alimentación del vehículo."); pintarControles(); });
    }

    if (motivo && estabaArmado) {
        registrar(motivo);
    }

    pintarControles();
}

/* ==========================================
   ACTIVACIÓN MANUAL DEL CONTROL
   ========================================== */

// Cliente V20: sólo usa el contrato autenticado; no modifica guardas AWS.
const rutaV20 = '/usuario/vehiculos/1/control-continuo/';
const mapaCodigoV20 = Object.freeze({direccion:{arriba:1,abajo:2,izquierda:3,derecha:4},brazo:{arriba:10,abajo:9,izquierda:11,derecha:12}});
function puedeArmarV20(){
    return Boolean(sesionActiva() && !finalizando && apiDisponible && navigator.onLine &&
        !document.hidden && document.hasFocus() && ws?.readyState===WebSocket.OPEN &&
        gemeloPanel?.activo && gemeloPanel?.listo && gemeloPanel.panel?.classList.contains('vista-activa') &&
        coordinador?.catalogoListo && !coordinador?.enviando && !coordinador?.detencionEnCurso &&
        !controlJoystick && !extraEnCurso && !vozPanel?.activo && !vozPanel?.bank && !bloqueoVozIncierto &&
        !sensorDock?.active && !demoActiva && !operacionDemo && !demoVirtual?.busy && !demoObserver?.busy && !demoBank?.blocked);
}
function nombresV20Validos(codigo){
    return ({1:['AVANZAR'],2:['RETROCEDER'],3:['GIRAR_PLATAFORMA_IZQUIERDA','GIRAR_IZQUIERDA'],4:['GIRAR_PLATAFORMA_DERECHA','GIRAR_DERECHA'],9:['EXCAVAR'],10:['DESCARGAR_PALA'],11:['GIRAR_VEHICULO_IZQUIERDA'],12:['GIRAR_VEHICULO_DERECHA']})[codigo]||[];
}
function estadoV20Disponible(d){
    return d?.version==='V20' && d.id_vehiculo===1 && d.disponible===true && d.habilitado===true &&
        d.vigilancia_activa===true && d.sesion_autorizada===true && d.bloqueado===false &&
        d.estado_control?.estado==='INACTIVO';
}
async function postCompradorV20(path,body,jwt,timeoutMs=500,keepalive=false){
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),timeoutMs);
    try {
        const r=await fetch(CONFIG.API_URL+'/v43'+path,{method:'POST',
            headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Bearer '+jwt},
            body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:ac.signal,keepalive});
        if(!r.ok)throw Error('HTTP '+r.status);
        return await r.json();
    } finally {clearTimeout(timer);}
}
async function alternarControl(){
    if(armado){desarmar('Control REAL desarmado por el comprador');return;}
    if(v20Consultando || !v20Disponible || !puedeArmarV20())return;
    v20Consultando=true;const sesion=token;
    pintarControles();
    try{
        const d=await compradorGET(rutaV20+'estado',sesion);
        if(sesion!==token || !puedeArmarV20() || !estadoV20Disponible(d))throw Error('AWS no autoriza movimiento V20');
        armado=true;paradaJoystickReal=null;
        v20EstadoUI.textContent='REAL autorizado por AWS · mantén pulsado; pose estimada por ACK';
        registrar('Control manual V20 autorizado; confirmación física no disponible');
    }catch(e){v20Disponible=false;armado=false;v20EstadoUI.textContent='REAL bloqueado: '+e.message;}
    finally{v20Consultando=false;pintarControles();}
}
function crearCoordinadorV20(){
    let run=null, stopping=null, demo=false;
    const c={
        catalogoListo:false,
        get habilitado(){return armado && !demo;},
        get enviando(){return Boolean(run);},
        get detencionEnCurso(){return stopping;},
        cargarCatalogo(rows){this.catalogoListo=rows.length===13 && rows.some(x=>x.codigo===13 && x.nombre.trim().toUpperCase()==='DETENER');},
        bloquear(){if(run){run.cancelado=true;clearTimeout(run.timer);}},
        establecerDemoActiva(v){demo=Boolean(v);if(demo&&armado)desarmar('DEMO excluye control manual V20');},
        finalizarBancoVoz(){},
        puedeBancoVoz(){return false;},
        extra(){return Promise.resolve(false);},
        mover(tipo,dir){
            const codigo=mapaCodigoV20[tipo]?.[dir];
            if(!codigo || run || stopping || !armado || demo || controlJoystick!==tipo ||
                !catalogo.some(x=>Number(x.codigo)===codigo && nombresV20Validos(codigo).includes(String(x.nombre).trim().toUpperCase()) && Number(x.activo)===1))return false;
            const r={jwt:token,codigo,tipo,dir,cancelado:false,timer:null,id:null,sec:0,intento:false};
            run=r;
            const vigente=()=>run===r && !r.cancelado && armado && !demo && token===r.jwt && sesionActiva() &&
                !document.hidden && document.hasFocus() && navigator.onLine && apiDisponible && !finalizando &&
                ws?.readyState===WebSocket.OPEN && gemeloPanel?.activo && gemeloPanel?.listo &&
                gemeloPanel.panel?.classList.contains('vista-activa') && controlJoystick===r.tipo;
            const verificarAck=(d,seq)=>d?.confirmacion_fisica===false && d.secuencia===seq &&
                /^[a-f0-9]{32}$/.test(d.identificador||'') && (!r.id||d.identificador===r.id) &&
                d.resultado?.id_vehiculo===1 && d.resultado?.codigo===r.codigo && d.resultado?.secuencia===seq &&
                d.resultado?.identificador===d.identificador && d.resultado?.publicado===true &&
                d.resultado?.acuse_esp8266===true && d.resultado?.confirmacion_fisica===false;
            const fallar=(motivo='Contexto de control no vigente')=>{if(run===r){const mensaje='V20 interrumpido: '+motivo;desarmar(mensaje);if(v20EstadoUI)v20EstadoUI.textContent=mensaje;}};
            const renovar=async()=>{
                if(!vigente()){fallar();return;}
                const inicio=performance.now();
                try{
                    const seq=r.sec+1;
                    const d=await postCompradorV20(rutaV20+'renovar',{identificador:r.id,secuencia:seq,codigo_comando:r.codigo},r.jwt,400);
                    if(!vigente()){fallar();return;}
                    if(!verificarAck(d,seq))throw Error('ACK inválido');
                    r.sec=seq;
                    r.timer=setTimeout(renovar,Math.max(0,200-(performance.now()-inicio)));
                }catch(e){fallar('renovar · '+(e?.name==='AbortError'?'tiempo de respuesta agotado':String(e?.message||'error').slice(0,120)));}
            };
            void(async()=>{
                let etapa='estado';
                try{
                    const inicioConsulta=performance.now();
                    const estado=await compradorGET(rutaV20+'estado',r.jwt,1500);
                    const consultaMs=Math.round(performance.now()-inicioConsulta);
                    registrar('V20 estado previo: '+consultaMs+' ms');
                    if(!vigente()){fallar('Gesto o contexto cancelado durante consulta de estado');return;}
                    if(consultaMs>1500){fallar('Consulta de estado superó 1500 ms');return;}
                    if(!estadoV20Disponible(estado))throw Error('Servidor no autoriza el inicio');
                    const id_pulsacion=crypto.randomUUID();
                    const solicitud={codigo_comando:r.codigo,id_pulsacion};
                    etapa='permiso-inicio';
                    const t=await postCompradorV20(rutaV20+'permiso-inicio',solicitud,r.jwt,400);
                    if(!vigente()){fallar();return;}
                    if(t?.confirmacion_fisica!==false || t.id_pulsacion!==id_pulsacion || t.codigo_comando!==r.codigo ||
                        !/^[a-f0-9]{32}$/.test(t.ticket_inicio||''))throw Error('Ticket inválido');
                    r.intento=true;
                    etapa='iniciar';
                    const d=await postCompradorV20(rutaV20+'iniciar',{...solicitud,ticket_inicio:t.ticket_inicio},r.jwt,500);
                    if(!vigente()){fallar();return;}
                    if(!verificarAck(d,0) || d.renovacion_ms!==200)throw Error('ACK inválido');
                    r.id=d.identificador;
                    gemeloPanel?.send('real-move',r.codigo);
                    r.timer=setTimeout(renovar,0);
                }catch(e){fallar(etapa+' · '+(e?.name==='AbortError'?'tiempo de respuesta agotado':String(e?.message||'error').slice(0,120)));}
            })();
            return true;
        },
        detener(){
            if(stopping)return stopping;
            const r=run;run=null;
            if(r){r.cancelado=true;clearTimeout(r.timer);}
            gemeloPanel?.stop();
            const jwt=r?.jwt||token;
            if(!jwt)return Promise.resolve(false);
            stopping=(async()=>{
                try{
                    if(r?.id)void postCompradorV20(rutaV20+'cancelar',{identificador:r.id},jwt,1000,true).catch(()=>{});
                    const d=await postCompradorV20('/usuario/vehiculos/1/ejecutar-comando',{codigo_comando:13,duracion_ms:1},jwt,6000,true);
                    if(d?.ejecutado!==true || d?.acuse_esp8266!==true || d?.confirmacion_fisica!==false ||
                        d.resultado?.id_vehiculo!==1 || d.resultado?.codigo!==13 || d.resultado?.acuse_esp8266!==true ||
                        d.resultado?.salidas_ordenadas_apagadas!==true || d.resultado?.confirmacion_fisica!==false)throw Error('STOP no confirmado');
                    registrar('STOP ACK recibido · parada eléctrica no confirmada');
                    return true;
                }catch{
                    armado=false;v20Disponible=false;controlJoystick=null;
                    if(v20EstadoUI)v20EstadoUI.textContent='STOP no confirmado: usa el corte físico.';
                    registrar('STOP no confirmado: corta alimentación del vehículo.');
                    return false;
                }finally{stopping=null;pintarControles();}
            })();
            return stopping;
        }
    };
    return c;
}

/* ==========================================
   CARGA DE MÓDULOS ES6
   ========================================== */

async function cargarModulos(){modulos={v20:true};coordinador=crearCoordinadorV20();if(catalogo.length)coordinador.cargarCatalogo(catalogo);pintarControles();}

/* ==========================================
   CONTROL DE LOS DOS JOYSTICKS
   ========================================== */


function instalarControlJoystick(id, tipo, idSalida) {
    const zona = $(id);
    const salida = $(idSalida);

    if (!zona) return;

    let puntero = null;
    let teclaActiva = null;
    let ultima = "neutral";
    let huboMovimiento = false;
    let paradaSolicitada = false;
    let turnoGesto = 0;

    function direccionEn(x, y) {
        const rect = zona.getBoundingClientRect();

        const dx = x - (rect.left + rect.width / 2);
        const dy = y - (rect.top + rect.height / 2);

        const radio =
            Math.min(rect.width, rect.height) / 2;

        if (
            radio <= 0 ||
            Math.hypot(dx, dy) < radio * 0.18
        ) {
            return "neutral";
        }

        return Math.abs(dx) > Math.abs(dy)
            ? (dx < 0 ? "izquierda" : "derecha")
            : (dy < 0 ? "arriba" : "abajo");
    }

    function actualizar(dir) {
        if (dir === ultima) return;

        // Si regresó al centro, el gesto queda
        // detenido hasta que se suelte.
        if (paradaSolicitada && dir !== "neutral") {
            return;
        }

        ultima = dir;
        const turno = ++turnoGesto;

        if (gemeloVirtual()) {
            if (!entradaVirtualLista() || controlJoystick !== tipo) return;
            if (dir === "neutral") {
                if (huboMovimiento) { paradaSolicitada = true; gemeloPanel.stop(); }
            } else { huboMovimiento = true; gemeloPanel.move(tipo, dir); }
            if (salida) salida.textContent = `${dir === "neutral" ? "NEUTRAL" : MAPA_DIRECCIONES[tipo][dir]} · VIRTUAL`;
            return;
        }

        if (
            !armado ||
            extraEnCurso ||
            !coordinador ||
            controlJoystick !== tipo
        ) {
            return;
        }

        if (dir === "neutral") {
            limpiarEspejo();
            // No enviar DETENER por hacer clic
            // en el centro sin mover nada.
            if (huboMovimiento && !paradaSolicitada) {
                paradaSolicitada = true;

                if (salida) {
                    salida.textContent =
                        "NEUTRAL · DETENER solicitado";
                }

                void solicitarParadaJoystick();
            }

            return;
        }

        if(huboMovimiento){paradaSolicitada=true;void solicitarParadaJoystick();if(salida)salida.textContent='Cambio de dirección: suelta y vuelve a pulsar';return;}
        const enviar = () => {
            if (gemeloActivo()) {
                if (estadoParadaJoystick() === 'listo') paradaJoystickReal = null;
                gemeloPanel.stop(); espejoEsperado = MAPA_DIRECCIONES[tipo][dir];
            }
            if (coordinador.mover(tipo, dir)) {
                huboMovimiento = true;
                if (salida) salida.textContent = `${MAPA_DIRECCIONES[tipo][dir]} · Solicitado`;
            } else {
                espejoEsperado = null;
                if (salida) salida.textContent = "Orden no aceptada · suelta y vuelve a pulsar";
            }
        };
        if (gemeloActivo() && estadoParadaJoystick() !== 'listo') {
            const actual = coordinador;
            const vigente = () => turnoGesto === turno && ultima === dir && !paradaSolicitada &&
                (puntero !== null || teclaActiva !== null) && controlJoystick === tipo &&
                armado && gemeloActivo() && gemeloPanel.listo && sesionActiva() && !document.hidden &&
                !demoActiva && !operacionDemo && !extraEnCurso && coordinador === actual &&
                actual.habilitado && ws?.readyState === WebSocket.OPEN;
            if (salida) salida.textContent = "Esperando DETENER · mantén pulsado";
            esperarParadaJoystick({vigente,estado:estadoParadaJoystick,ejecutar:enviar,
                avisar:()=>{if(salida)salida.textContent="DETENER pendiente · suelta y vuelve a pulsar";}});
            return;
        }
        enviar();
    }

    function soltar() {
        ++turnoGesto;
        if (
            puntero === null &&
            teclaActiva === null
        ) {
            return;
        }

        puntero = null;
        teclaActiva = null;
        ultima = "neutral";

        if (gemeloVirtual()) {
            if (controlJoystick === tipo) { controlJoystick = null; gemeloPanel.stop(); }
            huboMovimiento = false; paradaSolicitada = false;
            if (salida) salida.textContent = "NEUTRAL · VIRTUAL";
            return;
        }

        if (controlJoystick === tipo) {
            controlJoystick = null;
            limpiarEspejo();

            // DETENER solo una vez por gesto.
            if (
                armado &&
                coordinador &&
                huboMovimiento &&
                !paradaSolicitada
            ) {
                paradaSolicitada = true;

                void solicitarParadaJoystick();
            }

            if (salida) {
                salida.textContent = huboMovimiento
                    ? "NEUTRAL · DETENER solicitado"
                    : "NEUTRAL · Sin orden REST";
            }
        }

        huboMovimiento = false;
        paradaSolicitada = false;
    }

    zona.addEventListener("pointerdown", ev => {
        if (
            vozPanel?.activo ||
            (gemeloVirtual() ? !entradaVirtualLista() : !armado) ||
            extraEnCurso ||
            (
                controlJoystick &&
                controlJoystick !== tipo
            ) ||
            puntero !== null ||
            teclaActiva !== null
        ) {
            return;
        }

        ++turnoGesto;
        controlJoystick = tipo;
        puntero = ev.pointerId;
        if(armado){try{zona.setPointerCapture(ev.pointerId);}catch{soltar();return;}}

        ultima = "neutral";
        huboMovimiento = false;
        paradaSolicitada = false;

        actualizar(
            direccionEn(ev.clientX, ev.clientY)
        );
    });

    zona.addEventListener("pointermove", ev => {
        if (
            ev.pointerId === puntero &&
            controlJoystick === tipo
        ) {
            actualizar(
                direccionEn(ev.clientX, ev.clientY)
            );
        }
    });

    for (const evento of [
        "pointerup",
        "pointercancel",
        "lostpointercapture"
    ]) {
        zona.addEventListener(evento, ev => { if (puntero === ev.pointerId) soltar(); });
    }

    zona.addEventListener("keydown", ev => {
        if (gemeloActivo() && (ev.repeat || puntero !== null || (teclaActiva !== null && teclaActiva !== ev.key))) return;
        const mapa = {
            ArrowUp: "arriba",
            ArrowDown: "abajo",
            ArrowLeft: "izquierda",
            ArrowRight: "derecha"
        };

        if (
            !mapa[ev.key] ||
            vozPanel?.activo ||
            (gemeloVirtual() ? !entradaVirtualLista() : !armado) ||
            extraEnCurso ||
            (
                controlJoystick &&
                controlJoystick !== tipo
            )
        ) {
            return;
        }

        ev.preventDefault();

        controlJoystick = tipo;
        teclaActiva = ev.key;

        actualizar(mapa[ev.key]);
    });

    zona.addEventListener("keyup", ev => {
        if (ev.key === teclaActiva) {
            soltar();
        }
    });

    window.addEventListener("blur", soltar);
    window.addEventListener("pointerup",ev=>{if(ev.pointerId===puntero)soltar();});
    window.addEventListener("pointercancel",ev=>{if(ev.pointerId===puntero)soltar();});

    document.addEventListener(
        "visibilitychange",
        () => {
            if (document.hidden) {
                soltar();
            }
        }
    );
}


/* ==========================================
   BOTONES EXTRAS Y DETENER
   ========================================== */

function instalarExtras() {
    document.querySelectorAll(
        ".extras-mini-grid .btn-extra-mini"
    ).forEach((boton, i) => {
        boton.addEventListener(
            "click",
            async () => {
                if (vozPanel?.activo) return;
                if (gemeloVirtual()) {
                    if (gemeloListo()) { controlJoystick = null; if(i===3){demoVirtualUI?.show();}else gemeloPanel.extra(i); }
                    return;
                }
                if (
                    !armado ||
                    demoActiva ||
                    !coordinador ||
                    coordinador.enviando
                ) {
                    return;
                }

                const nombre =
                    NOMBRES_EXTRAS[i];

                if (nombre === "DEMO") {
                    // Abre las DEMO almacenadas.
                    // No activa accidentalmente
                    // el comando de hardware DEMO.

                    const tabDemo = [
                        ...document.querySelectorAll(
                            ".navegacion-armo button"
                        )
                    ].find(
                        b => b.textContent === "Demo"
                    );

                    tabDemo?.click();

                    registrar(
                        "Selecciona una DEMO almacenada para ejecutarla."
                    );

                } else {
                    extraEnCurso = true;

                    pintarControles();

                    try {
                        if (gemeloActivo()) espejoEsperado = nombre;
                        await coordinador.extra(nombre);
                    } finally {
                        extraEnCurso = false;
                        pintarControles();
                    }
                }
            }
        );
    });

    UI.btnDetener?.addEventListener(
        "click",
        () => { if(demoBank?.busy){void demoBank.cancel("DETENER del panel");return;} if (vozPanel?.activo) { void vozPanel.close("DETENER del panel"); return; } limpiarEspejo(); if (gemeloVirtual()) { controlJoystick = null; } else void detenerAhora(); }
    );

    UI.btnDemo?.addEventListener(
        "click",
        () => void ejecutarDemoSeleccionada()
    );

    UI.btnCancelar?.addEventListener(
        "click",
        () => void cancelarDemoActual()
    );
}

/* ==========================================
   DETENER
   ========================================== */

async function detenerAhora(){sensorDock?.close('DETENER');demoVirtual?.cancel();gemeloPanel?.stop();if(armado)desarmar('DETENER del panel');}

/* ==========================================
   CATÁLOGO REAL DE COMANDOS
   ========================================== */

function opcion(valor, nombre) {
    const nodo = document.createElement("option");

    nodo.value = String(valor);
    nodo.textContent = nombre;

    return nodo;
}

async function cargarCatalogos() {
    const version = versionSesion;

    try {
        const lista = await consultarLista(
            `/comandos/vehiculo/${CONFIG.VEHICULO}`
        );

        if (
            version !== versionSesion ||
            !sesionActiva()
        ) {
            return;
        }

        catalogo = lista.filter(
            c =>
                Number(c.activo) === 1 &&
                Number(c.id_vehiculo) === CONFIG.VEHICULO
        );

        coordinador?.cargarCatalogo(catalogo);

        const extras = [
            ...document.querySelectorAll(
                ".extras-mini-grid .btn-extra-mini"
            )
        ];

        extras.forEach((boton, i) => {
            const c = catalogo.find(
                c => c.nombre === NOMBRES_EXTRAS[i]
            );

            if (c) {
                boton.dataset.codigo =
                    String(c.codigo);

                boton.dataset.idComando =
                    String(c.id_comando);
            }
        });

        const stop = catalogo.find(
            c => c.nombre === "DETENER"
        );

        if (stop) {
            UI.btnDetener.dataset.idComando =
                String(stop.id_comando);
        }

        registrar(
            `Catálogo REST: ${catalogo.length} comandos activos.`
        );

        pintarControles();

    } catch (error) {
        if (version === versionSesion) {
            registrar(
                `Error consultando comandos: ${error.message}`
            );
        }
    }

    try {
        const lista = await consultarLista(
            `/demos/vehiculo/${CONFIG.VEHICULO}`
        );

        if (
            version !== versionSesion ||
            !sesionActiva()
        ) {
            return;
        }

        demos = lista.filter(
            d =>
                Number(d.activo) === 1 &&
                Number(d.id_vehiculo) === CONFIG.VEHICULO
        );

        selectDemo.replaceChildren(
            opcion(
                "",
                "-- Selecciona una DEMO --"
            ),
            ...demos.map(
                d => opcion(
                    d.id_demo,
                    String(d.nombre)
                )
            )
        );

        selectDemo.disabled =
            demos.length === 0;

        mensajeDemo.textContent =
            `${demos.length} DEMO activas disponibles.`;

        registrar(
            `Catálogo REST: ${demos.length} DEMO activas.`
        );

        pintarControles();

    } catch (error) {
        if (version === versionSesion) {
            mensajeDemo.textContent =
                `Error consultando DEMO: ${error.message}`;
        }
    }
}

/* ==========================================
   MOVIMIENTOS DE DEMO
   ========================================== */

async function consultarPasos() {
    const id = Number(selectDemo.value);

    const v = ++versionDemo;

    demoValida = false;

    resumenDemo.textContent = "";
    detalleDemo.textContent = "";

    pintarControles();

    if (
        !demos.some(
            d => Number(d.id_demo) === id
        )
    ) {
        mensajeDemo.textContent =
            "Selecciona una DEMO existente.";

        return;
    }

    mensajeDemo.textContent =
        "Consultando secuencia...";

    try {
        const lista = await consultarLista(
            `/demos/${id}/movimientos`
        );

        if (
            v !== versionDemo ||
            !sesionActiva()
        ) {
            return;
        }

        const pasos = lista
            .filter(
                p =>
                    Number.isInteger(
                        Number(p.orden)
                    )
            )
            .sort(
                (a, b) =>
                    Number(a.orden) -
                    Number(b.orden)
            );

        demoValida = pasos.length > 0;

        if (!demoValida) {
            mensajeDemo.textContent =
                "La DEMO seleccionada no tiene movimientos configurados.";

            return;
        }

        const total = pasos.reduce(
            (s, p) =>
                s +
                Number(p.duracion_ms || 0) +
                Number(p.pausa_ms || 0),
            0
        );

        mensajeDemo.textContent =
            `DEMO ${id}: secuencia verificada.`;

        resumenDemo.textContent =
            `${pasos.length} movimientos · ` +
            `${(total / 1000).toFixed(2)} s programados`;

        detalleDemo.textContent = pasos
            .map(
                p =>
                    `${p.orden}. ${p.comando ?? p.id_comando}`
            )
            .join(" · ");

    } catch (error) {
        if (v === versionDemo) {
            mensajeDemo.textContent =
                `Error: ${error.message}`;
        }
    } finally {
        pintarControles();
    }
}

/* ==========================================
   EJECUTAR DEMO
   ========================================== */

async function ejecutarDemoSeleccionada(){registrar('Usa DEMO dentro del gemelo digital para la reproducción virtual.');}

/* ==========================================
   CANCELAR DEMO
   ========================================== */

async function cancelarDemoActual(){demoVirtual?.cancel();gemeloPanel?.stop();}

/* ==========================================
   COMPROBACIÓN DE AWS
   ========================================== */

async function verificarAPI() {
    if (
        !sesionActiva() ||
        consultaAPIPendiente ||
        document.hidden
    ) {
        return;
    }

    consultaAPIPendiente = true;
    void estadoRDS();

    const v = versionSesion;

    indicador(
        UI.api,
        "Comprobando",
        COLOR.espera
    );

    try {
        const r = await fetchConTiempo("/");

        if (!r.ok) {
            throw new Error(
                `HTTP ${r.status}`
            );
        }

        if (v !== versionSesion) {
            return;
        }

        if (!apiDisponible) {
            registrar(
                "Servidor AWS: API disponible."
            );
        }

        apiDisponible = true;

        indicador(
            UI.api,
            "Disponible",
            COLOR.ok
        );

    } catch (_error) {
        if (v !== versionSesion) {
            return;
        }

        apiDisponible = false;

        indicador(
            UI.api,
            "No disponible",
            COLOR.error
        );

        desarmar(
            "Control bloqueado: API no disponible."
        );

    } finally {
        consultaAPIPendiente = false;
        pintarControles();
        if (apiDisponible && !armado && sesionActiva() && !document.hidden) void v20Refrescar?.();
    }
}

/* ==========================================
   ESTADO DE AMAZON RDS
   ========================================== */

let verificandoRDS = false;

async function estadoRDS() {
    if (!sesionActiva() || verificandoRDS ||
        UI.panel.classList.contains("oculto")) return;

    verificandoRDS = true;
    const sesion = token;

    indicador(UI.rds, "Comprobando", COLOR.espera);

    try {
        const datos = await compradorGET(
            "/usuario/vehiculos/1/comandos-permitidos"
        );

        ARMO45C.catalog(datos);

        if (sesion !== token || !sesionActiva()) return;

        indicador(UI.rds, "Disponible", COLOR.ok);
        UI.rds.title = "Consulta MySQL correcta mediante FastAPI";

    } catch (error) {
        if (sesion !== token || !sesionActiva()) return;

        indicador(UI.rds, "Sin verificar", COLOR.error);
        UI.rds.title = error.message;

    } finally {
        verificandoRDS = false;
    }
}

/* ==========================================
   WEBSOCKET WSS
   ========================================== */

function cancelarTimersWS() {
    clearTimeout(timerWS);
    clearTimeout(timerConexion);

    timerWS = null;
    timerConexion = null;
}

function cerrarWS() {
    cancelarTimersWS();

    const anterior = ws;

    ws = null;

    try {
        anterior?.close(
            1000,
            "Fin de sesión"
        );
    } catch (_error) {
        // No interrumpir el cierre.
    }

    indicador(
        UI.ws,
        "Desconectado",
        COLOR.error
    );
}

function reintentarWS() {
    if (
        finalizando ||
        !sesionActiva() ||
        timerWS !== null
    ) {
        return;
    }

    const demora = Math.min(
        2000 *
            (2 ** Math.min(reintentos++, 4)),
        30000
    );

    indicador(
        UI.ws,
        "Reconectando",
        COLOR.espera
    );

    timerWS = setTimeout(() => {
        timerWS = null;
        conectarWS();
    }, demora);
}

function conectarWS(){if(finalizando||!sesionActiva()||document.hidden||ws&&ws.readyState<2)return;let c;try{c=new WebSocket('wss://vehiculo-iot.duckdns.org/v43/ws/usuario/vehiculos/1');}catch{reintentarWS();return;}ws=c;indicador(UI.ws,'Conectando',COLOR.espera);c.addEventListener('open',()=>{if(ws!==c||!sesionActiva())return;c.send(JSON.stringify({token}));indicador(UI.ws,'Autenticando',COLOR.espera);});c.addEventListener('message',e=>{if(ws!==c||!sesionActiva())return;try{const d=JSON.parse(e.data);if(d.tipo!=='estado_comprador')return;reintentos=0;indicador(UI.ws,'En línea',COLOR.ok);pintarControles();registrar('WSS comprador: '+String(d.estado?.comando??'Sin estado registrado'));}catch{registrar('Evento WSS inválido');}});c.addEventListener('error',()=>{if(ws===c)indicador(UI.ws,'Error',COLOR.error);});c.addEventListener('close',()=>{if(ws!==c)return;ws=null;if(armado)desarmar('WSS desconectado');indicador(UI.ws,'Desconectado',COLOR.error);reintentarWS();});}

/* ==========================================
   EVENTOS WEBSOCKET
   ========================================== */

function procesarEvento(datos) {
    if (
        !datos ||
        typeof datos !== "object" ||
        Array.isArray(datos)
    ) {
        return;
    }

    demoBank?.event(datos);
    demoObserver?.event(datos);
    const tipo =
        typeof datos.tipo === "string"
            ? datos.tipo
            : "evento";

    if (tipo === "estado_inicial") {
        registrar(
            "WSS: estado inicial recibido."
        );

    } else if (
        tipo === "movimiento_individual"
    ) {
        const m = datos.movimiento || {};
        reflejarWSS(datos);

        registrar(
            `Evento WSS: ${String(m.comando ?? "Desconocido")} ` +
            `(código ${String(m.codigo ?? "N/D")}).`
        );

    } else if (
        tipo.toLowerCase().includes("demo")
    ) {
        registrar(
            `Evento WSS de DEMO: ${tipo}.`
        );

        const fin =
            /finaliz|termin|cancel|complet/i.test(tipo);

        if (fin && demoActiva) {
            demoActiva = false;

            coordinador?.establecerDemoActiva(
                false
            );

            desarmar(
                "DEMO terminada; habilita control nuevamente."
            );
        }

    } else {
        registrar(
            `Evento WSS: ${tipo}.`
        );
    }

    // El evento WSS confirma publicación,
    // no ejecución física.
}

/* ==========================================
   COMPROBACIONES PERIÓDICAS
   ========================================== */

function iniciarServicios() {
    estadoRDS();

    void verificarAPI();

    timerAPI = setInterval(
        () => void verificarAPI(),
        CONFIG.API_INTERVALO
    );

    conectarWS();

    timerSesion = setInterval(() => {
        if (!sesionActiva()) {
            void cerrarSesion(
                "Sesión expirada: inicia sesión nuevamente."
            );
        }
    }, 1000);
}

/* ==========================================
   MOSTRAR PANEL
   ========================================== */

function mostrarPanel() {
    UI.login.classList.add("oculto");

    UI.panel.classList.remove("oculto");

    indicador(
        UI.jwt,
        "Activa",
        COLOR.ok
    );

    UI.monitor.replaceChildren();

    registrar(
        "Sesión iniciada. Control REST deshabilitado por seguridad."
    );

    finalizando = false;
    versionSesion++;

    armado = false;
    demoActiva = false;

    iniciarServicios();

    void cargarCatalogos();

    pintarControles();
}

/* ==========================================
   LOGIN JWT
   ========================================== */

async function iniciarSesion(evento){evento.preventDefault();location.replace('index.html');}

/* ==========================================
   CERRAR SESIÓN
   ========================================== */

async function cerrarSesion(){if(finalizando)return;if(armado)desarmar('Cierre de sesión');finalizando=true;sensorDock?.close('Sesión cerrada');demoVirtual?.cancel();gemeloPanel?.stop();if(vozPanel?.activo)void vozPanel.close('Cierre de sesión');clearInterval(timerAPI);clearInterval(timerSesion);cerrarWS();token=null;vence=0;location.replace('index.html');}

/* ==========================================
   INICIALIZACIÓN
   ========================================== */

function inicializar() {
    configurarNavegacion();
    if (typeof window.ArmoPanelGemelo === 'function') {
        gemeloPanel = new window.ArmoPanelGemelo({
            canOpen: () => sesionActiva() && !armado && !demoActiva && !operacionDemo && !extraEnCurso && !controlJoystick && !coordinador?.enviando && !coordinador?.detencionEnCurso,
            onChange: () => { controlJoystick = null; if (armado && (!gemeloPanel.activo || !gemeloPanel.listo)) desarmar("Visor cerrado o no disponible; control bloqueado."); else pintarControles(); }
        });
    }

    if(gemeloPanel&&window.ArmoSensorDock){
      sensorDock=new window.ArmoSensorDock({
        panel:gemeloPanel.panel,
        canUse:()=>Boolean(sesionActiva()&&!finalizando&&!armado&&!document.hidden&&document.hasFocus()&&gemeloPanel.activo&&gemeloPanel.listo&&gemeloPanel.mode==='virtual'&&gemeloPanel.panel.classList.contains('vista-activa')&&gemeloPanel.panel.getClientRects().length&&apiDisponible&&navigator.onLine&&ws?.readyState===WebSocket.OPEN&&coordinador?.catalogoListo&&!controlJoystick&&!extraEnCurso&&!vozPanel?.activo&&!demoActiva&&!operacionDemo&&!demoVirtual?.busy&&!demoObserver?.busy&&!demoBank?.blocked),
        allowed:code=>catalogo.some(c=>Number(c.codigo)===code&&Number(c.activo)===1),
        send:code=>code===13?gemeloPanel.stop():gemeloPanel.send('move',code),
        stop:()=>gemeloPanel.stop(), changed:()=>pintarControles(),log:registrar
      });
    }
    // V3.8.2a: reproducción virtual y observación WSS de solo lectura.
    if (gemeloPanel) void Promise.all([import('./gemelo-digital/demo-almacenada.mjs'),import('./gemelo-digital/demo-wss.mjs'),import('./gemelo-digital/demo-banco.mjs'),import('./voz/src/demo-cancel-panel.js')]).then(([{StoredDemo},{DemoWssObserver},{DemoBank},{DemoCancelPanel}])=>{
        const base=()=>Boolean(!sensorDock?.active&&gemeloVirtual()&&gemeloPanel.listo&&gemeloPanel.mode==='virtual'&&sesionActiva()&&!finalizando&&!document.hidden&&gemeloPanel.panel.classList.contains('vista-activa')&&gemeloPanel.panel.getClientRects().length&&!vozPanel?.activo&&!controlJoystick&&!extraEnCurso&&!demoActiva&&!operacionDemo&&!coordinador?.enviando&&!coordinador?.detencionEnCurso);
        const available=()=>base()&&document.hasFocus()&&!demoObserver?.busy&&!demoBank?.blocked;
        // El observador puede esperar eventos con otra ventana visible en primer plano.
        // No permite movimiento físico ni envía comandos al servidor.
        const observeAvailable=()=>false;
        const bankAvailable=()=>false;
        const box=document.createElement('div');box.hidden=true;box.style.cssText='display:none;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;margin:4px 0';
        const select=document.createElement('select');select.setAttribute('aria-label','DEMO almacenada');
        const run=document.createElement('button');run.type='button';run.textContent='Ejecutar virtual';
        const observe=document.createElement('button');observe.type='button';observe.textContent='Observar WSS';observe.title='Solo lectura: no ejecuta ni cancela DEMO en AWS';
        const reset=document.createElement('button');reset.type='button';reset.textContent='Reiniciar escenario virtual';reset.title='Restablece pose y velocidad solo en el visor; no envía órdenes a AWS';
        const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancelar DEMO';
        const execute=document.createElement('button');execute.type='button';execute.textContent='Ejecutar DEMO en AWS · banco';
        const mode=document.createElement('select');mode.setAttribute('aria-label','Modalidad de banco AWS');
        for(const [value,label] of [['','Selecciona modalidad de banco'],['disconnected','Banco AWS sin hardware'],['shadow','Banco AWS · ESP8266 sombra (solo USB)']]){const opt=document.createElement('option');opt.value=value;opt.textContent=label;mode.append(opt);}
        const consent=document.createElement('input');consent.type='checkbox';
        const consentText=document.createTextNode('');
        const modeValid=()=>mode.value==='disconnected'||(mode.value==='shadow'&&[1,3,4].includes(Number(select.value)));
        const clearConsent=()=>{consent.checked=false;};
        const confirmLabel=document.createElement('label');confirmLabel.style.cssText='flex-basis:100%;font-size:12px';confirmLabel.append(consent,consentText);
        const status=document.createElement('span');status.setAttribute('role','status');box.append(select,run,observe,mode,execute,cancel,reset,status,confirmLabel);gemeloPanel.button.parentElement.after(box);
        for(const element of [observe,mode,execute,confirmLabel])element.style.setProperty("display","none","important");
        let shown=false;let cancelVoice=null;
        const shared={load:id=>consultarLista('/demos/'+id+'/movimientos'),catalog:()=>catalogo,send:(type,code)=>gemeloPanel.send(type,code),stop:()=>gemeloPanel.stop(),changed:()=>pintarControles(),status:msg=>{status.textContent=msg;registrar(msg);cancelVoice?.paint();}};
        demoVirtual=new StoredDemo({available,...shared});
        demoObserver=new DemoWssObserver({available:observeAvailable,...shared,status:msg=>{shared.status(msg);if(demoObserver.state==='idle')demoBank?.observationEnded(msg);}});
        demoBank=new DemoBank({available:bankAvailable,observer:demoObserver,getState:async()=>{throw Error('Banco bloqueado');},execute:async()=>{throw Error('Banco bloqueado');},cancelRemote:async()=>{throw Error('Banco bloqueado');},sendStop:async()=>{throw Error('Banco bloqueado');},viewStop:()=>gemeloPanel.stop(),changed:()=>pintarControles(),status:shared.status});
        // V3.8.3c: cancelación por voz exclusiva, no habilita el panel de movimiento.
        const cancellationTarget=()=>{
            if(!shown||!base()||!document.hasFocus()||!token||!apiDisponible||!navigator.onLine)return null;
            const r=demoBank.run;
            if(r&&r.issued&&r.accepted&&!r.aborted&&!r.completed&&!r.finishing&&!demoBank.uncertain&&bankAvailable())return {kind:'bank',run:r,session:token};
            if(!demoBank.blocked&&demoVirtual.busy&&available())return {kind:'virtual',run:demoVirtual.generation,session:token};
            return null;
        };
        cancelVoice=new DemoCancelPanel({parent:box,target:cancellationTarget,log:registrar,cancel:t=>{
            const current=cancellationTarget();
            if(!current||current.kind!==t.kind||current.run!==t.run||current.session!==t.session)return;
            if(t.kind==='bank')void demoBank.cancel('Cancelación por voz confirmada');
            else demoVirtual.cancel('DEMO virtual cancelada por voz');
        }});
        demoVirtualUI={show(){if(!available()||demoVirtual.busy||demoObserver.busy)return;shown=true;select.replaceChildren(...demos.map(d=>opcion(d.id_demo,String(d.nombre))));status.textContent=demos.length?'Selecciona DEMO · virtual':'No hay DEMOS activas';this.paint();},paint(){
            if(demoVirtual.busy&&!available())demoVirtual.cancel('DEMO virtual interrumpida');
            if(demoObserver.busy&&!observeAvailable())demoObserver.cancel('WSS: observación interrumpida; solo visor detenido');
            demoBank.check();
            if(!base()&&!demoBank.busy){shown=false;mode.value='';clearConsent();}
            const busy=demoVirtual.busy||demoObserver.busy||demoBank.busy;
            box.hidden=!shown;box.style.display=shown?'flex':'none';run.disabled=!available()||busy||!select.value;observe.disabled=!observeAvailable()||demoBank.blocked||busy||!select.value;select.disabled=busy;cancel.disabled=!busy;cancel.textContent=demoBank.busy?'Cancelar DEMO AWS':demoObserver.busy?'Detener visor (no AWS)':'Cancelar DEMO';
            mode.disabled=busy||demoBank.uncertain;
            const shadowMode=mode.value==='shadow';
            consentText.textContent=shadowMode?' Confirmo V3.9.5d.1 SOLO OBSERVACION cargado, ESP8266 solo por USB, registros 74HC595, control del juguete, batería y actuadores físicamente desconectados; ningún otro dispositivo con actuadores escucha el vehículo 1 ni otro cliente escribe órdenes. Autorizar D'+(select.value||'?')+' en serie. AWS registra órdenes reales.':' Confirmo batería, actuadores y ESP8266 físicamente desconectados, ningún otro cliente escribiendo órdenes; el banco registra datos en AWS.';
            confirmLabel.hidden=!mode.value;
            consent.disabled=busy||demoBank.uncertain||!modeValid();
            execute.textContent=shadowMode?'Ejecutar DEMO en AWS · sombra':'Ejecutar DEMO en AWS · banco';
            execute.disabled=!bankAvailable()||demoBank.blocked||busy||!select.value||!modeValid()||!consent.checked;
            reset.disabled=!available()||busy||Boolean(demoBank.blocked);
            cancelVoice.paint();
        }};
        demoVirtualUI.fromVoice=({row,destination,until,session})=>{
            if(!Number.isFinite(until)||performance.now()>=until||!session||session!==token||!available()||vozPanel?.activo||vozPanel?.closing||demoVirtual.busy||demoObserver.busy||demoBank.blocked||!apiDisponible||!navigator.onLine){registrar('Voz DEMO: transferencia rechazada; condiciones cambiaron');return false;}
            const current=demos.filter(d=>Number(d.id_demo)===row.id_demo&&Number(d.activo)===1&&Number(d.id_vehiculo)===CONFIG.VEHICULO&&d.nombre===row.nombre);
            if(current.length!==1||destination!=='demo-virtual'){registrar('Voz DEMO: catálogo cambió; actualizar sesión');return false;}
            demoVirtualUI.show();select.value=String(row.id_demo);mode.value='';clearConsent();demoVirtualUI.paint();
            if(!shown||Number(select.value)!==row.id_demo)return false;
            if(destination==='demo-virtual'){void demoVirtual.start(row.id_demo);return true;}
            shared.status('Voz: DEMO seleccionada · elige modalidad de banco AWS y confirma las condiciones; no se ha enviado movimiento');return true;
        };
        const selected=()=>{const id=Number(select.value);return demos.some(d=>Number(d.id_demo)===id)?id:0;};
        consent.onchange=()=>demoVirtualUI.paint();mode.onchange=()=>{clearConsent();demoVirtualUI.paint();};select.onchange=()=>{clearConsent();demoVirtualUI.paint();};run.onclick=()=>{const id=selected();if(id&&available()&&!demoObserver.busy)void demoVirtual.start(id);};
        observe.onclick=()=>{const id=selected();if(id&&observeAvailable()&&!demoVirtual.busy&&!demoBank.blocked)void demoObserver.arm(id);};
        execute.onclick=()=>{
            const id=selected(),stops=catalogo.filter(c=>Number(c.codigo)===13&&Number(c.id_vehiculo)===CONFIG.VEHICULO&&Number(c.activo)===1);
            if(!id||!bankAvailable()||demoObserver.busy||demoVirtual.busy||demoBank.blocked||!modeValid()||!consent.checked||stops.length!==1)return;
            const selectedMode=mode.value;clearConsent();void demoBank.start({id,stopId:Number(stops[0].id_comando),jwt:token,consent:true,mode:selectedMode});
        };
        const canReset=()=>shown&&available()&&!demoVirtual.busy&&!demoObserver.busy&&!demoBank.busy&&!demoBank.blocked;
        reset.onclick=()=>{
            if(!canReset())return;
            if(!window.confirm('¿Reiniciar únicamente el escenario virtual? Se restablecerán posición, giro, brazos, velocidad y extras. No se enviarán órdenes a AWS.'))return;
            if(!canReset())return;
            consent.checked=false;demoVirtualUI.paint();
            if(!gemeloPanel.send('reset-virtual',13))shared.status('Reinicio virtual rechazado: visor no disponible');
        };
        gemeloPanel.onVirtualReset=ok=>{if(canReset())shared.status(ok?'Escenario virtual reiniciado · pose inicial · velocidad normal':'Reinicio virtual rechazado: visor ocupado o en modo real');};
        cancel.onclick=()=>{if(demoBank.busy)void demoBank.cancel();else if(demoObserver.busy)demoObserver.cancel();else demoVirtual.cancel();};
        window.addEventListener('blur',()=>{consent.checked=false;if(demoBank.busy)void demoBank.cancel('Pérdida de foco');demoVirtual.cancel('DEMO virtual: pérdida de foco');if(demoObserver.state==='running')demoObserver.cancel('WSS: pérdida de foco durante reproducción; solo visor detenido');});
        document.addEventListener('visibilitychange',()=>{if(document.hidden){clearConsent();if(demoBank.busy)void demoBank.cancel('Pantalla oculta');demoVirtual.cancel('DEMO virtual: pantalla oculta');demoObserver.cancel('WSS: pantalla oculta; solo visor detenido');}});
        window.addEventListener('pagehide',()=>{clearConsent();if(demoBank.busy)void demoBank.cancel('Página cerrada');demoVirtual.cancel('DEMO virtual: página cerrada');demoObserver.cancel('WSS: página cerrada');});window.addEventListener('offline',()=>{clearConsent();if(demoBank.busy)void demoBank.cancel('Sin red');demoVirtual.cancel('DEMO virtual: sin red');demoObserver.cancel('WSS: sin red; solo visor detenido');});
        gemeloPanel.onDemoInterrupted=reason=>{const detail=typeof reason==='string'&&reason?reason.slice(0,180):'motivo no informado';registrar('Visor interrumpido: '+detail);if(demoBank.busy)void demoBank.cancel('Visor interrumpido: '+detail);demoVirtual.cancel('DEMO virtual: visor interrumpido · '+detail);demoObserver.cancel('WSS: visor interrumpido; solo visor detenido · '+detail);};pintarControles();
    }).catch(e=>registrar('DEMO virtual/WSS no disponible: '+e.message));

    // V3.7.1: virtual o banco exclusivo; no autoriza operación física.
    if (gemeloPanel) {
        void import('./voz/control-panel.js').then(({ArmoVoicePanel}) => {
            const online = () => navigator.onLine;
            const eligible = () => {
                const base = !sensorDock?.active && !demoBank?.blocked && gemeloPanel.activo && gemeloPanel.listo && sesionActiva() && !finalizando &&
                    gemeloPanel.panel.classList.contains('vista-activa') && gemeloPanel.panel.getClientRects().length &&
                    !controlJoystick && !extraEnCurso && !demoActiva && !operacionDemo && !document.hidden && apiDisponible && online() && coordinador?.catalogoListo;
                if (!base) return false;
                if (vozPanel?.bank) return armado && gemeloPanel.mode === 'real' && coordinador.bancoVoz && !bloqueoVozIncierto;
                if (armado) return !vozPanel?.activo && !bloqueoVozIncierto && gemeloPanel.mode === 'real' && coordinador.puedeBancoVoz?.() === true;
                return gemeloPanel.mode === 'virtual' && gemeloListo();
            };
            vozPanel = new ArmoVoicePanel({
                loadDemos: () => consultarLista("/demos/vehiculo/"+CONFIG.VEHICULO),
                demoReady: () => Boolean(demoVirtualUI?.fromVoice && !armado && !demoBank?.blocked && !demoObserver?.busy && !demoVirtual?.busy),
                handoffDemo: data => demoVirtualUI?.fromVoice(data),
                bar: gemeloPanel.button.parentElement,
                eligible,
                mode: () => armado ? 'bench' : 'virtual',
                token: () => sesionActiva() ? token : '',
                catalog: () => catalogo,
                online,
                cancelBank: reason => desarmar("Banco de voz cancelado: " + reason),
                startBank: () => false,
                sendBank: async () => {throw Error('Banco bloqueado');},
                finishBank: uncertain => {
                    bloqueoVozIncierto ||= Boolean(uncertain || coordinador?.enviando || coordinador?.detencionEnCurso);
                    armado = false; controlJoystick = null; paradaJoystickReal = null; limpiarEspejo();
                    coordinador?.finalizarBancoVoz();
                    if (bloqueoVozIncierto) registrar('STOP incierto: mantener hardware desconectado y revisar estado REST/WSS. No rearmar.');
                },
                view: code => {
                    if (code === 13) return gemeloPanel.stop();
                    if (!vozPanel?.activo || !eligible()) return false;
                    const bank = Boolean(vozPanel.bank);
                    if ([1,2,3,4,9,10,11,12].includes(code)) return gemeloPanel.send(bank?'real-move':'move',code);
                    if ([5,6,7].includes(code) || (!bank && code===8)) return gemeloPanel.send('extra',code);
                    return false;
                },
                onChange: pintarControles,
                log: registrar
            });
            vozPanel.dialog.querySelector('option[value="demo-bank"]')?.remove();
            pintarControles();
        }).catch(error => registrar('Voz no disponible: '+error.message));
    }

    construirSelectorDemo();

    instalarControlJoystick(
        "joystick",
        "direccion",
        "direccionActual"
    );

    instalarControlJoystick(
        "joystickBrazo",
        "brazo",
        "brazoActual"
    );

    instalarExtras();

    estadoRDS();
    pintarControles();

    void cargarModulos();

    UI.form.addEventListener(
        "submit",
        iniciarSesion
    );

    UI.salir.addEventListener(
        "click",
        () => void cerrarSesion()
    );

    document.addEventListener(
        "visibilitychange",
        () => {
            if (!sesionActiva()) return;

            if (document.hidden) {
                if (armado && coordinador && !coordinador.bancoVoz) {
                    void coordinador.detener({
                        forzar: true
                    });
                }

                desarmar(
                    "Control bloqueado al ocultar la pestaña."
                );

            } else {
                void verificarAPI();
                conectarWS();
            }
        }
    );

    window.addEventListener(
        "offline",
        () => {
            apiDisponible = false;

            indicador(
                UI.api,
                "No disponible",
                COLOR.error
            );

            indicador(
                UI.ws,
                "Desconectado",
                COLOR.error
            );

            desarmar(
                "Control bloqueado: sin red."
            );
        }
    );

    window.addEventListener(
        "online",
        () => {
            if (sesionActiva()) {
                void verificarAPI();
                conectarWS();
            }
        }
    );
}

// Consultas autenticadas v43. Las órdenes manuales usan exclusivamente V20 y STOP.
async function compradorGET(path, jwt=token, timeoutMs=10000){
    if(!jwt || !sesionActiva())throw Error('Sesión vencida');
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),timeoutMs);
    try{const r=await fetch('https://vehiculo-iot.duckdns.org/v43'+path,{headers:{Accept:'application/json',Authorization:'Bearer '+jwt},cache:'no-store',redirect:'error',signal:ac.signal});
      if(!r.ok)throw Error('API comprador HTTP '+r.status);return await r.json();
    }finally{clearTimeout(timer);}
}
async function comprobarAsignacion45c(){
    const rows=await compradorGET('/usuario/mis-vehiculos');
    if(!Array.isArray(rows)||!rows.some(x=>Number(x.id_vehiculo)===1))throw Error('El vehículo ARMO 970 no está asignado a esta sesión.');
}
async function arranque45c(){
    document.body.classList.add('control-comprador-lock');
    const entrada=ARMO45C.take(sessionStorage);
    if(!entrada){location.replace('index.html');return;}
    token=entrada.token;vence=entrada.expires;entrada.token='';
    try{
      await comprobarAsignacion45c();
      inicializar();
      mostrarPanel();
      document.body.classList.remove('control-comprador-lock');
      const back=document.createElement('button');back.type='button';back.textContent='← Mis vehículos / Monitoreo';back.className='armo-back45c';
      back.addEventListener('click',()=>{if(armado)desarmar('Salir del control');try{ARMO45C.back(sessionStorage,token,vence);gemeloPanel?.stop();cerrarWS();location.replace('comprador.html'+(back.dataset.monitor==='1'?'?vista=monitor':''));}catch{void cerrarSesion();}});
      UI.salir.before(back);
      const top=document.createElement('nav');top.className='armo-top45c';top.setAttribute('aria-label','Comprador');const a=document.createElement('strong');a.textContent='CONTROL';const m=document.createElement('button');m.type='button';m.textContent='MONITOREO';m.onclick=()=>{back.dataset.monitor='1';back.click();};top.append(a,m);document.body.prepend(top);
      gemeloPanel?.open();
      window.addEventListener('pageshow',e=>{if(e.persisted)location.replace('index.html');});
      window.addEventListener('pagehide',()=>{if(armado)desarmar('Página cerrada');gemeloPanel?.stop();cerrarWS();});
    }catch(e){token=null;vence=0;document.body.textContent='No se pudo abrir el control autorizado: '+e.message+' ';const a=document.createElement('a');a.href='index.html';a.textContent='Volver al login';document.body.append(a);document.body.classList.remove('control-comprador-lock');}
}

void arranque45c();
