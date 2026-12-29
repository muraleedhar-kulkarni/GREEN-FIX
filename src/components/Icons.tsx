import type { ReportCategory } from '../utils/reports';

export function BrandLeafIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="square"
      aria-hidden="true"
    >
      <path d="M3 17C3 8.5 8 3 17 3c0 9-5.5 14-14 14Z" />
      <path d="M3 17 11 9" />
    </svg>
  );
}

export function PrevArrowIcon() {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M11 3 5 9l6 6" />
    </svg>
  );
}

export function NextArrowIcon() {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="m7 3 6 6-6 6" />
    </svg>
  );
}

export function CategoryIcon({ type }: { type: ReportCategory }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {type === 'Overflowing bin' && (
        <path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v5M14 11v5" />
      )}
      {type === 'Dirty washroom' && (
        <path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3" />
      )}
      {type === 'Water leak' && (
        <path d="M12 3.5s6 6.2 6 10.2a6 6 0 0 1-12 0c0-4 6-10.2 6-10.2Z" />
      )}
      {type === 'Unnecessary lights' && (
        <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
      )}
      {type === 'Broken furniture or fixture' && (
        <>
          <rect x="4" y="4" width="16" height="16" />
          <path d="m12 4-2 6 4 2-2 8" />
        </>
      )}
      {type === 'Electrical hazard' && (
        <path d="M13 2.5 5 13h6l-1 8.5L19 10h-6z" />
      )}
      {type === 'Wi-Fi or lab computer' && (
        <path d="M3 9.5a14 14 0 0 1 18 0M6 13a9.5 9.5 0 0 1 12 0M9 16.4a5 5 0 0 1 6 0M12 20h.01" />
      )}
      {type === 'Other' && (
        <>
          <circle cx="6" cy="12" r="1.4" />
          <circle cx="12" cy="12" r="1.4" />
          <circle cx="18" cy="12" r="1.4" />
        </>
      )}
    </svg>
  );
}

export function StatIcon({ index }: { index: number }) {
  if (index === 0) {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M3.5 2.5h6l3 3v8h-9z" />
        <path d="M9.5 2.5v3h3" />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M3 13V8M8 13V3M13 13V6" />
      </svg>
    );
  }
  if (index === 2) {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M8 2.2 14.2 13H1.8z" />
        <path d="M8 6.5v3M8 11.2v.1" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 4.6V8l2.4 1.6" />
    </svg>
  );
}
