import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { homeOf, isStaff, useAuth } from '../auth/AuthContext';
import { usePublicConfig } from '../auth/AuthLayout';
import { Logo } from '../../components/Logo';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Avatar, Button, ButtonLink } from '../../components/ui';
import { usePageTitle } from '../../lib/hooks';
import { DRAFT, session } from '../../lib/storage';

const EXAMPLES = ['Where is my order?', 'I was charged twice', 'I cannot sign in to my account'];

const STEPS = [
  ['You write', 'Say it in your own words. You can add photos, PDFs and spreadsheets.'],
  ['One person takes it', 'You see their name, and they stay with you until it is solved.'],
  ['You carry on', 'Close the tab if you like. The conversation is saved, and we email you when you miss a reply.'],
];

export function LandingPage() {
  const { user } = useAuth();
  const { data: config } = usePublicConfig();
  const company = config?.companyName ?? 'Chatapp';
  usePageTitle(`${company} support`);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <Logo name={company} />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <ButtonLink to={homeOf(user)} variant="secondary">
              <Avatar user={user} size="size-6 text-[0.65rem]" />
              {isStaff(user) ? 'Open the inbox' : 'Open chat'}
            </ButtonLink>
          ) : (
            <ButtonLink to="/login" variant="secondary">
              Sign in
            </ButtonLink>
          )}
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-5 py-12 sm:px-8 sm:py-16">
          <TeamLamp online={config?.teamOnline} />
          <h1 className="mt-5 text-[clamp(2.25rem,7vw,4.75rem)] leading-[0.98] font-bold tracking-[-0.035em] text-balance">
            Tell us once. <br />A person answers.
          </h1>
          <FirstMessage signedIn={Boolean(user)} staff={isStaff(user)} />
        </section>

        <section aria-labelledby="next" className="border-t border-line bg-surface">
          <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
            <h2 id="next" className="text-2xl font-bold tracking-tight">
              What happens next
            </h2>
            <ol className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-10">
              {STEPS.map(([title, text], index) => (
                <li key={title} className="relative border-l-2 border-line pl-5 sm:border-t-2 sm:border-l-0 sm:pt-5 sm:pl-0">
                  <span
                    aria-hidden
                    className={`absolute -top-0.5 -left-[7px] size-3 rounded-full sm:-top-[7px] sm:left-0 ${
                      ['bg-lamp', 'bg-series-resolved', 'border-2 border-muted bg-surface'][index]
                    }`}
                  />
                  <h3 className="text-lg font-semibold">{title}</h3>
                  <p className="mt-1.5 text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <footer className="flex flex-wrap justify-between gap-3 border-t border-line px-5 py-5 text-sm text-muted sm:px-8">
        <p>{company}, a portfolio project by Ansh Gaur</p>
        <Link to="/privacy" className="underline-offset-3 hover:underline">
          Privacy policy
        </Link>
      </footer>
    </div>
  );
}

// Shows whether somebody is really signed in, not office hours.
function TeamLamp({ online }) {
  if (online === undefined) return <p className="h-6" />;
  return (
    <p className="flex h-6 items-center gap-2.5 font-medium">
      <span
        aria-hidden
        className={`size-2.5 rounded-full ${online ? 'animate-[lamp_2s_ease-in-out_infinite] bg-series-resolved' : 'border-2 border-muted'}`}
      />
      {online ? 'The team is online' : 'The team is away. Leave a message and we will reply.'}
    </p>
  );
}

function FirstMessage({ signedIn, staff }) {
  const navigate = useNavigate();
  const [text, setText] = useState(() => session.get(DRAFT) ?? '');
  if (staff) return null;

  const submit = (event) => {
    event?.preventDefault();
    if (!text.trim()) return;
    session.set(DRAFT, text);
    navigate(signedIn ? '/chat' : '/signup');
  };

  return (
    <form onSubmit={submit} className="mt-9 max-w-2xl">
      <div className="rounded-3xl rounded-bl-md border border-line bg-surface p-2 shadow-[0_24px_60px_-32px_rgb(11_93_75/0.45)] focus-within:border-pine">
        <label htmlFor="first-message" className="sr-only">
          What do you need help with?
        </label>
        <textarea
          id="first-message"
          rows={3}
          maxLength={5000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
          }}
          placeholder="What do you need help with?"
          className="block w-full resize-none bg-transparent px-4 pt-3 text-lg outline-none placeholder:text-muted"
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={!text.trim()} className="min-h-11 rounded-2xl">
            Continue
            <ArrowRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">For example</span>
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              setText(example);
              document.getElementById('first-message').focus();
            }}
            className="min-h-9 rounded-full border border-line px-3 hover:bg-surface"
          >
            {example}
          </button>
        ))}
      </div>
    </form>
  );
}
