import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { Mic, Paperclip, SendHorizontal, Smile, Square } from 'lucide-react';
import { ACCEPT, checkFile } from './files';
import { useRealtime } from './RealtimeContext';
import { canDictate, useDictation } from './useDictation';
import { useAnnounceTyping } from './useTyping';
import { showError } from '../../components/toast';
import { IconButton, Loading } from '../../components/ui';
import { session } from '../../lib/storage';

const EmojiPicker = lazy(() => import('emoji-picker-react'));
const MAX_LENGTH = 5000;
const iconButton = 'grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-pine-soft hover:text-ink';

// Mount it with conversation and kind as key: each of them has its own draft.
export function Composer({ conversationId, kind = 'text', placeholder, notice, SavedReplies }) {
  const { outbox } = useRealtime();
  const draftKey = `draft:${conversationId}:${kind}`;
  const [text, setText] = useState(() => session.get(draftKey) ?? '');
  const input = useRef(null);
  const picker = useRef(null);
  const announceTyping = useAnnounceTyping(conversationId);
  const isNote = kind === 'note';

  useEffect(() => session.set(draftKey, text), [draftKey, text]);

  const insert = (addition) => {
    const { selectionStart: start, selectionEnd: end } = input.current;
    setText((current) => (current.slice(0, start) + addition + current.slice(end)).slice(0, MAX_LENGTH));
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(start + addition.length, start + addition.length);
    });
  };
  const dictation = useDictation({
    onText: (heard) => setText((current) => (current ? `${current} ${heard}` : heard).slice(0, MAX_LENGTH)),
    onError: showError,
  });

  const submit = (event) => {
    event?.preventDefault();
    const body = text.trim();
    if (!body) return;
    dictation.stop();
    outbox.add({ conversationId, kind, body });
    setText('');
    announceTyping(false);
    input.current.focus();
  };

  const attach = (files) => {
    for (const candidate of files) {
      const { file, error } = checkFile(candidate);
      if (error) showError(new Error(error));
      else outbox.add({ conversationId, kind: 'file', source: file });
    }
  };

  const onKeyDown = (event) => {
    // Enter also confirms a suggestion while writing Japanese or Chinese.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  };
  const onPaste = (event) => {
    if (isNote || event.clipboardData.files.length === 0) return;
    event.preventDefault();
    attach(event.clipboardData.files);
  };

  return (
    <form
      onSubmit={submit}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        if (!isNote) attach(event.dataTransfer.files);
      }}
      className="px-3 pb-3 sm:px-6 sm:pb-5"
    >
      <div
        className={`mx-auto max-w-3xl rounded-2xl border focus-within:border-pine ${
          isNote ? 'border-note-line bg-note text-note-ink' : 'border-line bg-surface'
        }`}
      >
        {notice && <p className="px-4 pt-3 text-sm text-muted">{notice}</p>}
        <textarea
          ref={input}
          rows={1}
          value={text}
          maxLength={MAX_LENGTH}
          aria-label={isNote ? 'Note for the team' : 'Message'}
          placeholder={placeholder}
          onChange={(event) => {
            setText(event.target.value);
            if (!isNote) announceTyping(event.target.value !== '');
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => announceTyping(false)}
          className="block field-sizing-content max-h-44 min-h-12 w-full resize-none bg-transparent px-4 pt-3 text-base outline-none placeholder:text-muted sm:text-[0.9375rem]"
        />
        <div className="flex items-center gap-0.5 px-2 pb-2">
          {!isNote && (
            <>
              <input
                ref={picker}
                type="file"
                multiple
                hidden
                accept={ACCEPT}
                onChange={(event) => {
                  attach([...event.target.files]);
                  event.target.value = '';
                }}
              />
              <IconButton label="Attach a file" onClick={() => picker.current.click()}>
                <Paperclip className="size-5" />
              </IconButton>
            </>
          )}
          <Popover>
            <PopoverButton title="Emoji" aria-label="Emoji" className={iconButton}>
              <Smile className="size-5" />
            </PopoverButton>
            <PopoverPanel anchor={{ to: 'top start', gap: 8, padding: 8 }} className="z-30 rounded-xl shadow-xl">
              {({ close }) => (
                <Suspense fallback={<Loading className="h-96 w-80 rounded-xl bg-surface" />}>
                  <EmojiPicker
                    emojiStyle="native"
                    theme={document.documentElement.dataset.theme}
                    width={320}
                    height={380}
                    previewConfig={{ showPreview: false }}
                    onEmojiClick={({ emoji }) => {
                      close();
                      insert(emoji);
                    }}
                  />
                </Suspense>
              )}
            </PopoverPanel>
          </Popover>
          {canDictate && (
            <IconButton
              label={dictation.listening ? 'Stop dictating' : 'Dictate'}
              onClick={dictation.toggle}
              className={dictation.listening ? 'text-danger' : ''}
            >
              {dictation.listening ? <Square className="size-5 animate-pulse" /> : <Mic className="size-5" />}
            </IconButton>
          )}
          {SavedReplies && <SavedReplies onPick={insert} />}
          <button
            type="submit"
            disabled={!text.trim()}
            className="ml-auto inline-flex min-h-10 items-center gap-2 rounded-lg bg-pine px-4 text-sm font-semibold text-on-pine hover:bg-pine-hover disabled:opacity-45"
          >
            {isNote ? 'Add note' : 'Send'}
            <SendHorizontal className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </form>
  );
}
