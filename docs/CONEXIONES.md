# Montaje del ESP32-S3

| Componente | Pin | ESP32-S3 |
|---|---|---|
| DHT11 | VCC | 3V3 |
| DHT11 | DATA | GPIO4 |
| DHT11 | GND | GND |
| MPU6050 | VCC | 3V3 |
| MPU6050 | SDA | GPIO8 |
| MPU6050 | SCL | GPIO9 |
| MPU6050 | GND | GND |
| Sensor magnético | Un terminal | GPIO5 |
| Sensor magnético | Otro terminal | GND |

El sensor magnético utiliza INPUT_PULLUP. Mantener el imán alineado con el contacto al cerrar.

En Arduino IDE instalar la plataforma ESP32 de Espressif y las bibliotecas DHT sensor library, Adafruit Unified Sensor, Adafruit MPU6050 y Adafruit BusIO. Elegir ESP32S3 Dev Module, el puerto detectado y USB CDC On Boot Enabled. Monitor a 115200 baudios.

Copiar acceso_privado.example.h a acceso_privado.h y completar localmente. Cambiar TU_RED_WIFI y TU_CLAVE_WIFI en el sketch por una red de 2,4 GHz. No publicar el sketch después de insertar la contraseña. La URL del sketch apunta al servicio existente: cambiarla requiere configurar también autenticación y destino del servidor.

Dejar la caja quieta al iniciar para calibrar el MPU6050. Revisar WIFI:CONECTADO, WEB:OK y calibración lista. La tapa, temperatura y humedad continúan enviándose si el movimiento está calibrando o en error. Probar apertura/cierre y sacudida controlada; no dejar caer la caja. No es necesario cargar el programa de nuevo al cambiar solo la fuente USB.
