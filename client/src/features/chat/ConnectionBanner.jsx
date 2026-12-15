import { useRealtime } from './RealtimeContext';

export function ConnectionBanner() {
  const { status } = useRealtime();
  return (
    <div role="status">
      {status === 'offline' && (
        <p className="bg-note px-4 py-2 text-center text-sm font-medium text-note-ink">
          The connection was lost. Reconnecting… You can keep writing.
        </p>
      )}
    </div>
  );
}
