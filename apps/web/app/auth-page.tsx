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
  // Development mailbox (DEV_MAILBOX=on, local only). null = disabled on this server.
  const [devBox, setDevBox] = useState<{ code: string; emailProvider: string } | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  // Whether this server verifies phones (local development) or e-mail only (public pilot without SMS).
  const [phoneRequired, setPhoneRequired] = useState(true);
  useEffect(() => {
    api<{ phoneVerification: 'required' | 'off' }>('/policy').then((p) => setPhoneRequired(p.phoneVerification !== 'off'), () => undefined);
  }, [api]);

  const destination = (a: Account) => {
    const next = params.get('next');
    if (next && next.startsWith('/') && !next.startsWith('//')) return next;
    return a.role === 'professional' ? `/${locale}/pro` : `/${locale}/find`;
  };
  useEffect(() => {
    if (ready && account && mode === 'login') router.replace(destination(account));
  }, [ready, account]);
  // Ticks only while a resend countdown is running.
  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [resendAt]);
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  async function peekDevMailbox(target: string, wanted: Channel | 'email') {
    try {
      const box = await api<{ emailProvider: string; messages: { channel: string; code: string }[] }>('/market/dev/mailbox?email=' + encodeURIComponent(target));
      const message = box.messages.find((m) => m.channel === wanted);
      setDevBox({ code: message?.code ?? '', emailProvider: box.emailProvider });
    } catch {
      setDevBox(null); // development mailbox disabled: codes go to the configured provider
    }
  }
  async function sendCode(purpose: Channel | 'reset') {
    await api('/challenge', { body: { email, purpose } });
    setResendAt(Date.now() + 30000);
    setNow(Date.now());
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
      const reason = e instanceof ApiError ? e.reason : '';
      if (mode === 'login' && e instanceof ApiError && e.status === 401)
        setError(t('Email or password is not right, or your email and phone are not verified yet. Use “Verify my account” below if you just registered.', 'ईमेल या पासवर्ड गलत है, या खाता अभी सत्यापित नहीं है।', 'ईमेल किंवा पासवर्ड चुकीचा आहे, किंवा खाते अद्याप सत्यापित नाही.'));
      else if (mode === 'verify' && e instanceof ApiError && e.status === 401)
        setError(t('The email or password does not match the account you registered. Check both and try again.', 'ईमेल या पासवर्ड आपके खाते से मेल नहीं खाता। दोनों जाँचें।', 'ईमेल किंवा पासवर्ड तुमच्या खात्याशी जुळत नाही. दोन्ही तपासा.'));
      else if (mode === 'reset' && e instanceof ApiError && e.status === 401)
        setError(t('The reset code is wrong or has expired. Tap “Resend code” for a new one.', 'रीसेट कोड गलत है या समाप्त हो गया। नया कोड मँगाएँ।', 'रीसेट कोड चुकीचा आहे किंवा कालबाह्य झाला. नवीन कोड मागवा.'));
      else if (reason === 'code_expired')
        setError(t('This code has expired or was replaced by a newer one. Tap “Resend code” for a fresh code.', 'यह कोड समाप्त हो गया या नया कोड भेजा गया है। “कोड फिर भेजें” दबाएँ।', 'हा कोड कालबाह्य झाला किंवा नवीन कोड पाठवला आहे. “कोड पुन्हा पाठवा” दाबा.'));
      else if (reason === 'code_wrong')
        setError(t('That code is not right. Check the latest message and type all 6 digits.', 'कोड सही नहीं है। नया संदेश देखकर 6 अंक डालें।', 'कोड बरोबर नाही. नवीन संदेश पाहून 6 अंक टाका.'));
      else if (reason === 'code_locked')
        setError(t('Too many wrong codes. Tap “Resend code” to get a new one.', 'बहुत बार गलत कोड। नया कोड मँगाएँ।', 'खूप वेळा चुकीचा कोड. नवीन कोड मागवा.'));
      else setError(errorText(e));
      if (reason === 'code_expired' || reason === 'code_locked') setCode('');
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
        setInfo(t('Check your email for a 6-digit code.', 'अपने ईमेल में 6 अंकों का कोड देखें।', 'तुमच्या ईमेलमध्ये 6 अंकी कोड पहा.'));
      });
    if (mode === 'verify')
      void run(async () => {
        await api('/verify', { body: { email, purpose: channel, code, password } });
        setCode('');
        if (channel === 'email' && !phoneRequired) {
          setInfo(t('Email verified. Signing you in… Your phone number is saved but not verified: the pilot has no SMS provider.', 'ईमेल सत्यापित। साइन इन हो रहा है… आपका फ़ोन नंबर सहेजा गया है पर सत्यापित नहीं: पायलट में SMS सेवा नहीं है।', 'ईमेल सत्यापित. साइन इन होत आहे… तुमचा फोन नंबर जतन झाला पण सत्यापित नाही: पायलटमध्ये SMS सेवा नाही.'));
          await signIn();
        } else if (channel === 'email') {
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
            ? phoneRequired
              ? t('We verify both email and phone before the first sign-in. Codes expire in 10 minutes.', 'पहले साइन-इन से पहले ईमेल और फ़ोन दोनों सत्यापित होते हैं। कोड 10 मिनट में समाप्त होते हैं।', 'पहिल्या साइन-इनपूर्वी ईमेल आणि फोन दोन्ही सत्यापित होतात. कोड 10 मिनिटांत संपतात.')
              : t('We verify your email before the first sign-in; the code expires in 10 minutes. The pilot has no SMS provider, so your phone number is saved but not verified.', 'पहले साइन-इन से पहले आपका ईमेल सत्यापित होता है; कोड 10 मिनट में समाप्त होता है। पायलट में SMS सेवा नहीं है, इसलिए फ़ोन नंबर सहेजा जाता है पर सत्यापित नहीं होता।', 'पहिल्या साइन-इनपूर्वी तुमचा ईमेल सत्यापित होतो; कोड 10 मिनिटांत संपतो. पायलटमध्ये SMS सेवा नाही, म्हणून फोन नंबर जतन होतो पण सत्यापित होत नाही.')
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
        {devBox && (mode === 'verify' || (mode === 'reset' && resetSent)) && (
          <div className="dev-mailbox" role="note" aria-label={t('Development mailbox', 'डेवलपमेंट मेलबॉक्स', 'डेव्हलपमेंट मेलबॉक्स')}>
            <div className="dev-mailbox-head">
              <Icon name="Info" size={15} /> {t('DEVELOPMENT MAILBOX · LOCAL TESTING ONLY', 'डेवलपमेंट मेलबॉक्स · केवल लोकल टेस्ट', 'डेव्हलपमेंट मेलबॉक्स · फक्त लोकल चाचणी')}
            </div>
            {mode === 'verify' && channel === 'email' && devBox.emailProvider === 'smtp' ? (
              <p>{t('Email codes go to the real inbox in this setup, not to this box. Check spam if nothing arrives in a minute.', 'इस सेटअप में ईमेल कोड असली इनबॉक्स में जाते हैं, इस बॉक्स में नहीं। एक मिनट में न आए तो स्पैम देखें।', 'या सेटअपमध्ये ईमेल कोड खऱ्या इनबॉक्समध्ये जातात, या बॉक्समध्ये नाही. मिनिटभरात न आल्यास स्पॅम पहा.')}</p>
            ) : devBox.code ? (
              <>
                <p>
                  {mode === 'verify' && channel === 'phone'
                    ? t('SMS is not connected yet (it needs a DLT-registered provider), so your phone code appears here:', 'SMS अभी जुड़ा नहीं है (DLT-पंजीकृत प्रदाता चाहिए), इसलिए फ़ोन कोड यहाँ दिखता है:', 'SMS अद्याप जोडलेले नाही (DLT-नोंदणीकृत प्रदाता हवा), म्हणून फोन कोड येथे दिसतो:')
                    : t('Email is not sent in local mode, so your email code appears here:', 'लोकल मोड में ईमेल नहीं जाता, इसलिए ईमेल कोड यहाँ दिखता है:', 'लोकल मोडमध्ये ईमेल जात नाही, म्हणून ईमेल कोड येथे दिसतो:')}
                </p>
                <div className="dev-mailbox-code">
                  <span>
                    <small>{mode === 'verify' && channel === 'phone' ? t('Phone (SMS) code', 'फ़ोन (SMS) कोड', 'फोन (SMS) कोड') : t('Email code', 'ईमेल कोड', 'ईमेल कोड')}</small>
                    <strong>{devBox.code}</strong>
                  </span>
                  <button type="button" className="btn btn-outline btn-small" onClick={() => setCode(devBox.code)}>
                    {t('Fill code', 'कोड भरें', 'कोड भरा')}
                  </button>
                </div>
              </>
            ) : (
              <p>{t('No code is waiting yet. Tap “Resend code” when the timer ends.', 'अभी कोई कोड नहीं है। टाइमर खत्म होने पर “कोड फिर भेजें” दबाएँ।', 'अद्याप कोड नाही. टायमर संपल्यावर “कोड पुन्हा पाठवा” दाबा.')}</p>
            )}
          </div>
        )}
        <form onSubmit={submit} className="modal-form u-mt-8">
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
              {mode === 'verify' && channel === 'email' && (
                <small className="fine-print">
                  {t('No code after a couple of minutes? For privacy, we send nothing when this email or mobile number already belongs to an account. Go back and log in, or use “Forgot password?”.', 'कुछ मिनट बाद भी कोड नहीं आया? गोपनीयता के लिए, अगर यह ईमेल या मोबाइल नंबर पहले से किसी खाते में है तो हम कुछ नहीं भेजते। वापस जाकर लॉग इन करें या “पासवर्ड भूल गए?” चुनें।', 'काही मिनिटांनंतरही कोड आला नाही? गोपनीयतेसाठी, हा ईमेल किंवा मोबाईल क्रमांक आधीच एखाद्या खात्यात असल्यास आम्ही काहीही पाठवत नाही. परत जाऊन लॉग इन करा किंवा “पासवर्ड विसरलात?” वापरा.')}
                </small>
              )}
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
        <p className="modal-switch u-row-center">
          {(mode === 'verify' || (mode === 'reset' && resetSent)) && (
            <button className="link-button" disabled={wait > 0 || busy} aria-live="polite" onClick={() => run(async () => {
              await sendCode(mode === 'reset' ? 'reset' : channel);
              setInfo(t('A new code is on its way. Only the newest code works.', 'नया कोड भेजा गया। केवल नया कोड चलेगा।', 'नवीन कोड पाठवला. फक्त नवीन कोड चालेल.'));
            })}>
              {wait > 0 ? t(`Resend code in ${wait}s`, `${wait} सेकंड में कोड फिर भेजें`, `${wait} सेकंदात कोड पुन्हा पाठवा`) : t('Resend code', 'कोड फिर भेजें', 'कोड पुन्हा पाठवा')}
            </button>
          )}
          {mode === 'login' && <button className="link-button" onClick={() => { setMode('verify'); setChannel('email'); setInfo(t('Enter your email and password, then tap “Resend code”.', 'ईमेल और पासवर्ड डालें, फिर “कोड फिर भेजें” दबाएँ।', 'ईमेल व पासवर्ड टाका, मग “कोड पुन्हा पाठवा” दाबा.')); }}>{t('Verify my account', 'खाता सत्यापित करें', 'खाते सत्यापित करा')}</button>}
          {mode === 'login' && <button className="link-button" onClick={() => { setMode('reset'); setResetSent(false); }}>{t('Forgot password?', 'पासवर्ड भूल गए?', 'पासवर्ड विसरलात?')}</button>}
          {(mode === 'verify' || mode === 'reset') && <button className="link-button" onClick={() => setMode('login')}>{t('Back to log in', 'लॉग इन पर लौटें', 'लॉग इनकडे परत')}</button>}
        </p>
      </section>
    </div>
  );
}
