import test from 'node:test';
import assert from 'node:assert/strict';
import {
  age,
  buildCsv,
  computeChartData,
  computeStatusStats,
  dur,
  filterAndSortReports,
  findDuplicateReport,
  generateReportId,
  isValidEmail,
  isValidReportId,
  label,
  score,
  validateReportInput,
  type GreenFixReport,
} from './reports';
import { ADMIN_UIDS, isAdminUser } from '../config/admin';

const samplePhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

const baseTime = 1735400000000;

const sampleReports: GreenFixReport[] = [
  {
    id: '1735400000001-aa111',
    type: 'Water leak',
    custom: '',
    place: 'Block A, first floor',
    note: 'Pipe dripping near water cooler',
    urgency: 2,
    status: 0,
    votes: 3,
    time: baseTime,
    done: 0,
  },
  {
    id: '1735400000002-bb222',
    type: 'Other',
    custom: 'Stray dogs near canteen',
    place: 'Main canteen',
    note: 'Pack resting at entrance',
    urgency: 3,
    status: 1,
    votes: 5,
    time: baseTime + 3600_000,
    done: 0,
  },
  {
    id: '1735400000003-cc333',
    type: 'Overflowing bin',
    custom: '',
    place: 'D-Wing lobby',
    note: 'Cleared after morning',
    urgency: 1,
    status: 2,
    votes: 1,
    time: baseTime - 7200_000,
    done: baseTime - 3600_000,
  },
];

test('isValidReportId and generateReportId match blueprint pattern', () => {
  const id = generateReportId(baseTime, () => 0.123456);
  assert.equal(isValidReportId(id), true);
  assert.equal(isValidReportId('bad!id'), false);
  assert.equal(isValidReportId('has_underscore-123'), false);
  assert.equal(isValidReportId(''), false);
});

test('label uses custom text only when type is Other', () => {
  assert.equal(label({ type: 'Water leak', custom: 'Ignored' }), 'Water leak');
  assert.equal(label({ type: 'Other', custom: 'Stray dogs' }), 'Stray dogs');
  assert.equal(label({ type: 'Other', custom: '' }), 'Other');
});

test('score prioritizes open reports, then urgency and votes', () => {
  assert.ok(score(sampleReports[1]) > score(sampleReports[0]));
  assert.ok(score(sampleReports[0]) > score(sampleReports[2]));
});

test('dur and age format elapsed times clearly', () => {
  assert.equal(dur(20 * 6e4), '20 min');
  assert.equal(dur(2.5 * 36e5), '2.5 hours');
  assert.equal(dur(72 * 36e5), '3.0 days');
  assert.equal(age(sampleReports[2], baseTime), 'Fixed in 1 h');
  assert.equal(age(sampleReports[0], baseTime + 2 * 864e5), 'Open for 2 days');
});

test('filterAndSortReports filters by status, kind, search, and sorts by top', () => {
  const top = filterAndSortReports(sampleReports, {
    status: '',
    kind: '',
    search: '',
    sort: 'top',
  });
  assert.equal(top[0].id, sampleReports[1].id);
  assert.equal(top[2].id, sampleReports[2].id);

  const byCustom = filterAndSortReports(sampleReports, {
    status: '',
    kind: 'Other',
    search: 'stray',
    sort: 'new',
  });
  assert.equal(byCustom.length, 1);
  assert.equal(byCustom[0].place, 'Main canteen');
});

test('findDuplicateReport matches open reports case-insensitively', () => {
  assert.ok(
    findDuplicateReport(sampleReports, 'Water leak', 'block a, first floor', ''),
  );
  assert.equal(
    findDuplicateReport(sampleReports, 'Overflowing bin', 'D-Wing lobby', ''),
    undefined,
  );
});

test('validateReportInput enforces blueprint rules including contact and photo', () => {
  assert.equal(isValidEmail('student@mitaoe.ac.in'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidEmail('a@b'), false);

  assert.equal(
    validateReportInput({
      type: 'Water leak',
      custom: '',
      urgency: 2,
      place: 'Block B',
      note: '',
      photo: samplePhoto,
      reporterName: '   ',
      reporterEmail: 'student@mitaoe.ac.in',
    }).ok,
    false,
  );
  assert.equal(
    validateReportInput({
      type: 'Water leak',
      custom: '',
      urgency: 2,
      place: 'Block B',
      note: '',
      photo: samplePhoto,
      reporterName: 'Asha',
      reporterEmail: 'bad-email',
    }).ok,
    false,
  );
  assert.equal(
    validateReportInput({
      type: 'Water leak',
      custom: '',
      urgency: 2,
      place: 'Block B',
      note: '',
      photo: '',
      reporterName: 'Asha',
      reporterEmail: 'asha@mitaoe.ac.in',
    }).ok,
    false,
  );
  assert.equal(
    validateReportInput({
      type: 'Other',
      custom: '   ',
      urgency: 1,
      place: 'Gate 1',
      note: '',
      photo: samplePhoto,
      reporterName: 'Asha',
      reporterEmail: 'asha@mitaoe.ac.in',
    }).ok,
    false,
  );
  assert.equal(
    validateReportInput({
      type: 'Water leak',
      custom: '',
      urgency: 2,
      place: '  ',
      note: '',
      photo: samplePhoto,
      reporterName: 'Asha',
      reporterEmail: 'asha@mitaoe.ac.in',
    }).ok,
    false,
  );
  const okRes = validateReportInput({
    type: 'Other',
    custom: 'Broken tap',
    urgency: 3,
    place: 'Block B',
    note: 'Flooding hallway',
    photo: samplePhoto,
    reporterName: '  Asha Kulkarni ',
    reporterEmail: '  asha@mitaoe.ac.in ',
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.data.custom, 'Broken tap');
    assert.equal(okRes.data.urgency, 3);
    assert.equal(okRes.data.reporterName, 'Asha Kulkarni');
    assert.equal(okRes.data.reporterEmail, 'asha@mitaoe.ac.in');
    assert.equal(okRes.data.photo, samplePhoto);
  }
});

test('computeStatusStats and computeChartData derive accurate counts', () => {
  const allStats = computeStatusStats(sampleReports, 0, baseTime + 3600_000);
  assert.equal(allStats.items[0].value, 3);
  assert.equal(allStats.items[2].value, 1);
  assert.equal(allStats.items[3].value, '1.0 hours');

  const chart = computeChartData(sampleReports, 0);
  assert.equal(chart.isEmpty, false);
  assert.equal(chart.max, 1);
  assert.equal(chart.heights.length, 8);
});

test('buildCsv quotes cells, neutralizes formulas, and omits reporter PII', () => {
  const csv = buildCsv([
    {
      ...sampleReports[0],
      note: '=SUM(A1:A2)',
      place: 'Block "A"',
    },
  ]);
  const headerLine = csv.split('\n')[0];
  assert.equal(
    headerLine,
    '"problem","place","details","urgency","status","supporters","reported","resolved"',
  );
  assert.ok(!headerLine.includes('email'));
  assert.ok(!headerLine.includes('uid'));
  assert.ok(!headerLine.includes('name'));
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'));
  assert.ok(csv.includes('"Block ""A"""'));
});

test('isAdminUser grants rights only to the two non-anonymous ADMIN_UIDS', () => {
  assert.equal(ADMIN_UIDS.length, 2);
  for (const uid of ADMIN_UIDS) {
    assert.equal(
      isAdminUser({ uid, email: 'admin@example.com', isAnonymous: false }),
      true,
    );
    assert.equal(
      isAdminUser({ uid, email: 'admin@example.com', isAnonymous: true }),
      false,
    );
  }
  assert.equal(
    isAdminUser({ uid: 'some-other-uid', email: '202601120034@mitaoe.ac.in', isAnonymous: false }),
    false,
  );
  assert.equal(isAdminUser({ isAnonymous: true }), false);
  assert.equal(isAdminUser(null), false);
});
