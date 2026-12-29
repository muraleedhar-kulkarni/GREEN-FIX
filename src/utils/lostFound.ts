export type LostFoundKind = 'lost' | 'found';
export type LostFoundStatus = 0 | 1; // 0 Open, 1 Returned

export interface LostFoundItem {
  id: string;
  kind: LostFoundKind;
  itemName: string;
  place: string;
  photo: string;
  question: string;
  contact: string;
  status: LostFoundStatus;
  time: number;
  done: number;
}

// Constraints synced verbatim with firebase-blueprint.json
export const LF_LIMITS = {
  itemNameMinLength: 1,
  itemNameMaxLength: 80,
  placeMinLength: 1,
  placeMaxLength: 80,
  photoMaxBytes: 200 * 1024, // 200 KB raw binary target
  photoMaxChars: 275000, // base64 data URL cap matching firestore.rules
  questionMinLength: 1,
  questionMaxLength: 160,
  contactMinLength: 1,
  contactMaxLength: 200,
  answerMaxLength: 120,
} as const;

export const LF_STATUS_NAMES: readonly ['Open', 'Returned'] = ['Open', 'Returned'];

export function normalizeSecretAnswer(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashSecretAnswer(rawAnswer: string): Promise<string> {
  return sha256Hex(normalizeSecretAnswer(rawAnswer));
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function isValidPhotoDataUrl(photo: string): boolean {
  if (photo === '') return true;
  if (photo.length > LF_LIMITS.photoMaxChars) return false;
  return (
    photo.startsWith('data:image/jpeg;base64,') ||
    photo.startsWith('data:image/webp;base64,') ||
    photo.startsWith('data:image/png;base64,')
  );
}

export interface LostFoundDraft {
  kind: string;
  itemName: string;
  place: string;
  photo: string;
  contact: string;
  question: string;
  answer: string;
}

export type LostFoundValidationResult =
  | {
      ok: true;
      data: {
        kind: LostFoundKind;
        itemName: string;
        place: string;
        photo: string;
        contact: string;
        question: string;
        normalizedAnswer: string;
      };
    }
  | { ok: false; error: string };

export function validateLostFoundInput(draft: LostFoundDraft): LostFoundValidationResult {
  if (draft.kind !== 'lost' && draft.kind !== 'found') {
    return { ok: false, error: 'Choose Lost or Found.' };
  }
  const itemName = draft.itemName.trim().slice(0, LF_LIMITS.itemNameMaxLength);
  if (itemName.length < LF_LIMITS.itemNameMinLength) {
    return { ok: false, error: 'Enter the item name.' };
  }
  const place = draft.place.trim().slice(0, LF_LIMITS.placeMaxLength);
  if (place.length < LF_LIMITS.placeMinLength) {
    return { ok: false, error: 'Enter where it was lost or found.' };
  }
  const contact = draft.contact.trim().slice(0, LF_LIMITS.contactMaxLength);
  if (contact.length < LF_LIMITS.contactMinLength) {
    return {
      ok: false,
      error:
        draft.kind === 'found'
          ? 'Enter contact or collection info.'
          : 'Enter how the owner can be reached.',
    };
  }
  if (!isValidPhotoDataUrl(draft.photo)) {
    return { ok: false, error: 'Photo must be a compressed image under 200 KB.' };
  }

  let question = '';
  let normalizedAnswer = '';
  if (draft.kind === 'found') {
    question = draft.question.trim().slice(0, LF_LIMITS.questionMaxLength);
    if (question.length < LF_LIMITS.questionMinLength) {
      return { ok: false, error: 'Enter a secret question to verify the owner.' };
    }
    normalizedAnswer = normalizeSecretAnswer(draft.answer.slice(0, LF_LIMITS.answerMaxLength));
    if (!normalizedAnswer) {
      return { ok: false, error: 'Enter the secret answer.' };
    }
  }

  return {
    ok: true,
    data: {
      kind: draft.kind,
      itemName,
      place,
      photo: draft.photo,
      contact,
      question,
      normalizedAnswer,
    },
  };
}

export function filterLostFoundItems(
  items: readonly LostFoundItem[],
  kindFilter: '' | LostFoundKind,
  search: string,
): LostFoundItem[] {
  const q = search.trim().toLowerCase();
  return [...items]
    .filter((item) => {
      const kindOk = !kindFilter || item.kind === kindFilter;
      const textOk = `${item.itemName} ${item.place} ${item.kind}`.toLowerCase().includes(q);
      return kindOk && textOk;
    })
    .sort((a, b) => b.time - a.time);
}
