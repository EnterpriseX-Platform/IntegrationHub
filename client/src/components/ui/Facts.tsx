import { Link } from 'react-router-dom';

export interface Fact {
  label: string;
  value: string | number;
  note?: string;
  /** Red, for a number that needs someone. */
  bad?: boolean;
  to?: string;
}

/** The page's numbers in one framed strip. */
export function Facts({ items }: { items: Fact[] }) {
  return (
    <div className="app-facts">
      {items.map((f) => {
        const body = (
          <>
            <span className="app-facts__label">{f.label}</span>
            <span className={`app-facts__value ${f.bad ? 'app-facts__value--bad' : ''}`}>{f.value}</span>
            {f.note && <span className="app-facts__note">{f.note}</span>}
          </>
        );
        return f.to
          ? <Link key={f.label} to={f.to} className="app-facts__item">{body}</Link>
          : <div key={f.label} className="app-facts__item">{body}</div>;
      })}
    </div>
  );
}
