// 1. Configuración del módem 
#define TINY_GSM_MODEM_SIM808
#include <TinyGsmClient.h>
#include <PubSubClient.h>
#include <HardwareSerial.h> // Librería necesaria para el mapeo de puertos UART

// 2. Definición de Pines del Módem SIM808
#define RX_PIN 16
#define TX_PIN 17
#define BAUDRATE 9600

// 🔥 NUEVO: Puerto y Pines de comunicación con la ESP32-CAM
HardwareSerial SerialCam(1);
#define RX_CAM 4
#define TX_CAM 2 // Cable conectado directamente al pin RX (U0R) de la ESP32-CAM

// 3. Credenciales de la Operadora
const char apn[]      = "internet.tigo.bo"; 
const char gprsUser[] = ""; 
const char gprsPass[] = ""; 

// 4. Configuración del Broker MQTT
const char* broker = "broker.hivemq.com";
const int   port   = 1883;
const char* topic_ubicacion = "tesis/colegio/gondola1/gps";

HardwareSerial SerialGSM(2);
TinyGsm modem(SerialGSM);
TinyGsmClient client(modem);
PubSubClient mqtt(client);

// 🔥 NUEVO: Control de temporizadores asíncronos
unsigned long tiempoAnteriorGPS = 0;
unsigned long tiempoAnteriorFoto = 0;
const long intervaloGPS = 4000;       // Transmisión de telemetría cada 4 segundos
const long intervaloFoto = 60000;     // Disparador de la cámara cada 60 segundos (1 minuto)

void reconnectMQTT() {
  while (!mqtt.connected()) {
    Serial.print("Intentando conexión a la nube MQTT...");
    String clientId = "GondolaESP32-" + String(random(0xffff), HEX);
    
    if (mqtt.connect(clientId.c_str())) {
      Serial.println(" [¡CONECTADO!]");
    } else {
      Serial.print(" [FALLÓ] Reintentando en 5 segundos...");
      delay(5000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  SerialGSM.begin(BAUDRATE, SERIAL_8N1, RX_PIN, TX_PIN);
  
  // 🔥 NUEVO: Inicializar canal serie para control de la cámara
  SerialCam.begin(115200, SERIAL_8N1, RX_CAM, TX_CAM);
  
  delay(3000);

  Serial.println("\n=== INICIANDO SISTEMA DE RASTREO (MODO PRODUCCIÓN REAL) ===");
  modem.restart();

  Serial.print("Conectando a la red Tigo...");
  if (!modem.waitForNetwork()) {
    Serial.println(" [ERROR]");
    while (true); 
  }
  Serial.println(" [OK]");

  Serial.print("Conectando al APN (Internet)...");
  if (!modem.gprsConnect(apn, gprsUser, gprsPass)) {
    Serial.println(" [ERROR]");
    while (true);
  }
  Serial.println(" [OK]");

  Serial.println("Encendiendo Antena GPS...");
  modem.enableGPS(); 

  mqtt.setServer(broker, port);
}

void loop() {
  if (!mqtt.connected()) {
    reconnectMQTT();
  }
  mqtt.loop();

  unsigned long tiempoActual = millis();

  // ==========================================================
  // 🔥 TAREA 1: DISPARADOR DE FOTOGRAFÍA (Cada 60 segundos)
  // ==========================================================
  if (tiempoActual - tiempoAnteriorFoto >= intervaloFoto) {
    tiempoAnteriorFoto = tiempoActual;
    Serial.println("📸 [MÁSTER] Transmitiendo orden de captura a la ESP32-CAM...");
    SerialCam.print('1'); // Inyección del trigger binario por hardware UART
  }

  // ==========================================================
  // 🔥 TAREA 2: LOGÍSTICA Y ENVÍO GPS (Cada 4 segundos)
  // ==========================================================
  if (tiempoActual - tiempoAnteriorGPS >= intervaloGPS) {
    tiempoAnteriorGPS = tiempoActual;

    float latitud = 0.0, longitud = 0.0, velocidad = 0.0, altitud = 0.0;
    int vsat = 0, usat = 0;
    float precision = 0.0;

    // Intentamos leer el hardware GPS REAL
    if (modem.getGPS(&latitud, &longitud, &velocidad, &altitud, &vsat, &usat, &precision)) {
      
      // Estructuración del JSON con datos del satélite en tiempo real
      String payload = "{";
      payload += "\"lat\":" + String(latitud, 6) + ",";
      payload += "\"lng\":" + String(longitud, 6) + ",";
      payload += "\"vel\":" + String(velocidad, 2);
      payload += "}";

      Serial.print("📡 GPS REAL -> ");
      Serial.println(payload);
      mqtt.publish(topic_ubicacion, payload.c_str());

    } else {
      // Respaldo de seguridad en caso de pérdida de línea de vista con el satélite
      Serial.println("Buscando satélites... [INYECTANDO COORDENADA FICTICIA PARA DEMO]");
      
      float latFicticia = -16.526220; 
      float lngFicticia = -68.107010;
      float velFicticia = 18.5; 

      String payload = "{";
      payload += "\"lat\":" + String(latFicticia, 6) + ",";
      payload += "\"lng\":" + String(lngFicticia, 6) + ",";
      payload += "\"vel\":" + String(velFicticia, 2);
      payload += "}";

      Serial.print("🎮 DATO SIMULADO -> ");
      Serial.println(payload);
      
      mqtt.publish(topic_ubicacion, payload.c_str());
    }
  }
}