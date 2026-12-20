'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Skeleton, useConfirm, useToast } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { useSession } from './session';
import type { SavedAddress } from './booking-modal';

interface Locality {
  slug: string;
  name: string;
}

/** Customer profile: display name and saved service addresses (owner-only). */
export function CustomerProfile() {
  const { api, account, ready, refresh, locale, t, place } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState('');
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [localities, setLocalities] = useState<Locality[]>([]);
  const [label, setLabel] = useState('');
  const [line, setLine] = useState('');
  const [locality, setLocality] = useState('');
  const [addError, setAddError] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const isCustomer = account?.role === 'customer';

  useEffect(() => {
    if (account) setName(account.display_name);
  }, [account]);
  useEffect(() => {
    if (place && !locality) setLocality(place.slug);
  }, [place, locality]);
  const load = useCallback(async () => {
    setLoadError('');
    try {
      setAddresses((await api<{ addresses: SavedAddress[] }>('/market/addresses')).addresses);
    } catch (e) {
      setLoadError(errorText(e));
      setAddresses(null);
    }
  }, [api]);
  useEffect(() => {
    if (!isCustomer) return;
    void load();
    api<{ localities: Locality[] }>('/market/catalog').then((r) => setLocalities(r.localities)).catch(() => undefined);
  }, [api, isCustomer, load]);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setNameBusy(true);
    setNameError('');
    try {
      await api('/me', { method: 'PATCH', body: { displayName: name.trim() } });
      await refresh();
      toast(t('Your name is updated.', 'आपका नाम अपडेट हो गया।', 'तुमचे नाव अपडेट झाले.'));
    } catch (err) {
      setNameError(errorText(err));
    } finally {
      setNameBusy(false);
    }
  }
  async function addAddress(e: FormEvent) {
    e.preventDefault();
    setAddBusy(true);
    setAddError('');
    try {
      const body: Record<string, string> = { label: label.trim(), line: line.trim() };
      if (locality) body.locality = locality;
      setAddresses((await api<{ addresses: SavedAddress[] }>('/market/addresses', { body })).addresses);
      setLabel('');
      setLine('');
      toast(t('Address saved.', 'पता सहेजा गया।', 'पत्ता जतन केला.'));
    } catch (err) {
      setAddError(errorText(err));
    } finally {
      setAddBusy(false);
    }
  }
  async function remove(a: SavedAddress) {
    const sure = await confirm({
      title: t(`Remove “${a.label}”?`, `“${a.label}” हटाएँ?`, `“${a.label}” काढायचा?`),
      body: t('Bookings already made keep their address.', 'पहले की गई बुकिंग में पता बना रहेगा।', 'आधी केलेल्या बुकिंगमधील पत्ता तसाच राहील.'),
      confirm: t('Remove address', 'पता हटाएँ', 'पत्ता काढा'),
      cancel: t('Keep it', 'रखें', 'ठेवा'),
      danger: true,
    });
    if (!sure) return;
    try {
      setAddresses((await api<{ addresses: SavedAddress[] }>(`/market/addresses/${a.id}/remove`, { body: {} })).addresses);
      toast(t(`Removed “${a.label}”.`, `“${a.label}” हटाया गया।`, `“${a.label}” काढला.`));
    } catch (err) {
      toast(errorText(err));
      void load();
    }
  }

  if (!ready)
    return (
      <div className="dashboard-page">
        <Skeleton lines={4} />
      </div>
    );
  if (!account)
    return (
      <div className="dashboard-page">
        <EmptyState icon="Lock" title={t('Sign in to see your profile', 'अपनी प्रोफ़ाइल देखने के लिए साइन इन करें', 'तुमचे प्रोफाइल पाहण्यासाठी साइन इन करा')} action={<Link className="btn btn-primary" href={`/${locale}/account?next=/${locale}/profile`}>{t('Log in', 'लॉग इन', 'लॉग इन')}</Link>}>
          {t('Your name and saved addresses appear here after you sign in.', 'साइन इन के बाद आपका नाम और सहेजे पते यहाँ दिखेंगे।', 'साइन इननंतर तुमचे नाव आणि जतन केलेले पत्ते येथे दिसतील.')}
        </EmptyState>
      </div>
    );
  if (!isCustomer)
    return (
      <div className="dashboard-page">
        <EmptyState icon="UserRound" title={t('This page is for customers', 'यह पेज ग्राहकों के लिए है', 'हे पान ग्राहकांसाठी आहे')} action={<Link className="btn btn-primary" href={`/${locale}/pro/profile`}>{t('Open my professional profile', 'मेरी पेशेवर प्रोफ़ाइल खोलें', 'माझे व्यावसायिक प्रोफाइल उघडा')}</Link>}>
          {t('Professionals manage their details from the professional profile.', 'पेशेवर अपनी जानकारी पेशेवर प्रोफ़ाइल से बदलते हैं।', 'व्यावसायिक त्यांची माहिती व्यावसायिक प्रोफाइलमधून बदलतात.')}
        </EmptyState>
      </div>
    );
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">{t('YOUR ACCOUNT', 'आपका खाता', 'तुमचे खाते')}</span>
          <h1>{t('My profile', 'मेरी प्रोफ़ाइल', 'माझे प्रोफाइल')}</h1>
          <p>{t('Your name is shown to professionals you book. Saved addresses help you book faster and are visible only to you until a professional accepts a job.', 'आपका नाम उन पेशेवरों को दिखता है जिन्हें आप बुक करते हैं। सहेजे पते केवल आपको दिखते हैं, जब तक कोई पेशेवर काम स्वीकार न करे।', 'तुमचे नाव तुम्ही बुक केलेल्या व्यावसायिकांना दिसते. जतन केलेले पत्ते व्यावसायिकाने काम स्वीकारेपर्यंत फक्त तुम्हाला दिसतात.')}</p>
        </div>
        <Link className="btn btn-primary" href={`/${locale}/bookings`}>{t('My bookings', 'मेरी बुकिंग', 'माझी बुकिंग')} <Icon name="ArrowRight" size={16} /></Link>
      </div>
      <div className="profile-grid">
        <section className="profile-card" aria-labelledby="name-heading">
          <h2 id="name-heading"><Icon name="UserRound" size={18} /> {t('Your details', 'आपकी जानकारी', 'तुमची माहिती')}</h2>
          {account.phoneVerified === false && (
            <p className="fine-print">{t('Your phone number is saved but not verified: the pilot has no SMS provider. Professionals see it only after accepting your job.', 'आपका फ़ोन नंबर सहेजा गया है पर सत्यापित नहीं: पायलट में SMS सेवा नहीं है। पेशेवर इसे काम स्वीकारने के बाद ही देखते हैं।', 'तुमचा फोन नंबर जतन आहे पण सत्यापित नाही: पायलटमध्ये SMS सेवा नाही. व्यावसायिक तो काम स्वीकारल्यानंतरच पाहतात.')}</p>
          )}
          <form className="modal-form" onSubmit={saveName}>
            {nameError && <div className="form-error" role="alert">{nameError}</div>}
            <label>{t('Display name', 'प्रदर्शित नाम', 'दाखवायचे नाव')}<input value={name} onChange={(e) => setName(e.target.value)} minLength={1} maxLength={100} required autoComplete="name" /></label>
            <button className="btn btn-primary" type="submit" disabled={nameBusy || !name.trim() || name.trim() === account.display_name}>{nameBusy ? t('Saving…', 'सहेज रहे हैं…', 'जतन करत आहे…') : t('Save name', 'नाम सहेजें', 'नाव जतन करा')}</button>
          </form>
        </section>
        <section className="profile-card" aria-labelledby="address-heading">
          <h2 id="address-heading"><Icon name="MapPin" size={18} /> {t('Saved addresses', 'सहेजे गए पते', 'जतन केलेले पत्ते')}</h2>
          {loadError && <ErrorState title={t('Saved addresses could not load', 'सहेजे गए पते लोड नहीं हुए', 'जतन केलेले पत्ते लोड झाले नाहीत')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load()}>{loadError}</ErrorState>}
          {loadError ? null : addresses === null ? (
            <Skeleton lines={2} />
          ) : addresses.length === 0 ? (
            <p className="fine-print">{t('No saved addresses yet. Add one below and pick it when you book.', 'अभी कोई पता सहेजा नहीं है। नीचे जोड़ें और बुकिंग के समय चुनें।', 'अजून पत्ता जतन केलेला नाही. खाली जोडा आणि बुकिंग करताना निवडा.')}</p>
          ) : (
            <ul className="address-list">
              {addresses.map((a) => (
                <li key={a.id}>
                  <div>
                    <strong>{a.label}</strong>
                    <span>{a.line}{a.localityName ? ` · ${a.localityName}` : ''}</span>
                  </div>
                  <button type="button" className="btn btn-danger btn-small" onClick={() => remove(a)} aria-label={t(`Remove ${a.label}`, `${a.label} हटाएँ`, `${a.label} काढा`)}>
                    <Icon name="X" size={15} /> {t('Remove', 'हटाएँ', 'काढा')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form className="modal-form" onSubmit={addAddress}>
            <h3>{t('Add an address', 'पता जोड़ें', 'पत्ता जोडा')}</h3>
            {addError && <div className="form-error" role="alert">{addError}</div>}
            <label>{t('Label', 'नाम', 'नाव')}<input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} required placeholder={t('Home, Office, Parents…', 'घर, ऑफ़िस, माता-पिता…', 'घर, ऑफिस, आई-बाबा…')} /></label>
            <label>{t('Address', 'पता', 'पत्ता')}<input value={line} onChange={(e) => setLine(e.target.value)} minLength={3} maxLength={300} required placeholder={t('Flat, building, street', 'फ़्लैट, इमारत, गली', 'फ्लॅट, इमारत, रस्ता')} /></label>
            <label>{t('Locality', 'इलाका', 'परिसर')}<select value={locality} onChange={(e) => setLocality(e.target.value)}><option value="">—</option>{localities.map((l) => <option key={l.slug} value={l.slug}>{l.name}</option>)}</select></label>
            <button className="btn btn-primary" type="submit" disabled={addBusy || (addresses?.length ?? 0) >= 10}>{addBusy ? t('Saving…', 'सहेज रहे हैं…', 'जतन करत आहे…') : t('Save address', 'पता सहेजें', 'पत्ता जतन करा')}</button>
            <p className="fine-print">{t('Up to 10 addresses. Removing an address deletes it from SkillSetu; past bookings keep the address they were made with.', 'अधिकतम 10 पते। हटाने पर पता SkillSetu से मिट जाता है; पुरानी बुकिंग में पता बना रहता है।', 'जास्तीत जास्त 10 पत्ते. काढल्यावर पत्ता SkillSetu मधून मिटतो; जुन्या बुकिंगमध्ये पत्ता राहतो.')}</p>
          </form>
        </section>
      </div>
    </div>
  );
}
