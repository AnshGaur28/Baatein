import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { PageHeader } from './AdminLayout';
import { DailyChart } from './DailyChart';
import { Card, inputClass, Loading, LoadError } from '../../components/ui';
import { api } from '../../lib/api';
import { formatDuration, plural } from '../../lib/format';
import { usePageTitle } from '../../lib/hooks';

const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function OverviewPage() {
  const [days, setDays] = useState(14);
  usePageTitle('Overview');
  const stats = useQuery({
    queryKey: ['stats', days],
    queryFn: () => api.get(`/admin/stats?${new URLSearchParams({ days, timezone })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  return (
    <>
      <PageHeader title="Overview">
        <select
          value={days}
          onChange={(event) => setDays(Number(event.target.value))}
          aria-label="Period"
          className={`${inputClass} w-auto!`}
        >
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </PageHeader>
      {stats.isPending && <Loading />}
      {stats.error && !stats.data && <LoadError error={stats.error} onRetry={stats.refetch} />}
      {stats.data && <Numbers stats={stats.data} days={days} />}
    </>
  );
}

function Numbers({ stats, days }) {
  const { waiting, active, medianFirstReplySeconds, rating, daily, agents } = stats;
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
        <Tile label="Waiting now" value={waiting}>
          {waiting > 0 ? (
            <Link to="/inbox" className="font-semibold text-pine underline underline-offset-3">
              Open the queue
            </Link>
          ) : (
            'Nobody is waiting'
          )}
        </Tile>
        <Tile label="In progress now" value={active}>
          With somebody from the team
        </Tile>
        <Tile
          label="Typical first reply"
          value={medianFirstReplySeconds === null ? '–' : formatDuration(medianFirstReplySeconds)}
        >
          {medianFirstReplySeconds === null ? 'No replies in this period' : 'Half of the customers wait less'}
        </Tile>
        <Tile label="Rating" value={rating.average === null ? '–' : `${rating.average} / 5`}>
          {rating.count === 0 ? 'No ratings in this period' : `From ${plural(rating.count, 'rating')}`}
        </Tile>
      </div>
      <Card className="p-5">
        <DailyChart days={daily} />
      </Card>
      <Card className="p-5">
        <h2 className="text-lg font-semibold">Team</h2>
        <p className="text-sm text-muted">Resolved conversations and ratings of the last {days} days</p>
        {agents.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">Nobody has taken a conversation in this period.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-96 text-left text-sm tabular-nums">
              <thead className="text-muted">
                <tr>
                  <th className="py-2 font-medium">Name</th>
                  <th className="py-2 text-right font-medium">In progress</th>
                  <th className="py-2 text-right font-medium">Resolved</th>
                  <th className="py-2 text-right font-medium">Rating</th>
                </tr>
              </thead>
              <tbody>
                {agents.map((agent) => (
                  <tr key={agent.id} className="border-t border-line">
                    <td className="py-2.5 font-semibold">{agent.name}</td>
                    <td className="py-2.5 text-right">{agent.active}</td>
                    <td className="py-2.5 text-right">{agent.resolved}</td>
                    <td className="py-2.5 text-right">{agent.rating ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

const Tile = ({ label, value, children }) => (
  <div className="bg-surface p-4 sm:p-5">
    <p className="text-sm text-muted">{label}</p>
    <p className="mt-1 text-3xl font-semibold">{value}</p>
    <p className="mt-1 text-sm text-muted">{children}</p>
  </div>
);
