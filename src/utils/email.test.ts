import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReceivedEmailParams,
  buildResolvedEmailParams,
  sendReceivedEmail,
  sendResolvedEmail,
} from './email';

const fakeConfig = {
  serviceId: 'service_test',
  receivedTemplateId: 'tpl_received',
  resolvedTemplateId: 'tpl_resolved',
  publicKey: 'pk_test',
};

test('buildReceivedEmailParams includes to_email, to_name, type, place, and urgency', () => {
  const params = buildReceivedEmailParams(
    { type: 'Other', custom: 'Broken bench', place: 'Main lawn', urgency: 3 },
    { name: 'Riya', email: 'riya@mitaoe.ac.in' },
  );
  assert.deepEqual(params, {
    to_email: 'riya@mitaoe.ac.in',
    to_name: 'Riya',
    type: 'Broken bench',
    place: 'Main lawn',
    urgency: 'Dangerous',
  });
});

test('buildResolvedEmailParams includes to_email, to_name, type, and place', () => {
  const params = buildResolvedEmailParams(
    { type: 'Water leak', custom: '', place: 'Block A' },
    { name: 'Riya', email: 'riya@mitaoe.ac.in' },
  );
  assert.deepEqual(params, {
    to_email: 'riya@mitaoe.ac.in',
    to_name: 'Riya',
    type: 'Water leak',
    place: 'Block A',
  });
});

test('sendReceivedEmail returns failure cleanly when EmailJS config is missing', async () => {
  const res = await sendReceivedEmail(
    { type: 'Water leak', custom: '', place: 'Block A', urgency: 1 },
    { name: 'Riya', email: 'riya@mitaoe.ac.in' },
    { serviceId: '', receivedTemplateId: '', resolvedTemplateId: '', publicKey: '' },
  );
  assert.equal(res.ok, false);
});

test('sendResolvedEmail posts expected EmailJS payload and handles HTTP failures', async () => {
  let capturedUrl = '';
  let capturedBody = '';
  const okRes = await sendResolvedEmail(
    { type: 'Water leak', custom: '', place: 'Block A' },
    { name: 'Riya', email: 'riya@mitaoe.ac.in' },
    fakeConfig,
    (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedBody = String(init?.body ?? '');
      return new Response('OK', { status: 200 });
    }) as typeof fetch,
  );
  assert.equal(okRes.ok, true);
  assert.equal(capturedUrl, 'https://api.emailjs.com/api/v1.0/email/send');
  const parsed = JSON.parse(capturedBody);
  assert.equal(parsed.service_id, 'service_test');
  assert.equal(parsed.template_id, 'tpl_resolved');
  assert.equal(parsed.user_id, 'pk_test');
  assert.deepEqual(parsed.template_params, {
    to_email: 'riya@mitaoe.ac.in',
    to_name: 'Riya',
    type: 'Water leak',
    place: 'Block A',
  });

  const failRes = await sendResolvedEmail(
    { type: 'Water leak', custom: '', place: 'Block A' },
    { name: 'Riya', email: 'riya@mitaoe.ac.in' },
    fakeConfig,
    (async () => new Response('Bad Request', { status: 400 })) as typeof fetch,
  );
  assert.equal(failRes.ok, false);
});
