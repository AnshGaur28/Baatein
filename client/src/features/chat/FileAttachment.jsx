import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, File as FileIcon, LoaderCircle } from 'lucide-react';
import { showError } from '../../components/toast';
import { api } from '../../lib/api';
import { formatSize } from '../../lib/format';

const fetchLink = async (id) => (await api.get(`/files/${id}/link`)).url;

export const FileAttachment = ({ file }) =>
  file.type.startsWith('image/') ? <Picture file={file} /> : <FileRow file={file} />;

function Picture({ file }) {
  const { data: url, error } = useQuery({
    queryKey: ['file', file.id],
    queryFn: () => fetchLink(file.id),
    // Links work for five minutes. The picture itself is cached longer.
    staleTime: 4 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (error) return <FileRow file={file} />;
  return (
    <button
      type="button"
      aria-label={`Open ${file.name}`}
      onClick={() => openFile(file.id)}
      className="block overflow-hidden rounded-xl"
    >
      {url ? (
        <img src={url} alt={file.name} className="max-h-72 min-h-24 min-w-32 bg-raised object-contain" />
      ) : (
        <span className="block h-40 w-56 animate-pulse bg-raised" />
      )}
    </button>
  );
}

// The tab is opened before waiting for the link, or the browser blocks it.
async function openFile(id) {
  const tab = window.open('', '_blank');
  try {
    const url = await fetchLink(id);
    if (tab) {
      tab.opener = null;
      tab.location = url;
    }
  } catch (error) {
    tab?.close();
    showError(error);
  }
}

function FileRow({ file }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      // The server marks it as a download, so this page stays open.
      window.location.assign(await fetchLink(file.id));
    } catch (error) {
      showError(error);
    }
    setBusy(false);
  };
  return (
    <button
      type="button"
      onClick={download}
      className="flex max-w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left text-ink hover:bg-raised"
    >
      <FileIcon className="size-6 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{file.name}</span>
        <span className="block text-xs text-muted">{formatSize(file.size)}</span>
      </span>
      {busy ? (
        <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
      ) : (
        <Download className="size-4 shrink-0 text-muted" aria-label="Download" />
      )}
    </button>
  );
}
