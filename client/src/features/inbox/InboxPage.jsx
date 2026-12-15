import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ConversationList } from './ConversationList';
import { ConversationPane } from './ConversationPane';
import { useCounts } from './useCounts';
import { useWebsiteChoice } from './WebsiteFilter';
import { Empty } from '../../components/ui';
import { usePageTitle } from '../../lib/hooks';

export function InboxPage() {
  const { id } = useParams();
  const [view, setView] = useState('queue');
  const showMine = useCallback(() => setView('mine'), []);
  const [websiteId, setWebsiteId] = useWebsiteChoice();
  const { data: counts } = useCounts(websiteId);
  const waiting = (counts?.queue ?? 0) + (counts?.mineUnread ?? 0);
  usePageTitle(waiting > 0 ? `(${waiting}) Inbox` : 'Inbox');

  return (
    <div className="flex min-h-0 flex-1">
      <ConversationList
        view={view}
        onView={setView}
        websiteId={websiteId}
        onWebsite={setWebsiteId}
        counts={counts}
        hidden={Boolean(id)}
      />
      <main className={`min-h-0 min-w-0 flex-1 ${id ? 'flex' : 'hidden md:flex'}`}>
        {id ? (
          <ConversationPane key={id} id={id} onTaken={showMine} />
        ) : (
          <Empty title="Pick a conversation" className="m-auto">
            {counts?.queue === 0 ? 'Nobody is waiting right now.' : 'Choose somebody from the queue to start.'}
          </Empty>
        )}
      </main>
    </div>
  );
}
