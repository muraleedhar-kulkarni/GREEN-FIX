import type { CSSProperties } from 'react';

interface WhyBandProps {
  isRevealed: boolean;
  sectionRef: (el: HTMLElement | null) => void;
}

export function WhyBand({ isRevealed, sectionRef }: WhyBandProps) {
  return (
    <>
      <section className={`band${isRevealed ? ' in' : ''}`} id="why" ref={sectionRef}>
        <img className="bgimg" src="/img/campus-1.jpg" alt="" />
        <div className="in2">
          <h2>
            <span className="ln">
              <span>A cleaner campus</span>
            </span>
            <span className="ln">
              <span>starts with a report</span>
            </span>
          </h2>
          <div className="row rv" style={{ '--d': '.1s' } as CSSProperties}>
            <div className="why">
              <p>
                A leaking tap wastes water, lights left on waste electricity, and overflowing
                bins and dirty washrooms spread disease. GreenFix connects the campus community
                with maintenance teams, so problems are seen and tracked.
              </p>
              <ul className="sdg">
                <li>SDG 6 · Clean water and sanitation</li>
                <li>SDG 11 · Sustainable cities and communities</li>
                <li>SDG 12 · Responsible consumption</li>
              </ul>
            </div>
            <a className="btn" href="#report">
              Report a problem
            </a>
          </div>
        </div>
      </section>
      <footer className="foot">
        <span>© 2026 GreenFix · An Environmental Studies final project</span>
        <span>MIT Academy of Engineering</span>
      </footer>
    </>
  );
}
