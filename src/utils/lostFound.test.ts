import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateDataUrlBytes,
  filterLostFoundItems,
  hashSecretAnswer,
  isValidPhotoDataUrl,
  LF_LIMITS,
  normalizeSecretAnswer,
  validateLostFoundInput,
  type LostFoundItem,
} from './lostFound';

test('normalizeSecretAnswer ignores capitalization and extra spaces', () => {
  assert.equal(normalizeSecretAnswer('  Red   Keychain  '), 'red keychain');
  assert.equal(normalizeSecretAnswer('RED KEYCHAIN'), 'red keychain');
  assert.equal(normalizeSecretAnswer('\tblue\n\nsticker '), 'blue sticker');
});

test('hashSecretAnswer yields identical 64-char hex SHA-256 for equivalent answers', async () => {
  const h1 = await hashSecretAnswer('  Blue   Case ');
  const h2 = await hashSecretAnswer('blue case');
  const h3 = await hashSecretAnswer('green case');
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('estimateDataUrlBytes and isValidPhotoDataUrl enforce 200 KB cap and image prefixes', () => {
  const validJpeg = 'data:image/jpeg;base64,AAAA';
  assert.equal(estimateDataUrlBytes(validJpeg), 3);
  assert.equal(isValidPhotoDataUrl(''), true);
  assert.equal(isValidPhotoDataUrl(validJpeg), true);
  assert.equal(isValidPhotoDataUrl('data:text/html;base64,AAAA'), false);
  const oversized = `data:image/jpeg;base64,${'A'.repeat(LF_LIMITS.photoMaxChars + 1)}`;
  assert.equal(isValidPhotoDataUrl(oversized), false);
});

test('validateLostFoundInput requires secret Q&A for Found items and excludes names', () => {
  assert.equal(
    validateLostFoundInput({
      kind: 'found',
      itemName: 'Water bottle',
      place: 'Library',
      photo: '',
      contact: 'Security desk',
      question: '',
      answer: 'blue cap',
    }).ok,
    false,
  );
  assert.equal(
    validateLostFoundInput({
      kind: 'found',
      itemName: 'Water bottle',
      place: 'Library',
      photo: '',
      contact: 'Security desk',
      question: 'What color is the cap?',
      answer: '   ',
    }).ok,
    false,
  );
  const foundOk = validateLostFoundInput({
    kind: 'found',
    itemName: 'Water bottle',
    place: 'Library',
    photo: '',
    contact: 'Security desk',
    question: 'What color is the cap?',
    answer: '  Blue   Cap ',
  });
  assert.equal(foundOk.ok, true);
  if (foundOk.ok) {
    assert.equal(foundOk.data.normalizedAnswer, 'blue cap');
  }

  const lostOk = validateLostFoundInput({
    kind: 'lost',
    itemName: 'Lab notebook',
    place: 'Block C',
    photo: '',
    contact: 'Leave at reception desk',
    question: 'Should be cleared',
    answer: 'Should be cleared',
  });
  assert.equal(lostOk.ok, true);
  if (lostOk.ok) {
    assert.equal(lostOk.data.question, '');
    assert.equal(lostOk.data.normalizedAnswer, '');
  }
});

test('filterLostFoundItems sorts newest first and filters by kind and text', () => {
  const items: LostFoundItem[] = [
    {
      id: '100-aaaaa',
      kind: 'lost',
      itemName: 'Black umbrella',
      place: 'Canteen',
      photo: '',
      question: '',
      contact: 'Call reception',
      status: 0,
      time: 100,
      done: 0,
    },
    {
      id: '200-bbbbb',
      kind: 'found',
      itemName: 'Earbuds case',
      place: 'D-Wing',
      photo: '',
      question: 'What sticker is on the back?',
      contact: '',
      status: 0,
      time: 200,
      done: 0,
    },
  ];
  assert.equal(filterLostFoundItems(items, '', '')[0].id, '200-bbbbb');
  assert.equal(filterLostFoundItems(items, 'lost', '').length, 1);
  assert.equal(filterLostFoundItems(items, '', 'd-wing')[0].id, '200-bbbbb');
});
