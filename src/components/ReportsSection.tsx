import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { User } from 'firebase/auth';
import {
  CATS,
  STATUS_NAMES,
  URGENCY_NAMES,
  age,
  buildCsv,
  filterAndSortReports,
  label,
  type GreenFixReport,
  type ReportContact,
} from '../utils/reports';
import { sendResolvedEmail } from '../utils/email';
import {
  advanceReportStatus,
  deleteReport,
  describeAuthError,
  getReadableErrorMessage,
  markResolvedEmailSent,
  voteOnReport,
} from '../firebase/client';

interface ReportsSectionProps {
  reports: readonly GreenFixReport[];
  contactsById: Record<string, ReportContact>;
  ready: boolean;
  dbError: string | null;
  authNotice: string | null;
  user: User | null;
  isAdmin: boolean;
  votedIds: ReadonlySet<string>;
  onMarkVoted: (reportId: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  kindFilter: string;
  onKindFilterChange: (value: string) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  sortOrder: 'new' | 'top';
  onSortOrderChange: (value: 'new' | 'top') => void;
  isRevealed: boolean;
  sectionRef: (el: HTMLElement | null) => void;
  ensureSession: () => Promise<User>;
  onSignOutClick: () => void;
}

export function ReportsSection({
  reports,
  contactsById,
  ready,
  dbError,
  authNotice,
  user,
  isAdmin,
  votedIds,
  onMarkVoted,
  statusFilter,
  onStatusFilterChange,
  kindFilter,
  onKindFilterChange,
  searchQuery,
  onSearchQueryChange,
  sortOrder,
  onSortOrderChange,
  isRevealed,
  sectionRef,
  ensureSession,
  onSignOutClick,
}: ReportsSectionProps) {
  const seenRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const prevStatusRef = useRef<Map<string, number>>(new Map());
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const sendingResolvedRef = useRef<Set<string>>(new Set());

  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [revealedCardIds, setRevealedCardIds] = useState<Set<string>>(new Set());
  const [justResolvedIds, setJustResolvedIds] = useState<Set<string>>(new Set());
  const [popVoteId, setPopVoteId] = useState<string | null>(null);
  const [localSentIds, setLocalSentIds] = useState<Set<string>>(new Set());

  const [busyVoteId, setBusyVoteId] = useState<string | null>(null);
  const [busyStatusId, setBusyStatusId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});

  const shown = useMemo(
    () =>
      filterAndSortReports(reports, {
        status: statusFilter,
        kind: kindFilter,
        search: searchQuery,
        sort: sortOrder,
      }),
    [reports, statusFilter, kindFilter, searchQuery, sortOrder],
  );

  // Track newly added reports vs initial batch, and status transitions to Resolved (2)
  useEffect(() => {
    if (!ready) return;
    const newlyAdded: string[] = [];
    const newlyResolved: string[] = [];

    for (const r of reports) {
      const prevStatus = prevStatusRef.current.get(r.id);
      if (initializedRef.current && prevStatus !== undefined && prevStatus < 2 && r.status === 2) {
        newlyResolved.push(r.id);
      }
      prevStatusRef.current.set(r.id, r.status);

      if (!seenRef.current.has(r.id)) {
        seenRef.current.add(r.id);
        if (initializedRef.current) {
          newlyAdded.push(r.id);
        }
      }
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
    }

    if (newlyAdded.length > 0) {
      setNewIds((prev) => {
        const next = new Set(prev);
        for (const id of newlyAdded) next.add(id);
        return next;
      });
      setRevealedCardIds((prev) => {
        const next = new Set(prev);
        for (const id of newlyAdded) next.add(id);
        return next;
      });
    }

    if (newlyResolved.length > 0) {
      setJustResolvedIds((prev) => {
        const next = new Set(prev);
        for (const id of newlyResolved) next.add(id);
        return next;
      });
    }
  }, [ready, reports]);

  // Observe existing cards once as they scroll into view, with safe fallbacks
  useEffect(() => {
    if (shown.length === 0) return;

    const markAllVisible = () => {
      setRevealedCardIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const r of shown) {
          if (!next.has(r.id)) {
            next.add(r.id);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };

    if (typeof IntersectionObserver === 'undefined') {
      markAllVisible();
      return;
    }

    const revealInView = () => {
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const hit: string[] = [];
      for (const r of shown) {
        const el = cardRefs.current.get(r.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top < vh * 1.05 && rect.bottom > 0) {
          hit.push(r.id);
        }
      }
      if (hit.length > 0) {
        setRevealedCardIds((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const id of hit) {
            if (!next.has(id)) {
              next.add(id);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        const hit: string[] = [];
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute('data-card-id');
            if (id) hit.push(id);
            io.unobserve(entry.target);
          }
        }
        if (hit.length > 0) {
          setRevealedCardIds((prev) => {
            let changed = false;
            const next = new Set(prev);
            for (const id of hit) {
              if (!next.has(id)) {
                next.add(id);
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }
      },
      { rootMargin: '0px 0px -4% 0px' },
    );

    for (const r of shown) {
      const el = cardRefs.current.get(r.id);
      if (el && !revealedCardIds.has(r.id)) {
        io.observe(el);
      }
    }

    revealInView();
    const timer = window.setTimeout(markAllVisible, 1600);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [shown, revealedCardIds]);

  const setCardError = (id: string, message: string | null) => {
    setCardErrors((prev) => {
      const next = { ...prev };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });
  };

  const handleVote = async (report: GreenFixReport) => {
    if (busyVoteId || votedIds.has(report.id)) return;
    setCardError(report.id, null);
    setBusyVoteId(report.id);
    try {
      let activeUser: User;
      try {
        activeUser = await ensureSession();
      } catch (authErr) {
        setCardError(report.id, describeAuthError(authErr));
        return;
      }

      await voteOnReport(report.id, activeUser.uid);
      onMarkVoted(report.id);
      setPopVoteId(null);
      window.requestAnimationFrame(() => setPopVoteId(report.id));
    } catch (error) {
      const msg = getReadableErrorMessage(
        error,
        'Could not record your vote. You may have already supported this report.',
      );
      setCardError(report.id, msg);
    } finally {
      setBusyVoteId(null);
    }
  };

  const handleAdvanceStatus = async (report: GreenFixReport) => {
    if (!isAdmin || busyStatusId) return;
    setCardError(report.id, null);
    setBusyStatusId(report.id);
    const wasInProgress = report.status === 1;
    try {
      await advanceReportStatus(report);
      if (wasInProgress) {
        const contact = contactsById[report.id];
        const alreadySent =
          !contact ||
          contact.resolvedEmailSent ||
          localSentIds.has(report.id) ||
          sendingResolvedRef.current.has(report.id);
        if (contact && !alreadySent && contact.email) {
          sendingResolvedRef.current.add(report.id);
          try {
            const emailRes = await sendResolvedEmail(report, {
              name: contact.name,
              email: contact.email,
            });
            if (emailRes.ok) {
              setLocalSentIds((prev) => {
                const next = new Set(prev);
                next.add(report.id);
                return next;
              });
              try {
                await markResolvedEmailSent(report.id);
              } catch {
                // Local guard already prevents re-send in this session
              }
            } else {
              setCardError(
                report.id,
                'Marked resolved, but the email wasn’t sent.',
              );
            }
          } finally {
            sendingResolvedRef.current.delete(report.id);
          }
        }
      }
    } catch (error) {
      setCardError(
        report.id,
        getReadableErrorMessage(error, 'No access to update this report.'),
      );
    } finally {
      setBusyStatusId(null);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!isAdmin || busyDeleteId) return;
    setCardError(reportId, null);
    setBusyDeleteId(reportId);
    try {
      await deleteReport(reportId);
      setConfirmDeleteId(null);
    } catch (error) {
      setCardError(
        reportId,
        getReadableErrorMessage(error, 'No access to delete this report.'),
      );
    } finally {
      setBusyDeleteId(null);
    }
  };

  const handleDownloadCsv = () => {
    const csvData = buildCsv(reports);
    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'greenfix-reports.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const modeText = dbError
    ? dbError
    : ready
      ? 'Shared live with everyone on campus.'
      : 'Connecting…';

  return (
    <section
      className={`reps${isRevealed ? ' in' : ''}`}
      id="reports"
      ref={sectionRef}
    >
      <div className="rhead rv">
        <h2>Reports</h2>
        <select
          id="filter"
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="0">Reported</option>
          <option value="1">In progress</option>
          <option value="2">Resolved</option>
        </select>
      </div>
      <div className="tools rv" style={{ '--d': '.08s' } as CSSProperties}>
        <input
          id="search"
          type="search"
          placeholder="Search place or problem"
          aria-label="Search reports"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
        />
        <select
          id="kind"
          aria-label="Filter by problem"
          value={kindFilter}
          onChange={(e) => onKindFilterChange(e.target.value)}
        >
          <option value="">All problems</option>
          {CATS.map((c) => (
            <option key={c.t} value={c.t}>
              {c.t}
            </option>
          ))}
        </select>
        <select
          id="sort"
          aria-label="Sort reports"
          value={sortOrder}
          onChange={(e) => onSortOrderChange(e.target.value === 'top' ? 'top' : 'new')}
        >
          <option value="new">Newest first</option>
          <option value="top">Most urgent and supported</option>
        </select>
        <button
          className="btn ghost"
          id="csv"
          type="button"
          onClick={handleDownloadCsv}
          disabled={!ready || !!dbError}
        >
          Download CSV
        </button>
      </div>
      <p id="mode" className={dbError ? 'err' : undefined} role="status">
        <span>{modeText}</span>
        {user && !user.isAnonymous ? (
          <>
            <span>{isAdmin ? 'Admin signed in' : 'Not an admin account'}</span>
            <button type="button" className="inline-link" onClick={onSignOutClick}>
              Sign out
            </button>
          </>
        ) : null}
        {authNotice ? <span className="auth-notice">{authNotice}</span> : null}
      </p>
      <div id="list">
        {dbError ? (
          <p className="none err" role="alert">
            {dbError}
          </p>
        ) : !shown.length ? (
          <p className="none">
            {!ready ? (
              'Loading…'
            ) : !reports.length ? (
              <>
                No reports yet. <a href="#report">Send the first one</a>.
              </>
            ) : (
              'No matching reports.'
            )}
          </p>
        ) : (
          shown.map((r) => {
            const u = r.urgency || 1;
            const votesCount = r.votes || 0;
            const hasVoted = votedIds.has(r.id);
            const isVoting = busyVoteId === r.id;
            const isUpdating = busyStatusId === r.id;
            const isDeleting = busyDeleteId === r.id;
            const isConfirmingDelete = confirmDeleteId === r.id;
            const showBtns = r.status < 2 || isAdmin;
            const isNew = newIds.has(r.id);
            const isCardIn = revealedCardIds.has(r.id);
            const drawCheck = justResolvedIds.has(r.id);
            const contact = isAdmin ? contactsById[r.id] : undefined;
            const resolvedSent = Boolean(contact?.resolvedEmailSent || localSentIds.has(r.id));
            const cardClass = `item${r.photo ? ' lf-card' : ''} s${r.status}${
              r.urgency === 3 && r.status < 2 ? ' hot' : ''
            }${isNew ? ' is-new' : ` card-rv${isCardIn ? ' card-in' : ''}`}`;

            return (
              <article
                key={r.id}
                data-card-id={r.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(r.id, el);
                  else cardRefs.current.delete(r.id);
                }}
                className={cardClass}
                onAnimationEnd={(e) => {
                  if (e.animationName === 'slideInNew' && isNew) {
                    setNewIds((prev) => {
                      const next = new Set(prev);
                      next.delete(r.id);
                      return next;
                    });
                  }
                }}
              >
                {r.photo ? (
                  <div className="lf-thumb">
                    <img src={r.photo} alt={`Photo of ${label(r)} at ${r.place}`} />
                  </div>
                ) : null}
                <div className="lf-body">
                <div className="row">
                  <strong>
                    {label(r)} at {r.place}
                  </strong>
                  <span className={`chip c${r.status}`}>
                    {r.status === 2 ? (
                      <svg
                        className={`resolved-check${drawCheck ? ' draw' : ''}`}
                        viewBox="0 0 14 14"
                        aria-hidden="true"
                      >
                        <path d="M2.5 7.5 5.6 10.6 11.5 3.6" />
                      </svg>
                    ) : null}
                    {STATUS_NAMES[r.status]}
                  </span>
                </div>
                {r.note ? <p className="note">{r.note}</p> : null}
                <p className="meta">
                  <span className={u === 3 ? 'dng' : u === 2 ? 'hi' : undefined}>
                    {URGENCY_NAMES[u]} urgency
                  </span>
                  {` · ${age(r)} · `}
                  <span
                    className={`vote-count${popVoteId === r.id ? ' pop' : ''}`}
                    onAnimationEnd={() => {
                      if (popVoteId === r.id) setPopVoteId(null);
                    }}
                  >
                    {votesCount}
                  </span>
                  {`${votesCount === 1 ? ' other affected' : ' others affected'} · ${new Date(
                    r.time,
                  ).toLocaleString()}`}
                </p>
                {isAdmin ? (
                  contact ? (
                    <p className="admin-contact">
                      <span>
                        <b>Reporter:</b> {contact.name}
                      </span>
                      <span>{contact.email}</span>
                      {resolvedSent ? (
                        <span className="sent-tag">Resolved email sent</span>
                      ) : null}
                    </p>
                  ) : (
                    <p className="admin-contact legacy">No reporter contact saved</p>
                  )
                ) : null}
                {showBtns ? (
                  <div className="btns">
                    {r.status < 2 ? (
                      <button
                        type="button"
                        className="sbtn"
                        disabled={hasVoted || isVoting}
                        onClick={() => handleVote(r)}
                      >
                        {isVoting
                          ? 'Saving…'
                          : hasVoted
                            ? 'You supported this'
                            : 'I see this too'}
                      </button>
                    ) : null}
                    {isAdmin && r.status < 2 ? (
                      <button
                        type="button"
                        className="sbtn pri"
                        disabled={isUpdating || isDeleting}
                        onClick={() => handleAdvanceStatus(r)}
                      >
                        {isUpdating
                          ? 'Updating…'
                          : r.status
                            ? 'Mark resolved'
                            : 'Start work'}
                      </button>
                    ) : null}
                    {isAdmin && !isConfirmingDelete ? (
                      <button
                        type="button"
                        className="sbtn dng-btn"
                        disabled={isUpdating || isDeleting}
                        onClick={() => setConfirmDeleteId(r.id)}
                      >
                        Delete
                      </button>
                    ) : null}
                    {isAdmin && isConfirmingDelete ? (
                      <>
                        <button
                          type="button"
                          className="sbtn dng-solid"
                          disabled={isDeleting}
                          onClick={() => handleDeleteReport(r.id)}
                        >
                          {isDeleting ? 'Deleting…' : 'Confirm delete'}
                        </button>
                        <button
                          type="button"
                          className="sbtn"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
                {cardErrors[r.id] ? (
                  <p className="card-err" role="alert">
                    {cardErrors[r.id]}
                  </p>
                ) : null}
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
