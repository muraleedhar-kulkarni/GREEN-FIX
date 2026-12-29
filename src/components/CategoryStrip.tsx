import { CATS, type ReportCategory } from '../utils/reports';
import { CategoryIcon } from './Icons';

interface CategoryStripProps {
  onSelectCategory: (type: ReportCategory) => void;
}

export function CategoryStrip({ onSelectCategory }: CategoryStripProps) {
  return (
    <div
      className="logos"
      id="logos"
      role="group"
      aria-label="Kinds of problem you can report. Click one to see its reports."
    >
      {[0, 1, 2].map((copyIndex) => (
        <ul
          key={copyIndex}
          id={copyIndex === 0 ? 'logoset' : undefined}
          aria-hidden={copyIndex > 0 ? true : undefined}
        >
          {CATS.map((cat) => (
            <li key={`${copyIndex}-${cat.t}`} data-t={cat.t} title={`Show reports: ${cat.t}`}>
              <button
                type="button"
                tabIndex={copyIndex > 0 ? -1 : undefined}
                onClick={() => onSelectCategory(cat.t)}
              >
                <CategoryIcon type={cat.t} />
                {cat.s}
              </button>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
