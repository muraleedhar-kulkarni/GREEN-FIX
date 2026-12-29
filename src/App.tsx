import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { isAdminUser } from './config/admin';
import {
  auth,
  db,
  ensureSessionUser,
  handleFirestoreError,
  loadUserVotedReportIds,
  OperationType,
  signOutUser,
  testConnection,
} from './firebase/client';
import type { GreenFixReport, ReportCategory, ReportContact } from './utils/reports';
import type { LostFoundItem } from './utils/lostFound';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeroSlider } from './components/HeroSlider';
import { CategoryStrip } from './components/CategoryStrip';
import { StatusSection } from './components/StatusSection';
import { ReportForm } from './components/ReportForm';
import { ReportsSection } from './components/ReportsSection';
import { LostFoundSection } from './components/LostFoundSection';
import { AdminLoginModal } from './components/AdminLoginModal';
import { WhyBand } from './components/WhyBand';

type RevealKey = 'intro' | 'status' | 'report' | 'reports' | 'lostFound' | 'why';

export default function App() {
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion:reduce)').matches,
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    try {
      const saved = window.localStorage.getItem('greenfix-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage restrictions
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [reports, setReports] = useState<GreenFixReport[]>([]);
  const [contactsById, setContactsById] = useState<Record<string, ReportContact>>({});
  const [ready, setReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [lfItems, setLfItems] = useState<LostFoundItem[]>([]);
  const [lfReady, setLfReady] = useState(false);
  const [lfError, setLfError] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);

  const [statusFilter, setStatusFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'new' | 'top'>('new');

  const [revealed, setRevealed] = useState<Record<RevealKey, boolean>>({
    intro: false,
    status: false,
    report: false,
    reports: false,
    lostFound: false,
    why: false,
  });
  const sectionNodes = useRef<Record<RevealKey, HTMLElement | null>>({
    intro: null,
    status: null,
    report: null,
    reports: null,
    lostFound: null,
    why: null,
  });

  useEffect(() => {
    document.documentElement.classList.add('js');
    const mq = window.matchMedia('(prefers-reduced-motion:reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Apply light/dark theme and follow device setting until user chooses manually
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      try {
        const saved = window.localStorage.getItem('greenfix-theme');
        if (saved === 'light' || saved === 'dark') return;
      } catch {
        // Ignore storage errors
      }
      setTheme(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem('greenfix-theme', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Scroll-reveal IntersectionObserver with fallback checks so content is never left hidden
  useEffect(() => {
    const keys: RevealKey[] = ['intro', 'status', 'report', 'reports', 'lostFound', 'why'];
    const revealAll = () => {
      setRevealed({
        intro: true,
        status: true,
        report: true,
        reports: true,
        lostFound: true,
        why: true,
      });
    };

    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      revealAll();
      return;
    }

    const revealInView = () => {
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const hit: RevealKey[] = [];
      for (const key of keys) {
        const node = sectionNodes.current[key];
        if (!node) continue;
        const rect = node.getBoundingClientRect();
        if (rect.top < vh * 1.05 && rect.bottom > 0) {
          hit.push(key);
        }
      }
      if (hit.length > 0) {
        setRevealed((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const key of hit) {
            if (!next[key]) {
              next[key] = true;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const key = entry.target.getAttribute('data-reveal') as RevealKey | null;
            if (key) {
              setRevealed((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
            }
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    );

    for (const key of keys) {
      const node = sectionNodes.current[key];
      if (node) {
        node.setAttribute('data-reveal', key);
        io.observe(node);
      }
    }

    revealInView();
    window.addEventListener('scroll', revealInView, { passive: true });
    const timer = window.setTimeout(revealAll, 2500);

    return () => {
      io.disconnect();
      window.removeEventListener('scroll', revealInView);
      window.clearTimeout(timer);
    };
  }, [reducedMotion]);

  // Firebase connection test + auth state listener
  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return unsubscribe;
  }, []);

  // Live public listener on /reports collection (no auth required to view)
  useEffect(() => {
    const reportsQuery = query(
      collection(db, 'reports'),
      where('status', 'in', [0, 1, 2]),
      limit(200),
    );
    const unsubscribe = onSnapshot(
      reportsQuery,
      (snapshot) => {
        const docs = snapshot.docs
          .map((docSnap) => docSnap.data() as GreenFixReport)
          .sort((a, b) => b.time - a.time);
        setReports(docs);
        setReady(true);
        setDbError(null);
      },
      (error) => {
        setReady(false);
        setDbError('Could not load reports. Please check your connection and try again.');
        try {
          handleFirestoreError(error, OperationType.LIST, 'reports');
        } catch {
          // Structured error already logged inside handleFirestoreError
        }
      },
    );
    return unsubscribe;
  }, []);

  // Live public listener on /lostFound collection (Found items carry no contact/answer)
  useEffect(() => {
    const lfQuery = query(
      collection(db, 'lostFound'),
      where('status', 'in', [0, 1]),
      limit(200),
    );
    const unsubscribe = onSnapshot(
      lfQuery,
      (snapshot) => {
        const docs = snapshot.docs
          .map((docSnap) => docSnap.data() as LostFoundItem)
          .sort((a, b) => b.time - a.time);
        setLfItems(docs);
        setLfReady(true);
        setLfError(null);
      },
      (error) => {
        setLfReady(false);
        setLfError('Could not load lost and found items. Please check your connection.');
        try {
          handleFirestoreError(error, OperationType.LIST, 'lostFound');
        } catch {
          // Structured error already logged inside handleFirestoreError
        }
      },
    );
    return unsubscribe;
  }, []);

  // Load current session's vote markers
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!uid) {
      setVotedIds(new Set());
      return;
    }
    let cancelled = false;
    loadUserVotedReportIds(uid)
      .then((ids) => {
        if (!cancelled) setVotedIds(ids);
      })
      .catch(() => {
        // Error already logged with structured context
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const isAdmin = useMemo(() => isAdminUser(user), [user]);

  // Admin-only live listener for private reporter contacts (never fetched for visitors)
  useEffect(() => {
    if (!isAdmin) {
      setContactsById({});
      return;
    }
    const contactsQuery = query(collection(db, 'reportContacts'), limit(200));
    const unsubscribe = onSnapshot(
      contactsQuery,
      (snapshot) => {
        const map: Record<string, ReportContact> = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as ReportContact;
          if (data && typeof data.reportId === 'string') {
            map[data.reportId] = data;
          }
        });
        setContactsById(map);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'reportContacts');
        } catch {
          // Structured error already logged
        }
      },
    );
    return unsubscribe;
  }, [isAdmin]);

  const ensureSession = useCallback(async (): Promise<User> => {
    const activeUser = await ensureSessionUser();
    setUser(activeUser);
    return activeUser;
  }, []);

  const handleSignOutClick = useCallback(async () => {
    await signOutUser();
  }, []);

  const handleSelectCategory = useCallback(
    (type: ReportCategory) => {
      setKindFilter(type);
      setStatusFilter('');
      setSearchQuery('');
      document
        .getElementById('reports')
        ?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    },
    [reducedMotion],
  );

  const handleDuplicateFound = useCallback((place: string) => {
    setSearchQuery(place);
    setStatusFilter('');
    setKindFilter('');
  }, []);

  const handleMarkVoted = useCallback((reportId: string) => {
    setVotedIds((prev) => {
      const next = new Set(prev);
      next.add(reportId);
      return next;
    });
  }, []);

  const liveCountsText = useMemo(() => {
    if (dbError) return 'Reports unavailable';
    if (!ready) return 'Loading reports…';
    if (!reports.length) return 'No reports yet';
    const open = reports.filter((r) => r.status < 2).length;
    const fixed = reports.length - open;
    return `${open} open · ${fixed} fixed`;
  }, [dbError, ready, reports]);

  return (
    <ErrorBoundary>
      <div className="page">
        <HeroSlider
          reducedMotion={reducedMotion}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          user={user}
          isAdmin={isAdmin}
          onAdminSignIn={() => setAdminLoginOpen(true)}
          onSignOut={handleSignOutClick}
        />

        <section
          className={`intro${revealed.intro ? ' in' : ''}`}
          id="intro"
          ref={(el) => {
            sectionNodes.current.intro = el;
          }}
        >
          <div className="used">
            <i className="pulse" />
            <span>Open to the whole campus</span>
            <b id="usedLive">{liveCountsText}</b>
          </div>
          <h1>
            <span className="ln">
              <span>Spot it. Report it.</span>
            </span>
            <span className="ln">
              <span>Watch it get fixed.</span>
            </span>
          </h1>
          <p className="lead2 rv" style={{ '--d': '.2s' } as CSSProperties}>
            GreenFix tracks overflowing bins, dirty washrooms, water leaks and lights left on
            across campus. Send a report in under a minute, then follow it until it is resolved.
          </p>
          <div className="cta-row rv" style={{ '--d': '.3s' } as CSSProperties}>
            <a className="btn" href="#report">
              Report a problem
            </a>
            <a className="btn ghost" href="#reports">
              View reports
            </a>
          </div>
        </section>

        <CategoryStrip onSelectCategory={handleSelectCategory} />

        <StatusSection
          reports={reports}
          ready={ready}
          reducedMotion={reducedMotion}
          isRevealed={revealed.status}
          sectionRef={(el) => {
            sectionNodes.current.status = el;
          }}
        />

        <ReportForm
          reports={reports}
          ready={ready}
          dbError={dbError}
          isRevealed={revealed.report}
          sectionRef={(el) => {
            sectionNodes.current.report = el;
          }}
          ensureSession={ensureSession}
          onDuplicateFound={handleDuplicateFound}
        />

        <ReportsSection
          reports={reports}
          contactsById={contactsById}
          ready={ready}
          dbError={dbError}
          authNotice={null}
          user={user}
          isAdmin={isAdmin}
          votedIds={votedIds}
          onMarkVoted={handleMarkVoted}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          kindFilter={kindFilter}
          onKindFilterChange={setKindFilter}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          sortOrder={sortOrder}
          onSortOrderChange={setSortOrder}
          isRevealed={revealed.reports}
          sectionRef={(el) => {
            sectionNodes.current.reports = el;
          }}
          ensureSession={ensureSession}
          onSignOutClick={handleSignOutClick}
        />

        <LostFoundSection
          items={lfItems}
          ready={lfReady}
          dbError={lfError}
          isAdmin={isAdmin}
          isRevealed={revealed.lostFound}
          sectionRef={(el) => {
            sectionNodes.current.lostFound = el;
          }}
          ensureSession={ensureSession}
        />

        <WhyBand
          isRevealed={revealed.why}
          sectionRef={(el) => {
            sectionNodes.current.why = el;
          }}
        />

        <AdminLoginModal
          open={adminLoginOpen}
          reducedMotion={reducedMotion}
          onClose={() => setAdminLoginOpen(false)}
          onSuccess={() => setAdminLoginOpen(false)}
        />
      </div>
    </ErrorBoundary>
  );
}
