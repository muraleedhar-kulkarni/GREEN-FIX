import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { User } from 'firebase/auth';
import { BrandLeafIcon, MoonIcon, NextArrowIcon, PrevArrowIcon, SunIcon } from './Icons';

interface HeroSliderProps {
  reducedMotion: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  user: User | null;
  isAdmin: boolean;
  onAdminSignIn: () => void;
  onSignOut: () => void;
}

const SLIDE_COUNT = 2;
const INTERVAL_SEC = 6.5;
const SLIDE_EASE = 'cubic-bezier(.7,0,.2,1)';
const PARALLAX_PCT = 9;

export function HeroSlider({
  reducedMotion,
  theme,
  onToggleTheme,
  user,
  isAdmin,
  onAdminSignIn,
  onSignOut,
}: HeroSliderProps) {
  const heroRef = useRef<HTMLElement | null>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const dotFillRefs = useRef<(HTMLElement | null)[]>([]);
  const brandRef = useRef<HTMLDivElement | null>(null);

  const curRef = useRef(0);
  const busyRef = useRef(false);
  const hpRef = useRef(0);
  const holdRef = useRef(false);
  const visRef = useRef(true);
  const lastTimeRef = useRef(0);

  const [cur, setCur] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const updateFills = useCallback(() => {
    for (let i = 0; i < SLIDE_COUNT; i++) {
      const fillEl = dotFillRefs.current[i];
      if (fillEl) {
        const val = i === curRef.current ? (reducedMotion ? 1 : Math.min(1, hpRef.current)) : 0;
        fillEl.style.setProperty('--f', String(val));
      }
    }
  }, [reducedMotion]);

  const go = useCallback(
    (to: number, dir: 1 | -1) => {
      if (busyRef.current || to === curRef.current) return;
      const from = curRef.current;
      const a = slideRefs.current[from];
      const b = slideRefs.current[to];
      const ai = a?.firstElementChild as HTMLElement | null;
      const bi = b?.firstElementChild as HTMLElement | null;
      if (!a || !b || !ai || !bi) return;

      const dur = reducedMotion ? 0 : 1150;
      busyRef.current = true;
      hpRef.current = 0;

      b.style.transition = bi.style.transition = 'none';
      b.style.transform = `translateX(${100 * dir}%)`;
      bi.style.transform = `translateX(${-PARALLAX_PCT * dir}%)`;
      void b.offsetWidth;

      const tr = `transform ${dur}ms ${SLIDE_EASE}`;
      a.style.transition = b.style.transition = ai.style.transition = bi.style.transition = tr;
      a.style.transform = `translateX(${-100 * dir}%)`;
      ai.style.transform = `translateX(${PARALLAX_PCT * dir}%)`;
      b.style.transform = 'translateX(0)';
      bi.style.transform = 'translateX(0)';

      curRef.current = to;
      setCur(to);
      updateFills();

      window.setTimeout(() => {
        a.style.transition = ai.style.transition = 'none';
        a.style.transform = 'translateX(100%)';
        ai.style.transform = 'none';
        busyRef.current = false;
      }, dur + 40);
    },
    [reducedMotion, updateFills],
  );

  const next = useCallback(() => go((curRef.current + 1) % SLIDE_COUNT, 1), [go]);
  const prev = useCallback(() => go((curRef.current - 1 + SLIDE_COUNT) % SLIDE_COUNT, -1), [go]);

  useEffect(() => {
    updateFills();
  }, [cur, updateFills]);

  // IntersectionObserver + auto-advance loop
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    const io = new IntersectionObserver((entries) => {
      visRef.current = entries[0]?.isIntersecting ?? true;
    });
    io.observe(hero);

    if (reducedMotion) {
      return () => io.disconnect();
    }

    let rafId = 0;
    const tick = (t: number) => {
      const dt = lastTimeRef.current ? Math.min(0.1, (t - lastTimeRef.current) / 1000) : 0;
      lastTimeRef.current = t;
      if (!holdRef.current && visRef.current && !document.hidden && !busyRef.current) {
        hpRef.current += dt / INTERVAL_SEC;
        updateFills();
        if (hpRef.current >= 1) {
          next();
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
    };
  }, [next, reducedMotion, updateFills]);

  // Swipe gestures on hero
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    let sx: number | null = null;
    const onDown = (e: PointerEvent) => {
      sx = (e.target as HTMLElement | null)?.closest('button,a') ? null : e.clientX;
    };
    const onUp = (e: PointerEvent) => {
      if (sx === null) return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 50) {
        if (dx < 0) next();
        else prev();
      }
    };
    hero.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    return () => {
      hero.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
    };
  }, [next, prev]);

  // Close menu on outside click or Escape
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (brandRef.current && !brandRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <header
      className="hero"
      id="top"
      ref={heroRef}
      role="group"
      aria-roledescription="carousel"
      aria-label="Campus photos"
      tabIndex={-1}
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
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') next();
        else if (e.key === 'ArrowLeft') prev();
      }}
    >
      <div id="slides">
        <figure
          className="slide"
          ref={(el) => {
            slideRefs.current[0] = el;
          }}
          style={{ transform: 'none' }}
          aria-label="Photo 1 of 2"
          aria-hidden={cur !== 0}
        >
          <img
            src="/img/campus-1.jpg"
            alt="Cream college building with arched entrance, green trees and a blue sky"
            fetchPriority="high"
            style={{ objectPosition: '50% 58%' }}
          />
        </figure>
        <figure
          className="slide"
          ref={(el) => {
            slideRefs.current[1] = el;
          }}
          aria-label="Photo 2 of 2"
          aria-hidden={cur !== 1}
        >
          <img
            src="/img/campus-2.jpg"
            alt="Front of the D-Wing building with students walking across the forecourt"
            style={{ objectPosition: '50% 42%' }}
          />
        </figure>
      </div>
      <div className="shade" />
      <nav className="nav" aria-label="Main">
        <div className="brand" ref={brandRef}>
          <span>
            <BrandLeafIcon />
            GreenFix
          </span>
          <button
            className="menu"
            id="menuBtn"
            type="button"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mpanel"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <i />
          </button>
          <div
            className={`mpanel${menuOpen ? ' open' : ''}`}
            id="mpanel"
            aria-hidden={!menuOpen}
            onClick={() => setMenuOpen(false)}
          >
            <a href="#report">Report a problem</a>
            <a href="#status">Campus status</a>
            <a href="#reports">All reports</a>
            <a href="#lost-found">Lost and found</a>
            <a href="#why">Why it matters</a>
            {user && !user.isAnonymous ? (
              <button type="button" onClick={onSignOut}>
                {isAdmin ? 'Admin sign out' : 'Sign out'}
              </button>
            ) : (
              <button type="button" onClick={onAdminSignIn}>
                Admin sign in
              </button>
            )}
          </div>
        </div>
        <div className="acts">
          <a href="#reports">View reports</a>
          <button
            className="theme-toggle"
            id="themeToggle"
            type="button"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-pressed={theme === 'dark'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            onClick={onToggleTheme}
          >
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </button>
          <a className="btn" href="#report">
            <span className="lg">Report a problem</span>
            <span className="sm">Report</span>
          </a>
        </div>
      </nav>
      <div className="mark">
        <div className="mark-card">
          <img
            src="/img/logo.png"
            width={834}
            height={228}
            alt="MIT Academy of Engineering, an autonomous institute affiliated to Savitribai Phule Pune University"
          />
        </div>
        <p>GreenFix · Campus environment tracker</p>
      </div>
      <div className="ctl">
        <div className="prog">
          <span id="count">
            {String(cur + 1).padStart(2, '0')} / {String(SLIDE_COUNT).padStart(2, '0')}
          </span>
          <div className="dots" id="dots">
            {[0, 1].map((i) => (
              <button
                key={i}
                type="button"
                aria-label={`Show photo ${i + 1}`}
                aria-current={cur === i ? 'true' : 'false'}
                onClick={() => go(i, i > curRef.current ? 1 : -1)}
              >
                <i
                  ref={(el) => {
                    dotFillRefs.current[i] = el;
                  }}
                  style={{ '--f': cur === i ? 1 : 0 } as CSSProperties}
                />
              </button>
            ))}
          </div>
        </div>
        <div className="arrows">
          <button
            className="sq"
            id="prev"
            type="button"
            aria-label="Previous photo"
            onClick={prev}
          >
            <PrevArrowIcon />
          </button>
          <button
            className="sq"
            id="next"
            type="button"
            aria-label="Next photo"
            onClick={next}
          >
            <NextArrowIcon />
          </button>
        </div>
      </div>
    </header>
  );
}
