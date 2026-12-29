import { isValidPhotoDataUrl } from './lostFound';

export type ReportCategory =
  | 'Overflowing bin'
  | 'Dirty washroom'
  | 'Water leak'
  | 'Unnecessary lights'
  | 'Broken furniture or fixture'
  | 'Electrical hazard'
  | 'Wi-Fi or lab computer'
  | 'Other';

export type ReportUrgency = 1 | 2 | 3;
export type ReportStatus = 0 | 1 | 2;

export interface GreenFixReport {
  id: string;
  type: ReportCategory;
  custom: string;
  place: string;
  note: string;
  photo?: string;
  urgency: ReportUrgency;
  status: ReportStatus;
  votes: number;
  time: number;
  done: number;
}

export interface ReportContact {
  reportId: string;
  name: string;
  email: string;
  resolvedEmailSent: boolean;
}

export interface CategoryMeta {
  t: ReportCategory;
  s: string;
  ab: string;
}

// Constraints synced verbatim with firebase-blueprint.json
export const FIELD_LIMITS = {
  idMaxLength: 128,
  customMaxLength: 60,
  placeMinLength: 1,
  placeMaxLength: 80,
  noteMaxLength: 300,
  nameMinLength: 1,
  nameMaxLength: 80,
  emailMinLength: 3,
  emailMaxLength: 120,
} as const;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return (
    trimmed.length >= FIELD_LIMITS.emailMinLength &&
    trimmed.length <= FIELD_LIMITS.emailMaxLength &&
    EMAIL_PATTERN.test(trimmed)
  );
}

export const REPORT_ID_PATTERN = /^[0-9]+-[a-z0-9]+$/;

export const CATS: readonly CategoryMeta[] = [
  { t: 'Overflowing bin', s: 'Overflowing bin', ab: 'Bins' },
  { t: 'Dirty washroom', s: 'Dirty washroom', ab: 'Wash.' },
  { t: 'Water leak', s: 'Water leak', ab: 'Leaks' },
  { t: 'Unnecessary lights', s: 'Lights left on', ab: 'Lights' },
  { t: 'Broken furniture or fixture', s: 'Broken fixture', ab: 'Fixt.' },
  { t: 'Electrical hazard', s: 'Electrical hazard', ab: 'Elec.' },
  { t: 'Wi-Fi or lab computer', s: 'Wi-Fi and labs', ab: 'Wi-Fi' },
  { t: 'Other', s: 'Other', ab: 'Other' },
];

export const CATEGORY_VALUES: readonly ReportCategory[] = CATS.map((c) => c.t);

export const STATUS_NAMES: readonly ['Reported', 'In progress', 'Resolved'] = [
  'Reported',
  'In progress',
  'Resolved',
];

export const URGENCY_NAMES: readonly ['', 'Normal', 'High', 'Dangerous'] = [
  '',
  'Normal',
  'High',
  'Dangerous',
];

export const TAB_NAMES = ['All', 'Reported', 'In progress', 'Resolved'] as const;

export const TAB_HEADS = [
  'The whole campus at a glance',
  'Waiting for someone to pick it up',
  'Being fixed right now',
  'Fixed and closed',
] as const;

export function isValidReportId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length <= FIELD_LIMITS.idMaxLength &&
    REPORT_ID_PATTERN.test(id)
  );
}

export function generateReportId(now = Date.now(), randomFn = Math.random): string {
  const rand = randomFn().toString(36).slice(2, 7).padEnd(5, '0').replace(/[^a-z0-9]/g, '0');
  return `${Math.floor(now)}-${rand}`;
}

export function label(r: Pick<GreenFixReport, 'type' | 'custom'>): string {
  return r.type === 'Other' && r.custom ? r.custom : r.type;
}

export function score(r: Pick<GreenFixReport, 'status' | 'urgency' | 'votes'>): number {
  return (r.status < 2 ? 100 : 0) + (r.urgency || 1) * 10 + (r.votes || 0);
}

export function dur(ms: number): string {
  const m = ms / 6e4;
  if (m < 60) return `${Math.max(1, Math.round(m))} min`;
  const h = m / 60;
  if (h < 48) return `${h.toFixed(1)} hours`;
  return `${(h / 24).toFixed(1)} days`;
}

export function age(
  r: Pick<GreenFixReport, 'status' | 'time' | 'done'>,
  now = Date.now(),
): string {
  const ms = (r.done || now) - r.time;
  const d = Math.floor(ms / 864e5);
  const t =
    d >= 1
      ? `${d}${d === 1 ? ' day' : ' days'}`
      : ms >= 36e5
        ? `${Math.floor(ms / 36e5)} h`
        : 'under an hour';
  return `${r.status === 2 ? 'Fixed in ' : 'Open for '}${t}`;
}

export interface ListFilters {
  status: string; // '' | '0' | '1' | '2'
  kind: string; // '' | ReportCategory
  search: string;
  sort: 'new' | 'top';
}

export function filterAndSortReports(
  reports: readonly GreenFixReport[],
  filters: ListFilters,
): GreenFixReport[] {
  const q = filters.search.trim().toLowerCase();
  const shown = reports.filter((r) => {
    const statusOk = filters.status === '' || r.status === Number(filters.status);
    const kindOk = !filters.kind || r.type === filters.kind;
    const textOk = `${label(r)} ${r.place} ${r.note || ''}`.toLowerCase().includes(q);
    return statusOk && kindOk && textOk;
  });
  if (filters.sort === 'top') {
    return [...shown].sort((a, b) => score(b) - score(a));
  }
  return [...shown].sort((a, b) => b.time - a.time);
}

export function findDuplicateReport(
  reports: readonly GreenFixReport[],
  type: ReportCategory,
  place: string,
  custom: string,
): GreenFixReport | undefined {
  const normPlace = place.trim().toLowerCase();
  const normCustom = custom.trim().toLowerCase();
  return reports.find(
    (x) =>
      x.status < 2 &&
      x.type === type &&
      x.place.trim().toLowerCase() === normPlace &&
      (x.custom || '').trim().toLowerCase() === normCustom,
  );
}

export interface NewReportDraft {
  type: string;
  custom: string;
  urgency: number;
  place: string;
  note: string;
  photo: string;
  reporterName: string;
  reporterEmail: string;
}

export type ValidationResult =
  | {
      ok: true;
      data: {
        type: ReportCategory;
        custom: string;
        place: string;
        note: string;
        photo: string;
        urgency: ReportUrgency;
        reporterName: string;
        reporterEmail: string;
      };
    }
  | { ok: false; error: string };

export function validateReportInput(draft: NewReportDraft): ValidationResult {
  const reporterName = draft.reporterName.trim().slice(0, FIELD_LIMITS.nameMaxLength);
  if (reporterName.length < FIELD_LIMITS.nameMinLength) {
    return { ok: false, error: 'Enter your name first.' };
  }
  const reporterEmail = draft.reporterEmail.trim().slice(0, FIELD_LIMITS.emailMaxLength);
  if (!isValidEmail(reporterEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (!CATEGORY_VALUES.includes(draft.type as ReportCategory)) {
    return { ok: false, error: 'Choose a valid problem category.' };
  }
  const type = draft.type as ReportCategory;
  const place = draft.place.trim().slice(0, FIELD_LIMITS.placeMaxLength);
  if (place.length < FIELD_LIMITS.placeMinLength) {
    return { ok: false, error: 'Enter a location first.' };
  }
  const custom =
    type === 'Other' ? draft.custom.trim().slice(0, FIELD_LIMITS.customMaxLength) : '';
  if (type === 'Other' && !custom) {
    return { ok: false, error: 'Describe the problem first.' };
  }
  const note = draft.note.trim().slice(0, FIELD_LIMITS.noteMaxLength);
  const urgencyNum = Number(draft.urgency);
  if (urgencyNum !== 1 && urgencyNum !== 2 && urgencyNum !== 3) {
    return { ok: false, error: 'Choose a valid urgency level.' };
  }
  if (!draft.photo || !isValidPhotoDataUrl(draft.photo)) {
    return { ok: false, error: 'Add a photo of the problem (compressed under 200 KB).' };
  }
  return {
    ok: true,
    data: {
      type,
      custom,
      place,
      note,
      photo: draft.photo,
      urgency: urgencyNum,
      reporterName,
      reporterEmail,
    },
  };
}

export interface StatusStatItem {
  value: string | number;
  label: string;
}

export function computeStatusStats(
  reports: readonly GreenFixReport[],
  tabIndex: number,
  now = Date.now(),
): {
  heading: string;
  summary: string;
  items: [StatusStatItem, StatusStatItem, StatusStatItem, StatusStatItem];
} {
  const S = tabIndex ? reports.filter((r) => r.status === tabIndex - 1) : reports;
  const n = S.length;
  const c = [0, 1, 2].map((k) => reports.filter((r) => r.status === k).length);
  const fixed = S.filter((r) => r.status === 2 && r.done > 0);
  const avg = fixed.length
    ? dur(fixed.reduce((a, r) => a + (r.done - r.time), 0) / fixed.length)
    : 'Not yet';
  const sumV = S.reduce((a, r) => a + (r.votes || 0), 0);
  const pl = (k: number, a: string, b: string) => (k === 1 ? a : b);

  const summary = [
    reports.length
      ? `${reports.length}${pl(reports.length, ' report', ' reports')} so far: ${c[0]} waiting, ${c[1]} in progress, ${c[2]} fixed.`
      : 'No reports yet. The first problem sent shows up here for everyone.',
    n
      ? `${n}${pl(n, ' problem has', ' problems have')} been reported and not started yet.`
      : 'Nothing is waiting right now.',
    n
      ? `${n}${pl(n, ' problem is', ' problems are')} being worked on.`
      : 'Nothing is in progress right now.',
    n
      ? `${n}${pl(n, ' problem has', ' problems have')} been fixed.`
      : 'Nothing has been resolved yet.',
  ][tabIndex];

  let items: [StatusStatItem, StatusStatItem, StatusStatItem, StatusStatItem];
  if (tabIndex === 0) {
    const counts = CATS.map((k) => S.filter((r) => r.type === k.t).length);
    const mx = Math.max(0, ...counts);
    items = [
      { value: n, label: 'Reports filed' },
      {
        value: mx ? `${CATS[counts.indexOf(mx)].s} (${mx})` : 'None yet',
        label: 'Most reported problem',
      },
      {
        value: S.filter((r) => r.status < 2 && r.urgency === 3).length,
        label: 'Dangerous problems still open',
      },
      { value: avg, label: 'Average time to fix' },
    ];
  } else if (tabIndex === 3) {
    items = [
      { value: n, label: 'Fixed so far' },
      { value: avg, label: 'Average time to fix' },
      {
        value: S.filter((r) => r.urgency === 3).length,
        label: 'Dangerous problems fixed',
      },
      { value: sumV, label: '“I see this too” taps' },
    ];
  } else {
    items = [
      {
        value: n,
        label: tabIndex === 1 ? 'Waiting to be started' : 'Being worked on',
      },
      {
        value: n ? dur(Math.max(...S.map((r) => Math.max(0, now - r.time)))) : 'None',
        label: 'Longest wait',
      },
      {
        value: S.filter((r) => (r.urgency || 1) >= 2).length,
        label: 'High or dangerous',
      },
      { value: sumV, label: '“I see this too” taps' },
    ];
  }

  return {
    heading: TAB_HEADS[tabIndex],
    summary,
    items,
  };
}

export function computeChartData(reports: readonly GreenFixReport[], tabIndex: number) {
  const S = tabIndex ? reports.filter((r) => r.status === tabIndex - 1) : reports;
  const counts = CATS.map((k) => S.filter((r) => r.type === k.t).length);
  const mx = Math.max(0, ...counts);
  const top = counts.indexOf(mx);
  const tagText = mx
    ? `${CATS[top].s} · ${mx}`
    : reports.length
      ? 'Nothing here yet'
      : 'No reports yet';
  const ariaLabel = `Reports by kind of problem, ${TAB_NAMES[tabIndex]}: ${CATS.map(
    (k, i) => `${k.s} ${counts[i]}`,
  ).join(', ')}`;
  return {
    counts,
    max: mx,
    topIndex: top,
    isEmpty: !mx,
    heights: counts.map((c) => (mx ? Math.max(7, (c / mx) * 100) : 5)),
    tagText,
    ariaLabel,
  };
}

function escapeCsvCell(v: string | number): string {
  const sanitized = String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""');
  return `"${sanitized}"`;
}

export function buildCsv(reports: readonly GreenFixReport[]): string {
  const header = [
    'problem',
    'place',
    'details',
    'urgency',
    'status',
    'supporters',
    'reported',
    'resolved',
  ];
  const rows = [
    header,
    ...reports.map((r) => [
      label(r),
      r.place,
      r.note || '',
      URGENCY_NAMES[r.urgency || 1],
      STATUS_NAMES[r.status],
      r.votes || 0,
      new Date(r.time).toISOString(),
      r.done ? new Date(r.done).toISOString() : '',
    ]),
  ];
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}
