# Asistente gratuito de MEDI TRACK

En Asistente IA, pulsa **Activar IA gratuita en este dispositivo**. La primera carga descarga un modelo MiniLM multilingüe y su motor. Se ejecutan dentro del navegador mediante WebAssembly en un worker; no hace falta una tarjeta, saldo ni claves de OpenAI. Puede consumir datos móviles y memoria del dispositivo. El navegador puede conservar los archivos descargados en caché; si los elimina, tendrá que descargarlos otra vez.

La IA es de reconocimiento semántico: identifica el tema de preguntas en español comparándolas con ejemplos de MEDI TRACK. No es un modelo generativo de conversación general. Una guía y funciones de cálculo producen las respuestas a partir de la instantánea actual del servidor. Las consultas básicas usan reglas y se etiquetan de forma diferente; siguen disponibles sin descargar el modelo.

Temas: resumen de lecturas, temperatura, humedad, estado de caja, movimiento, conexión, Telegram, calibración conceptual, sensores, conservación, CSV y demostración. Puede consultar registros disponibles, hoy (Lima) y última hora. Rechaza preguntas sin relación o con baja coincidencia; no recomienda dosis ni determina la aptitud de un medicamento.

Las preguntas se procesan en el navegador y no se envían a un proveedor de IA. La web sigue consultando sus mediciones en su propio servidor. El modelo se descarga de Hugging Face; el motor puede descargar sus archivos de ejecución desde su CDN. El endpoint anterior /api/ai de pago está desactivado y devuelve HTTP 410. No se modificaron los secretos ni la vinculación de Telegram.

## Desarrollo

- `npm ci` instala las dependencias.
- `npm run dev` prepara el worker del navegador y abre la vista local.
- `npm run build` prepara ese mismo worker y compila el sitio.
- `node --experimental-strip-types --test lib/assistant-knowledge.test.mjs` ejecuta las pruebas de cálculos y alcance.
- `node node_modules/typescript/bin/tsc --noEmit` comprueba los tipos.

El worker `public/medi-ai-worker.js` se genera con `scripts/build-ai-worker.mjs` y no se versiona. La compilación lo incluye como archivo estático. Se usa un paquete independiente para evitar que las herramientas del servidor inyecten código de página dentro del worker del navegador.

Modelo y documentación:
- https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2
- https://huggingface.co/docs/transformers.js

Pruebas realizadas: siete pruebas automatizadas, activación real del modelo en navegador, reconocimiento de una pregunta sobre avisos al teléfono y rechazo de una pregunta sobre fútbol. La precisión no está garantizada para cualquier formulación; cuando no comprende, muestra sus temas compatibles.
