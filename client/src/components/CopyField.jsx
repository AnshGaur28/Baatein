import { Copy } from 'lucide-react';
import { showError, showToast } from './toast';
import { Button, inputClass } from './ui';

// Text to take somewhere else, such as a link or a snippet.
export function CopyField({ label, value, rows }) {
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => showToast('Copied'),
      () => showError(new Error('It could not be copied. Select the text instead.')),
    );
  const Control = rows ? 'textarea' : 'input';
  return (
    <div className="flex items-start gap-2">
      <Control
        readOnly
        rows={rows}
        value={value}
        aria-label={label}
        onFocus={(event) => event.target.select()}
        className={`${inputClass} ${rows ? 'resize-none font-mono text-xs!' : ''}`}
      />
      <Button variant="secondary" onClick={copy}>
        <Copy className="size-4" aria-hidden />
        Copy
      </Button>
    </div>
  );
}
