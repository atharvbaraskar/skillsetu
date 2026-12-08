'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Icon, useToast } from '@skillsetu/ui/kit';
import { ApiError, errorText } from '@skillsetu/ui/api';
import { useSession, type Account } from './session';

type Mode = 'login' | 'register' | 'verify' | 'reset';
type Channel = 'email' | 'phone';

export function AuthPage() {
  const { api, account, ready, refresh, locale, t } = useSession();
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>(params.get('mode') === 'register' ? 'register' : 'login');
  const [role, setRole] = useState<'customer' | 'professional'>(params.get('role') === 'professional' ? 'professional' : 'customer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [channel, setChannel] = useState<Channel>('email');
  const [code, setCode] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const destination = (a: Account) => {
    const next = params.get('next');
    if (next && next.startsWith('/') && !next.startsWith('//')) return next;
    return a.role === 'professional' ? `/${locale}/pro` : `/${locale}/find`;
  };
  useEffect(() => {
    if (ready && account && mode === 'login') router.replace(destination(account));
  }, [ready, account]);

  async function peekDevMailbox(target: string, wanted: Channel | 'email') {
    try {
      const box = await api<{ messages: { channel: string; code: string }[] }>('/market/dev/mailbox?email=' + encodeURIComponent(target));
      const message = box.messages.find((m) => m.channel === wanted);
      setDevCode(message?.code ?? '');
    } catch {
      setDevCode(''); // development mailbox disabled: codes go to the configured provider
    }
  }
  async function sendCode(purpose: Channel | 'reset') {
    await api('/challenge', { body: { email, purpose } });
    await peekDevMailbox(email, purpose === 'phone' ? 'phone' : 'email');
  }
  async function signIn() {
    await api('/login', { body: { email, password } });
    const me = await refresh();
    toast(t(`Welcome to SkillSetu, ${me?.display_name ?? ''}!`, `स्किलसेतु में स्वागत है, ${me?.display_name ?? ''}!`, `स्किलसेतूमध्ये स्वागत, ${me?.display_name ?? ''}!`));
    if (me) router.push(destination(me));
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await fn();
    } catch (e) {
      if (mode === 'login' && e instanceof ApiError && e.status === 401)
        setError(t('Email or password is not right, or your email and phone are not verified yet. Use “Verify my account” below if you just registered.', 'ईमेल या पासवर्ड गलत है, या खाता अभी सत्यापित नहीं है।', 'ईमेल किंवा पासवर्ड चुकीचा आहे, किंवा खाते अद्याप सत्यापित नाही.'));
      else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'login') void run(signIn);
    if (mode === 'register')
      void run(async () => {
        const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
        if (!/^[6-9]\d{9}$/.test(digits)) throw new ApiError(400, 'invalid_request');
        await api('/register', { body: { email, phone: '+91' + digits, password, role, displayName: name.trim(), consent: true } });
        setMode('verify');
        setChannel('email');
        setCode('');
        await sendCode('email');
        setInfo(t('Account created. Enter the code sent to your email.', 'खाता बन गया। ईमेल पर भेजा कोड डालें।', 'खाते तयार झाले. ईमेलवर आलेला कोड टाका.'));
      });
    if (mode === 'verify')
      void run(async () => {
        await api('/verify', { body: { email, purpose: channel, code, password } });
        setCode('');
        if (channel === 'email') {
          setChannel('phone');
          await sendCode('phone');
          setInfo(t('Email verified. Now enter the code sent to your phone.', 'ईमेल सत्यापित। अब फ़ोन पर भेजा कोड डालें।', 'ईमेल सत्यापित. आता फोनवर आलेला कोड टाका.'));
        } else {
          setInfo(t('Phone verified. Signing you in…', 'फ़ोन सत्यापित। साइन इन हो रहा है…', 'फोन सत्यापित. साइन इन होत आहे…'));
          await signIn();
        }
      });
    if (mode === 'reset')
      void run(async () => {
        if (!resetSent) {
          await sendCode('reset');
          setResetSent(true);
          setInfo(t('If the account exists and is verified, a reset code has been sent.', 'यदि खाता सत्यापित है तो रीसेट कोड भेजा गया है।', 'खाते सत्यापित असल्यास रीसेट कोड पाठवला आहे.'));
          return;
        }
        await api('/verify', { body: { email, purpose: 'reset', code, newPassword: password } });
        setMode('login');
        setResetSent(false);
        setCode('');
        setPassword('');
        setInfo(t('Password changed. Sign in with the new password.', 'पासवर्ड बदल गया। नए पासवर्ड से साइन इन करें।', 'पासवर्ड बदलला. नवीन पासवर्डने साइन इन करा.'));
      });
  }
  const titles = new Map<Mode, string>([
    ['login', t('Good to have you back.', 'आपका फिर से स्वागत है।', 'पुन्हा स्वागत आहे.')],
    ['register', t('Let’s get you started.', 'चलिए शुरू करते हैं।', 'चला सुरुवात करूया.')],
    ['verify', t('Verify your contact details', 'अपने संपर्क सत्यापित करें', 'तुमचे संपर्क सत्यापित करा')],
    ['reset', t('Reset your password', 'पासवर्ड रीसेट करें', 'पासवर्ड रीसेट करा')],
  ]);
  const title = titles.get(mode);
  return (
    <div className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="modal-icon"><Icon name="HeartHandshake" size={25} /></div>
        <span className="section-kicker">{t('WELCOME TO SKILLSETU', 'स्किलसेतु में स्वागत', 'स्किलसेतूमध्ये स्वागत')}</span>
        <h1 id="auth-title">{title}</h1>
        <p>
          {mode === 'verify'
            ? t('We verify both email and phone before the first sign-in. Codes expire in 10 minutes.', 'पहले साइन-इन से पहले ईमेल और फ़ोन दोनों सत्यापित होते हैं। कोड 10 मिनट में समाप्त होते हैं।', 'पहिल्या साइन-इनपूर्वी ईमेल आणि फोन दोन्ही सत्यापित होतात. कोड 10 मिनिटांत संपतात.')
            : t('Create a secure account or log in to manage your bookings and professional profile.', 'बुकिंग और प्रोफ़ाइल सँभालने के लिए खाता बनाएँ या लॉग इन करें।', 'बुकिंग आणि प्रोफाइल सांभाळण्यासाठी खाते तयार करा किंवा लॉग इन करा.')}
        </p>
        {(mode === 'login' || mode === 'register') && (
          <div className="segmented" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>{t('Log in', 'लॉग इन', 'लॉग इन')}</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>{t('Create account', 'खाता बनाएँ', 'खाते तयार करा')}</button>
          </div>
        )}
        {error && <div className="form-error" role="alert">{error}</div>}
        {info && <div className="form-ok" role="status">{info}</div>}
        {devCode && (mode === 'verify' || mode === 'reset') && (
          <div className="dev-note" role="note">
            <Icon name="Info" size={16} />
            <span>{t('Development mailbox (local only): your code is', 'डेवलपमेंट मेलबॉक्स (केवल लोकल): आपका कोड', 'डेव्हलपमेंट मेलबॉक्स (फक्त लोकल): तुमचा कोड')} <strong>{devCode}</strong></span>
          </div>
        )}
        <form onSubmit={submit} className="modal-form" style={{ marginTop: 6 }}>
          {mode === 'register' && (
            <>
              <div className="segmented" role="radiogroup" aria-label={t('I want to use SkillSetu as', 'मैं स्किलसेतु का उपयोग करूँगा', 'मी स्किलसेतू वापरणार')}>
                <button type="button" aria-pressed={role === 'customer'} className={role === 'customer' ? 'active' : ''} onClick={() => setRole('customer')}><Icon name="Home" size={14} /> {t('Customer', 'ग्राहक', 'ग्राहक')}</button>
                <button type="button" aria-pressed={role === 'professional'} className={role === 'professional' ? 'active' : ''} onClick={() => setRole('professional')}><Icon name="HardHat" size={14} /> {t('Professional', 'पेशेवर', 'व्यावसायिक')}</button>
              </div>
              <label>{t('Your name', 'आपका नाम', 'तुमचे नाव')}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required autoComplete="name" placeholder="e.g. Aarav Kulkarni" /></label>
            </>
          )}
          <label>{t('Email address', 'ईमेल पता', 'ईमेल पत्ता')}<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="you@example.com" readOnly={mode === 'verify'} /></label>
          {mode === 'register' && (
            <label>{t('Mobile number', 'मोबाइल नंबर', 'मोबाईल क्रमांक')}<input type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} required autoComplete="tel-national" placeholder="98XXXXXXXX" /><small className="fine-print">{t('Indian mobile number. We send a one-time code to verify it.', 'भारतीय मोबाइल नंबर। सत्यापन के लिए कोड भेजा जाएगा।', 'भारतीय मोबाईल क्रमांक. पडताळणीसाठी कोड पाठवला जाईल.')}</small></label>
          )}
          {(mode === 'verify' || (mode === 'reset' && resetSent)) && (
            <label>
              {mode === 'reset' ? t('Reset code', 'रीसेट कोड', 'रीसेट कोड') : channel === 'email' ? t('Code sent to your email', 'ईमेल पर भेजा कोड', 'ईमेलवर आलेला कोड') : t('Code sent to your phone', 'फ़ोन पर भेजा कोड', 'फोनवर आलेला कोड')}
              <input className="otp-input" inputMode="numeric" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required autoComplete="one-time-code" />
            </label>
          )}
          {(mode !== 'reset' || resetSent) && (
            <label>
              {mode === 'reset' ? t('New password', 'नया पासवर्ड', 'नवीन पासवर्ड') : t('Password', 'पासवर्ड', 'पासवर्ड')}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={mode === 'login' ? 1 : 12} maxLength={128} required autoComplete={mode === 'login' || mode === 'verify' ? 'current-password' : 'new-password'} placeholder={mode === 'login' ? '' : t('At least 12 characters', 'कम से कम 12 अक्षर', 'किमान 12 अक्षरे')} />
            </label>
          )}
          {mode === 'register' && (
            <label className="check-row"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required /><span>{t('I agree to the terms and the privacy notice. SkillSetu stores my contact details to run bookings and verification.', 'मैं शर्तों और गोपनीयता सूचना से सहमत हूँ।', 'मी अटी व गोपनीयता सूचनेस सहमत आहे.')}</span></label>
          )}
          <button className="btn btn-primary btn-full" type="submit" disabled={busy}>
            {busy ? t('Please wait…', 'कृपया रुकें…', 'कृपया थांबा…') : mode === 'login' ? t('Log in', 'लॉग इन', 'लॉग इन') : mode === 'register' ? t('Create account', 'खाता बनाएँ', 'खाते तयार करा') : mode === 'verify' ? t('Verify', 'सत्यापित करें', 'सत्यापित करा') : resetSent ? t('Set new password', 'नया पासवर्ड सेट करें', 'नवीन पासवर्ड सेट करा') : t('Send reset code', 'रीसेट कोड भेजें', 'रीसेट कोड पाठवा')}
            <Icon name="ArrowRight" size={16} />
          </button>
        </form>
        <p className="modal-switch" style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
          {mode === 'verify' && <button className="link-button" onClick={() => run(() => sendCode(channel))}>{t('Resend code', 'कोड फिर भेजें', 'कोड पुन्हा पाठवा')}</button>}
          {mode === 'login' && <button className="link-button" onClick={() => { setMode('verify'); setChannel('email'); setInfo(t('Enter your email and password, then tap “Resend code”.', 'ईमेल और पासवर्ड डालें, फिर “कोड फिर भेजें” दबाएँ।', 'ईमेल व पासवर्ड टाका, मग “कोड पुन्हा पाठवा” दाबा.')); }}>{t('Verify my account', 'खाता सत्यापित करें', 'खाते सत्यापित करा')}</button>}
          {mode === 'login' && <button className="link-button" onClick={() => { setMode('reset'); setResetSent(false); }}>{t('Forgot password?', 'पासवर्ड भूल गए?', 'पासवर्ड विसरलात?')}</button>}
          {(mode === 'verify' || mode === 'reset') && <button className="link-button" onClick={() => setMode('login')}>{t('Back to log in', 'लॉग इन पर लौटें', 'लॉग इनकडे परत')}</button>}
        </p>
      </section>
    </div>
  );
}
