// ================= CONFIGURACIÓN DE LIBRERÍAS =================
#define TINY_GSM_MODEM_SIM800 
#include <TinyGsmClient.h>
#include <PubSubClient.h>
#include <HardwareSerial.h> // Librería para el segundo puerto serial

// ================= CONFIGURACIÓN DE PINES =================
// SIM808
#define RXD2 16
#define TXD2 17
#define SerialAT Serial2

// Comunicación con ESP32-CAM
HardwareSerial SerialCam(1); 
#define RX_CAM 4
#define TX_CAM 2 // ESTE PIN SE CONECTA AL RX (Pin 3) DEL ESP32-CAM

// Red Celular
const char apn[]      = "internet.tigo.bo"; 
const char gprsUser[] = "";
const char gprsPass[] = "";

const char* mqtt_server = "broker.hivemq.com";
const char* topico = "tesis/colegio/gondola1/gps";

TinyGsm modem(SerialAT);
TinyGsmClient client(modem);
PubSubClient mqtt(client);

// ================= DATOS DE RUTA =================
struct PuntoRuta {
  double lat;
  double lng;
  int vel;
  const char* nota;
};

// 63 PUNTOS DE LA RUTA
PuntoRuta rutaRealista[] = {
    {-16.526295, -68.105190, 0,  "SALIDA: Colegio Americano"},
    {-16.526290, -68.105367, 15, "Avanzando"},
    {-16.526352, -68.105550, 15, "Avanzando"},
    {-16.526621, -68.105781, 15, "Avanzando"},
    {-16.526668, -68.105875, 20, "Avanzando"},
    {-16.526634, -68.105934, 15, "Avanzando"},
    {-16.526556, -68.106045, 15, "Avanzando"},
    {-16.526435, -68.106261, 17, "Avanzando"},
    {-16.526329, -68.106485, 16, "Avanzando"},
    {-16.526091, -68.106319, 10, "Avanzando"},
    {-16.525995, -68.105979, 19, "Avanzando"},
    {-16.525945, -68.105632, 15, "Avanzando"},
    {-16.525837, -68.105179, 16, "Avanzando"},
    {-16.525618, -68.104744, 18, "Avanzando"},
    {-16.525318, -68.104196, 20, "Avanzando"},
    {-16.525128, -68.103631, 23, "Avanzando"},
    {-16.524889, -68.103183, 27, "Avanzando"},
    {-16.524563, -68.103440, 32, "Avanzando"},
    {-16.524579, -68.103985, 38, "Avanzando"},
    {-16.524735, -68.105031, 45, "Avanzando"},
    {-16.524591, -68.105853, 50, "Avanzando"},
    {-16.524344, -68.106474, 47, "Avanzando"},
    {-16.524168, -68.106175, 40, "Avanzando"},
    {-16.523885, -68.105042, 30, "Avanzando"},
    {-16.524122, -68.104152, 20, "Avanzando"},
    {-16.522727, -68.104178, 15, "Avanzando"},
    {-16.520119, -68.104310, 15, "Avanzando"},
    {-16.520201, -68.104936, 15, "Avanzando"},
    {-16.520226, -68.105667, 15, "Avanzando"},
    {-16.520256, -68.106430, 15, "Avanzando"},
    {-16.520352, -68.107298, 15, "Avanzando"},
    {-16.520294, -68.108034, 15, "Avanzando"},
    {-16.520274, -68.108933, 15, "Avanzando"},
    {-16.520301, -68.109715, 15, "Avanzando"},
    {-16.520362, -68.109919, 15, "Avanzando"},
    {-16.519370, -68.109662, 15, "Avanzando"},
    {-16.518809, -68.109691, 15, "Avanzando"},
    {-16.517755, -68.110351, 15, "Avanzando"},
    {-16.517351, -68.110542, 15, "Avanzando"},
    {-16.517458, -68.109880, 15, "Avanzando"},
    {-16.518115, -68.109769, 15, "Avanzando"},
    {-16.518617, -68.109576, 15, "Avanzando"},
    {-16.518787, -68.109728, 15, "Avanzando"},
    {-16.519531, -68.109742, 15, "Avanzando"},
    {-16.520412, -68.109963, 15, "Avanzando"},
    {-16.520686, -68.110286, 15, "Avanzando"},
    {-16.519773, -68.111204, 15, "Avanzando"},
    {-16.520560, -68.112096, 15, "Avanzando"},
    {-16.520087, -68.112896, 15, "Avanzando"},
    {-16.519749, -68.113378, 15, "Avanzando"},
    {-16.518603, -68.113504, 15, "Avanzando"},
    {-16.517624, -68.113594, 15, "Avanzando"},
    {-16.517013, -68.113385, 15, "Avanzando"},
    {-16.516060, -68.113389, 15, "Avanzando"},
    {-16.515200, -68.113325, 15, "Avanzando"},
    {-16.514518, -68.113459, 15, "Avanzando"},
    {-16.513848, -68.113325, 15, "Avanzando"},
    {-16.513310, -68.113858, 15, "Avanzando"},
    {-16.513579, -68.114153, 15, "Avanzando"},
    {-16.513738, -68.114508, 15, "Avanzando"},
    {-16.497536, -68.121171, 20, "Fuera de ruta"},
    {-16.494465, -68.121285, 20, "Fuera de ruta"},
    {-16.491877, -68.121529, 20, "Fuera de ruta"},
    {-16.514139, -68.114475, 15, "Avanzando"},
    {-16.514121, -68.113945, 15, "Avanzando"},
    {-16.514637, -68.113947, 0,  "Parada: FIN DE RUTA"}
};

int totalPuntos = sizeof(rutaRealista) / sizeof(rutaRealista[0]);
int indiceActual = 0;

// Temporizadores
unsigned long tiempoAnteriorGPS = 0;
unsigned long tiempoAnteriorFoto = 0;
const long intervaloGPS = 4000;      // Enviar GPS cada 4 segundos
const long intervaloFoto = 60000;    // Pedir foto cada 60 segundos (1 minuto)

void setupModem() {
  Serial.println("Inicializando modem SIM808...");
  modem.restart();
  
  Serial.print("Conectando a la red celular...");
  if (!modem.waitForNetwork()) while (true); 
  Serial.println(" OK");

  Serial.print("Conectando al APN: ");
  Serial.print(apn);
  if (!modem.gprsConnect(apn, gprsUser, gprsPass)) while (true);
  Serial.println(" GPRS OK!");
}

void reconnectMQTT() {
  while (!mqtt.connected()) {
    Serial.print("Intentando conexion MQTT...");
    String clientId = "ESPGondola-";
    clientId += String(random(0xffff), HEX);
    
    if (mqtt.connect(clientId.c_str())) {
      Serial.println(" Conectado!");
    } else {
      delay(5000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(10);
  
  // Iniciar puerto serial para el SIM808
  SerialAT.begin(9600, SERIAL_8N1, RXD2, TXD2);
  
  // Iniciar el segundo puerto serial para mandar comandos a la cámara
  SerialCam.begin(115200, SERIAL_8N1, RX_CAM, TX_CAM);
  
  setupModem();
  mqtt.setServer(mqtt_server, 1883);
  Serial.println("Simulador GPRS + Disparador de Cámara iniciado.");
}

void loop() {
  if (!mqtt.connected()) reconnectMQTT();
  mqtt.loop();

  unsigned long tiempoActual = millis();

  // --- 1. TAREA: MANDAR LA ORDEN DE FOTO CADA 60 SEGUNDOS ---
  if (tiempoActual - tiempoAnteriorFoto >= intervaloFoto) {
    tiempoAnteriorFoto = tiempoActual;
    Serial.println("📸 Solicitando a la ESP32-CAM que tome y suba una foto...");
    SerialCam.print('1'); // Manda el caracter '1' por el cable TX al RX de la cámara
  }

  // --- 2. TAREA: MANDAR EL GPS CADA 4 SEGUNDOS ---
  if (indiceActual < totalPuntos) {
    if (tiempoActual - tiempoAnteriorGPS >= intervaloGPS) {
      tiempoAnteriorGPS = tiempoActual;

      char payload[100];
      snprintf(payload, sizeof(payload), "{\"lat\":%.6f,\"lng\":%.6f,\"vel\":%d}", 
               rutaRealista[indiceActual].lat, 
               rutaRealista[indiceActual].lng, 
               rutaRealista[indiceActual].vel);

      mqtt.publish(topico, payload);

      Serial.print("GPS -> ");
      Serial.println(payload);

      indiceActual++;
    }
  }
}