import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Dialog as HeadlessDialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { CircleAlert, LoaderCircle, RotateCw, X } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-pine text-on-pine hover:bg-pine-hover',
  secondary: 'border border-line bg-surface hover:bg-raised',
  quiet: 'text-muted hover:bg-pine-soft hover:text-ink',
  danger: 'border border-line bg-surface text-danger hover:bg-danger-soft',
};
const buttonClass = (variant, className) =>
  `inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-55 ${VARIANTS[variant]} ${className}`;

export function Button({ variant = 'primary', busy = false, className = '', children, disabled, ...props }) {
  return (
    <button type="button" {...props} disabled={disabled || busy} className={buttonClass(variant, className)}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export const ButtonLink = ({ variant = 'primary', className = '', ...props }) => (
  <Link {...props} className={buttonClass(variant, className)} />
);

export function IconButton({ label, className = '', children, ...props }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      {...props}
      className={`grid size-10 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-pine-soft hover:text-ink disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-base placeholder:text-muted sm:text-sm aria-invalid:border-danger';

export function Field({ label, hint, error, as: Control = 'input', className = '', ...props }) {
  const id = useId();
  const help = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <Control
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={help ? `${id}-help` : undefined}
        {...props}
        className={inputClass}
      />
      {help && (
        <p id={`${id}-help`} className={`mt-1.5 text-sm ${error ? 'text-danger' : 'text-muted'}`}>
          {help}
        </p>
      )}
    </div>
  );
}

// Shown for errors that do not belong to one field.
export const FormError = ({ error }) =>
  error && !error.details ? (
    <p role="alert" className="flex gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {error.message}
    </p>
  ) : null;

// The server names the field a message belongs to.
export const fieldError = (error, field) => error?.details?.find((detail) => detail.field === field)?.message;

const AVATAR_COLOURS = [
  'bg-[#dcebe5] text-[#0b4a3c]',
  'bg-[#fbe0d2] text-[#7a2f0c]',
  'bg-[#e1e4f5] text-[#343d7c]',
  'bg-[#f4e7bd] text-[#5c4300]',
  'bg-[#f2dde9] text-[#75264f]',
];

export function Avatar({ user, size = 'size-9 text-sm', online }) {
  const name = user?.name ?? '?';
  const colour = AVATAR_COLOURS[[...name].reduce((sum, letter) => sum + letter.codePointAt(0), 0) % AVATAR_COLOURS.length];
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => [...word][0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span className="relative inline-flex shrink-0">
      {user?.avatarUrl ? (
        <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className={`rounded-full object-cover ${size}`} />
      ) : (
        <span aria-hidden className={`grid place-items-center rounded-full font-semibold ${colour} ${size}`}>
          {initials}
        </span>
      )}
      {online && (
        <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface bg-series-resolved">
          <span className="sr-only">online</span>
        </span>
      )}
    </span>
  );
}

const STATUS = {
  open: { label: 'Waiting', lamp: 'bg-lamp' },
  assigned: { label: 'In progress', lamp: 'bg-series-resolved' },
  resolved: { label: 'Resolved', lamp: 'border border-muted' },
};
export function Status({ value }) {
  const { label, lamp } = STATUS[value];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-muted">
      <span aria-hidden className={`size-2 rounded-full ${lamp}`} />
      {label}
    </span>
  );
}

export const UnreadBadge = ({ count }) =>
  count > 0 ? (
    <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-lamp px-1.5 text-xs font-bold text-on-lamp">
      {count > 99 ? '99+' : count}
      <span className="sr-only"> unread</span>
    </span>
  ) : null;

export const Loading = ({ label = 'Loading', className = 'py-16' }) => (
  <div role="status" className={`grid place-items-center text-muted ${className}`}>
    <LoaderCircle className="size-6 animate-spin" aria-hidden />
    <span className="sr-only">{label}</span>
  </div>
);

export const Empty = ({ title, children, className = 'py-16' }) => (
  <div className={`mx-auto max-w-sm px-6 text-center ${className}`}>
    <h2 className="text-lg font-semibold">{title}</h2>
    {children && <div className="mt-1.5 text-sm text-muted">{children}</div>}
  </div>
);

export const LoadError = ({ error, onRetry, className = 'py-16' }) => (
  <div role="alert" className={`mx-auto max-w-sm px-6 text-center ${className}`}>
    <p className="text-sm text-muted">{error.message}</p>
    {onRetry && (
      <Button variant="secondary" className="mt-4" onClick={() => onRetry()}>
        <RotateCw className="size-4" aria-hidden />
        Try again
      </Button>
    )}
  </div>
);

export function Dialog({ open, onClose, title, children, className = 'max-w-md' }) {
  return (
    <HeadlessDialog open={open} onClose={onClose} className="relative z-40">
      <DialogBackdrop className="fixed inset-0 bg-black/45" />
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-end justify-center sm:items-center sm:p-4">
          <DialogPanel className={`w-full rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl sm:p-6 ${className}`}>
            <div className="mb-4 flex items-start justify-between gap-4">
              <DialogTitle className="pt-1 text-xl font-semibold">{title}</DialogTitle>
              <IconButton label="Close" onClick={onClose} className="-mt-1 -mr-2">
                <X className="size-5" />
              </IconButton>
            </div>
            {children}
          </DialogPanel>
        </div>
      </div>
    </HeadlessDialog>
  );
}

export const Card = ({ className = '', ...props }) => (
  <section {...props} className={`rounded-2xl border border-line bg-surface ${className}`} />
);
