// Servidor simulado para la demo y las pruebas. NO es IA: clasifica por palabras clave.
// Imita solo lo que usan los flujos: POST /v1/messages (Claude) y sendMessage (Telegram).
import { createServer } from 'node:http';

const sent = []; // mensajes de Telegram recibidos, visibles en GET /telegram

const RULES = [
  [/factura|cobr|reembolso|pago/i, 'billing', 'high', 0.94],
  [/error|caíd|no carga|falla/i, 'technical', 'critical', 0.95],
  [/contraseña|acceso|cuenta/i, 'account', 'medium', 0.91],
  [/pedido|envío|entrega/i, 'shipping', 'medium', 0.9],
  [/horario|información|precio/i, 'general', 'low', 0.88],
];

function classify(text) {
  const hit = RULES.find(([pattern]) => pattern.test(text));
  const [, category, urgency, confidence] = hit ?? [null, 'general', 'low', 0.41];
  return { category, urgency, confidence, summary: `[Simulado] Solicitud de tipo ${category}.` };
}

function claude(req, body) {
  // Reproduce los requisitos de la API real que harían fallar una petición mal armada.
  if (!req.headers['x-api-key']) return [401, { type: 'error', error: { type: 'authentication_error', message: 'x-api-key required' } }];
  if (!req.headers['anthropic-version'] || !body.model || !body.max_tokens || body.output_config?.format?.type !== 'json_schema') {
    return [400, { type: 'error', error: { type: 'invalid_request_error', message: 'Petición incompleta' } }];
  }
  const text = body.messages[0].content;
  if (text.includes('[simular-ia-caida]')) return [529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }];
  const refusal = text.includes('[simular-rechazo]');
  return [200, {
    id: 'msg_mock', type: 'message', role: 'assistant', model: body.model,
    content: refusal ? [] : [
      { type: 'thinking', thinking: '', signature: 'mock' },
      { type: 'text', text: JSON.stringify(classify(text)) },
    ],
    stop_reason: refusal ? 'refusal' : 'end_turn',
    usage: { input_tokens: 0, output_tokens: 0 },
  }];
}

function telegram(body) {
  if (body.text.includes('[simular-telegram-caido]') && !body.text.includes('Error en')) {
    return [500, { ok: false, description: 'Internal Server Error' }];
  }
  sent.push(body);
  console.log(`\n--- Telegram (${body.chat_id}) ---\n${body.text}`);
  return [200, { ok: true, result: { message_id: sent.length } }];
}

createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  let result = [404, { error: 'not found' }];
  if (req.method === 'GET' && req.url === '/telegram') result = [200, sent];
  if (req.method === 'POST') {
    const body = JSON.parse(raw || '{}');
    if (req.url === '/v1/messages') result = claude(req, body);
    if (/^\/bot[^/]+\/sendMessage$/.test(req.url)) result = telegram(body);
  }
  res.writeHead(result[0], { 'content-type': 'application/json' });
  res.end(JSON.stringify(result[1]));
}).listen(8080, () => console.log('Servidor simulado en :8080'));
