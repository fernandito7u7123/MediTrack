# MEDI TRACK

Prototipo de monitoreo de una caja para medicamentos con ESP32-S3, sensores, una aplicación web y avisos por Telegram.

## Ver la aplicación

[Web pública de MEDI TRACK](https://meditrack-publico.aminramos17.workers.dev/) · [Bot de Telegram](https://t.me/GgkajsBot?start=meditrack)

Para suscribirse: abrir el bot, pulsar Iniciar o enviar /start meditrack. /estado consulta la suscripción; /stop la cancela. Los visitantes siguen la misma Caja 01.

## Funciones de esta versión

- Lecturas reales de temperatura, humedad, tapa y movimiento.
- Consulta de la web cada segundo, gráfica, historial y exportación CSV.
- Eventos y avisos de apertura, cierre y movimiento brusco.
- Suscripción individual de varios usuarios a Telegram.
- Rangos y persistencia configurables de temperatura y humedad, con aviso de recuperación. Pendientes de confirmar los límites del envase: no están activos por defecto.
- Modo simulado retirado de la interfaz, de las consultas y de la ruta de generación.
- Asistente gratuito en el navegador basado en similitud semántica y respuestas del sistema; no es un modelo generativo como ChatGPT.

El prototipo registra condiciones y avisa; no refrigera, no controla el ambiente ni certifica la calidad de medicamentos.

## Carpetas

- web/: código React/TypeScript con Vinext, backend Cloudflare Workers, migraciones D1 y pruebas.
- firmware/: programa Arduino C++ para ESP32-S3.
- gateway/: entrada pública y recepción autenticada del webhook de Telegram.
- docs/: montaje, configuración y entrega.

## Cómo se conectan

Sensores → ESP32 → Wi-Fi → API HTTPS → base de datos D1 → web. El servidor detecta eventos y envía avisos al bot de Telegram. La placa conserva el programa y necesita alimentación USB y el Wi-Fi configurado.

## Ejecutar la web localmente

Requiere Node.js 22.13 o posterior y npm. Desde web/:

```sh
npm ci
# Copiar .dev.vars.example como .dev.vars y completar las variables locales.
npx wrangler d1 execute site-creator-d1 --local --file drizzle/0000_wide_silver_samurai.sql
npm run dev
```

Usar la dirección que imprima el servidor (normalmente http://localhost:5173). La inicialización SQL es para una base local nueva, no para ejecutar repetidamente sobre producción. En desarrollo la plantilla incluye inicio de sesión local; ver web/README.md. Las tablas de suscriptores se crean al instalar el bot, no al iniciar la interfaz.

## Pruebas y compilación

Desde web/:

```sh
node --test lib/access.test.mjs lib/monitor-latency.test.mjs lib/public-routes.test.mjs lib/telegram-subscribers.test.mjs lib/assistant-knowledge.test.mjs
npx tsc --noEmit
npm run build
```

Desde gateway/: node --test worker.test.mjs.

## Publicación y configuración

Subir este repositorio a GitHub guarda el código; no despliega automáticamente la aplicación ni copia la base de datos. La versión funcionando usa Sites, un Worker público y D1 en Cloudflare. Ver docs/CONFIGURACION.md antes de cambiar de infraestructura.

Esta entrega conserva el código fuente de la versión publicada con commit bded5fe25e42a208f050dc2a42d10fad5d5416f1. El firmware es la versión autónoma utilizada en las pruebas. Solo se sustituyeron credenciales por ejemplos y se agregó documentación; el original y la web publicada no se modificaron.

## Privacidad

No se incluyen claves reales, Wi-Fi, tokens, historial Git previo, node_modules ni registros de usuarios o mediciones. Las plantillas .example sí se pueden subir. Conservar las credenciales privadas fuera de Git.
