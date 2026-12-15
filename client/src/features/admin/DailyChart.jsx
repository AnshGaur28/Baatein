import { useState } from 'react';
import { formatShortDate } from '../../lib/format';

const SERIES = [
  { key: 'started', label: 'Started', fill: 'bg-series-started' },
  { key: 'resolved', label: 'Resolved', fill: 'bg-series-resolved' },
];

// A round number at or above the highest bar, split into whole steps.
export function scaleFor(highest) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((size) => size * 4 >= highest);
  const size = step ?? Math.ceil(highest / 4000) * 1000;
  const count = Math.max(2, Math.ceil(highest / size));
  return Array.from({ length: count + 1 }, (_, index) => index * size);
}

const asDate = (date) => formatShortDate(`${date}T12:00:00`);

export function DailyChart({ days }) {
  const [active, setActive] = useState(null);
  const ticks = scaleFor(Math.max(...days.flatMap((day) => [day.started, day.resolved])));
  const top = ticks.at(-1);
  const labelEvery = Math.ceil(days.length / 7);

  return (
    <figure>
      <figcaption className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Conversations per day</h2>
        <ul className="flex gap-4 text-sm text-muted">
          {SERIES.map(({ key, label, fill }) => (
            <li key={key} className="flex items-center gap-1.5">
              <span aria-hidden className={`size-2.5 rounded-sm ${fill}`} />
              {label}
            </li>
          ))}
        </ul>
      </figcaption>

      <div className="mt-6 flex gap-2" aria-hidden>
        <div className="relative h-56 w-7 text-right text-xs text-muted tabular-nums">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(tick / top) * 100}%` }}>
              {tick}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-56" onMouseLeave={() => setActive(null)}>
            {ticks.map((tick) => (
              <span
                key={tick}
                className="absolute inset-x-0 h-px bg-line"
                style={{ bottom: `${(tick / top) * 100}%` }}
              />
            ))}
            <div className="absolute inset-0 flex">
              {days.map((day, index) => (
                <div
                  key={day.date}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => setActive(index)}
                  className={`relative flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 px-px ${
                    active === index ? 'bg-ink/5' : ''
                  }`}
                >
                  {SERIES.map(({ key, fill }) => (
                    <span
                      key={key}
                      className={`max-w-4 flex-1 rounded-t ${fill}`}
                      style={{ height: `${(day[key] / top) * 100}%` }}
                    />
                  ))}
                  {active === index && <Tooltip day={day} toLeft={index > days.length / 2} />}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex h-4 text-xs text-muted">
            {days.map((day, index) => (
              <span key={day.date} className="relative flex-1">
                {index % labelEvery === 0 && (
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{asDate(day.date)}</span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>

      <details className="mt-4 text-sm">
        <summary className="inline cursor-pointer font-semibold text-pine">Show as a table</summary>
        <div className="mt-3 max-h-72 overflow-y-auto">
          <table className="w-full text-left tabular-nums">
            <thead className="text-muted">
              <tr>
                <th className="py-1.5 font-medium">Day</th>
                <th className="py-1.5 text-right font-medium">Started</th>
                <th className="py-1.5 text-right font-medium">Resolved</th>
              </tr>
            </thead>
            <tbody>
              {days.toReversed().map((day) => (
                <tr key={day.date} className="border-t border-line">
                  <td className="py-1.5">{asDate(day.date)}</td>
                  <td className="py-1.5 text-right">{day.started}</td>
                  <td className="py-1.5 text-right">{day.resolved}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

const Tooltip = ({ day, toLeft }) => (
  <div
    className={`pointer-events-none absolute top-0 z-10 w-36 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg ${
      toLeft ? 'right-full mr-1' : 'left-full ml-1'
    }`}
  >
    <p className="font-semibold">{asDate(day.date)}</p>
    {SERIES.map(({ key, label, fill }) => (
      <p key={key} className="mt-1 flex items-center gap-1.5 text-muted">
        <span className={`size-2 rounded-sm ${fill}`} />
        {label}
        <span className="ml-auto font-semibold text-ink tabular-nums">{day[key]}</span>
      </p>
    ))}
  </div>
);
