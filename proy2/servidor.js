const dns = require('dns');
dns.setDefaultResultOrder('ipv4first'); // 🔥 SOLUCIÓN AL ERROR ENETUNREACH (IPv6)

const mqtt = require('mqtt');
const { Pool } = require('pg');
const express = require('express');
const session = require('express-session');
const fs = require('fs');
const path = require('path');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const multer = require('multer');

const app = express();

// ==========================================
// 0. MOTOR DE WHATSAPP
// ==========================================
console.log('Iniciando motor de WhatsApp...');
const clienteWP = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: { args: ['--no-sandbox', '--disable-setuid-sandbox'] }
});

clienteWP.on('qr', (qr) => {
    console.log('\n📱 ESCANEA ESTE CÓDIGO QR CON WHATSAPP:');
    qrcode.generate(qr, {small: true});
});
clienteWP.on('ready', () => console.log('🟢 [OK] ¡BOT DE WHATSAPP CONECTADO!'));
clienteWP.initialize();

// --- 1. Configuración de Sesiones ---
app.use(express.urlencoded({ extended: true })); 
app.use(session({
    secret: 'tesis-gondola-super-secreta',
    resave: false,
    saveUninitialized: false
}));

// --- MIDDLEWARES DE SEGURIDAD ---
const protegerRuta = (req, res, next) => {
    if (req.session.logeado) next(); 
    else res.redirect('/login'); 
};

const soloSuperAdmin = (req, res, next) => {
    if (req.session.rol === 'superadmin') next();
    else res.send('<script>alert("⛔ Acceso denegado. Privilegios insuficientes."); window.location.href="/panel";</script>');
};

// --- 2. Crear carpetas y Configurar Subida de Fotos ---
const dirFotos = path.join(__dirname, 'fotos');
if (!fs.existsSync(dirFotos)) fs.mkdirSync(dirFotos);
const dirPublic = path.join(__dirname, 'public');
if (!fs.existsSync(dirPublic)) fs.mkdirSync(dirPublic);

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, dirFotos);
    },
    filename: function (req, file, cb) {
        cb(null, 'estudiante_' + Date.now() + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// ==========================================
// 3. BASE DE DATOS (PostgreSQL)
// ==========================================
const db = new Pool({ user: 'postgres', host: 'localhost', database: 'proy2', password: 'admin123', port: 5432 });

db.on('error', (err, client) => {
    console.error('⚠️ Error inesperado de PostgreSQL:', err.message);
});

// ==========================================
// 🔥 LÓGICAS MATEMÁTICAS (GEOCERCAS Y DESVÍOS) 🔥
// ==========================================
let notificacionesCerca = {}; 
let ultimasAlertas = {}; // Control Anti-Spam (Enfriamiento de 5 min)

function calcularDistanciaMetros(lat1, lon1, lat2, lon2) {
    const R = 6371e3; 
    const radLat1 = lat1 * Math.PI/180;
    const radLat2 = lat2 * Math.PI/180;
    const deltaLat = (lat2-lat1) * Math.PI/180;
    const deltaLon = (lon2-lon1) * Math.PI/180;
    const a = Math.sin(deltaLat/2) * Math.sin(deltaLat/2) + Math.cos(radLat1) * Math.cos(radLat2) * Math.sin(deltaLon/2) * Math.sin(deltaLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

function distToSegment(pLat, pLng, vLat, vLng, wLat, wLng) {
    const cosLat = Math.cos(pLat * Math.PI / 180);
    const px = pLng * cosLat; const py = pLat;
    const vx = vLng * cosLat; const vy = vLat;
    const wx = wLng * cosLat; const wy = wLat;

    const l2 = (vx - wx)**2 + (vy - wy)**2;
    if (l2 === 0) return calcularDistanciaMetros(pLat, pLng, vLat, vLng);
    
    let t = ((px - vx) * (wx - vx) + (py - vy) * (wy - vy)) / l2;
    t = Math.max(0, Math.min(1, t));
    
    const projX = vx + t * (wx - vx);
    const projY = vy + t * (wy - vy);
    
    const finalLng = projX / cosLat;
    const finalLat = projY;
    
    return calcularDistanciaMetros(pLat, pLng, finalLat, finalLng);
}

// Ruta Oficial de Simulación (Obrajes - Alta Precisión 63 puntos)
const RUTA_ESPERADA_COORDENADAS = [
    [-16.526295, -68.105190], [-16.526290, -68.105367], [-16.526352, -68.105550], [-16.526621, -68.105781],
    [-16.526668, -68.105875], [-16.526634, -68.105934], [-16.526556, -68.106045], [-16.526435, -68.106261],
    [-16.526329, -68.106485], [-16.526091, -68.106319], [-16.525995, -68.105979], [-16.525945, -68.105632],
    [-16.525837, -68.105179], [-16.525618, -68.104744], [-16.525318, -68.104196], [-16.525128, -68.103631],
    [-16.524889, -68.103183], [-16.524563, -68.103440], [-16.524579, -68.103985], [-16.524735, -68.105031],
    [-16.524591, -68.105853], [-16.524344, -68.106474], [-16.524168, -68.106175], [-16.523885, -68.105042],
    [-16.524122, -68.104152], [-16.522727, -68.104178], [-16.520119, -68.104310], [-16.520201, -68.104936],
    [-16.520226, -68.105667], [-16.520256, -68.106430], [-16.520352, -68.107298], [-16.520294, -68.108034],
    [-16.520274, -68.108933], [-16.520301, -68.109715], [-16.520362, -68.109919], [-16.519370, -68.109662],
    [-16.518809, -68.109691], [-16.517755, -68.110351], [-16.517351, -68.110542], [-16.517458, -68.109880],
    [-16.518115, -68.109769], [-16.518617, -68.109576], [-16.518787, -68.109728], [-16.519531, -68.109742],
    [-16.520412, -68.109963], [-16.520686, -68.110286], [-16.519773, -68.111204], [-16.520560, -68.112096],
    [-16.520087, -68.112896], [-16.519749, -68.113378], [-16.518603, -68.113504], [-16.517624, -68.113594],
    [-16.517013, -68.113385], [-16.516060, -68.113389], [-16.515200, -68.113325], [-16.514518, -68.113459],
    [-16.513848, -68.113325], [-16.513310, -68.113858], [-16.513579, -68.114153], [-16.513738, -68.114508],
    [-16.514139, -68.114475], [-16.514121, -68.113945], [-16.514637, -68.113947]
];

function enviarAlertaPadres(gondola_id, mensajeTexto) {
    db.query(`
        SELECT DISTINCT u.telefono 
        FROM estudiantes e 
        JOIN usuarios u ON e.padre_id = u.id 
        WHERE e.gondola_id = $1 AND u.telefono IS NOT NULL
    `, [gondola_id], (err, res) => {
        if (res && res.rows.length > 0) {
            res.rows.forEach(padre => {
                let tel = padre.telefono.trim();
                if (tel !== '') clienteWP.sendMessage(`591${tel}@c.us`, mensajeTexto).catch(()=>{});
            });
        }
    });
}

// ==========================================
// 4. RECEPCIÓN DE GPS VÍA MQTT
// ==========================================
const cliente = mqtt.connect('mqtt://broker.hivemq.com');

cliente.on('connect', () => {
    console.log('☁️  [OK] Conectado a MQTT.');
    cliente.subscribe('tesis/colegio/+/gps'); 
});

cliente.on('error', (err) => console.log('❌ Error MQTT:', err));
cliente.on('offline', () => console.log('⚠️ MQTT Desconectado (Posible bloqueo de red)'));

cliente.on('message', (topic, mensaje) => {
    try {
        const d = JSON.parse(mensaje.toString());
        let partesTopic = topic.split('/');
        let identificador = partesTopic[2]; 
        let gondola_id = identificador === 'gondola1' ? 1 : (identificador === 'gondola2' ? 2 : 1);
        
        let velActual = d.vel || 0;
        let latActual = d.lat;
        let lngActual = d.lng;
        let ahora = Date.now();
        let limiteVelocidad = 40; // KM/H Urbano
        let limiteDesvio = 300; // METROS

        // 1. Guardar ruta
        db.query("INSERT INTO historial_rutas (latitud, longitud, velocidad, gondola_id) VALUES ($1, $2, $3, $4)", [latActual, lngActual, velActual, gondola_id])
            .catch(e => console.log("Error BD Ruta:", e.message));

        // 2. Control de Velocidad (>40 km/h) -> ALERTA A LOS PADRES
        if (velActual > limiteVelocidad) {
            let keyVel = 'vel_' + gondola_id;
            if (!ultimasAlertas[keyVel] || (ahora - ultimasAlertas[keyVel] > 5 * 60000)) { // Cooldown 5 min
                ultimasAlertas[keyVel] = ahora;
                console.log(`🚨 ALERTA: Góndola ${gondola_id} superó velocidad permitida (${velActual} km/h)`);
                enviarAlertaPadres(gondola_id, `🚨 *ALERTA DE SEGURIDAD*\n\nEstimado padre/tutor, le informamos que la Góndola ${gondola_id} ha superado el límite de velocidad urbano permitido. Registrando *${velActual} km/h*.\n\nPor favor, monitorice el panel.`);
            }
        }

        // 3. Control de Salida de Ruta -> ALERTA A LOS PADRES
        let distanciaMinima = Infinity;
        for (let i = 0; i < RUTA_ESPERADA_COORDENADAS.length - 1; i++) {
            let dSeg = distToSegment(latActual, lngActual, RUTA_ESPERADA_COORDENADAS[i][0], RUTA_ESPERADA_COORDENADAS[i][1], RUTA_ESPERADA_COORDENADAS[i+1][0], RUTA_ESPERADA_COORDENADAS[i+1][1]);
            if (dSeg < distanciaMinima) distanciaMinima = dSeg;
        }

        if (distanciaMinima > limiteDesvio) {
            let keyRut = 'ruta_' + gondola_id;
            if (!ultimasAlertas[keyRut] || (ahora - ultimasAlertas[keyRut] > 5 * 60000)) { // Cooldown 5 min
                ultimasAlertas[keyRut] = ahora;
                console.log(`⚠️ ALERTA: Góndola ${gondola_id} fuera de ruta (Desvío de ${Math.round(distanciaMinima)}m)`);
                enviarAlertaPadres(gondola_id, `⚠️ *ALERTA DE DESVÍO*\n\nEstimado padre/tutor, la Góndola ${gondola_id} se ha desviado de su ruta habitual por aprox. *${Math.round(distanciaMinima)} metros*.\n\n📍 Ver ubicación actual: http://maps.google.com/maps?q=${latActual},${lngActual}`);
            }
        }

        // 4. Geocercas a Domicilios
        let hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
        db.query(`SELECT e.id, e.nombre, e.casa_lat, e.casa_lng, u.telefono FROM estudiantes e JOIN usuarios u ON e.padre_id = u.id WHERE e.gondola_id = $1 AND e.casa_lat IS NOT NULL`, [gondola_id], (err, resEst) => {
            if(resEst && resEst.rows.length > 0) {
                resEst.rows.forEach(est => {
                    let distancia = calcularDistanciaMetros(latActual, lngActual, est.casa_lat, est.casa_lng);
                    let llaveNotificacion = `${est.id}_${hoy}`;

                    if (distancia <= 100 && !notificacionesCerca[llaveNotificacion]) {
                        notificacionesCerca[llaveNotificacion] = true; 
                        let horaBo = new Date().toLocaleTimeString('es-BO', { timeZone: 'America/La_Paz', hour12: false });
                        let msj = `⚠️ *Aviso de Proximidad*\n\nEstimado padre/tutor de *${est.nombre}*, la góndola se encuentra a menos de 100 metros de su domicilio.\n\nPor favor, prepárese para la recepción.\n🕐 Hora: ${horaBo}`;
                        
                        if(est.telefono && est.telefono.trim() !== '') {
                            let numeroMio = `591${est.telefono.trim()}@c.us`;
                            clienteWP.sendMessage(numeroMio, msj).catch(()=>{});
                        }
                    }
                });
            }
        });
    } catch (e) {
        console.log("Error procesando GPS MQTT:", e.message);
    }
});

// ==========================================
// 5. ARCHIVOS ESTÁTICOS
// ==========================================
app.use('/fotos', express.static(dirFotos)); 
app.use('/assets', express.static(dirPublic)); 

app.post('/upload', express.raw({ type: 'image/jpeg', limit: '10mb' }), (req, res) => {
    fs.writeFileSync(path.join(dirFotos, 'ultima_captura.jpg'), req.body);
    res.send("Foto Guardada");
});

// ==========================================
// 6. SISTEMA DE LOGIN INTELIGENTE
// ==========================================
app.get('/', (req, res) => res.redirect('/login'));

app.get('/login', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <title>Plataforma de Supervisión de Góndolas - U.E. Americano Obrajes</title>
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <link rel="icon" type="image/png" href="/assets/logo.png">
            <style>
                body { background: #e9ecef; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; font-family: sans-serif; }
                .login-box { background: white; padding: 40px; border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,0.15); width: 90%; max-width: 400px; text-align: center; border-top: 6px solid #cc0000; box-sizing: border-box;}
                .login-box img { height: 100px; object-fit: contain; margin-bottom: 10px; }
                input { width: 100%; padding: 14px; margin: 10px 0; border: 1px solid #ccc; border-radius: 5px; box-sizing: border-box; font-size: 16px;}
                button { width: 100%; padding: 14px; background: #cc0000; color: white; border: none; border-radius: 5px; font-weight: bold; font-size: 16px; cursor:pointer;}
            </style>
        </head>
        <body>
            <div class="login-box">
                <img src="/assets/logo.png" onerror="this.src='https://via.placeholder.com/150/cc0000/fff?text=LOGO'">
                <h2 style="color: #cc0000; margin: 0;">U.E. AMERICANO OBRAJES</h2>
                <h4 style="color: #666; margin-top: 0; margin-bottom: 20px;">Plataforma de Supervisión de Góndolas</h4>
                <form action="/login" method="POST">
                    <input type="text" name="usuario" placeholder="Usuario" required autocomplete="off">
                    <input type="password" name="password" placeholder="Contraseña" required>
                    <button type="submit">INGRESAR</button>
                </form>
            </div>
        </body>
        </html>
    `);
});

app.post('/login', (req, res) => {
    const { usuario, password } = req.body;
    db.query("SELECT * FROM usuarios WHERE usuario = $1 AND password = $2", [usuario, password], (err, result) => {
        if (result && result.rows.length > 0) {
            let u = result.rows[0];
            req.session.logeado = true; 
            req.session.usuario_id = u.id;
            req.session.usuario = u.usuario;
            req.session.rol = u.rol; 
            
            if (u.rol === 'chofer') {
                req.session.gondola_activa = u.gondola_id;
                res.redirect('/chofer'); 
            } else if (u.rol === 'padre') {
                db.query("SELECT gondola_id FROM estudiantes WHERE padre_id = $1 LIMIT 1", [u.id], (errE, resE) => {
                    if (resE && resE.rows.length > 0) {
                        req.session.gondola_activa = resE.rows[0].gondola_id;
                        res.redirect('/panel');
                    } else {
                        res.redirect('/mis-hijos'); 
                    }
                });
            } else {
                res.redirect('/seleccionar-gondola'); 
            }
        } else {
            res.send('<script>alert("❌ Credenciales incorrectas."); window.location.href="/login";</script>');
        }
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy(); 
    res.redirect('/login');
});

// ==========================================
// 6.5 SELECTOR DE GÓNDOLAS (ADMIN / OPERADOR)
// ==========================================
app.get('/seleccionar-gondola', protegerRuta, (req, res) => {
    if (req.session.rol === 'chofer' || req.session.rol === 'padre') return res.redirect('/');

    db.query("SELECT * FROM gondolas ORDER BY id ASC", (err, result) => {
        let botones = result.rows.map(g => `
            <form action="/set-gondola" method="POST" style="margin-bottom:15px;">
                <input type="hidden" name="gondola_id" value="${g.id}">
                <button type="submit" style="width:100%; padding:15px; background:white; color:#cc0000; border:2px solid #cc0000; border-radius:5px; font-weight:bold; font-size:16px; cursor:pointer; transition:0.3s;" onmouseover="this.style.background='#cc0000'; this.style.color='white';" onmouseout="this.style.background='white'; this.style.color='#cc0000';">🚍 Monitorear ${g.nombre}</button>
            </form>
        `).join('');

        res.send(`
            <!DOCTYPE html>
            <html lang="es">
            <head>
                <title>Seleccionar Ruta - U.E. Americano Obrajes</title>
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <link rel="icon" type="image/png" href="/assets/logo.png">
                <style>
                    body { background: #e9ecef; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; font-family: sans-serif; }
                    .card { background: white; padding: 40px; border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,0.15); width: 90%; max-width: 400px; text-align: center; border-top: 6px solid #cc0000; box-sizing: border-box;}
                </style>
            </head>
            <body>
                <div class="card">
                    <img src="/assets/logo.png" style="height:80px; margin-bottom:20px;" onerror="this.style.display='none'">
                    <h2 style="color:#cc0000;margin-top:0;">SELECCIONE RUTA</h2>
                    <p style="color:#666;margin-bottom:20px;">¿Qué góndola desea monitorear hoy?</p>
                    ${botones}
                    <br>
                    <a href="/logout" style="color:#666; text-decoration:underline;">Cerrar Sesión</a>
                </div>
            </body>
            </html>
        `);
    });
});

app.post('/set-gondola', protegerRuta, (req, res) => {
    req.session.gondola_activa = req.body.gondola_id;
    res.redirect('/panel');
});

// ==========================================
// 7. MÓDULO DEL CHOFER
// ==========================================
app.get('/chofer', protegerRuta, (req, res) => {
    if (req.session.rol !== 'chofer') return res.redirect('/panel');

    db.query("SELECT * FROM gondolas WHERE id = $1", [req.session.gondola_activa], (errG, resG) => {
        let gondolaInfo = resG && resG.rows.length > 0 ? resG.rows[0] : {};

        let fechaBolivia = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
        
        let localTime = new Date(new Date().toLocaleString("en-US", {timeZone: "America/La_Paz"}));
        let currentH = localTime.getHours();
        let currentM = localTime.getMinutes();
        let turnoActual = currentH < 12 ? 'ida' : 'vuelta';

        let timerHtml = '';
        let btnIniciarDisabled = gondolaInfo.estado_ruta ? 'disabled' : '';
        let btnFinalizarDisabled = !gondolaInfo.estado_ruta ? 'disabled' : '';
        let opacityIniciar = gondolaInfo.estado_ruta ? '0.5' : '1';
        let opacityFinalizar = !gondolaInfo.estado_ruta ? '0.5' : '1';
        let cursorIniciar = gondolaInfo.estado_ruta ? 'not-allowed' : 'pointer';
        let cursorFinalizar = !gondolaInfo.estado_ruta ? 'not-allowed' : 'pointer';

        if (gondolaInfo.estado_ruta && gondolaInfo.inicio_ruta) {
            let inicioMs = new Date(gondolaInfo.inicio_ruta).getTime();
            let horaInicioStr = new Date(gondolaInfo.inicio_ruta).toLocaleTimeString('es-BO', { timeZone: 'America/La_Paz' });
            timerHtml = `
                <div style="background:#d4edda; color:#155724; padding:15px; border-radius:8px; border:1px solid #c3e6cb; margin-bottom:20px; display:flex; justify-content:space-between; align-items:center; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                    <div style="flex:1;">
                        <h3 style="margin:0; font-size:15px;">🟢 RUTA EN PROGRESO</h3>
                        <p style="margin:5px 0 0 0; font-size:12px; color:#155724;">Inició a las: <b>${horaInicioStr}</b></p>
                    </div>
                    <div style="display:flex; flex-direction:column; align-items:flex-end;">
                        <div style="font-size:11px; text-transform:uppercase; font-weight:bold; letter-spacing:1px; margin-bottom: 4px;">Tiempo</div>
                        <div style="font-size:20px; font-weight:bold; font-family:monospace; background:white; padding:3px 8px; border-radius:5px; border:1px solid #c3e6cb;" id="live-timer-chofer">00:00:00</div>
                    </div>
                </div>
                <script>
                    let startMsChofer = ${inicioMs};
                    setInterval(() => {
                        let nowMs = new Date().getTime();
                        let diffSecs = Math.floor((nowMs - startMsChofer) / 1000);
                        if(diffSecs < 0) diffSecs = 0;
                        let h = String(Math.floor(diffSecs / 3600)).padStart(2, '0');
                        let m = String(Math.floor((diffSecs % 3600) / 60)).padStart(2, '0');
                        let s = String(diffSecs % 60).padStart(2, '0');
                        let timerEl = document.getElementById('live-timer-chofer');
                        if(timerEl) timerEl.innerText = h + ':' + m + ':' + s;
                    }, 1000);
                </script>
            `;
        }

        db.query(`
            SELECT e.id, e.nombre, e.curso, e.foto, a.estado, a.hora, p.turno as permiso_turno
            FROM estudiantes e 
            LEFT JOIN asistencia a ON e.id = a.estudiante_id AND a.fecha = $1 
            LEFT JOIN permisos p ON e.id = p.estudiante_id AND p.fecha = $1
            WHERE e.gondola_id = $2
            ORDER BY e.curso, e.nombre
        `, [fechaBolivia, req.session.gondola_activa], (err, result) => {
            let filas = result ? result.rows : [];
            let listaHtml = filas.map(est => {
                
                let tienePermiso = false;
                if (est.permiso_turno) {
                    if (est.permiso_turno === 'ambos') tienePermiso = true;
                    else if (est.permiso_turno === 'ida' && turnoActual === 'ida') tienePermiso = true;
                    else if (est.permiso_turno === 'vuelta' && turnoActual === 'vuelta') tienePermiso = true;
                }

                let imagenSrc = est.foto ? est.foto : 'https://via.placeholder.com/60/ccc/fff?text=👦';
                let contenidoBotones = '';
                let estadoTexto = '';

                if (tienePermiso) {
                    estadoTexto = '⚠️ Aviso: No usará la góndola';
                    contenidoBotones = `
                        <div style="background: #e2e3e5; color: #383d41; width:100%; padding:15px; border-radius:5px; font-weight:bold; font-size:14px; text-align:center; border: 2px solid #d6d8db;">
                            🚫 ESTUDIANTE NO TOMARÁ LA GÓNDOLA
                        </div>
                    `;
                } else {
                    let btnSubioActivo = est.estado === 'subio';
                    let btnNoSubioActivo = est.estado === 'no_subio';

                    let extraSubio = '';
                    let extraNoSubio = '';
                    let txtSubio = '🟢 ENTRÓ';
                    let txtNoSubio = '🔴 BAJÓ / FUERA';

                    if (est.estado && est.hora) {
                        let [hDB, mDB] = est.hora.split(':').map(Number);
                        let minsDB = hDB * 60 + mDB;
                        let minsNow = currentH * 60 + currentM;
                        let diff = minsNow - minsDB;
                        if (diff < 0) diff += 1440; 

                        if (diff < 60) {
                            if (est.estado === 'subio') {
                                extraSubio = 'disabled';
                                txtSubio = '⏳ ENTRÓ (Bloq. 1h)';
                                btnSubioActivo = false;
                            } else if (est.estado === 'no_subio') {
                                extraNoSubio = 'disabled';
                                txtNoSubio = '⏳ BAJÓ (Bloq. 1h)';
                                btnNoSubioActivo = false;
                            }
                        }
                    }

                    let cssSubio = (extraSubio) ? 'background: #b5dab9; color: #fff; cursor: not-allowed;' : (btnSubioActivo ? 'background: #28a745; color: white; border: 2px solid #1e7e34;' : 'background: #e9ecef; color: #555; border: 2px solid #ccc;');
                    let cssNoSubio = (extraNoSubio) ? 'background: #f1b0b7; color: #fff; cursor: not-allowed;' : (btnNoSubioActivo ? 'background: #dc3545; color: white; border: 2px solid #bd2130;' : 'background: #e9ecef; color: #555; border: 2px solid #ccc;');

                    estadoTexto = btnSubioActivo ? '🟢 Adentro de la Góndola' : (btnNoSubioActivo ? '🔴 Fuera de la Góndola' : '⚪ Sin Reporte');

                    contenidoBotones = `
                        <form action="/marcar-asistencia" method="POST" style="flex: 1;">
                            <input type="hidden" name="estudiante_id" value="${est.id}">
                            <input type="hidden" name="estado" value="subio">
                            <button type="submit" ${extraSubio} style="${cssSubio} width:100%; padding:15px; border-radius:5px; font-weight:bold; font-size:14px; ${!extraSubio ? 'cursor:pointer;' : ''}">${txtSubio}</button>
                        </form>
                        <form action="/marcar-asistencia" method="POST" style="flex: 1;">
                            <input type="hidden" name="estudiante_id" value="${est.id}">
                            <input type="hidden" name="estado" value="no_subio">
                            <button type="submit" ${extraNoSubio} style="${cssNoSubio} width:100%; padding:15px; border-radius:5px; font-weight:bold; font-size:14px; ${!extraNoSubio ? 'cursor:pointer;' : ''}">${txtNoSubio}</button>
                        </form>
                    `;
                }

                return `
                    <div style="background: white; padding: 15px; margin-bottom: 15px; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                            <div style="display: flex; gap: 15px; align-items: center;">
                                <img src="${imagenSrc}" style="width: 60px; height: 60px; border-radius: 50%; object-fit: cover; border: 2px solid #cc0000;">
                                <div>
                                    <h3 style="margin: 0; font-size:18px; color: #333;">${est.nombre}</h3>
                                    <p style="margin: 0; color: #777; font-size:13px;">${est.curso}</p>
                                </div>
                            </div>
                            <div style="font-size: 14px; font-weight: bold; text-align:right;">${estadoTexto}</div>
                        </div>
                        <div style="display: flex; gap: 10px;">
                            ${contenidoBotones}
                        </div>
                    </div>
                `;
            }).join('');

            db.query("SELECT latitud, longitud FROM historial_rutas WHERE gondola_id = $1 ORDER BY id DESC LIMIT 1", [req.session.gondola_activa], (errGPS, resGPS) => {
                let ultimaLat = -16.5263; 
                let ultimaLng = -68.1051;
                if (resGPS && resGPS.rows.length > 0) {
                    ultimaLat = resGPS.rows[0].latitud;
                    ultimaLng = resGPS.rows[0].longitud;
                }

                res.send(`
                    <!DOCTYPE html>
                    <html lang="es">
                    <head>
                        <title>Control Chofer - U.E. Americano Obrajes</title>
                        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
                        <link rel="icon" type="image/png" href="/assets/logo.png">
                        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
                        <style>body { background: #f4f4f4; margin: 0; font-family: sans-serif; padding-bottom: 20px;} </style>
                    </head>
                    <body>
                        <div style="background: #cc0000; color: white; padding: 15px; text-align: center; position: sticky; top: 0; z-index: 100; box-shadow: 0 2px 5px rgba(0,0,0,0.2);">
                            <h2 style="margin:0;">🚌 Góndola ${req.session.gondola_activa}</h2>
                            <p style="margin: 5px 0 0 0; font-size: 14px;">Fecha: ${new Date().toLocaleDateString('es-BO', {timeZone: 'America/La_Paz'})} - Turno: ${turnoActual.toUpperCase()}</p>
                            <a href="/logout" style="color:white; text-decoration:underline; font-size:14px; display:block; margin-top:10px;">Cerrar sesión</a>
                        </div>
                        
                        <div style="padding: 15px;">
                            ${timerHtml}

                            <div style="background: white; padding: 10px; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.1); margin-bottom: 20px;">
                                <h3 style="margin:0 0 10px 0; font-size:15px; color:#cc0000;">📍 Guía de Ruta</h3>
                                <div id="mapaChofer" style="height: 250px; border-radius: 5px; border: 1px solid #ccc; z-index:1;"></div>
                            </div>

                            <div style="display: flex; gap: 10px; margin-bottom: 20px; background: white; padding: 15px; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);">
                                <form action="/estado-ruta" method="POST" style="flex: 1;" onsubmit="return ${gondolaInfo.estado_ruta ? 'false' : "confirm('¿Seguro que deseas INICIAR la ruta? Se enviará un WhatsApp a todos los padres de esta góndola.')"};">
                                    <input type="hidden" name="accion" value="iniciar">
                                    <button type="submit" ${btnIniciarDisabled} style="background:#28a745; color:white; border:none; width:100%; padding:15px; border-radius:5px; font-weight:bold; font-size:14px; opacity:${opacityIniciar}; cursor:${cursorIniciar};">🟢 INICIAR RUTA</button>
                                </form>
                                <form action="/estado-ruta" method="POST" style="flex: 1;" onsubmit="return ${!gondolaInfo.estado_ruta ? 'false' : "confirm('¿Seguro que deseas FINALIZAR la ruta? Se enviará un WhatsApp a todos los padres.')"};">
                                    <input type="hidden" name="accion" value="finalizar">
                                    <button type="submit" ${btnFinalizarDisabled} style="background:#dc3545; color:white; border:none; width:100%; padding:15px; border-radius:5px; font-weight:bold; font-size:14px; opacity:${opacityFinalizar}; cursor:${cursorFinalizar};">🔴 FINALIZAR RUTA</button>
                                </form>
                            </div>

                            ${listaHtml || '<p style="text-align:center;">No hay estudiantes asignados a esta góndola.</p>'}
                        </div>

                        <script>
                            var mapCh = L.map('mapaChofer').setView([${ultimaLat}, ${ultimaLng}], 15);
                            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(mapCh);
                            
                            L.marker([${ultimaLat}, ${ultimaLng}]).addTo(mapCh).bindPopup('<b>Tú estás aquí</b>').openPopup();

                            var rutaEsperada = [
                                [-16.526295, -68.105190], [-16.526290, -68.105367], [-16.526352, -68.105550], [-16.526621, -68.105781],
                                [-16.526668, -68.105875], [-16.526634, -68.105934], [-16.526556, -68.106045], [-16.526435, -68.106261],
                                [-16.526329, -68.106485], [-16.526091, -68.106319], [-16.525995, -68.105979], [-16.525945, -68.105632],
                                [-16.525837, -68.105179], [-16.525618, -68.104744], [-16.525318, -68.104196], [-16.525128, -68.103631],
                                [-16.524889, -68.103183], [-16.524563, -68.103440], [-16.524579, -68.103985], [-16.524735, -68.105031],
                                [-16.524591, -68.105853], [-16.524344, -68.106474], [-16.524168, -68.106175], [-16.523885, -68.105042],
                                [-16.524122, -68.104152], [-16.522727, -68.104178], [-16.520119, -68.104310], [-16.520201, -68.104936],
                                [-16.520226, -68.105667], [-16.520256, -68.106430], [-16.520352, -68.107298], [-16.520294, -68.108034],
                                [-16.520274, -68.108933], [-16.520301, -68.109715], [-16.520362, -68.109919], [-16.519370, -68.109662],
                                [-16.518809, -68.109691], [-16.517755, -68.110351], [-16.517351, -68.110542], [-16.517458, -68.109880],
                                [-16.518115, -68.109769], [-16.518617, -68.109576], [-16.518787, -68.109728], [-16.519531, -68.109742],
                                [-16.520412, -68.109963], [-16.520686, -68.110286], [-16.519773, -68.111204], [-16.520560, -68.112096],
                                [-16.520087, -68.112896], [-16.519749, -68.113378], [-16.518603, -68.113504], [-16.517624, -68.113594],
                                [-16.517013, -68.113385], [-16.516060, -68.113389], [-16.515200, -68.113325], [-16.514518, -68.113459],
                                [-16.513848, -68.113325], [-16.513310, -68.113858], [-16.513579, -68.114153], [-16.513738, -68.114508],
                                [-16.514139, -68.114475], [-16.514121, -68.113945], [-16.514637, -68.113947]
                            ];
                            
                            L.polyline(rutaEsperada, {
                                color: '#8e44ad',     
                                weight: 5,             
                                dashArray: '10, 10',   
                                opacity: 0.8,
                                lineCap: 'round'
                            }).addTo(mapCh).bindPopup('Ruta Esperada');
                        </script>
                    </body>
                    </html>
                `);
            });
        });
    });
});

app.post('/marcar-asistencia', protegerRuta, (req, res) => {
    if (req.session.rol !== 'chofer') return res.redirect('/panel');
    const { estudiante_id, estado } = req.body;
    
    let fechaBolivia = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' }); 
    let horaBolivia = new Date().toLocaleTimeString('es-BO', { timeZone: 'America/La_Paz', hour12: false }); 

    db.query("SELECT estado, hora FROM asistencia WHERE estudiante_id = $1 AND fecha = $2", [estudiante_id, fechaBolivia], (err, resCheck) => {
        
        if (resCheck && resCheck.rows.length > 0) {
            let asis = resCheck.rows[0];
            
            if (asis.estado === estado && asis.hora) {
                let [h1, m1] = asis.hora.split(':').map(Number);
                let [h2, m2] = horaBolivia.split(':').map(Number);

                let min1 = h1 * 60 + m1;
                let min2 = h2 * 60 + m2;
                let diffMins = min2 - min1;
                if (diffMins < 0) diffMins += 1440; 

                if (diffMins < 60) {
                    return res.send(`<script>alert("⏳ ESPERA: Ya reportaste este estado hace menos de 1 hora. Evita duplicar mensajes."); window.location.href="/chofer";</script>`);
                }
            }
        }

        db.query(`
            INSERT INTO asistencia (estudiante_id, estado, fecha, hora) 
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (estudiante_id, fecha) 
            DO UPDATE SET estado = EXCLUDED.estado, hora = EXCLUDED.hora
        `, [estudiante_id, estado, fechaBolivia, horaBolivia], () => {
            
            db.query("INSERT INTO historial_asistencia (estudiante_id, estado, fecha, hora) VALUES ($1, $2, $3, $4)", 
            [estudiante_id, estado, fechaBolivia, horaBolivia], () => {

                db.query("SELECT e.nombre, u.telefono FROM estudiantes e JOIN usuarios u ON e.padre_id = u.id WHERE e.id = $1", [estudiante_id], (err, resDB) => {
                    if(resDB && resDB.rows.length > 0 && resDB.rows[0].telefono) {
                        let tel = resDB.rows[0].telefono;
                        let nom = resDB.rows[0].nombre;
                        
                        let msjEstado = estado === 'subio' 
                            ? 'ha ABORDADO la unidad y se encuentra *adentro de la góndola* 🟢' 
                            : 'ha DESCENDIDO de la unidad y se encuentra *fuera de la góndola* 🔴';
                        
                        if(tel && tel.trim() !== '') {
                            let numeroFormateado = `591${tel.trim()}@c.us`;
                            let mensajeWhatsApp = `🚌 *U.E. Americano Obrajes - Góndola ${req.session.gondola_activa}*\n\nEstimado padre/tutor, le informamos que el estudiante *${nom}* ${msjEstado}.\n\n🕐 Hora del reporte: ${horaBolivia}`;
                            clienteWP.sendMessage(numeroFormateado, mensajeWhatsApp).catch(()=>{});
                        }
                    }
                    res.redirect('/chofer');
                });
            });
        });
    });
});

app.post('/estado-ruta', protegerRuta, (req, res) => {
    if (req.session.rol !== 'chofer') return res.redirect('/panel');
    let accion = req.body.accion;
    let gondola_id = req.session.gondola_activa;

    if (accion === 'iniciar') {
        db.query("UPDATE gondolas SET estado_ruta = true, inicio_ruta = CURRENT_TIMESTAMP WHERE id = $1", [gondola_id], () => {
            db.query("INSERT INTO viajes (gondola_id, inicio) VALUES ($1, CURRENT_TIMESTAMP)", [gondola_id], () => {
                enviarAvisosRutaBase('iniciar', gondola_id, res);
            });
        });
    } else {
        db.query("UPDATE gondolas SET estado_ruta = false WHERE id = $1", [gondola_id], () => {
            db.query("UPDATE viajes SET fin = CURRENT_TIMESTAMP WHERE gondola_id = $1 AND fin IS NULL", [gondola_id], () => {
                enviarAvisosRutaBase('finalizar', gondola_id, res);
            });
        });
    }
});

function enviarAvisosRutaBase(accion, gondola_id, res) {
    db.query(`
        SELECT DISTINCT u.telefono 
        FROM estudiantes e 
        JOIN usuarios u ON e.padre_id = u.id 
        WHERE e.gondola_id = $1 AND u.telefono IS NOT NULL
    `, [gondola_id], (err, result) => {
        if (result && result.rows.length > 0) {
            let mensaje = accion === 'iniciar' 
                ? `🚌 *AVISO U.E. Americano Obrajes*\n\nEstimados padres de familia, les informamos que la *Góndola ${gondola_id}* acaba de *INICIAR* su recorrido.\n\n📍 Pueden monitorear el trayecto en vivo desde el Portal Familiar.`
                : `🚌 *AVISO U.E. Americano Obrajes*\n\nEstimados padres de familia, la *Góndola ${gondola_id}* ha *FINALIZADO* su recorrido con éxito.\n\nQue tengan un excelente día.`;
            
            result.rows.forEach(fila => {
                let tel = fila.telefono.trim();
                if (tel !== '') {
                    let numeroFormateado = `591${tel}@c.us`;
                    clienteWP.sendMessage(numeroFormateado, mensaje).catch(e => console.log("Error WhatsApp:", e.message));
                }
            });
        }
        res.redirect('/chofer');
    });
}

// ==========================================
// 8. PORTAL DE PADRES 
// ==========================================
app.get('/mis-hijos', protegerRuta, (req, res) => {
    if (req.session.rol !== 'padre') return res.redirect('/');
    let fechaHoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });

    db.query(`
        SELECT e.id, e.nombre, e.curso, e.edad, e.telefono_nino, e.casa_lat, e.casa_lng, e.foto, e.gondola_id, g.nombre as nombre_gondola, a.estado, a.hora, p.turno as permiso_turno 
        FROM estudiantes e 
        LEFT JOIN gondolas g ON e.gondola_id = g.id
        LEFT JOIN asistencia a ON e.id = a.estudiante_id AND a.fecha = $1 
        LEFT JOIN permisos p ON e.id = p.estudiante_id AND p.fecha = $1
        WHERE e.padre_id = $2
        ORDER BY e.id ASC
    `, [fechaHoy, req.session.usuario_id], (err, result) => {
        let hijos = result ? result.rows : [];
        let listaHijos = hijos.map(h => {
            let badge = h.estado === 'subio' ? '<span style="background:#28a745; color:white; padding:5px 10px; border-radius:15px; font-size:12px;">🟢 Adentro</span>' : 
                        (h.estado === 'no_subio' ? '<span style="background:#dc3545; color:white; padding:5px 10px; border-radius:15px; font-size:12px;">🔴 Fuera</span>' : 
                        '<span style="background:#6c757d; color:white; padding:5px 10px; border-radius:15px; font-size:12px;">⏳ Esperando...</span>');
            
            let imagenSrc = h.foto ? h.foto : 'https://via.placeholder.com/50/ccc/fff?text=👦';

            let alertaPermiso = '';
            if (h.permiso_turno) {
                alertaPermiso = `<div style="background:#e2e3e5; color:#383d41; padding:5px; border-radius:5px; font-size:12px; margin-top:10px; text-align:center;"><b>⚠️ Aviso:</b> Has notificado que no tomará la góndola en el turno: <b>${h.permiso_turno.toUpperCase()}</b></div>`;
            }

            let datosHijo = JSON.stringify({
                id: h.id, 
                nombre: h.nombre, 
                curso: h.curso, 
                edad: h.edad, 
                telefono_nino: h.telefono_nino, 
                gondola_id: h.gondola_id,
                casa_lat: h.casa_lat,
                casa_lng: h.casa_lng
            }).replace(/'/g, "'");

            return `
                <div style="background: white; padding: 15px; border-radius: 8px; border-left: 4px solid #cc0000; box-shadow: 0 2px 5px rgba(0,0,0,0.05); margin-bottom: 10px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                        <div style="display:flex; gap:15px; align-items:center;">
                            <img src="${imagenSrc}" style="width: 50px; height: 50px; border-radius: 50%; object-fit: cover; border: 2px solid #eee;">
                            <div>
                                <h3 style="margin: 0 0 5px 0; color: #333;">${h.nombre}</h3>
                                <p style="margin: 0; color: #666; font-size: 14px;">Asignado a: <b>${h.nombre_gondola || 'Ninguna'}</b></p>
                            </div>
                        </div>
                        <div style="display:flex; gap:5px; flex-direction:column; align-items:flex-end;">
                            <div style="display:flex; gap:10px;">
                                <button onclick='abrirModalEditarHijo(${datosHijo})' style="background:none; border:none; color:#007bff; cursor:pointer; font-size:14px; font-weight:bold; padding:0;">✏️ Editar</button>
                                <form action="/padres/delete-hijo" method="POST" style="margin:0;" onsubmit="return confirm('¿Estás seguro de que deseas ELIMINAR a este estudiante de forma permanente?');">
                                    <input type="hidden" name="id" value="${h.id}">
                                    <button type="submit" style="background:none; border:none; color:#dc3545; cursor:pointer; font-size:14px; font-weight:bold; padding:0;">🗑️ Eliminar</button>
                                </form>
                            </div>
                            <button onclick='abrirModalPermiso(${h.id}, "${h.nombre}")' style="background:#ffc107; border:none; color:#333; cursor:pointer; font-size:12px; font-weight:bold; padding:4px 8px; border-radius:4px; margin-top:5px;">⚠️ Aviso de No Uso</button>
                        </div>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">
                        <div>${badge}</div>
                        <div style="color:#888; font-size:12px; font-weight:bold;">${h.hora || ''}</div>
                    </div>
                    ${alertaPermiso}
                </div>
            `;
        }).join('');

        db.query("SELECT * FROM gondolas", (errG, resG) => {
            let opcionesGondolas = resG.rows.map(g => `<option value="${g.id}">${g.nombre}</option>`).join('');
            let botonMapa = hijos.length > 0 ? `<a href="/panel" style="background:#cc0000; color:white; padding:8px 15px; border-radius:5px; text-decoration:none; font-weight:bold;">⬅️ Volver al Panel</a>` : '';

            res.send(`
                <!DOCTYPE html>
                <html lang="es">
                <head>
                    <title>Mis Hijos - U.E. Americano Obrajes</title>
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <link rel="icon" type="image/png" href="/assets/logo.png">
                    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
                    <style>
                        body { font-family: sans-serif; background: #fdfdfd; margin: 0; }
                        .header { background: white; padding: 15px 20px; border-bottom: 5px solid #cc0000; display: flex; justify-content: space-between; align-items:center; flex-wrap: wrap; gap: 10px;}
                        .card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border-top: 4px solid #cc0000; margin: 20px auto; max-width: 600px;}
                        .btn-rojo { background: #cc0000; color: white; padding: 12px 20px; border: none; border-radius: 5px; font-weight: bold; cursor: pointer; width: 100%;}
                        .btn-blanco { background: white; color: #cc0000; border: 2px solid #cc0000; padding: 8px 15px; text-decoration: none; border-radius: 5px; font-weight: bold;}
                        input, select { width: 100%; padding: 12px; margin: 8px 0 15px 0; border: 1px solid #ccc; border-radius: 5px; box-sizing: border-box; }
                    </style>
                </head>
                <body>
                    <div class="header">
                        <div style="display:flex; align-items:center; gap:15px;">
                            <img src="/assets/logo.png" onerror="this.src='https://via.placeholder.com/60/cc0000/fff'" style="height: 50px;">
                            <h2 style="color: #cc0000; margin: 0;">Portal Familiar</h2>
                        </div>
                        <div style="display:flex; gap:10px;">
                            ${botonMapa}
                            <a href="/logout" style="background:#333; color:white; padding:8px 15px; border-radius:5px; text-decoration:none; font-weight:bold;">🔒 Salir</a>
                        </div>
                    </div>
                    
                    <div class="card">
                        <h3 style="color: #cc0000; margin-top:0;">👨‍👩‍👧 Administrar Estudiantes</h3>
                        ${listaHijos || '<p style="color:#666;">Aún no tienes hijos registrados.</p>'}
                    </div>

                    <div class="card" style="background: #f9f9f9;">
                        <h3 style="color: #333; margin-top:0;">➕ Inscribir un Hijo</h3>
                        <form action="/padres/add-hijo" method="POST" enctype="multipart/form-data">
                            
                            <label style="font-size:14px; font-weight:bold; display:block; margin-top:10px;">Foto del Estudiante (Opcional):</label>
                            <input type="file" name="foto_nino" accept="image/*" style="margin-bottom:15px; padding:8px;">

                            <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                                <input type="text" name="nombres" placeholder="Nombres" required style="flex: 2; min-width: 150px;">
                                <input type="text" name="paterno" placeholder="Ap. Paterno" required style="flex: 1; min-width: 120px;">
                                <input type="text" name="materno" placeholder="Ap. Materno" required style="flex: 1; min-width: 120px;">
                            </div>
                            
                            <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                                <input type="number" name="edad" placeholder="Edad" required style="flex: 1; min-width: 80px;">
                                <input type="number" name="telefono_nino" placeholder="Celular del niño (Opcional)" style="flex: 2; min-width: 150px;">
                            </div>
                            
                            <div style="display: flex; gap: 10px;">
                                <select name="grado" required style="flex: 2;">
                                    <option value="">Seleccione Grado...</option>
                                    <optgroup label="Nivel Primaria">
                                        <option value="1ro Primaria">1ro Primaria</option>
                                        <option value="2do Primaria">2do Primaria</option>
                                        <option value="3ro Primaria">3ro Primaria</option>
                                        <option value="4to Primaria">4to Primaria</option>
                                        <option value="5to Primaria">5to Primaria</option>
                                        <option value="6to Primaria">6to Primaria</option>
                                    </optgroup>
                                    <optgroup label="Nivel Secundaria">
                                        <option value="1ro Secundaria">1ro Secundaria</option>
                                        <option value="2do Secundaria">2do Secundaria</option>
                                        <option value="3ro Secundaria">3ro Secundaria</option>
                                        <option value="4to Secundaria">4to Secundaria</option>
                                        <option value="5to Secundaria">5to Secundaria</option>
                                        <option value="6to Secundaria">6to Secundaria</option>
                                    </optgroup>
                                </select>
                                
                                <select name="paralelo" required style="flex: 1;">
                                    <option value="">Paralelo...</option>
                                    <option value="Blanco">Blanco</option>
                                    <option value="Rojo">Rojo</option>
                                </select>
                            </div>
                            
                            <select name="gondola_id" required>
                                <option value="">Seleccione Góndola Asignada...</option>
                                ${opcionesGondolas}
                            </select>

                            <label style="font-size:14px; font-weight:bold; display:block; margin-top:10px;">Ubicación del Domicilio (Punto de Bajada):</label>
                            <p style="font-size:12px; color:#666; margin:0 0 10px 0;">Mueva el marcador rojo hasta la ubicación exacta de su casa para activar las alertas de proximidad.</p>
                            <div id="mapaRegistro" style="height: 250px; width: 100%; border-radius: 5px; border: 1px solid #ccc; margin-bottom: 15px; z-index:1;"></div>
                            <input type="hidden" name="casa_lat" id="reg_lat" required>
                            <input type="hidden" name="casa_lng" id="reg_lng" required>
                            
                            <button type="submit" class="btn-rojo">Registrar Estudiante</button>
                        </form>
                    </div>

                    <div id="modalEditarHijo" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); justify-content:center; align-items:center; z-index:1000;">
                        <div class="card" style="margin:0; width: 90%; max-width: 450px; position:relative; overflow-y:auto; max-height:90vh;">
                            <button onclick="cerrarModalHijo()" style="position:absolute; top:10px; right:15px; background:none; border:none; font-size:20px; cursor:pointer;">❌</button>
                            <h3 style="color: #cc0000; margin-top:0;">✏️ Editar Estudiante</h3>
                            <form action="/padres/edit-hijo" method="POST" enctype="multipart/form-data">
                                <input type="hidden" name="id" id="edit_hijo_id">
                                
                                <label style="font-size:14px; font-weight:bold; display:block; margin-top:10px;">Actualizar Foto (Dejar en blanco para conservar la actual):</label>
                                <input type="file" name="foto_nino" accept="image/*" style="margin-bottom:15px; padding:8px;">

                                <label style="font-size:14px; font-weight:bold;">Nombre Completo:</label>
                                <input type="text" name="nombre" id="edit_hijo_nombre" required>
                                
                                <div style="display: flex; gap: 10px;">
                                    <div style="flex:1;">
                                        <label style="font-size:14px; font-weight:bold;">Edad:</label>
                                        <input type="number" name="edad" id="edit_hijo_edad" required>
                                    </div>
                                    <div style="flex:1;">
                                        <label style="font-size:14px; font-weight:bold;">Celular Niño:</label>
                                        <input type="number" name="telefono_nino" id="edit_hijo_telefono">
                                    </div>
                                </div>
                                
                                <label style="font-size:14px; font-weight:bold;">Grado y Paralelo:</label>
                                <div style="display: flex; gap: 10px;">
                                    <select name="grado" id="edit_hijo_grado" required style="flex: 2;">
                                        <option value="">Grado...</option>
                                        <optgroup label="Nivel Primaria">
                                            <option value="1ro Primaria">1ro Primaria</option>
                                            <option value="2do Primaria">2do Primaria</option>
                                            <option value="3ro Primaria">3ro Primaria</option>
                                            <option value="4to Primaria">4to Primaria</option>
                                            <option value="5to Primaria">5to Primaria</option>
                                            <option value="6to Primaria">6to Primaria</option>
                                        </optgroup>
                                        <optgroup label="Nivel Secundaria">
                                            <option value="1ro Secundaria">1ro Secundaria</option>
                                            <option value="2do Secundaria">2do Secundaria</option>
                                            <option value="3ro Secundaria">3ro Secundaria</option>
                                            <option value="4to Secundaria">4to Secundaria</option>
                                            <option value="5to Secundaria">5to Secundaria</option>
                                            <option value="6to Secundaria">6to Secundaria</option>
                                        </optgroup>
                                    </select>
                                    <select name="paralelo" id="edit_hijo_paralelo" required style="flex: 1;">
                                        <option value="">Paralelo...</option>
                                        <option value="Blanco">Blanco</option>
                                        <option value="Rojo">Rojo</option>
                                    </select>
                                </div>
                                
                                <label style="font-size:14px; font-weight:bold;">Góndola Asignada:</label>
                                <select name="gondola_id" id="edit_hijo_gondola" required>
                                    <option value="">Seleccione Góndola...</option>
                                    ${opcionesGondolas}
                                </select>

                                <label style="font-size:14px; font-weight:bold; display:block; margin-top:10px;">Actualizar Domicilio:</label>
                                <div id="mapaEditar" style="height: 200px; width: 100%; border-radius: 5px; border: 1px solid #ccc; margin-bottom: 15px; z-index:1;"></div>
                                <input type="hidden" name="casa_lat" id="edit_hijo_lat" required>
                                <input type="hidden" name="casa_lng" id="edit_hijo_lng" required>

                                <button type="submit" class="btn-rojo" style="margin-top:10px; background:#007bff;">Guardar Cambios</button>
                            </form>
                        </div>
                    </div>

                    <div id="modalPermiso" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); justify-content:center; align-items:center; z-index:1000;">
                        <div class="card" style="margin:0; width: 90%; max-width: 400px; position:relative;">
                            <button onclick="cerrarModalPermiso()" style="position:absolute; top:10px; right:15px; background:none; border:none; font-size:20px; cursor:pointer;">❌</button>
                            <h3 style="color: #ffc107; margin-top:0;">⚠️ Aviso de No Uso</h3>
                            <p style="font-size:13px; color:#666;">Seleccione el turno en el que su hijo/a <b id="nombre_permiso"></b> NO tomará la góndola el día de hoy.</p>
                            <form action="/padres/permiso" method="POST">
                                <input type="hidden" name="estudiante_id" id="permiso_estudiante_id">
                                
                                <label style="font-size:14px; font-weight:bold;">Turno de Ausencia:</label>
                                <select name="turno" required>
                                    <option value="">Seleccione un turno...</option>
                                    <option value="ida">Ida (Mañana - Colegio)</option>
                                    <option value="vuelta">Vuelta (Tarde - Casa)</option>
                                    <option value="ambos">Ambos (Todo el día)</option>
                                </select>
                                
                                <button type="submit" class="btn-rojo" style="margin-top:15px; background:#ffc107; color:#333;">Confirmar Aviso</button>
                            </form>
                        </div>
                    </div>

                    <script>
                        // Variable con la ruta esperada para dibujar en ambos mapas
                        var rutaEsperada = [
                            [-16.526295, -68.105190], [-16.526290, -68.105367], [-16.526352, -68.105550], [-16.526621, -68.105781],
                            [-16.526668, -68.105875], [-16.526634, -68.105934], [-16.526556, -68.106045], [-16.526435, -68.106261],
                            [-16.526329, -68.106485], [-16.526091, -68.106319], [-16.525995, -68.105979], [-16.525945, -68.105632],
                            [-16.525837, -68.105179], [-16.525618, -68.104744], [-16.525318, -68.104196], [-16.525128, -68.103631],
                            [-16.524889, -68.103183], [-16.524563, -68.103440], [-16.524579, -68.103985], [-16.524735, -68.105031],
                            [-16.524591, -68.105853], [-16.524344, -68.106474], [-16.524168, -68.106175], [-16.523885, -68.105042],
                            [-16.524122, -68.104152], [-16.522727, -68.104178], [-16.520119, -68.104310], [-16.520201, -68.104936],
                            [-16.520226, -68.105667], [-16.520256, -68.106430], [-16.520352, -68.107298], [-16.520294, -68.108034],
                            [-16.520274, -68.108933], [-16.520301, -68.109715], [-16.520362, -68.109919], [-16.519370, -68.109662],
                            [-16.518809, -68.109691], [-16.517755, -68.110351], [-16.517351, -68.110542], [-16.517458, -68.109880],
                            [-16.518115, -68.109769], [-16.518617, -68.109576], [-16.518787, -68.109728], [-16.519531, -68.109742],
                            [-16.520412, -68.109963], [-16.520686, -68.110286], [-16.519773, -68.111204], [-16.520560, -68.112096],
                            [-16.520087, -68.112896], [-16.519749, -68.113378], [-16.518603, -68.113504], [-16.517624, -68.113594],
                            [-16.517013, -68.113385], [-16.516060, -68.113389], [-16.515200, -68.113325], [-16.514518, -68.113459],
                            [-16.513848, -68.113325], [-16.513310, -68.113858], [-16.513579, -68.114153], [-16.513738, -68.114508],
                            [-16.514139, -68.114475], [-16.514121, -68.113945], [-16.514637, -68.113947]
                        ];

                        var mapReg = L.map('mapaRegistro').setView([-16.5263, -68.1051], 14);
                        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(mapReg);
                        
                        // DIBUJAR RUTA EN MAPA DE REGISTRO
                        L.polyline(rutaEsperada, {
                            color: '#8e44ad',
                            weight: 6,             
                            dashArray: '15, 15',   
                            opacity: 0.9,
                            lineCap: 'round'
                        }).addTo(mapReg);

                        var markerReg = L.marker([-16.5263, -68.1051], {draggable: true}).addTo(mapReg);
                        
                        document.getElementById('reg_lat').value = -16.5263;
                        document.getElementById('reg_lng').value = -68.1051;

                        markerReg.on('dragend', function(event) {
                            var position = markerReg.getLatLng();
                            document.getElementById('reg_lat').value = position.lat;
                            document.getElementById('reg_lng').value = position.lng;
                        });
                        mapReg.on('click', function(e) {
                            markerReg.setLatLng(e.latlng);
                            document.getElementById('reg_lat').value = e.latlng.lat;
                            document.getElementById('reg_lng').value = e.latlng.lng;
                        });

                        var mapEdit, markerEdit;

                        function abrirModalPermiso(id, nombre) {
                            document.getElementById('permiso_estudiante_id').value = id;
                            document.getElementById('nombre_permiso').innerText = nombre;
                            document.getElementById('modalPermiso').style.display = 'flex';
                        }
                        function cerrarModalPermiso() { document.getElementById('modalPermiso').style.display = 'none'; }

                        function abrirModalEditarHijo(hijo) {
                            document.getElementById('edit_hijo_id').value = hijo.id;
                            document.getElementById('edit_hijo_nombre').value = hijo.nombre;
                            document.getElementById('edit_hijo_edad').value = hijo.edad || '';
                            document.getElementById('edit_hijo_telefono').value = hijo.telefono_nino || '';
                            document.getElementById('edit_hijo_gondola').value = hijo.gondola_id || '';
                            
                            if(hijo.curso) {
                                let partes = hijo.curso.split(' - ');
                                if(partes.length === 2) {
                                    document.getElementById('edit_hijo_grado').value = partes[0];
                                    document.getElementById('edit_hijo_paralelo').value = partes[1];
                                }
                            }

                            var lat = hijo.casa_lat || -16.5263;
                            var lng = hijo.casa_lng || -68.1051;
                            document.getElementById('edit_hijo_lat').value = lat;
                            document.getElementById('edit_hijo_lng').value = lng;
                            
                            document.getElementById('modalEditarHijo').style.display = 'flex';

                            setTimeout(function() {
                                if(!mapEdit) {
                                    mapEdit = L.map('mapaEditar').setView([lat, lng], 15);
                                    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(mapEdit);
                                    
                                    // DIBUJAR RUTA EN MAPA DE EDICIÓN
                                    L.polyline(rutaEsperada, {
                                        color: '#8e44ad',
                                        weight: 6,             
                                        dashArray: '15, 15',   
                                        opacity: 0.9,
                                        lineCap: 'round'
                                    }).addTo(mapEdit);

                                    markerEdit = L.marker([lat, lng], {draggable: true}).addTo(mapEdit);
                                    
                                    markerEdit.on('dragend', function(event) {
                                        var pos = markerEdit.getLatLng();
                                        document.getElementById('edit_hijo_lat').value = pos.lat;
                                        document.getElementById('edit_hijo_lng').value = pos.lng;
                                    });
                                    mapEdit.on('click', function(e) {
                                        markerEdit.setLatLng(e.latlng);
                                        document.getElementById('edit_hijo_lat').value = e.latlng.lat;
                                        document.getElementById('edit_hijo_lng').value = e.latlng.lng;
                                    });
                                } else {
                                    mapEdit.invalidateSize();
                                    var newLatLng = new L.LatLng(lat, lng);
                                    markerEdit.setLatLng(newLatLng);
                                    mapEdit.setView(newLatLng, 15);
                                }
                            }, 200);
                        }
                        function cerrarModalHijo() { document.getElementById('modalEditarHijo').style.display = 'none'; }
                    </script>
                </body>
                </html>
            `);
        });
    });
});

app.post('/padres/add-hijo', protegerRuta, upload.single('foto_nino'), (req, res) => {
    if (req.session.rol !== 'padre') return res.redirect('/');
    
    let nombres = req.body.nombres.trim();
    let paterno = req.body.paterno.trim();
    let materno = req.body.materno.trim();
    let nombreCompleto = `${nombres} ${paterno} ${materno}`;

    let edad = req.body.edad;
    let telefono_nino = req.body.telefono_nino ? req.body.telefono_nino.trim() : null;
    let cursoCombinado = `${req.body.grado} - ${req.body.paralelo}`;
    let casa_lat = req.body.casa_lat;
    let casa_lng = req.body.casa_lng;
    let fotoRuta = req.file ? '/fotos/' + req.file.filename : null;
    
    db.query("INSERT INTO estudiantes (nombre, curso, padre_id, gondola_id, edad, telefono_nino, casa_lat, casa_lng, foto) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)", 
    [nombreCompleto, cursoCombinado, req.session.usuario_id, req.body.gondola_id, edad, telefono_nino, casa_lat, casa_lng, fotoRuta], (err) => {
        if (!req.session.gondola_activa) {
            req.session.gondola_activa = req.body.gondola_id;
        }
        res.redirect('/panel'); 
    });
});

app.post('/padres/delete-hijo', protegerRuta, (req, res) => {
    if (req.session.rol !== 'padre') return res.redirect('/');
    const { id } = req.body;

    db.query("DELETE FROM asistencia WHERE estudiante_id = $1", [id], () => {
        db.query("DELETE FROM historial_asistencia WHERE estudiante_id = $1", [id], () => {
            db.query("DELETE FROM permisos WHERE estudiante_id = $1", [id], () => {
                db.query("DELETE FROM estudiantes WHERE id = $1 AND padre_id = $2", [id, req.session.usuario_id], () => {
                    res.redirect('/mis-hijos');
                });
            });
        });
    });
});

app.post('/padres/permiso', protegerRuta, (req, res) => {
    if (req.session.rol !== 'padre') return res.redirect('/');
    let { estudiante_id, turno } = req.body;
    let fechaBolivia = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });

    db.query("DELETE FROM permisos WHERE estudiante_id = $1 AND fecha = $2", [estudiante_id, fechaBolivia], () => {
        db.query("INSERT INTO permisos (estudiante_id, fecha, turno) VALUES ($1, $2, $3)", [estudiante_id, fechaBolivia, turno], () => {
            res.redirect('/mis-hijos');
        });
    });
});

app.post('/edit-perfil-panel', protegerRuta, (req, res) => {
    if (req.session.rol !== 'padre' && req.session.rol !== 'operador' && req.session.rol !== 'superadmin') return res.redirect('/');
    let { usuario, password, telefono } = req.body;
    let id = req.session.usuario_id;
    
    if (password && password.trim() !== "") {
        db.query("UPDATE usuarios SET usuario=$1, password=$2, telefono=$3 WHERE id=$4", [usuario, password, telefono, id], () => {
            req.session.usuario = usuario; 
            res.redirect('/panel');
        });
    } else {
        db.query("UPDATE usuarios SET usuario=$1, telefono=$2 WHERE id=$3", [usuario, telefono, id], () => {
            req.session.usuario = usuario;
            res.redirect('/panel');
        });
    }
});

app.post('/padres/edit-hijo', protegerRuta, upload.single('foto_nino'), (req, res) => {
    if (req.session.rol !== 'padre') return res.redirect('/');
    let { id, nombre, edad, telefono_nino, grado, paralelo, gondola_id, casa_lat, casa_lng } = req.body;
    let cursoCombinado = `${grado} - ${paralelo}`;
    let fotoRuta = req.file ? '/fotos/' + req.file.filename : null;
    
    let query = "";
    let params = [];

    if (fotoRuta) {
        query = "UPDATE estudiantes SET nombre=$1, curso=$2, edad=$3, telefono_nino=$4, gondola_id=$5, casa_lat=$6, casa_lng=$7, foto=$8 WHERE id=$9 AND padre_id=$10";
        params = [nombre, cursoCombinado, edad, telefono_nino, gondola_id, casa_lat, casa_lng, fotoRuta, id, req.session.usuario_id];
    } else {
        query = "UPDATE estudiantes SET nombre=$1, curso=$2, edad=$3, telefono_nino=$4, gondola_id=$5, casa_lat=$6, casa_lng=$7 WHERE id=$8 AND padre_id=$9";
        params = [nombre, cursoCombinado, edad, telefono_nino, gondola_id, casa_lat, casa_lng, id, req.session.usuario_id];
    }

    db.query(query, params, () => {
        res.redirect('/mis-hijos');
    });
});

// ==========================================
// 9. PANEL DE CONTROL PRINCIPAL
// ==========================================
app.get('/panel', protegerRuta, (req, res) => {
    if (req.session.rol === 'chofer') return res.redirect('/chofer');
    if (!req.session.gondola_activa) return res.redirect(req.session.rol === 'padre' ? '/mis-hijos' : '/seleccionar-gondola');

    let btnCambiarRuta = (req.session.rol === 'superadmin' || req.session.rol === 'operador') ? `<a href="/seleccionar-gondola" class="btn-rojo" style="background: #555;">🔄 Cambiar Ruta</a>` : '';
    let btnUsuarios = req.session.rol === 'superadmin' ? `<a href="/usuarios" class="btn-blanco" style="background:white; color:#cc0000; border:2px solid #cc0000; padding:8px 15px; border-radius:5px; font-weight:bold; text-decoration:none;">👥 Usuarios</a>` : '';
    let btnEstudiantes = req.session.rol === 'superadmin' ? `<a href="/estudiantes" class="btn-blanco" style="background:white; color:#cc0000; border:2px solid #cc0000; padding:8px 15px; border-radius:5px; font-weight:bold; text-decoration:none;">🎓 Estudiantes</a>` : '';
    let btnMisHijos = req.session.rol === 'padre' ? `<a href="/mis-hijos" class="btn-blanco" style="background:white; color:#cc0000; border:2px solid #cc0000; padding:8px 15px; border-radius:5px; font-weight:bold; text-decoration:none;">👨‍👩‍👧 Mis Hijos</a>` : '';
    let urlReportes = '/reportes';
    
    db.query("SELECT * FROM gondolas WHERE id = $1", [req.session.gondola_activa], (errG, resG) => {
        let gondolaInfo = resG && resG.rows.length > 0 ? resG.rows[0] : {};
        
        db.query("SELECT * FROM usuarios WHERE id = $1", [req.session.usuario_id], (errU, resU) => {
            let miPerfil = resU && resU.rows.length > 0 ? resU.rows[0] : {};

            let timerHtml = '';
            if (gondolaInfo.estado_ruta && gondolaInfo.inicio_ruta) {
                let inicioMs = new Date(gondolaInfo.inicio_ruta).getTime();
                let horaInicioStr = new Date(gondolaInfo.inicio_ruta).toLocaleTimeString('es-BO', { timeZone: 'America/La_Paz' });
                timerHtml = `
                    <div style="background:#d4edda; color:#155724; padding:15px; border-radius:8px; border:1px solid #c3e6cb; margin-bottom:20px; display:flex; flex-wrap:wrap; gap:10px; justify-content:space-between; align-items:center; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                        <div style="flex: 1 1 200px;">
                            <h3 style="margin:0; font-size:16px;">🟢 RUTA EN PROGRESO</h3>
                            <p style="margin:5px 0 0 0; font-size:13px; color:#155724;">Hora de Inicio: <b>${horaInicioStr}</b></p>
                        </div>
                        <div style="display:flex; flex-direction:column; align-items:flex-end; gap:5px;">
                            <div style="font-size:11px; text-transform:uppercase; font-weight:bold; letter-spacing:1px;">Tiempo Transcurrido</div>
                            <div style="font-size:24px; font-weight:bold; font-family:monospace; background:white; padding:5px 10px; border-radius:5px; border:1px solid #c3e6cb;" id="live-timer-panel">00:00:00</div>
                        </div>
                    </div>
                    <script>
                        let startMsPanel = ${inicioMs};
                        setInterval(() => {
                            let nowMs = new Date().getTime();
                            let diffSecs = Math.floor((nowMs - startMsPanel) / 1000);
                            if(diffSecs < 0) diffSecs = 0;
                            let h = String(Math.floor(diffSecs / 3600)).padStart(2, '0');
                            let m = String(Math.floor((diffSecs % 3600) / 60)).padStart(2, '0');
                            let s = String(diffSecs % 60).padStart(2, '0');
                            let timerEl = document.getElementById('live-timer-panel');
                            if(timerEl) timerEl.innerText = h + ':' + m + ':' + s;
                        }, 1000);
                    </script>
                `;
            } else {
                timerHtml = `
                    <div style="background:#f8d7da; color:#721c24; padding:15px; border-radius:8px; border:1px solid #f5c6cb; margin-bottom:20px; text-align:center; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                        <h3 style="margin:0; font-size:16px;">🔴 RUTA INACTIVA</h3>
                        <p style="margin:5px 0 0 0; font-size:13px; color:#721c24;">Esperando a que el chofer inicie el recorrido.</p>
                    </div>
                `;
            }

            db.query("SELECT * FROM historial_rutas WHERE gondola_id = $1 ORDER BY id DESC LIMIT 5", [req.session.gondola_activa], (err, result) => {
                let filas = result ? result.rows : []; 
                let tablaGPS = '';
                let ultimaLat = -16.5263; 
                let ultimaLng = -68.1051;
                let velocidadActual = 0;

                if(filas && filas.length > 0) {
                    ultimaLat = filas[0].latitud;
                    ultimaLng = filas[0].longitud;
                    velocidadActual = filas[0].velocidad;

                    tablaGPS = filas.map(f => {
                        let fechaHoraFila = new Date(f.fecha_registro).toLocaleString('es-BO', {timeZone: 'America/La_Paz'}); 
                        
                        let rowStyle = "border-bottom: 1px solid #ddd;";
                        let alertaIcono = "";
                        
                        if (f.velocidad > 40) {
                            rowStyle = "background-color: #fff3cd; color: #856404; font-weight: bold;";
                            alertaIcono += " ⚠️ Exceso Vel.";
                        }
                        
                        let dMin = Infinity;
                        for (let i = 0; i < RUTA_ESPERADA_COORDENADAS.length - 1; i++) {
                            let dSeg = distToSegment(f.latitud, f.longitud, RUTA_ESPERADA_COORDENADAS[i][0], RUTA_ESPERADA_COORDENADAS[i][1], RUTA_ESPERADA_COORDENADAS[i+1][0], RUTA_ESPERADA_COORDENADAS[i+1][1]);
                            if (dSeg < dMin) dMin = dSeg;
                        }
                        if (dMin > 300) {
                            rowStyle = "background-color: #f8d7da; color: #721c24; font-weight: bold;";
                            alertaIcono += " 🚨 Desvío";
                        }

                        return `<tr style="${rowStyle}">
                                    <td style="padding: 10px;">${f.latitud}</td><td>${f.longitud}</td>
                                    <td><b>${f.velocidad} km/h</b><span style="font-size:11px; display:block;">${alertaIcono}</span></td><td style="color: #666;">${fechaHoraFila}</td>
                                </tr>`;
                    }).join('');
                } else {
                    tablaGPS = `<tr><td colspan="4" style="padding: 20px; text-align:center;">Aún no hay datos GPS para esta ruta.</td></tr>`;
                }
                
                res.send(`
                    <!DOCTYPE html>
                    <html lang="es">
                    <head>
                        <title>Monitor - U.E. Americano Obrajes</title>
                        <meta name="viewport" content="width=device-width, initial-scale=1.0">
                        <link rel="icon" type="image/png" href="/assets/logo.png">
                        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
                        <style>
                            body { font-family: sans-serif; background: #fdfdfd; margin: 0; }
                            .header { background: white; padding: 15px 20px; border-bottom: 5px solid #cc0000; display: flex; justify-content: space-between; align-items:center; flex-wrap: wrap; gap: 10px;}
                            .card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border-top: 4px solid #cc0000; margin: 20px;}
                            .btn-rojo { background: #cc0000; color: white; padding: 8px 15px; border-radius: 5px; text-decoration: none; font-weight: bold; border:none; cursor:pointer;}
                            .btn-blanco { background: white; color: #cc0000; border: 2px solid #cc0000; padding: 8px 15px; text-decoration: none; border-radius: 5px; font-weight: bold;}
                            .contenedor { display: flex; flex-wrap: wrap; padding: 0 20px 20px 20px; gap: 20px; }
                            .col-mapa { flex: 2; min-width: 300px; }
                            .col-camara { flex: 1; min-width: 300px; }
                        </style>
                    </head>
                    <body>
                        <div class="header">
                            <div style="display:flex; align-items:center; gap:15px;">
                                <img src="/assets/logo.png" onerror="this.src='https://via.placeholder.com/60/cc0000'" style="height: 50px;">
                                <h2 style="color: #cc0000; margin: 0;">Monitor - Góndola ${req.session.gondola_activa}</h2>
                            </div>
                            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                                ${btnCambiarRuta}
                                <a href="${urlReportes}" class="btn-rojo" style="background: #28a745;">📊 Reportes</a>
                                ${btnMisHijos}
                                ${btnEstudiantes}
                                ${btnUsuarios}
                                <button onclick="abrirModalPerfil()" style="background:#007bff; color:white; padding:8px 15px; border:none; border-radius:5px; font-weight:bold; cursor:pointer;">⚙️ Mi Perfil</button>
                                <a href="/logout" class="btn-rojo" style="background:#333;">🔒 Salir</a>
                            </div>
                        </div>
                        
                        <div style="padding: 20px 20px 0 20px;">
                            ${timerHtml}
                        </div>

                        <div class="contenedor">
                            <div class="col-mapa">
                                <div id="map" style="height: 400px; border-radius: 8px; border: 1px solid #ddd; z-index:1; margin-bottom: 20px;"></div>
                                
                                <div class="card" style="margin:0;">
                                    <h3 style="color: #cc0000; margin-top: 0;">📍 Historial GPS Reciente</h3>
                                    <table style="width:100%; border-collapse: collapse; text-align: center;">
                                        <tr style="background:#cc0000; color:white;">
                                            <th style="padding: 12px;">Latitud</th><th>Longitud</th><th>Velocidad</th><th>Hora</th>
                                        </tr>
                                        ${tablaGPS}
                                    </table>
                                </div>
                            </div>
                            <div class="col-camara">
                                <div class="card" style="margin:0;">
                                    <h3 style="color:#cc0000; margin-top:0;">📸 Cámara a Bordo</h3>
                                    <img src="/fotos/ultima_captura.jpg?t=${Date.now()}" style="width:100%; border-radius:5px; border:1px solid #eee;" onerror="this.src='https://via.placeholder.com/400x300/f4f4f4/cc0000?text=Cámara+Desconectada'">
                                    <button onclick="location.reload()" style="width:100%; padding:12px; background:#cc0000; color:white; border:none; border-radius:5px; font-weight:bold; margin-top:10px; cursor:pointer;">🔄 ACTUALIZAR CÁMARA</button>
                                </div>
                            </div>
                        </div>

                        <div id="modalEditarPerfil" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); justify-content:center; align-items:center; z-index:1000;">
                            <div class="card" style="margin:0; width: 90%; max-width: 400px; position:relative;">
                                <button onclick="cerrarModalPerfil()" style="position:absolute; top:10px; right:15px; background:none; border:none; font-size:20px; cursor:pointer;">❌</button>
                                <h3 style="color: #cc0000; margin-top:0;">⚙️ Mi Perfil</h3>
                                <form action="/edit-perfil-panel" method="POST">
                                    <label style="font-size:14px; font-weight:bold;">Usuario de acceso:</label>
                                    <input type="text" name="usuario" value="${miPerfil.usuario || ''}" required style="width:100%; padding:10px; margin:5px 0 15px; border:1px solid #ccc; border-radius:5px; box-sizing:border-box;">
                                    
                                    <label style="font-size:14px; font-weight:bold;">Nueva Contraseña:</label>
                                    <input type="password" name="password" placeholder="Dejar en blanco para no cambiar" style="width:100%; padding:10px; margin:5px 0 15px; border:1px solid #ccc; border-radius:5px; box-sizing:border-box;">
                                    
                                    <label style="font-size:14px; font-weight:bold;">Celular (Para recibir WhatsApps):</label>
                                    <input type="number" name="telefono" value="${miPerfil.telefono || ''}" required style="width:100%; padding:10px; margin:5px 0 15px; border:1px solid #ccc; border-radius:5px; box-sizing:border-box;">
                                    
                                    <button type="submit" class="btn-rojo" style="margin-top:10px; background:#007bff; width:100%; padding:12px;">Actualizar Perfil</button>
                                </form>
                            </div>
                        </div>

                        <script>
                            function abrirModalPerfil() { document.getElementById('modalEditarPerfil').style.display = 'flex'; }
                            function cerrarModalPerfil() { document.getElementById('modalEditarPerfil').style.display = 'none'; }

                            var map = L.map('map').setView([${ultimaLat}, ${ultimaLng}], 16);
                            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
                            
                            L.marker([${ultimaLat}, ${ultimaLng}]).addTo(map).bindPopup('<b>Góndola ${req.session.gondola_activa}</b><br>Velocidad: ${velocidadActual} km/h').openPopup();

                            var rutaEsperada = [
                                [-16.526295, -68.105190], [-16.526290, -68.105367], [-16.526352, -68.105550], [-16.526621, -68.105781],
                                [-16.526668, -68.105875], [-16.526634, -68.105934], [-16.526556, -68.106045], [-16.526435, -68.106261],
                                [-16.526329, -68.106485], [-16.526091, -68.106319], [-16.525995, -68.105979], [-16.525945, -68.105632],
                                [-16.525837, -68.105179], [-16.525618, -68.104744], [-16.525318, -68.104196], [-16.525128, -68.103631],
                                [-16.524889, -68.103183], [-16.524563, -68.103440], [-16.524579, -68.103985], [-16.524735, -68.105031],
                                [-16.524591, -68.105853], [-16.524344, -68.106474], [-16.524168, -68.106175], [-16.523885, -68.105042],
                                [-16.524122, -68.104152], [-16.522727, -68.104178], [-16.520119, -68.104310], [-16.520201, -68.104936],
                                [-16.520226, -68.105667], [-16.520256, -68.106430], [-16.520352, -68.107298], [-16.520294, -68.108034],
                                [-16.520274, -68.108933], [-16.520301, -68.109715], [-16.520362, -68.109919], [-16.519370, -68.109662],
                                [-16.518809, -68.109691], [-16.517755, -68.110351], [-16.517351, -68.110542], [-16.517458, -68.109880],
                                [-16.518115, -68.109769], [-16.518617, -68.109576], [-16.518787, -68.109728], [-16.519531, -68.109742],
                                [-16.520412, -68.109963], [-16.520686, -68.110286], [-16.519773, -68.111204], [-16.520560, -68.112096],
                                [-16.520087, -68.112896], [-16.519749, -68.113378], [-16.518603, -68.113504], [-16.517624, -68.113594],
                                [-16.517013, -68.113385], [-16.516060, -68.113389], [-16.515200, -68.113325], [-16.514518, -68.113459],
                                [-16.513848, -68.113325], [-16.513310, -68.113858], [-16.513579, -68.114153], [-16.513738, -68.114508],
                                [-16.514139, -68.114475], [-16.514121, -68.113945], [-16.514637, -68.113947]
                            ];
                            
                            var polyline = L.polyline(rutaEsperada, {
                                color: '#8e44ad',
                                weight: 6,             
                                dashArray: '15, 15',   
                                opacity: 0.9,
                                lineCap: 'round'
                            }).addTo(map);

                            polyline.bindTooltip("<b>Ruta que se debería seguir</b>", {
                                permanent: true, 
                                direction: "right",
                                className: "ruta-tooltip"
                            }).openTooltip();

                        </script>
                    </body>
                    </html>
                `);
            });
        });
    });
});

// ==========================================
// 10. REPORTE INTEGRAL Y DE HISTORIAL
// ==========================================
app.get('/reportes', protegerRuta, (req, res) => {
    
    if (!req.session.gondola_activa && req.session.rol !== 'padre') return res.redirect('/seleccionar-gondola');

    let fechaInicio = req.query.desde; 
    let fechaFin = req.query.hasta;
    let estudiante_buscado = req.query.estudiante_id;
    let viaje_id = req.query.viaje_id;

    db.query("SELECT id, inicio, fin FROM viajes WHERE gondola_id = $1 ORDER BY id DESC LIMIT 20", [req.session.gondola_activa], (errV, resV) => {
        let listaViajes = resV ? resV.rows : [];
        let opcionesViajes = listaViajes.map(v => {
            let inicioL = new Date(v.inicio).toLocaleString('es-BO', {timeZone: 'America/La_Paz', dateStyle:'short', timeStyle:'short'});
            let finL = v.fin ? new Date(v.fin).toLocaleString('es-BO', {timeZone: 'America/La_Paz', timeStyle:'short'}) : 'En curso...';
            return `<option value="${v.id}" ${v.id == viaje_id ? 'selected' : ''}>Ruta: ${inicioL} hasta ${finL}</option>`;
        }).join('');

        let queryGPS = "";
        let paramsGPS = [];
        let fechaAsistencia = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });

        if (viaje_id) {
            queryGPS = "SELECT * FROM historial_rutas WHERE gondola_id = $1 AND fecha_registro >= (SELECT inicio FROM viajes WHERE id = $2) AND fecha_registro <= COALESCE((SELECT fin FROM viajes WHERE id = $2), CURRENT_TIMESTAMP) ORDER BY id ASC";
            paramsGPS = [req.session.gondola_activa, viaje_id];
            let vObj = listaViajes.find(x => x.id == viaje_id);
            if(vObj) fechaAsistencia = new Date(vObj.inicio).toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
        } 
        else if (fechaInicio && fechaFin) {
            let inicioStr = fechaInicio.replace('T', ' ') + ':00';
            let finStr = fechaFin.replace('T', ' ') + ':59';
            queryGPS = "SELECT * FROM historial_rutas WHERE gondola_id = $1 AND (fecha_registro - INTERVAL '4 hours') BETWEEN $2 AND $3 ORDER BY id ASC";
            paramsGPS = [req.session.gondola_activa, inicioStr, finStr];
            fechaAsistencia = fechaInicio.split('T')[0];
        } else {
            queryGPS = "SELECT * FROM (SELECT * FROM historial_rutas WHERE gondola_id = $1 ORDER BY id DESC LIMIT 100) AS sub ORDER BY id ASC";
            paramsGPS = [req.session.gondola_activa];
        }
        
        db.query(queryGPS, paramsGPS, (errGPS, resultGPS) => {
            let filasGPS = resultGPS ? resultGPS.rows : []; 
            let tablaGPS = '';
            let arrayCoords = [];

            if (filasGPS.length > 0) {
                filasGPS.forEach(f => {
                    let fh = new Date(f.fecha_registro).toLocaleString('es-BO', {timeZone: 'America/La_Paz'});
                    arrayCoords.push([f.latitud, f.longitud]);
                    
                    let rowStyle = "border-bottom: 1px solid #ddd;";
                    let alertaIcono = "";
                    
                    if (f.velocidad > 40) {
                        rowStyle = "background-color: #fff3cd; color: #856404; font-weight: bold;";
                        alertaIcono += " ⚠️ Exceso Vel.";
                    }
                    
                    let dMin = Infinity;
                    for (let i = 0; i < RUTA_ESPERADA_COORDENADAS.length - 1; i++) {
                        let dSeg = distToSegment(f.latitud, f.longitud, RUTA_ESPERADA_COORDENADAS[i][0], RUTA_ESPERADA_COORDENADAS[i][1], RUTA_ESPERADA_COORDENADAS[i+1][0], RUTA_ESPERADA_COORDENADAS[i+1][1]);
                        if (dSeg < dMin) dMin = dSeg;
                    }
                    if (dMin > 300) {
                        rowStyle = "background-color: #f8d7da; color: #721c24; font-weight: bold;";
                        alertaIcono += " 🚨 Desvío";
                    }

                    tablaGPS += `<tr style="${rowStyle}">
                                <td style="padding:10px;">${f.latitud}</td><td>${f.longitud}</td>
                                <td><b>${f.velocidad} km/h</b><span style="font-size:11px; display:block;">${alertaIcono}</span></td><td style="color:#666;">${fh}</td>
                              </tr>`;
                });
            }

            db.query(`
                SELECT e.nombre, e.curso, u.telefono, a.estado, a.hora
                FROM estudiantes e
                LEFT JOIN usuarios u ON e.padre_id = u.id
                LEFT JOIN asistencia a ON e.id = a.estudiante_id AND a.fecha = $1
                WHERE e.gondola_id = $2
                ORDER BY e.curso, e.nombre
            `, [fechaAsistencia, req.session.gondola_activa], (errAsis, resultAsis) => {
                let filasAsis = resultAsis ? resultAsis.rows : [];
                let tablaAsis = '';

                if(filasAsis.length > 0) {
                    tablaAsis = filasAsis.map(f => {
                        let badge = f.estado === 'subio' ? '<span style="background:#28a745; color:white; padding:5px 10px; border-radius:15px; font-size:12px;">🟢 Adentro</span>' : 
                                    (f.estado === 'no_subio' ? '<span style="background:#dc3545; color:white; padding:5px 10px; border-radius:15px; font-size:12px;">🔴 Fuera</span>' : 
                                    '<span style="background:#6c757d; color:white; padding:5px 10px; border-radius:15px; font-size:12px;">⏳ Sin Reporte</span>');
                        
                        let hora = f.hora ? f.hora : '--:--:--'; 
                        let tel = f.telefono ? f.telefono : '<span style="color:#aaa;">Sin número</span>';

                        return `
                            <tr style="border-bottom: 1px solid #ddd;">
                                <td style="padding: 12px; text-align: left; font-weight:bold; color:#333;">${f.nombre}</td>
                                <td style="padding: 12px; text-align: center; color:#666;">${f.curso}</td>
                                <td style="padding: 12px; text-align: center; color:#555;">${tel}</td>
                                <td style="padding: 12px; text-align: center;">${badge}</td>
                                <td style="padding: 12px; text-align: center; color:#555; font-weight:bold;">${hora}</td>
                            </tr>
                        `;
                    }).join('');
                }

                let queryEstudiantes = "";
                let paramsEstudiantes = [];

                if (req.session.rol === 'padre') {
                    queryEstudiantes = "SELECT id, nombre FROM estudiantes WHERE padre_id = $1 ORDER BY nombre ASC";
                    paramsEstudiantes = [req.session.usuario_id];
                } else {
                    queryEstudiantes = "SELECT id, nombre FROM estudiantes WHERE gondola_id = $1 ORDER BY nombre ASC";
                    paramsEstudiantes = [req.session.gondola_activa];
                }

                db.query(queryEstudiantes, paramsEstudiantes, (errEList, resEList) => {
                    let listaEstudiantes = resEList ? resEList.rows : [];
                    let opcionesEstudiantes = listaEstudiantes.map(e => `<option value="${e.id}" ${e.id == estudiante_buscado ? 'selected' : ''}>${e.nombre}</option>`).join('');

                    const renderizarVista = (tablaHistorialHtml) => {
                        let linkVolver = '/panel';

                        res.send(`
                            <!DOCTYPE html>
                            <html lang="es">
                            <head>
                                <title>Reporte Integral - U.E. Americano Obrajes</title>
                                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                                <link rel="icon" type="image/png" href="/assets/logo.png">
                                <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                                <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
                                <style>
                                    body { font-family: sans-serif; background: #fdfdfd; margin: 0; }
                                    .header { background: white; padding: 15px 20px; border-bottom: 5px solid #cc0000; display: flex; justify-content: space-between; align-items:center;}
                                    .card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border-top: 4px solid #cc0000; margin: 20px; flex:1; min-width: 300px;}
                                    .btn-blanco { background: white; color: #cc0000; border: 2px solid #cc0000; padding: 8px 15px; text-decoration: none; border-radius: 5px; font-weight: bold;}
                                    .btn-rojo { background: #cc0000; color: white; padding: 10px 15px; border-radius: 5px; text-decoration: none; font-weight: bold; border:none; cursor:pointer;}
                                    input[type="datetime-local"], select { padding: 8px; border: 1px solid #ccc; border-radius: 5px; font-size: 14px; margin: 5px;}
                                </style>
                            </head>
                            <body>
                                <div class="header">
                                    <h2 style="color: #cc0000; margin: 0;">📊 Reportes (Góndola ${req.session.gondola_activa || 'No Asignada'})</h2>
                                    <a href="${linkVolver}" class="btn-blanco">⬅️ Volver al Panel</a>
                                </div>
                                
                                <div style="text-align: center; margin: 20px 20px 0 20px; background: #e9ecef; padding: 15px; border-radius: 8px; border: 1px solid #ccc;">
                                    <h3 style="margin-top:0; color:#333;">🛣️ Filtrar por Ruta Realizada</h3>
                                    <form action="/reportes" method="GET" style="display:flex; justify-content:center; align-items:center; flex-wrap:wrap; gap:10px;">
                                        <select name="viaje_id" required style="padding: 10px; border-radius: 5px; min-width: 250px;">
                                            <option value="">Seleccione una ruta histórica...</option>
                                            ${opcionesViajes || '<option value="">No hay rutas registradas.</option>'}
                                        </select>
                                        <button type="submit" class="btn-rojo" style="background:#007bff;">Cargar Ruta Seleccionada</button>
                                    </form>
                                </div>

                                <div style="text-align: center; margin: 20px; background: #f9f9f9; padding: 15px; border-radius: 8px; border: 1px solid #eee;">
                                    <h3 style="margin:top:0; color:#333;">🔍 Filtrar por Fecha y Horario Manual</h3>
                                    <form action="/reportes" method="GET" style="display:flex; justify-content:center; align-items:center; flex-wrap:wrap; gap:10px;">
                                        <label style="font-weight:bold; color:#cc0000;">Desde:</label>
                                        <input type="datetime-local" name="desde" value="${fechaInicio || ''}" required>
                                        <label style="font-weight:bold; color:#cc0000;">Hasta:</label>
                                        <input type="datetime-local" name="hasta" value="${fechaFin || ''}" required>
                                        <button type="submit" class="btn-rojo">Consultar Datos Globales</button>
                                        <a href="/reportes" style="color:#666; text-decoration:underline;">Limpiar Filtros</a>
                                    </form>
                                </div>

                                <div style="display: flex; flex-wrap: wrap; padding: 0 10px;">
                                    <div style="flex: 1; display:flex; flex-direction:column;">
                                        <div class="card">
                                            <h3 style="color:#cc0000; margin-top:0;">📍 Trazado GPS Global</h3>
                                            <div id="mapaReporte" style="height:350px; width:100%; border-radius:5px; border:1px solid #ddd; z-index: 1; margin-bottom: 20px;"></div>
                                            <div style="max-height:250px; overflow-y:auto;">
                                                <table style="width:100%; border-collapse:collapse; text-align:center;">
                                                    <tr style="background:#cc0000; color:white;">
                                                        <th style="padding:8px;">Latitud</th><th>Longitud</th><th>Velocidad</th><th>Hora</th>
                                                    </tr>
                                                    ${tablaGPS || '<tr><td colspan="4" style="padding:15px;">No hay registros de ruta en este horario.</td></tr>'}
                                                </table>
                                            </div>
                                        </div>
                                    </div>

                                    <div style="flex: 1; display:flex; flex-direction:column;">
                                        <div class="card">
                                            <h3 style="color:#cc0000; margin-top:0;">📋 Ubicación de Alumnos en la Tanda</h3>
                                            <p style="color:#666; margin-top:-10px; font-size:14px;">Correspondiente al día: <b>${fechaAsistencia}</b></p>
                                            <div style="overflow-x: auto; max-height: 250px; margin-bottom: 20px;">
                                                <table style="width: 100%; border-collapse: collapse; min-width: 500px;">
                                                    <tr style="background: #cc0000; color: white;">
                                                        <th style="padding: 12px; text-align: left;">Estudiante</th>
                                                        <th style="padding: 12px; text-align: center;">Curso</th>
                                                        <th style="padding: 12px; text-align: center;">Cel. Tutor</th>
                                                        <th style="padding: 12px; text-align: center;">Ubicación</th>
                                                        <th style="padding: 12px; text-align: center;">Hora</th>
                                                    </tr>
                                                    ${tablaAsis || '<tr><td colspan="5" style="text-align:center; padding:20px;">No hay datos para esta fecha en esta góndola.</td></tr>'}
                                                </table>
                                            </div>

                                            <hr style="border: 0; height: 1px; background: #ddd; margin: 20px 0;">

                                            <h3 style="color:#cc0000; margin-top:0;">👤 Historial Individual por Estudiante</h3>
                                            <form action="/reportes" method="GET" style="display:flex; gap:10px; margin-bottom: 15px;">
                                                <select name="estudiante_id" required style="flex: 1;">
                                                    <option value="">Seleccione estudiante...</option>
                                                    ${opcionesEstudiantes}
                                                </select>
                                                <button type="submit" class="btn-rojo" style="background:#007bff;">Ver Historial</button>
                                            </form>
                                            <div style="overflow-x: auto; max-height: 250px;">
                                                ${tablaHistorialHtml}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <script>
                                    var puntos = ${JSON.stringify(arrayCoords)};
                                    var map = L.map('mapaReporte').setView([-16.5263, -68.1051], 14);
                                    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

                                    var rutaEsperada = [
                                        [-16.526295, -68.105190], [-16.526290, -68.105367], [-16.526352, -68.105550], [-16.526621, -68.105781],
                                        [-16.526668, -68.105875], [-16.526634, -68.105934], [-16.526556, -68.106045], [-16.526435, -68.106261],
                                        [-16.526329, -68.106485], [-16.526091, -68.106319], [-16.525995, -68.105979], [-16.525945, -68.105632],
                                        [-16.525837, -68.105179], [-16.525618, -68.104744], [-16.525318, -68.104196], [-16.525128, -68.103631],
                                        [-16.524889, -68.103183], [-16.524563, -68.103440], [-16.524579, -68.103985], [-16.524735, -68.105031],
                                        [-16.524591, -68.105853], [-16.524344, -68.106474], [-16.524168, -68.106175], [-16.523885, -68.105042],
                                        [-16.524122, -68.104152], [-16.522727, -68.104178], [-16.520119, -68.104310], [-16.520201, -68.104936],
                                        [-16.520226, -68.105667], [-16.520256, -68.106430], [-16.520352, -68.107298], [-16.520294, -68.108034],
                                        [-16.520274, -68.108933], [-16.520301, -68.109715], [-16.520362, -68.109919], [-16.519370, -68.109662],
                                        [-16.518809, -68.109691], [-16.517755, -68.110351], [-16.517351, -68.110542], [-16.517458, -68.109880],
                                        [-16.518115, -68.109769], [-16.518617, -68.109576], [-16.518787, -68.109728], [-16.519531, -68.109742],
                                        [-16.520412, -68.109963], [-16.520686, -68.110286], [-16.519773, -68.111204], [-16.520560, -68.112096],
                                        [-16.520087, -68.112896], [-16.519749, -68.113378], [-16.518603, -68.113504], [-16.517624, -68.113594],
                                        [-16.517013, -68.113385], [-16.516060, -68.113389], [-16.515200, -68.113325], [-16.514518, -68.113459],
                                        [-16.513848, -68.113325], [-16.513310, -68.113858], [-16.513579, -68.114153], [-16.513738, -68.114508],
                                        [-16.514139, -68.114475], [-16.514121, -68.113945], [-16.514637, -68.113947]
                                    ];
                                    
                                    var polyline = L.polyline(rutaEsperada, {
                                        color: '#8e44ad',     
                                        weight: 6,             
                                        dashArray: '15, 15',   
                                        opacity: 0.9,
                                        lineCap: 'round'
                                    }).addTo(map);

                                    polyline.bindTooltip("<b>Ruta que se debería seguir</b>", {
                                        permanent: true, 
                                        direction: "right",
                                        className: "ruta-tooltip"
                                    }).openTooltip();

                                    if(puntos.length > 0) {
                                        var poly = L.polyline(puntos, {color: '#cc0000', weight: 5}).addTo(map);
                                        map.fitBounds(poly.getBounds());
                                        L.circleMarker(puntos[0], {color:'green', radius:7}).addTo(map).bindPopup("<b>Inicio Real</b>");
                                        L.circleMarker(puntos[puntos.length-1], {color:'#cc0000', radius:7}).addTo(map).bindPopup("<b>Fin Real</b>");
                                    }
                                </script>
                            </body>
                            </html>
                        `);
                    };

                    if (estudiante_buscado) {
                        let esPermitido = listaEstudiantes.some(e => e.id == estudiante_buscado);
                        
                        if (esPermitido) {
                            db.query("SELECT TO_CHAR(fecha, 'DD/MM/YYYY') as fecha_format, TO_CHAR(hora, 'HH24:MI:SS') as hora_format, estado FROM historial_asistencia WHERE estudiante_id = $1 ORDER BY fecha DESC, hora DESC LIMIT 30", [estudiante_buscado], (errH, resH) => {
                                let filasHist = resH ? resH.rows : [];
                                let htmlHist = filasHist.map(f => {
                                    let badge = f.estado === 'subio' ? '<span style="color:#28a745; font-weight:bold;">🟢 Adentro</span>' : '<span style="color:#dc3545; font-weight:bold;">🔴 Fuera</span>';
                                    return `<tr style="border-bottom: 1px solid #ddd;"><td style="padding:8px;"><b>${f.fecha_format}</b></td><td style="padding:8px; color:#555;">${f.hora_format || '--:--:--'}</td><td style="padding:8px;">${badge}</td></tr>`;
                                }).join('');
                                
                                let finalHtml = htmlHist ? `<table style="width:100%; border-collapse:collapse; text-align:left;"><tr style="background:#f4f4f4; color:#333;"><th style="padding:8px;">Fecha</th><th style="padding:8px;">Hora</th><th style="padding:8px;">Estado</th></tr>${htmlHist}</table>` : '<p style="text-align:center; color:#666; padding:10px;">El estudiante seleccionado no tiene registros de asistencia.</p>';
                                
                                renderizarVista(finalHtml);
                            });
                        } else {
                            renderizarVista('<p style="text-align:center; color:#dc3545; padding:10px;">⛔ Acceso denegado a este estudiante.</p>');
                        }
                    } else {
                        renderizarVista('<p style="text-align:center; color:#666; padding:10px;">Seleccione un estudiante arriba para ver su historial de los últimos 30 días.</p>');
                    }
                });
            });
        });
    });
});

// ==========================================
// 11. GESTIÓN DE USUARIOS (CRUD COMPLETO)
// ==========================================
app.get('/usuarios', protegerRuta, soloSuperAdmin, (req, res) => {
    db.query(`
        SELECT u.id, u.usuario, u.rol, u.telefono, u.gondola_id, g.nombre as gondola
        FROM usuarios u
        LEFT JOIN gondolas g ON u.gondola_id = g.id
        ORDER BY u.id ASC
    `, (err, result) => {
        let filas = result ? result.rows : [];
        let tabla = filas.map(f => {
            let colorRol = f.rol === 'superadmin' ? '#cc0000' : (f.rol === 'chofer' ? '#28a745' : (f.rol === 'padre' ? '#17a2b8' : '#555'));
            let gondolaAsig = f.gondola ? f.gondola : '<span style="color:#aaa;">-</span>';
            
            let datosUsuario = JSON.stringify({id: f.id, usuario: f.usuario, rol: f.rol, telefono: f.telefono, gondola_id: f.gondola_id});

            return `
                <tr style="border-bottom: 1px solid #ddd; text-align: center;">
                    <td style="padding: 10px;">${f.id}</td>
                    <td style="font-weight:bold;">${f.usuario}</td>
                    <td><span style="background:${colorRol}; color:white; padding: 3px 8px; border-radius: 10px; font-size: 12px; text-transform: uppercase;">${f.rol}</span></td>
                    <td>${f.telefono || '-'}</td>
                    <td>${gondolaAsig}</td>
                    <td style="padding: 10px; display: flex; justify-content: center; gap: 5px;">
                        <button onclick='abrirModalEditar(${datosUsuario})' style="background:#007bff; color:white; border:none; padding:6px 12px; border-radius:4px; font-weight:bold; cursor:pointer; font-size: 12px;">✏️ EDITAR</button>
                        
                        <form action="/usuarios/delete" method="POST" style="margin:0;" onsubmit="return confirm('¿Estás seguro de que deseas ELIMINAR este usuario de forma permanente? Se eliminarán también sus estudiantes asignados.');">
                            <input type="hidden" name="id" value="${f.id}">
                            <button type="submit" style="background:#dc3545; color:white; border:none; padding:6px 12px; border-radius:4px; font-weight:bold; cursor:pointer; font-size: 12px;">🗑️ BORRAR</button>
                        </form>
                    </td>
                </tr>
            `;
        }).join('');

        db.query("SELECT * FROM gondolas", (errG, resG) => {
            let opcionesGondolas = resG.rows.map(g => `<option value="${g.id}">${g.nombre}</option>`).join('');

            res.send(`
                <!DOCTYPE html>
                <html lang="es">
                <head>
                    <title>Gestión de Usuarios - U.E. Americano Obrajes</title>
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <link rel="icon" type="image/png" href="/assets/logo.png">
                    <style>
                        body { font-family: sans-serif; background: #fdfdfd; margin: 0; }
                        .header { background: white; padding: 15px 20px; text-align: center; border-bottom: 5px solid #cc0000; display: flex; align-items: center; justify-content: space-between;}
                        .card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border-top: 4px solid #cc0000; margin: 20px auto; width: 90%; max-width: 800px;}
                        .btn-rojo { background: #cc0000; color: white; padding: 12px 20px; border: none; border-radius: 5px; font-weight: bold; cursor: pointer; width: 100%;}
                        .btn-blanco { background: white; color: #cc0000; border: 2px solid #cc0000; padding: 8px 15px; text-decoration: none; border-radius: 5px; font-weight: bold;}
                        input, select { width: 100%; padding: 10px; margin: 5px 0 15px 0; border: 1px solid #ccc; border-radius: 5px; box-sizing: border-box; }
                    </style>
                </head>
                <body>
                    <div class="header">
                        <div style="display:flex; align-items:center; gap:15px;">
                            <img src="/assets/logo.png" onerror="this.src='https://via.placeholder.com/60/cc0000/fff'" style="height: 50px;">
                            <h2 style="color: #cc0000; margin: 0;">Gestión de Usuarios</h2>
                        </div>
                        <div>
                            <a href="/panel" class="btn-blanco">⬅️ Volver</a>
                        </div>
                    </div>

                    <div style="display:flex; flex-wrap:wrap; gap:20px; justify-content:center; padding:20px;">
                        
                        <div class="card" style="margin:0; flex:1; min-width:300px;">
                            <h3 style="color: #cc0000; margin-top:0;">➕ Agregar Nuevo Usuario</h3>
                            <form action="/usuarios/add" method="POST">
                                <label style="font-size:14px; font-weight:bold;">Usuario (sin espacios):</label>
                                <input type="text" name="nuevo_usuario" required>
                                
                                <label style="font-size:14px; font-weight:bold;">Contraseña:</label>
                                <input type="password" name="nueva_password" required>
                                
                                <label style="font-size:14px; font-weight:bold;">Rol del Sistema:</label>
                                <select name="rol" required>
                                    <option value="padre">Padre de Familia</option>
                                    <option value="chofer">Chofer de Góndola</option>
                                    <option value="operador">Operador (Colegio)</option>
                                    <option value="superadmin">Super Admin</option>
                                </select>
                                
                                <label style="font-size:14px; font-weight:bold;">Teléfono (Obligatorio para padres):</label>
                                <input type="number" name="telefono" placeholder="Ej. 71234567">
                                
                                <label style="font-size:14px; font-weight:bold;">Asignar a Góndola (Chofer):</label>
                                <select name="gondola_id">
                                    <option value="">Ninguna / No Aplica</option>
                                    ${opcionesGondolas}
                                </select>
                                <button type="submit" class="btn-rojo" style="margin-top:10px;">Crear Cuenta</button>
                            </form>
                        </div>

                        <div class="card" style="margin:0; flex:2; min-width:500px;">
                            <h3 style="color: #cc0000; margin-top:0;">📋 Usuarios Registrados</h3>
                            <div style="overflow-x:auto;">
                                <table style="width:100%; border-collapse: collapse; text-align: left; min-width: 600px;">
                                    <tr style="background:#cc0000; color:white; text-align:center;">
                                        <th style="padding: 10px;">ID</th><th>Usuario</th><th>Rol</th><th>Celular</th><th>Góndola</th><th>Acciones</th>
                                    </tr>
                                    ${tabla}
                                </table>
                            </div>
                        </div>
                    </div>

                    <div id="modalEditar" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); justify-content:center; align-items:center; z-index:1000;">
                        <div class="card" style="margin:0; width: 90%; max-width: 400px; position:relative;">
                            <button onclick="cerrarModal()" style="position:absolute; top:10px; right:15px; background:none; border:none; font-size:20px; cursor:pointer;">❌</button>
                            <h3 style="color: #cc0000; margin-top:0;">✏️ Editar Usuario</h3>
                            <form action="/usuarios/edit" method="POST">
                                <input type="hidden" name="id" id="edit_id">
                                
                                <label style="font-size:14px; font-weight:bold;">Usuario:</label>
                                <input type="text" name="usuario" id="edit_usuario" required>
                                
                                <label style="font-size:14px; font-weight:bold;">Nueva Contraseña (dejar en blanco para no cambiar):</label>
                                <input type="password" name="password" id="edit_password" placeholder="Solo escribir si desea cambiarla">
                                
                                <label style="font-size:14px; font-weight:bold;">Rol del Sistema:</label>
                                <select name="rol" id="edit_rol" required>
                                    <option value="padre">Padre de Familia</option>
                                    <option value="chofer">Chofer de Góndola</option>
                                    <option value="operador">Operador (Colegio)</option>
                                    <option value="superadmin">Super Admin</option>
                                </select>
                                
                                <label style="font-size:14px; font-weight:bold;">Teléfono:</label>
                                <input type="number" name="telefono" id="edit_telefono">
                                
                                <label style="font-size:14px; font-weight:bold;">Asignar a Góndola:</label>
                                <select name="gondola_id" id="edit_gondola_id">
                                    <option value="">Ninguna / No Aplica</option>
                                    ${opcionesGondolas}
                                </select>
                                <button type="submit" class="btn-rojo" style="margin-top:10px; background:#007bff;">Guardar Cambios</button>
                            </form>
                        </div>
                    </div>

                    <script>
                        function abrirModalEditar(user) {
                            document.getElementById('edit_id').value = user.id;
                            document.getElementById('edit_usuario').value = user.usuario;
                            document.getElementById('edit_rol').value = user.rol;
                            document.getElementById('edit_telefono').value = user.telefono || '';
                            document.getElementById('edit_gondola_id').value = user.gondola_id || '';
                            document.getElementById('edit_password').value = ''; 
                            document.getElementById('modalEditar').style.display = 'flex';
                        }
                        function cerrarModal() {
                            document.getElementById('modalEditar').style.display = 'none';
                        }
                    </script>
                </body>
                </html>
            `);
        });
    });
});

app.post('/usuarios/add', protegerRuta, soloSuperAdmin, (req, res) => {
    let { nuevo_usuario, nueva_password, rol, telefono, gondola_id } = req.body;
    gondola_id = gondola_id ? gondola_id : null;
    
    db.query("INSERT INTO usuarios (usuario, password, rol, telefono, gondola_id) VALUES ($1, $2, $3, $4, $5)", 
    [nuevo_usuario, nueva_password, rol, telefono, gondola_id], (err) => {
        if(err) console.log(err);
        res.redirect('/usuarios');
    });
});

app.post('/usuarios/edit', protegerRuta, soloSuperAdmin, (req, res) => {
    let { id, usuario, password, rol, telefono, gondola_id } = req.body;
    gondola_id = gondola_id ? gondola_id : null;

    let query = "";
    let params = [];

    if (password && password.trim() !== "") {
        query = "UPDATE usuarios SET usuario=$1, password=$2, rol=$3, telefono=$4, gondola_id=$5 WHERE id=$6";
        params = [usuario, password, rol, telefono, gondola_id, id];
    } else {
        query = "UPDATE usuarios SET usuario=$1, rol=$2, telefono=$3, gondola_id=$4 WHERE id=$5";
        params = [usuario, rol, telefono, gondola_id, id];
    }

    db.query(query, params, (err) => {
        if (err) console.log("Error actualizando usuario:", err);
        res.redirect('/usuarios');
    });
});

app.post('/usuarios/delete', protegerRuta, soloSuperAdmin, (req, res) => {
    const { id } = req.body;
    
    db.query("SELECT id FROM estudiantes WHERE padre_id = $1", [id], (err, result) => {
        if (err) {
            console.log("Error buscando hijos:", err);
            return res.redirect('/usuarios');
        }

        let hijosIds = result.rows.map(row => row.id);

        if (hijosIds.length > 0) {
            db.query("DELETE FROM asistencia WHERE estudiante_id = ANY($1::int[])", [hijosIds], () => {
                db.query("DELETE FROM estudiantes WHERE padre_id = $1", [id], () => {
                    db.query("DELETE FROM usuarios WHERE id = $1", [id], () => {
                        res.redirect('/usuarios');
                    });
                });
            });
        } else {
            db.query("DELETE FROM usuarios WHERE id = $1", [id], (errEliminar) => {
                if (errEliminar) console.log("Error eliminando usuario directo:", errEliminar);
                res.redirect('/usuarios');
            });
        }
    });
});

// ==========================================
// 12. GESTIÓN DE ESTUDIANTES 
// ==========================================
app.get('/estudiantes', protegerRuta, soloSuperAdmin, (req, res) => {
    db.query(`
        SELECT e.id, e.nombre, e.curso, u.usuario as papa, g.nombre as gondola
        FROM estudiantes e
        LEFT JOIN usuarios u ON e.padre_id = u.id
        LEFT JOIN gondolas g ON e.gondola_id = g.id
        ORDER BY e.curso, e.nombre ASC
    `, (err, result) => {
        let filas = result ? result.rows : [];
        let tabla = filas.map(f => {
            return `
                <tr style="border-bottom: 1px solid #ddd;">
                    <td style="padding: 10px;">${f.id}</td>
                    <td style="font-weight:bold;">${f.nombre}</td>
                    <td>${f.curso}</td>
                    <td>${f.papa || '-'}</td>
                    <td>${f.gondola || '-'}</td>
                </tr>
            `;
        }).join('');

        res.send(`
            <!DOCTYPE html>
            <html lang="es">
            <head>
                <title>Gestión de Estudiantes - U.E. Americano Obrajes</title>
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <link rel="icon" type="image/png" href="/assets/logo.png">
                <style>
                    body { font-family: sans-serif; background: #fdfdfd; margin: 0; }
                    .header { background: white; padding: 15px 20px; text-align: center; border-bottom: 5px solid #cc0000; display: flex; align-items: center; justify-content: space-between;}
                    .card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border-top: 4px solid #cc0000; margin: 20px auto; width: 90%; max-width: 800px;}
                    .btn-blanco { background: white; color: #cc0000; border: 2px solid #cc0000; padding: 8px 15px; text-decoration: none; border-radius: 5px; font-weight: bold;}
                </style>
            </head>
            <body>
                <div class="header">
                    <div style="display:flex; align-items:center; gap:15px;">
                        <img src="/assets/logo.png" onerror="this.src='https://via.placeholder.com/60/cc0000/fff'" style="height: 50px;">
                        <h2 style="color: #cc0000; margin: 0;">Gestión de Estudiantes</h2>
                    </div>
                    <div>
                        <a href="/panel" class="btn-blanco">⬅️ Volver</a>
                    </div>
                </div>

                <div class="card">
                    <h3 style="color: #cc0000; margin-top:0;">🎓 Base de Datos de Alumnos</h3>
                    <p style="color:#666;">Nota: Los estudiantes ahora son matriculados directamente por sus padres a través del "Portal Familiar" -> "Mis Hijos".</p>
                    <div style="overflow-x:auto;">
                        <table style="width:100%; border-collapse: collapse; text-align: left; min-width: 500px;">
                            <tr style="background:#cc0000; color:white;">
                                <th style="padding: 10px;">ID</th><th>Estudiante</th><th>Curso</th><th>Cuenta Padre</th><th>Góndola</th>
                            </tr>
                            ${tabla || '<tr><td colspan="5" style="padding:10px; text-align:center;">No hay estudiantes registrados.</td></tr>'}
                        </table>
                    </div>
                </div>
            </body>
            </html>
        `);
    });
});

app.listen(3000, '0.0.0.0', () => console.log('🚀 Sistema Multi-Tenant corriendo en puerto 3000'));