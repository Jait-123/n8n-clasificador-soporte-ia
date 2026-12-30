// Prueba de extremo a extremo contra la demo de Docker. Uso: node tests/e2e.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const N8N = 'http://localhost:5678';
const run = Date.now();
const cases = JSON.parse(readFileSync(new URL('./tickets.json', import.meta.url)));
const BASIC = `Basic ${Buffer.from('revisor:demo').toString('base64')}`;

const post = (body, key = 'demo-key') => fetch(`${N8N}/webhook/support-tickets`, {
  method: 'POST', headers: { 'content-type': 'application/json', 'X-API-Key': key }, body: JSON.stringify(body),
});
const sql = (query) => JSON.parse(execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'support', '-Atc',
  `SELECT coalesce(json_agg(t), '[]') FROM (${query}) t`], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }));
const ticket = (id) => sql(`SELECT * FROM support_tickets WHERE id = '${id}'`)[0];
const telegram = async (text) => (await (await fetch('http://localhost:8080/telegram')).json()).filter((m) => m.text.includes(text));

async function until(check, what) {
  for (let i = 0; i < 60; i++) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.fail(`No ocurrió a tiempo: ${what}`);
}
const settled = (id) => until(() => { const t = ticket(id); return t.status !== 'received' && t; }, `clasificar ${id}`);
async function create(fields) {
  const response = await post({ customer_email: 'ana@example.com', ...fields });
  assert.equal(response.status, 202);
  return (await response.json()).ticket_id;
}

test('rechaza peticiones sin la clave correcta', async () => {
  assert.equal((await post({}, 'incorrecta')).status, 403);
});

test('rechaza datos inválidos e informa todos los campos', async () => {
  const response = await post({ customer_email: 'no-es-correo', subject: 42 });
  assert.equal(response.status, 400);
  assert.deepEqual((await response.json()).details,
    ['subject: debe ser texto', 'body: es obligatorio', 'customer_email: formato no válido']);
});

for (const { name, input, expected } of cases) {
  test(name, async () => {
    const id = await create({ ...input, external_id: `${run}-${name}` });
    const row = await settled(id);
    for (const [field, value] of Object.entries(expected)) assert.equal(row[field], value, field);
    const [message] = await until(async () => { const m = await telegram(id); return m.length && m; }, 'aviso');
    assert.equal(message.text.includes('Requiere revisión'), expected.status === 'pending_review');
  });
}

test('diez envíos simultáneos del mismo ticket crean una sola fila y un solo aviso', async () => {
  const body = { external_id: `${run}-dup`, customer_email: 'ana@example.com', subject: 'Factura', body: 'Cobro doble' };
  const responses = await Promise.all(Array.from({ length: 10 }, () => post(body)));
  assert.deepEqual(responses.map((r) => r.status).sort(), [...Array(9).fill(200), 202]);
  const ids = new Set((await Promise.all(responses.map((r) => r.json()))).map((r) => r.ticket_id));
  assert.equal(ids.size, 1);
  const [id] = ids;
  await settled(id);
  await until(async () => (await telegram(id)).length, 'aviso');
  assert.equal((await telegram(id)).length, 1);
});

test('escapa el HTML del cliente y tolera comas y comillas', async () => {
  const subject = `<b>Factura</b>, "doble" y l'extra`;
  const id = await create({ external_id: `${run}-html`, subject, body: 'Cobro, doble' });
  assert.equal((await settled(id)).subject, subject);
  const [message] = await until(async () => { const m = await telegram(id); return m.length && m; }, 'aviso');
  assert.ok(message.text.includes('&lt;b&gt;Factura&lt;/b&gt;'));
});

test('la revisión humana guarda la decisión, conserva la de la IA y no se puede repetir', async () => {
  const id = await create({ external_id: `${run}-review`, subject: 'Hola', body: 'Tengo una duda' });
  await settled(id);
  const review = async (category) => {
    const form = new FormData();
    [id, category, 'high', 'Luis'].forEach((value, i) => form.append(`field-${i}`, value));
    const response = await fetch(`${N8N}/form/ticket-review`, { method: 'POST', headers: { authorization: BASIC }, body: form });
    assert.equal(response.status, 200);
    return response;
  };
  await review('account');
  await until(() => ticket(id).status === 'reviewed', 'revisión');
  await review('billing');
  await new Promise((resolve) => setTimeout(resolve, 2000));
  const row = ticket(id);
  assert.deepEqual([row.category, row.urgency, row.ai_category, row.reviewed_by], ['account', 'high', 'general', 'Luis']);
});

test('el formulario de revisión exige usuario y contraseña', async () => {
  assert.equal((await fetch(`${N8N}/form/ticket-review`)).status, 401);
});

test('si falla el aviso, el ticket queda guardado y el error se registra y alerta', async () => {
  const before = sql('SELECT coalesce(max(id), 0) AS id FROM workflow_errors')[0].id;
  const id = await create({ external_id: `${run}-tg`, subject: 'Factura [simular-telegram-caido]', body: 'Cobro doble' });
  assert.equal((await settled(id)).status, 'classified');
  const [error] = await until(() => { const e = sql(`SELECT * FROM workflow_errors WHERE id > ${before}`); return e.length && e; }, 'registro del error');
  assert.equal(error.node_name, 'Avisar al equipo');
  await until(async () => (await telegram(`Ejecución: ${error.execution_id}`)).length, 'alerta');
});
