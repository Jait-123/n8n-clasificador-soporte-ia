# Clasificador de solicitudes de soporte con IA

[![Pruebas](https://github.com/Jait-123/n8n-clasificador-soporte-ia/actions/workflows/pruebas.yml/badge.svg)](https://github.com/Jait-123/n8n-clasificador-soporte-ia/actions/workflows/pruebas.yml)

Leer y repartir solicitudes a mano es lento, y las urgentes se pierden entre las demás. Este flujo de n8n las recibe, las clasifica por tema y urgencia con Claude, y avisa al equipo por Telegram. Cuando el modelo duda o falla, decide una persona. Ninguna solicitud aceptada depende de que la IA responda.

![Flujo principal en n8n](docs/flujo-principal.png)

> **In English:** n8n workflow that triages support tickets with an LLM (schema-constrained JSON), routes uncertain cases to human review, and handles idempotency, retries and failures. Runs locally with Docker, no accounts or API keys needed.

**Tecnologías:** n8n, Claude, PostgreSQL, Telegram, Docker, JavaScript, GitHub Actions.

## Probarlo

Necesitas Docker y, para las pruebas, Node 20 o superior.

```bash
git clone https://github.com/Jait-123/n8n-clasificador-soporte-ia.git
cd n8n-clasificador-soporte-ia
docker compose up -d --wait
node tests/e2e.mjs
```

Usa los puertos 5678 y 8080: si ya tienes otro n8n abierto, detenlo antes. La demo guarda sus datos aparte.

La demo reemplaza Claude y Telegram por un [servidor simulado](demo/mock-server.mjs) que clasifica por palabras clave. Sirve para ver y probar el flujo, **no para medir la calidad de la IA**.

Para enviar una solicitud a mano:

```bash
curl -X POST http://localhost:5678/webhook/support-tickets \
  -H "X-API-Key: demo-key" -H "Content-Type: application/json" \
  -d '{"external_id":"web-1001","customer_email":"ana@example.com","subject":"Me cobraron dos veces","body":"Veo dos cargos del mismo pago."}'

docker compose logs mock   # muestra el aviso que habría llegado a Telegram
```

En PowerShell (Windows):

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:5678/webhook/support-tickets `
  -Headers @{ "X-API-Key" = "demo-key" } -ContentType "application/json" `
  -Body '{"external_id":"web-1002","customer_email":"ana@example.com","subject":"Me cobraron dos veces","body":"Veo dos cargos del mismo pago."}'
```

El editor está en http://localhost:5678 (la primera vez pide crear un usuario local). El formulario de revisión usa `revisor` / `demo`. Para borrar la demo y sus datos: `docker compose down -v`.

![Un caso dudoso, de la clasificación a la revisión](docs/demo.gif)

## Cómo funciona

```mermaid
flowchart LR
  A[Webhook] --> B{¿Datos válidos?}
  B -- no --> C[400 con detalle]
  B -- sí --> D[(Guardar ticket)]
  D --> E{¿Es nuevo?}
  E -- no --> F[200 duplicado]
  E -- sí --> G[202 aceptado]
  G --> H[Claude: categoría, urgencia, confianza]
  H -- respuesta o error --> I{¿Es confiable?}
  I -- sí --> J[Aviso al equipo]
  I -- no --> K[Aviso de revisión]
  K --> L[Formulario: decide una persona]
```

| Archivo | Función |
|---|---|
| [`1-clasificar-solicitudes.json`](workflows/1-clasificar-solicitudes.json) | Flujo principal |
| [`2-revision-humana.json`](workflows/2-revision-humana.json) | Formulario para confirmar o corregir |
| [`3-manejo-errores.json`](workflows/3-manejo-errores.json) | Registra y alerta los fallos de los otros dos |
| [`db/schema.sql`](db/schema.sql) | Tablas y vista de seguimiento |

## Decisiones de diseño

| Decisión | Motivo |
|---|---|
| Guardar el ticket antes de responder 202 | Si la base falla, quien envía recibe un 500 y puede reintentar. Nunca se confirma algo que no se guardó. |
| Idempotencia con `external_id` y restricción `UNIQUE` | Un reintento o un doble clic no crea otra fila ni otro aviso, ni siquiera con envíos simultáneos. Sin `external_id`, se deduplica por contenido y día. |
| Salida limitada por un esquema JSON, y validada otra vez en el flujo | El modelo solo puede elegir categorías conocidas. La segunda validación cubre respuestas cortadas o rechazadas. |
| El fallo de la IA es una ruta normal, no una excepción | Tras tres intentos, el ticket pasa a revisión con el motivo `ai_unavailable`. |
| Conservar la propuesta de la IA junto a la decisión humana | Permite medir cuánto coinciden (vista `review_agreement`). |
| Ocultar correos y números largos antes de llamar al modelo | No los necesita para clasificar. |
| Tratar el texto del cliente como dato | Las instrucciones escritas dentro de un ticket no deben seguirse, y el esquema limita el daño si ocurre. |

Un ticket va a revisión si la confianza es menor que 0.75, si la categoría es `other`, o si la IA falla, rechaza la solicitud o responde algo inválido.

## Qué se probó

`tests/e2e.mjs` ejecuta 12 pruebas contra n8n y PostgreSQL reales, con Claude y Telegram simulados: autenticación, validación, clasificación, las rutas a revisión, diez envíos simultáneos del mismo ticket, escape de HTML, revisión humana y fallo del aviso.

## Usarlo con servicios reales

Funciona en n8n Cloud o en una instalación propia. Se desarrolló con n8n 2.49.9.

1. Ejecuta [`db/schema.sql`](db/schema.sql) en tu PostgreSQL.
2. Importa los tres archivos de `workflows/`, empezando por el 3.
3. Crea y asigna las credenciales: Header Auth (webhook), Basic Auth (formulario), Postgres, Anthropic y Telegram.
4. En el nodo **Configuración** de los flujos 1 y 3, cambia `telegramChatId`. En el flujo 1, también `reviewFormUrl`.
5. En los ajustes de los flujos 1 y 2, elige el flujo 3 como *Error Workflow*. Al importar desde el editor, los identificadores pueden cambiar.
6. Publica los tres flujos.

El modelo por defecto es `claude-opus-5-6`, que exige que Anthropic retenga los datos 30 días. Se cambia en el nodo **Configuración**; `claude-haiku-5-5` cuesta 40 veces menos por token (precios de diciembre de 2026) y conviene compararlo con tickets propios antes de elegir.

## Limitaciones

- **Todavía no se ha ejecutado contra las API reales de Claude y Telegram.** Lo probado usa el servidor simulado.
- **La calidad de la clasificación no está medida.** Haría falta un conjunto de tickets etiquetados por personas.
- **La confianza la declara el propio modelo y no está calibrada.** El umbral de 0.75 es un punto de partida, no un valor validado.
- `review_agreement` solo incluye tickets revisados, que son los más difíciles. No equivale a la exactitud global.
- Si n8n se detiene justo después del 202, el ticket queda guardado como `received` sin clasificar. Falta un proceso programado que los recupere.
- El ocultamiento de datos usa expresiones regulares: no detecta nombres ni direcciones.
