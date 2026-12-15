import { Link } from 'react-router-dom';
import { Logo } from '../../components/Logo';
import { ThemeToggle } from '../../components/ThemeToggle';
import { usePublicConfig, textLink } from '../auth/AuthLayout';
import { usePageTitle } from '../../lib/hooks';

const CONTACT = 'ansh28.dinesh30@gmail.com';
const UPDATED = '16 December 2026';

function Section({ title, children }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-bold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export function PrivacyPage() {
  const { data: config } = usePublicConfig();
  const company = config?.companyName ?? 'Baatein';
  usePageTitle(`Privacy policy · ${company}`);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-5 py-4 sm:px-8">
        <Link to="/" aria-label="Home">
          <Logo name={company} />
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-3xl px-5 pt-6 pb-16 sm:px-8">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Privacy policy</h1>
        <p className="mt-2 text-sm text-muted">Last updated {UPDATED}</p>

        <div className="mt-8 grid gap-8 leading-relaxed">
          <p>
            {company} is a portfolio project by Ansh Gaur: a live support chat where customers write to a team and
            agents answer. This page explains what it keeps about you and why.
          </p>

          <Section title="What we keep">
            <ul className="grid list-disc gap-2 pl-5">
              <li><strong>Your account:</strong> name and email address. Your password is stored only as a one-way hash, so nobody can read it.</li>
              <li><strong>If you sign in with Google:</strong> your name, email address and Google account ID. We never see your Google password.</li>
              <li><strong>Your conversations:</strong> the messages, the files you attach, read receipts, the rating you give at the end, and the kind of browser and device you started from, such as Chrome on Android.</li>
              <li><strong>If you write in the chat bubble of another website:</strong> your messages and the page you wrote from, under a made-up name. Your email address only if you enter it, or your name and email address if you are signed in on that website. A key in your browser brings the chat back on your next visit.</li>
              <li><strong>Login sessions:</strong> one cookie that keeps you signed in. A message you have not sent yet is kept only in your own browser.</li>
              <li><strong>Technical logs:</strong> the time, address and result of each request, kept for a short time to find errors and stop abuse.</li>
            </ul>
          </Section>

          <Section title="Why we keep it">
            <p>
              Only to run the chat: to sign you in, show the conversation to you and to the team answering it, and email
              you when you miss a reply. There are no ads, no tracking across other websites and no selling of data.
            </p>
          </Section>

          <Section title="Who else handles it">
            <ul className="grid list-disc gap-2 pl-5">
              <li><strong>Render</strong> runs this website and its server.</li>
              <li><strong>MongoDB Atlas</strong> stores the database.</li>
              <li><strong>Backblaze</strong> stores the files you attach.</li>
              <li><strong>Brevo</strong> sends the emails.</li>
              <li><strong>Google</strong>, only if you choose to sign in with it.</li>
            </ul>
          </Section>

          <Section title="How long we keep it">
            <p>
              As long as your account exists. When you ask us to delete your account, your details, messages and files
              are removed within 30 days.
            </p>
          </Section>

          <Section title="Your choices">
            <p>
              To get a copy of your data or to have your account deleted, write to{' '}
              <a className={textLink} href={`mailto:${CONTACT}`}>{CONTACT}</a>.
            </p>
          </Section>
        </div>
      </main>
    </div>
  );
}
