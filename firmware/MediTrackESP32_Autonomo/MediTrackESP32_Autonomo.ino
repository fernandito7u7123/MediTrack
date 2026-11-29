#include <WiFi.h>

// Completa SOLO estas dos lineas en tu computadora. No compartas la clave.
const char* WIFI_NOMBRE = "TU_RED_WIFI";
const char* WIFI_CLAVE = "TU_CLAVE_WIFI";

#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <time.h>
#include <esp_system.h>
#include "acceso_privado.h"
const char* CLOUD_URL="https://meditrack-trujillo.aminramos17.chatgpt.site/api/device";
struct CloudReading {float temperature,humidity;bool closed;uint8_t movement;bool valid;uint32_t captured;};
struct CloudPacket {CloudReading reading;uint32_t sequence;bool event;};
portMUX_TYPE cloudMux=portMUX_INITIALIZER_UNLOCKED;
CloudReading latestCloud={}; QueueHandle_t transitionQueue=nullptr;
uint32_t cloudSequence=0,lastCloudCapture=0,lastCloudWarning=0;
char bootCloudId[20];bool capturedBefore=false;uint8_t lastCloudMotion=255;
bool reedCandidate=true,reedStable=true,reedReady=false;uint32_t reedSince=0;
const char* motionName(uint8_t state){return state==3?"ERROR MPU6050":state==2?"CALIBRANDO":state==1?"MOVIMIENTO BRUSCO":"NORMAL";}
void captureForCloud(uint32_t now,float temp,float hum,bool closed,uint8_t movement,bool valid){
 if(uint32_t(now-lastCloudCapture)<20)return;lastCloudCapture=now;
 if(!reedReady){reedReady=true;reedCandidate=reedStable=closed;reedSince=now;}
 if(closed!=reedCandidate){reedCandidate=closed;reedSince=now;}
 if(uint32_t(now-reedSince)>=80)reedStable=reedCandidate;
 CloudReading r={temp,hum,reedStable,movement,valid,now};
 portENTER_CRITICAL(&cloudMux);latestCloud=r;portEXIT_CRITICAL(&cloudMux);
 if(!valid){capturedBefore=false;return;}
 // Conservar transiciones de movimiento; la caja usa solo el estado mas reciente.
 if(!capturedBefore||movement!=lastCloudMotion){
   CloudPacket p={r,++cloudSequence,true};
   if(transitionQueue&&xQueueSend(transitionQueue,&p,0)==pdTRUE){capturedBefore=true;lastCloudMotion=movement;}
   else if(uint32_t(now-lastCloudWarning)>3000){lastCloudWarning=now;Serial.println("WEB:COLA MOVIMIENTO LLENA; revisar red.");}
 }
}
void cloudTask(void*){
 configTime(0,0,"pool.ntp.org","time.google.com");
 NetworkClientSecure tls;tls.useBuiltinCACertBundle();tls.setHandshakeTimeout(10);
 HTTPClient http;http.setConnectTimeout(6000);http.setTimeout(7000);http.setReuse(true);
 http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
 if(!http.begin(tls,CLOUD_URL)){Serial.println("WEB:Error al preparar HTTPS.");vTaskDelete(nullptr);return;}
 http.addHeader("Content-Type","application/json");
 http.addHeader("Authorization",String("Bearer ")+SITE_ACCESS);
 http.addHeader("OAI-Sites-Authorization",String("Bearer ")+SITE_ACCESS);
 bool pending=false,haveAck=false,lastAckClosed=false;CloudPacket p={};
 uint32_t lastAttempt=0,lastConfirmed=0,lastClockWarning=0,periodicSequence=0;
 for(;;){
  uint32_t now=millis();CloudReading current;
  portENTER_CRITICAL(&cloudMux);current=latestCloud;portEXIT_CRITICAL(&cloudMux);
  if(WiFi.status()!=WL_CONNECTED){vTaskDelay(pdMS_TO_TICKS(50));continue;}
  if(time(nullptr)<1735689600){if(uint32_t(now-lastClockWarning)>10000){lastClockWarning=now;Serial.println("WEB:Esperando hora HTTPS.");}vTaskDelay(pdMS_TO_TICKS(100));continue;}
  if(pending&&uint32_t(now-p.reading.captured)>7000){pending=false;Serial.println("WEB:Transicion vencida sin confirmar.");}
  if(!pending){
   while(xQueueReceive(transitionQueue,&p,0)==pdTRUE){if(uint32_t(now-p.reading.captured)<=7000){pending=true;break;}Serial.println("WEB:Transicion antigua descartada.");}
   if(!pending&&current.valid&&uint32_t(now-current.captured)<2500&&(!haveAck||current.closed!=lastAckClosed||uint32_t(now-lastConfirmed)>=1000)){
    p={current,++periodicSequence,false};pending=true;
   }
   if(!pending){vTaskDelay(pdMS_TO_TICKS(20));continue;}
   // Un evento conserva el movimiento de la transicion, pero informa la caja actual.
   if(p.event&&current.valid&&uint32_t(now-current.captured)<2500)p.reading.closed=current.closed;
   lastAttempt=now-1000;
  }
  if(uint32_t(now-lastAttempt)<1000){vTaskDelay(pdMS_TO_TICKS(20));continue;}lastAttempt=now;
  char id[90];snprintf(id,sizeof(id),"esp32-%s-%c-%lu",bootCloudId,p.event?'e':'p',(unsigned long)p.sequence);
  char body[320];snprintf(body,sizeof(body),"{\"id\":\"%s\",\"temperature\":%.2f,\"humidity\":%.2f,\"box\":\"%s\",\"movement\":\"%s\"}",id,p.reading.temperature,p.reading.humidity,p.reading.closed?"CERRADA":"ABIERTA",motionName(p.reading.movement));
  uint32_t start=millis();int code=http.POST((uint8_t*)body,strlen(body));
  String response=code>0?http.getString():"";
  if(code==200&&(response.indexOf("\"ok\":true")>=0||response.indexOf("\"duplicate\":true")>=0)){
   haveAck=true;lastAckClosed=p.reading.closed;lastConfirmed=millis();pending=false;
   Serial.printf("WEB:OK CAJA:%s MOV:%s RESPUESTA_MS:%lu EDAD_MS:%lu\n",p.reading.closed?"CERRADA":"ABIERTA",motionName(p.reading.movement),(unsigned long)(millis()-start),(unsigned long)(millis()-p.reading.captured));
  }else{
   Serial.printf("WEB:HTTP %d. Comprobar internet y acceso.\n",code);
   // Estados periodicos se sustituyen por el mas reciente. Un evento reintenta mismo ID/cuerpo.
   if(!p.event)pending=false;
   vTaskDelay(pdMS_TO_TICKS(250));
  }
  vTaskDelay(pdMS_TO_TICKS(20));
 }
}
void startCloud(){
 snprintf(bootCloudId,sizeof(bootCloudId),"%08lx%08lx",(unsigned long)esp_random(),(unsigned long)esp_random());
 transitionQueue=xQueueCreate(16,sizeof(CloudPacket));
 if(!transitionQueue){Serial.println("WEB:Error de memoria de cola.");return;}
 if(xTaskCreate(cloudTask,"meditrack_https",14336,nullptr,1,nullptr)!=pdPASS)Serial.println("WEB:Error de tarea HTTPS.");
}

bool wifiConfigurado=false, wifiConectadoAntes=false;
uint32_t ultimoAvisoWifi=0, ultimoIntentoWifi=0;

void iniciarWifi(){
  if(String(WIFI_NOMBRE)=="TU_RED_WIFI" || !strlen(WIFI_NOMBRE) || String(WIFI_CLAVE)=="TU_CLAVE_WIFI"){
    Serial.println("WIFI:FALTA CONFIGURAR nombre y clave al principio del programa.");
    return;
  }
  wifiConfigurado=true;
  WiFi.persistent(false);
  WiFi.setHostname("meditrack-caja01");
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NOMBRE,WIFI_CLAVE);
  ultimoIntentoWifi=millis();
  Serial.println("WIFI:CONECTANDO - los sensores siguen funcionando.");
}

void revisarWifi(uint32_t ahora){
  if(!wifiConfigurado)return;
  bool conectado=WiFi.status()==WL_CONNECTED;
  if(conectado && !wifiConectadoAntes){
    Serial.print("WIFI:CONECTADO IP:"); Serial.println(WiFi.localIP());
    Serial.println("INFO:Wi-Fi listo. Esperando confirmacion WEB:OK.");
  }
  if(!conectado && wifiConectadoAntes)Serial.println("WIFI:CONEXION PERDIDA - reintentando.");
  wifiConectadoAntes=conectado;
  if(!conectado && uint32_t(ahora-ultimoAvisoWifi)>=10000){
    ultimoAvisoWifi=ahora;
    Serial.println("WIFI:SIN CONEXION. Revisar red 2.4 GHz, nombre, clave y cobertura.");
  }
  if(!conectado && uint32_t(ahora-ultimoIntentoWifi)>=30000){
    ultimoIntentoWifi=ahora; WiFi.reconnect();
  }
}

#include <Wire.h>
#include <DHT.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>

#include <math.h>
#include <stdint.h>

// Thresholds are starting values for this prototype, not validated cargo limits.
class ShockDetector {
public:
  float threshold = 6.0f;          // m/s² above/below measured gravity (~0.61 g)
  float releaseThreshold = 2.5f;
  float gravity = 9.80665f;
  bool active = false;

  bool update(float magnitude, uint32_t now) {
    const float dynamic = fabsf(magnitude - gravity);
    if (dynamic >= threshold) {
      if (consecutive < 2) ++consecutive;
    } else {
      consecutive = 0;
    }
    // Two samples reject small isolated spikes; a much stronger impact is immediate.
    if (consecutive >= 2 || dynamic >= threshold * 2.0f) {
      active = true;
      lastImpact = now;
      quiet = false;
    }
    if (active) {
      if (dynamic < releaseThreshold) {
        if (!quiet) { quiet = true; quietSince = now; }
        if (uint32_t(now - quietSince) >= 1000 && uint32_t(now - lastImpact) >= 1500) {
          active = false;
          consecutive = 0;
        }
      } else quiet = false;
    }
    return active;
  }
private:
  uint8_t consecutive = 0;
  bool quiet = false;
  uint32_t lastImpact = 0, quietSince = 0;
};


// Tabla de conexiones aportada por el usuario. No se activa la cámara.
constexpr uint8_t DHT_PIN=4, REED_PIN=5, SDA_PIN=8, SCL_PIN=9;
DHT dht(DHT_PIN,DHT11);
Adafruit_MPU6050 mpu;
ShockDetector shock;
bool mpuOK=false, calibrated=false;
float temperature=NAN, humidity=NAN, peak=0;
uint32_t lastSample=0,lastDht=0,lastReport=0,lastRetry=0;
uint16_t samples=0;
float sum=0, minA=1000,maxA=0,maxGyro=0;

void resetCalibration(){samples=0;sum=0;minA=1000;maxA=0;maxGyro=0;}
bool beginMPU(){
  if(!mpu.begin(0x68,&Wire)&&!mpu.begin(0x69,&Wire))return false;
  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  mpu.setGyroRange(MPU6050_RANGE_500_DEG);
  mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);
  resetCalibration();calibrated=false;
  Serial.println("INFO:MPU6050 detectado. Deja la caja quieta unos 3 segundos.");
  return true;
}
void setup(){
  Serial.begin(115200);
  delay(1500);
  Serial.println("\nMEDI TRACK - PRUEBA ESP32-S3 - 115200 baudios");
  Serial.println("DHT11=GPIO4 REED=GPIO5 SDA=GPIO8 SCL=GPIO9. Alimentacion: 3V3.");
  pinMode(REED_PIN,INPUT_PULLUP);
  Wire.begin(SDA_PIN,SCL_PIN);Wire.setClock(100000);Wire.setTimeOut(50);
  dht.begin();
  iniciarWifi();
  startCloud();
  mpuOK=beginMPU();
  if(!mpuOK)Serial.println("ERROR:MPU6050 no detectado. Revisar SDA8/SCL9/VCC/GND; se reintentara.");
}
void loop(){
  uint32_t now=millis();
  revisarWifi(now);
  if(Serial.available()){
    char c=Serial.read();
    if(c=='c'||c=='C'){shock=ShockDetector();calibrated=false;resetCalibration();Serial.println("INFO:Recalibrando. Mantener quieto.");}
  }
  if(!mpuOK&&uint32_t(now-lastRetry)>=5000){lastRetry=now;mpuOK=beginMPU();}
  if(mpuOK&&uint32_t(now-lastSample)>=20){
    lastSample=now;
    sensors_event_t a,g,t;
    if(!mpu.getEvent(&a,&g,&t)){
      mpuOK=false;calibrated=false;shock=ShockDetector();
      Serial.println("ERROR:Lectura MPU6050 fallida.");
    }else{
      float mag=sqrtf(a.acceleration.x*a.acceleration.x+a.acceleration.y*a.acceleration.y+a.acceleration.z*a.acceleration.z);
      float gyro=sqrtf(g.gyro.x*g.gyro.x+g.gyro.y*g.gyro.y+g.gyro.z*g.gyro.z);
      if(!calibrated){
        sum+=mag;minA=min(minA,mag);maxA=max(maxA,mag);maxGyro=max(maxGyro,gyro);samples++;
        if(samples>=125){
          float mean=sum/samples;
          Serial.printf("CALIB:MEDIA_M_S2:%.2f VARIACION_M_S2:%.2f GIRO_RAD_S:%.3f\n",mean,maxA-minA,maxGyro);
          // La prueba en reposo registró 0.305 rad/s con variación de aceleración
          // de 0.06–0.08 m/s². Este margen solo afecta la calibración inicial.
          if(mean>=8&&mean<=11.5f&&maxA-minA<1.0f&&maxGyro<0.35f){
            shock.gravity=mean;calibrated=true;
            Serial.println("INFO:LISTO. Umbral inicial de sacudida=6 m/s2; requiere validacion fisica.");
          }else Serial.println("INFO:No estaba en reposo o hay ruido. Deja quieto; repitiendo calibracion.");
          resetCalibration();
        }
      }else{
        float dynamic=fabsf(mag-shock.gravity);peak=max(peak,dynamic);
        bool previous=shock.active;shock.update(mag,now);
        if(!previous&&shock.active)Serial.println("ALERTA:MOVIMIENTO BRUSCO - nuevo incidente");
        if(previous&&!shock.active)Serial.println("INFO:Movimiento nuevamente NORMAL");
      }
    }
  }
  captureForCloud(now,temperature,humidity,digitalRead(REED_PIN)==LOW,!mpuOK?3:!calibrated?2:shock.active?1:0,isfinite(temperature) && isfinite(humidity));
  if(uint32_t(now-lastDht)>=2200){
    lastDht=now;temperature=dht.readTemperature();humidity=dht.readHumidity();
  }
  if(uint32_t(now-lastReport)>=1000){
    lastReport=now;
    Serial.print("TEMP:");if(isnan(temperature))Serial.print("ERROR");else Serial.print(temperature,1);
    Serial.print(",HUM:");if(isnan(humidity))Serial.print("ERROR");else Serial.print(humidity,1);
    Serial.print(",CAJA:");Serial.print(digitalRead(REED_PIN)==LOW?"CERRADA":"ABIERTA");
    Serial.print(",MOV:");Serial.print(!mpuOK?"ERROR MPU6050":!calibrated?"CALIBRANDO":shock.active?"MOVIMIENTO BRUSCO":"NORMAL");
    Serial.print(",PICO_M_S2:");Serial.println(peak,2);peak=0;
  }
}
