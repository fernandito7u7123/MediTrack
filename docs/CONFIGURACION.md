# Servicios y límites de la entrega

## Arquitectura actual

El frontend y backend están publicados en Sites; .openai/hosting.json conserva la identidad del proyecto. El gateway permite consultas públicas y un webhook autenticado; bloquea otras escrituras públicas. Las credenciales no se incluyen. El administrador se identifica mediante cabeceras verificadas por Sites y ADMIN_EMAILS. No confiar en esas cabeceras enviadas directamente por clientes si se publica el origen fuera de Sites: requiere adaptar la autenticación. GitHub Pages por sí solo no ejecuta este backend ni D1.

## Secretos

Origen: DEVICE_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_SETUP_SECRET, ADMIN_EMAILS. Gateway: SITE_ACCESS (acceso de servicio del origen) y TELEGRAM_WEBHOOK_SECRET (igual al origen). Firmware: SITE_ACCESS en acceso_privado.h, utilizado por la integración actual para las dos cabeceras de acceso; coordinar con DEVICE_API_KEY y el acceso de servicio Sites. No intercambiar el token del bot con la clave del dispositivo.

Las direcciones actuales están en el sketch, gateway/worker.mjs, gateway/configurar-bot.mjs y web/lib/telegram-subscribers.ts. Cambiar a un nuevo despliegue requiere revisar esos destinos, crear la base D1, aplicar el esquema y configurar secretos. No basta cambiar una URL para migrar toda la instalación.

## Telegram

La instalación protegida POST /api/telegram/setup crea las tablas de suscriptores, deduplicación y cola de entregas, y registra el webhook público. Requiere Authorization Bearer TELEGRAM_SETUP_SECRET y acceso de servicio al origen. El helper configurar-bot.mjs recibe por entrada oculta un JSON con service (acceso de servicio) y setup (secreto de instalación). No pegar esos valores en GitHub, ni pasarlos como argumentos visibles. El modo health consulta el estado. No ejecutar getUpdates mientras está activo el webhook.

Los avisos requieren telegramEnabled=true. Temperatura y humedad requieren además confirmar sus rangos de producto. Hay hasta 100 suscriptores. Los reintentos dependen de nuevas lecturas reales; una interrupción de internet puede retrasar avisos. No se garantiza entrega exactamente una vez.

## Datos de la entrega

Se entrega código y migraciones, sin volcado de producción ni cuentas de usuarios. Los registros antiguos de demostración no se borraron en producción; no se muestran. El asistente local utiliza un modelo de similitud semántica y respuestas programadas, no generación libre.
