import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  CATS,
  TAB_NAMES,
  computeChartData,
  computeStatusStats,
  type GreenFixReport,
} from '../utils/reports';
import { StatIcon } from './Icons';

interface StatusSectionProps {
  reports: readonly GreenFixReport[];
  ready: boolean;
  reducedMotion: boolean;
  isRevealed: boolean;
  sectionRef: (el: HTMLElement | null) => void;
}

const COUNT_UP_MS = 800;

export function StatusSection({
  reports,
  ready,
  reducedMotion,
  isRevealed,
  sectionRef,
}: StatusSectionProps) {
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const artRef = useRef<HTMLDivElement | null>(null);
  const copyRef = useRef<HTMLDivElement | null>(null);

  const [tabIndex, setTabIndex] = useState(0);
  const [displayedTab, setDisplayedTab] = useState(0);
  const [swapping, setSwapping] = useState(false);
  const [countProgress, setCountProgress] = useState(1);
  const hasCountedRef = useRef(false);

  const autoRef = useRef(!reducedMotion);
  const holdRef = useRef(false);
  const progRef = useRef(0);
  const lastTimeRef = useRef(0);
  const tabRef = useRef(0);
  const revealedRef = useRef(isRevealed);
  const swapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    revealedRef.current = isRevealed;
  }, [isRevealed]);

  useEffect(() => {
    autoRef.current = !reducedMotion;
  }, [reducedMotion]);

  const showTab = useCallback(
    (nextIndex: number, byUser: boolean) => {
      tabRef.current = nextIndex;
      setTabIndex(nextIndex);
      tabsRef.current?.style.setProperty('--i', String(nextIndex));

      if (swapTimerRef.current !== null) {
        window.clearTimeout(swapTimerRef.current);
      }

      if (reducedMotion) {
        setDisplayedTab(nextIndex);
        setSwapping(false);
      } else {
        setSwapping(true);
        swapTimerRef.current = window.setTimeout(() => {
          setDisplayedTab(nextIndex);
          setSwapping(false);
        }, 260);
      }

      progRef.current = 0;
      if (byUser) autoRef.current = false;
      tabsRef.current?.style.setProperty('--p', '0');
    },
    [reducedMotion],
  );

  useEffect(() => {
    return () => {
      if (swapTimerRef.current !== null) {
        window.clearTimeout(swapTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;
    const tick = (t: number) => {
      const dt = lastTimeRef.current ? Math.min(0.1, (t - lastTimeRef.current) / 1000) : 0;
      lastTimeRef.current = t;
      if (autoRef.current && !holdRef.current && !document.hidden && revealedRef.current) {
        progRef.current += dt / 5;
        tabsRef.current?.style.setProperty('--p', String(Math.min(1, progRef.current)));
        if (progRef.current >= 1) {
          showTab((tabRef.current + 1) % 4, false);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [reducedMotion, showTab]);

  useEffect(() => {
    if (!isRevealed || !ready || hasCountedRef.current) return;
    hasCountedRef.current = true;
    if (reducedMotion) {
      setCountProgress(1);
      return;
    }
    setCountProgress(0);
    let rafId = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_UP_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setCountProgress(eased);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isRevealed, ready, reducedMotion]);

  const stats = useMemo(
    () => computeStatusStats(reports, displayedTab),
    [reports, displayedTab],
  );
  const chart = useMemo(() => computeChartData(reports, tabIndex), [reports, tabIndex]);

  return (
    <section
      className={`feat${isRevealed ? ' in' : ''}`}
      id="status"
      ref={sectionRef}
    >
      <div className={`copy${swapping ? ' swap' : ''}`} id="copy" ref={copyRef}>
        <div
          className="tabs rv"
          role="tablist"
          aria-label="Report status"
          id="tabs"
          ref={tabsRef}
          style={{ '--i': tabIndex, '--p': 0 } as CSSProperties}
          onPointerEnter={() => {
            holdRef.current = true;
          }}
          onPointerLeave={() => {
            holdRef.current = false;
          }}
          onFocus={() => {
            holdRef.current = true;
          }}
          onBlur={() => {
            holdRef.current = false;
          }}
        >
          {TAB_NAMES.map((name, i) => (
            <button
              key={name}
              role="tab"
              aria-selected={tabIndex === i}
              type="button"
              onClick={() => showTab(i, true)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="rv" style={{ '--d': '.08s' } as CSSProperties}>
          <h2 className="sw" id="fh">
            {stats.heading}
          </h2>
          <p className="lead sw" id="fp">
            {stats.summary}
          </p>
        </div>
        <ul className="list sw rv" id="flist" style={{ '--d': '.2s' } as CSSProperties}>
          {stats.items.map((item, i) => {
            const displayValue =
              typeof item.value === 'number' && countProgress < 1
                ? Math.round(item.value * countProgress)
                : item.value;
            return (
              <li key={i}>
                <StatIcon index={i} />
                <div>
                  <b>{displayValue}</b>
                  <span>{item.label}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div
        className="art rv"
        id="art"
        ref={artRef}
        style={{ '--d': '.1s' } as CSSProperties}
        onPointerMove={(e) => {
          const el = artRef.current;
          if (!el) return;
          const r = el.getBoundingClientRect();
          el.style.setProperty('--mx', String(((e.clientX - r.left) / r.width - 0.5) * 2));
          el.style.setProperty('--my', String(((e.clientY - r.top) / r.height - 0.5) * 2));
        }}
        onPointerLeave={() => {
          const el = artRef.current;
          if (!el) return;
          el.style.setProperty('--mx', '0');
          el.style.setProperty('--my', '0');
        }}
      >
        <img alt="" src="/img/campus-2.jpg" />
        <div
          className={`chart${chart.isEmpty ? ' empty' : ''}`}
          id="chart"
          role="img"
          aria-label={chart.ariaLabel}
          style={{ '--y': chart.isEmpty ? 0.5 : 0 } as CSSProperties}
        >
          <div>
            <div className="bars" id="bars">
              {CATS.map((cat, k) => (
                <i
                  key={cat.t}
                  className={chart.max > 0 && k === chart.topIndex ? 'on' : undefined}
                  title={`${cat.t}: ${chart.counts[k]}`}
                  style={
                    {
                      '--h': chart.heights[k],
                      transitionDelay: `${k * 45}ms`,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
            <span className="dash" />
            <span className="tag" id="tag">
              {chart.tagText}
            </span>
            <div className="days" id="days">
              {CATS.map((cat) => (
                <span key={cat.t}>{cat.ab}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
