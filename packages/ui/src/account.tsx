'use client';
import { useEffect, useState, type FormEvent } from 'react';
type Mode = 'login' | 'register' | 'verify' | 'reset';
interface Account {
  id: string;
  role: string;
  display_name: string;
}
export function AccountPanel({
  locale = 'en',
  staff = false,
  apiOrigin,
}: {
  locale?: string;
  staff?: boolean;
  apiOrigin: string;
}) {
  const t = (en: string, hi: string, mr: string) =>
    locale === 'hi' ? hi : locale === 'mr' ? mr : en;
  const [mode, setMode] = useState<Mode>('login');
  const [account, setAccount] = useState<Account | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [channel, setChannel] = useState('email');
  const base = apiOrigin + '/api/v1/auth';
  useEffect(() => {
    let active = true;
    fetch(base + '/me', { credentials: 'include' })
      .then(async (r) => {
        if (r.ok) {
          const a = await r.json();
          if (active) setAccount(a);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [base]);
  const titles = new Map<Mode, string>([
    ['login', t('Sign in', 'साइन इन', 'साइन इन')],
    ['register', t('Create account', 'खाता बनाएँ', 'खाते तयार करा')],
    [
      'verify',
      t('Verify contact details', 'संपर्क की पुष्टि', 'संपर्क तपासणी'),
    ],
    ['reset', t('Reset password', 'पासवर्ड बदलें', 'पासवर्ड बदला')],
  ]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const submitter = (event.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement | null;
    const action = submitter?.value || mode;
    const email = data.get('email');
    let path: string = action,
      method = 'POST',
      body: object = {};
    if (action === 'login')
      body = {
        email,
        password: data.get('password'),
        ...(staff ? { totp: data.get('code') } : {}),
      };
    if (action === 'register')
      body = {
        email,
        password: data.get('password'),
        phone: data.get('phone'),
        role: data.get('role'),
        displayName: data.get('name'),
        consent: data.has('consent'),
      };
    if (action === 'challenge')
      body = { email, purpose: mode === 'reset' ? 'reset' : channel };
    if (action === 'verify' || action === 'reset') {
      path = 'verify';
      body = {
        email,
        code: data.get('code'),
        purpose: action === 'reset' ? 'reset' : channel,
        ...(action === 'reset'
          ? { newPassword: data.get('password') }
          : { password: data.get('password') }),
      };
    }
    if (action === 'profile') {
      path = 'me';
      method = 'PATCH';
      body = { displayName: data.get('name') };
    }
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch(base + '/' + path, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-SkillSetu-Request': '1',
        },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        setMessage(
          r.status === 429
            ? t(
                'Too many attempts. Try again in 15 minutes.',
                '15 मिनट बाद कोशिश करें।',
                '15 मिनिटांनी पुन्हा प्रयत्न करा.',
              )
            : t(
                'Check the details and try again.',
                'जानकारी जाँचकर फिर कोशिश करें।',
                'तपशील तपासून पुन्हा प्रयत्न करा.',
              ),
        );
        return;
      }
      if (action === 'login' || action === 'profile') {
        const me = await fetch(base + '/me', { credentials: 'include' });
        if (!me.ok) throw Error();
        setAccount(await me.json());
      }
      if (action === 'logout') {
        setAccount(null);
        setMode('login');
      }
      if (action === 'register') {
        setMode('verify');
        setChannel('email');
      }
      if (action === 'verify' && channel === 'email') setChannel('phone');
      if (action === 'reset' || (action === 'verify' && channel === 'phone'))
        setMode('login');
      if (action === 'challenge')
        setMessage(
          t(
            'If eligible, a code arrives in the local test mailbox.',
            'पात्र होने पर कोड स्थानीय टेस्ट मेलबॉक्स में आएगा।',
            'पात्र असल्यास कोड स्थानिक चाचणी मेलबॉक्समध्ये येईल.',
          ),
        );
      else {
        form.reset();
        setMessage(t('Saved.', 'सहेजा गया।', 'जतन झाले.'));
      }
    } catch {
      setMessage(
        t(
          'Service unavailable. Try again.',
          'सेवा उपलब्ध नहीं है। फिर कोशिश करें।',
          'सेवा उपलब्ध नाही. पुन्हा प्रयत्न करा.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-panel">
      <h2>{account ? account.display_name : titles.get(mode)}</h2>
      {account?.role === 'professional' && (
        <a href={'/' + locale + '/professional/application'}>
          {t('Professional application', 'पेशेवर आवेदन', 'व्यावसायिक अर्ज')}
        </a>
      )}
      {!staff && !account && (
        <nav aria-label={t('Account options', 'खाता विकल्प', 'खाते पर्याय')}>
          {(['login', 'register', 'verify', 'reset'] as const)
            .filter((m) => m !== mode)
            .map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setMessage('');
                }}
              >
                {titles.get(m)}
              </button>
            ))}
        </nav>
      )}
      <form key={account?.id ?? mode} onSubmit={submit}>
        {!account && (
          <label>
            {t('Email', 'ईमेल', 'ईमेल')}
            <input type="email" name="email" autoComplete="email" required />
          </label>
        )}
        {(mode === 'register' || account) && (
          <label>
            {t('Display name', 'नाम', 'नाव')}
            <input
              name="name"
              defaultValue={account?.display_name}
              maxLength={100}
              required
            />
          </label>
        )}
        {mode === 'register' && !account && (
          <>
            <label>
              {t(
                'Phone with country code',
                'देश कोड सहित फ़ोन',
                'देश कोडसह फोन',
              )}
              <input
                type="tel"
                name="phone"
                autoComplete="tel"
                placeholder="+91"
                required
              />
            </label>
            <label>
              {t('Account type', 'खाते का प्रकार', 'खाते प्रकार')}
              <select name="role">
                <option value="customer">
                  {t('Customer', 'ग्राहक', 'ग्राहक')}
                </option>
                <option value="professional">
                  {t('Professional', 'पेशेवर', 'व्यावसायिक')}
                </option>
              </select>
            </label>
            <label>
              <input type="checkbox" name="consent" required />
              {t(
                'I agree to the use of my contact details for account verification.',
                'मैं खाता सत्यापन के लिए अपने संपर्क विवरण के उपयोग से सहमत हूँ।',
                'खाते पडताळणीसाठी माझे संपर्क तपशील वापरण्यास मी सहमत आहे.',
              )}
            </label>
          </>
        )}
        {mode === 'verify' && !account && (
          <label>
            {t('Verify', 'पुष्टि करें', 'तपासा')}
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            >
              <option value="email">Email</option>
              <option value="phone">{t('Phone', 'फ़ोन', 'फोन')}</option>
            </select>
          </label>
        )}
        {!account && (
          <label>
            {mode === 'reset'
              ? t('New password', 'नया पासवर्ड', 'नवीन पासवर्ड')
              : t('Password', 'पासवर्ड', 'पासवर्ड')}
            <input
              type="password"
              name="password"
              minLength={mode === 'login' ? 1 : 12}
              maxLength={128}
              autoComplete={
                mode === 'register' || mode === 'reset'
                  ? 'new-password'
                  : 'current-password'
              }
              required
            />
          </label>
        )}
        {!account && (staff || mode === 'verify' || mode === 'reset') && (
          <label>
            {t('Six-digit code', 'छह अंकों का कोड', 'सहा अंकी कोड')}
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              required
            />
          </label>
        )}
        {!account && (mode === 'verify' || mode === 'reset') && (
          <button value="challenge" formNoValidate disabled={busy}>
            {t('Send code', 'कोड भेजें', 'कोड पाठवा')}
          </button>
        )}
        <button value={account ? 'profile' : mode} disabled={busy}>
          {account
            ? t('Save name', 'नाम सहेजें', 'नाव जतन करा')
            : titles.get(mode)}
        </button>
        {account && (
          <button value="logout" formNoValidate disabled={busy}>
            {t('Sign out', 'साइन आउट', 'साइन आउट')}
          </button>
        )}
      </form>
      <p role="status">{message}</p>
    </section>
  );
}
