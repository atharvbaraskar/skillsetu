'use client';
import { useEffect, useState, useRef } from 'react';
import translations from '../content/onboarding-skills.json';
import { trades, localized, translator, type Locale } from '../content/catalog';
type Hours = { day: number; start: number; end: number };
type Profile = {
  city?: string;
  area?: string;
  radiusKm?: number;
  years?: number;
  languages?: string[];
  skills?: string[];
  hours?: Hours[];
};
type Evidence = {
  id: string;
  kind: string;
  skill: string | null;
  mime: string;
  size: number;
};
type Skill = {
  slug: string;
  trade: string;
  label: string;
  service: string;
  instruction: string;
};
type Data = {
  application: {
    status: string;
    version: number;
    revision: number;
    reason: string | null;
    draft: Profile;
  };
  skills: Skill[];
  evidence: Evidence[];
  visits?: { scheduledFor: string; place: string; status: 'Scheduled' | 'Completed' | 'Cancelled'; outcome: 'Passed' | 'Failed' | null }[];
};
const toggle = (list: string[], v: string) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
function clock(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}
function fromClock(v: string) {
  const [h, m] = v.split(':').map(Number);
  return h * 60 + m;
}
export function Application({
  locale,
  origin,
}: {
  locale: Locale;
  origin: string;
}) {
  const t = translator(locale);
  const base = origin + '/api/v1/auth/onboarding';
  const [data, setData] = useState<Data | null>(null),
    [p, setP] = useState<Profile>({});
  const [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const [redacted, setRedacted] = useState(false),
    [consent, setConsent] = useState(false);
  const [reload, setReload] = useState(0);
  const [idType, setIdType] = useState('driving-licence');
  const uploads = useRef(new WeakMap<File, string>());
  const steps = [
    t('Profile', 'प्रोफ़ाइल', 'प्रोफाइल'),
    t('Skills and hours', 'कौशल और समय', 'कौशल्ये आणि वेळ'),
    t('Documents', 'दस्तावेज़', 'कागदपत्रे'),
    t('Demonstration', 'प्रदर्शन', 'प्रात्यक्षिक'),
    t('Submit', 'जमा करें', 'अर्ज पाठवा'),
  ];
  const err = t(
    'Could not finish. Check the details or try again.',
    'पूरा नहीं हुआ। जानकारी जाँचें और फिर कोशिश करें।',
    'पूर्ण झाले नाही. तपशील तपासा आणि पुन्हा प्रयत्न करा.',
  );
  const auth = t(
    'Sign in with a verified professional account.',
    'सत्यापित पेशेवर खाते से साइन इन करें।',
    'पडताळलेल्या व्यावसायिक खात्याने साइन इन करा.',
  );
  useEffect(() => {
    const ctl = new AbortController();
    fetch(base, { credentials: 'include', signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) throw Error([401, 403].includes(r.status) ? auth : err);
        const v: Data = await r.json();
        setData(v);
        setP(v.application.draft);
        setMessage('');
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setMessage(e.message === auth ? auth : err);
      });
    return () => ctl.abort();
  }, [base, auth, err, reload]);
  async function api(path: string, method: string, body: unknown) {
    const binary = body instanceof File;
    const r = await fetch(base + path, {
      method,
      credentials: 'include',
      headers: {
        'Content-Type': binary
          ? 'application/octet-stream'
          : 'application/json',
        'X-SkillSetu-Request': '1',
      },
      body: binary ? body : JSON.stringify(body),
    });
    if (!r.ok) {
      if (r.status === 409)
        throw Error(
          t(
            'Your saved draft changed. Reload it before saving.',
            'ड्राफ्ट बदल गया है। दोबारा लोड करें।',
            'मसुदा बदलला आहे. पुन्हा लोड करा.',
          ),
        );
      if (r.status === 503)
        throw Error(
          t(
            'Private storage or scanning is unavailable. Try again later.',
            'निजी स्टोरेज या स्कैन उपलब्ध नहीं है। बाद में कोशिश करें।',
            'खाजगी स्टोरेज किंवा स्कॅन उपलब्ध नाही. नंतर प्रयत्न करा.',
          ),
        );
      throw Error(err);
    }
    return r.json();
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : err);
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <section>
        <p role="status">
          {message ||
            t('Loading application…', 'आवेदन खुल रहा है…', 'अर्ज उघडत आहे…')}
        </p>
        {message && (
          <button onClick={() => setReload((v) => v + 1)}>
            {t('Retry', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}
          </button>
        )}
      </section>
    );
  const { application, evidence } = data;
  const skills = data.skills.map(skill => {
    if (locale === 'en') return skill;
    const entry = translations.find(([slug]) => slug === skill.slug);
    const trade = trades.find(v => v.slug === skill.trade);
    return entry ? {...skill, label: locale === 'hi' ? entry[1] : entry[2], instruction: locale === 'hi' ? entry[3] : entry[4], service: trade ? localized(trade.name, locale) : skill.service} : skill;
  });
  const editing = ['Draft', 'AdditionalInformationRequired'].includes(
    application.status,
  );
  async function save() {
    const result = await api('/draft', 'PATCH', {
      version: application.version,
      profile: p,
    });
    setData(
      (v) =>
        v && {
          ...v,
          application: { ...v.application, draft: p, version: result.version },
        },
    );
    return result.version;
  }
  const selected = skills.filter((s) => p.skills?.includes(s.slug));
  function latest(k: string, skill?: string) {
    return evidence.find((f) => f.kind === k && f.skill === (skill ?? null));
  }
  function slot(k: string, title: string, skill?: string) {
    const saved = latest(k, skill);
    return (
      <div className="uploadSlot" key={k + (skill ?? '')}>
        <label>
          {title}
          <input
            type="file"
            disabled={!redacted || busy}
            accept={
              k === 'video'
                ? 'video/mp4'
                : k === 'photo'
                  ? 'image/png,image/jpeg'
                  : 'image/png,image/jpeg,application/pdf'
            }
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void run(async () => {
                if (file.size > (k === 'video' ? 24 : 5) * 1024 * 1024)
                  throw Error(
                    t(
                      'File exceeds the size limit.',
                      'फ़ाइल बहुत बड़ी है।',
                      'फाइल खूप मोठी आहे.',
                    ),
                  );
                const id = uploads.current.get(file) ?? crypto.randomUUID();
                uploads.current.set(file, id);
                const q = new URLSearchParams({
                  kind: k,
                  mime: file.type,
                  redacted: 'yes',
                });
                if (skill) q.set('skill', skill);
                if (k === 'identity') q.set('idType', idType);
                await api('/uploads/' + id + '?' + q, 'POST', file);
                setData(
                  (v) =>
                    v && {
                      ...v,
                      evidence: [
                        {
                          id,
                          kind: k,
                          skill: skill ?? null,
                          mime: file.type,
                          size: file.size,
                        },
                        ...v.evidence.filter((f) => f.id !== id),
                      ],
                    },
                );
                setMessage(
                  t(
                    'File saved privately.',
                    'फ़ाइल निजी रूप से सहेजी गई।',
                    'फाइल खाजगीरीत्या जतन झाली.',
                  ),
                );
              });
              e.target.value = '';
            }}
          />
        </label>
        {saved && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const { path } = await api(
                  '/evidence/' + saved.id + '/link',
                  'POST',
                  {},
                );
                const response = await fetch(origin + path, {
                  credentials: 'include',
                });
                if (!response.ok) throw Error(err);
                const u = URL.createObjectURL(await response.blob());
                const a = document.createElement('a');
                a.href = u;
                a.download =
                  k +
                  '-' +
                  (skill ?? 'private') +
                  '.' +
                  saved.mime.split('/')[1];
                a.click();
                setTimeout(() => URL.revokeObjectURL(u), 1000);
              })
            }
          >
            {t(
              'Download saved file',
              'सहेजी फ़ाइल डाउनलोड करें',
              'जतन केलेली फाइल डाउनलोड करा',
            )}
          </button>
        )}
      </div>
    );
  }
  const days = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2026, 0, 4 + i))),
  );
  const privacy = (
    <label>
      <input
        type="checkbox"
        checked={redacted}
        onChange={(e) => setRedacted(e.target.checked)}
      />
      {t(
        'I removed all ID numbers and private contact details. I will not upload Aadhaar.',
        'मैंने पहचान नंबर और निजी संपर्क हटाए हैं। मैं आधार अपलोड नहीं करूँगा।',
        'मी ओळख क्रमांक आणि खाजगी संपर्क काढले आहेत. मी आधार अपलोड करणार नाही.',
      )}
    </label>
  );
  return (
    <section>
      <p>
        {t('Application status', 'आवेदन स्थिति', 'अर्ज स्थिती')} ·{' '}
        <strong>{application.status}</strong>
      </p>
      {application.reason && <p>{application.reason}</p>}
      {(data.visits ?? []).map((v, i) => {
        const when = new Date(v.scheduledFor).toLocaleString(locale + '-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
        return (
          <p key={i} className="fine-print">
            {v.status === 'Scheduled'
              ? t(`Physical verification visit: ${when}, ${v.place}. A SkillSetu verifier will watch you show the work safely.`, `भौतिक सत्यापन विज़िट: ${when}, ${v.place}। SkillSetu सत्यापनकर्ता आपको काम सुरक्षित रूप से करते हुए देखेंगे।`, `प्रत्यक्ष पडताळणी भेट: ${when}, ${v.place}. SkillSetu पडताळणीकर्ता तुम्हाला काम सुरक्षितपणे करताना पाहतील.`)
              : v.status === 'Cancelled'
                ? t(`The visit on ${when} was cancelled. A new time will be arranged.`, `${when} की विज़िट रद्द हुई। नया समय तय किया जाएगा।`, `${when} ची भेट रद्द झाली. नवीन वेळ ठरवली जाईल.`)
                : v.outcome === 'Passed'
                  ? t(`Physical verification on ${when}: passed.`, `${when} का भौतिक सत्यापन: सफल।`, `${when} ची प्रत्यक्ष पडताळणी: यशस्वी.`)
                  : t(`Physical verification on ${when}: not passed. The verifier will explain the next step.`, `${when} का भौतिक सत्यापन: सफल नहीं। सत्यापनकर्ता अगला कदम बताएँगे।`, `${when} ची प्रत्यक्ष पडताळणी: यशस्वी नाही. पडताळणीकर्ता पुढची पायरी सांगतील.`)}
          </p>
        );
      })}
      {!editing ? (
        <p>
          {t(
            'Your submitted evidence is available for human review.',
            'आपके प्रमाण मानव समीक्षा के लिए उपलब्ध हैं।',
            'तुमचे पुरावे मानवी तपासणीसाठी उपलब्ध आहेत.',
          )}
        </p>
      ) : (
        <>
          <h2>
            {step + 1} / 5 · {steps.at(step)}
          </h2>
          <fieldset disabled={busy} className="applicationFields">
            {step === 0 && (
              <>
                <label>
                  {t('City', 'शहर', 'शहर')}
                  <input
                    value={p.city ?? ''}
                    maxLength={80}
                    onChange={(e) =>
                      setP({ ...p, city: e.target.value || undefined })
                    }
                  />
                </label>
                <label>
                  {t('Service area', 'कार्य क्षेत्र', 'सेवा क्षेत्र')}
                  <input
                    value={p.area ?? ''}
                    maxLength={80}
                    onChange={(e) =>
                      setP({ ...p, area: e.target.value || undefined })
                    }
                  />
                </label>
                <label>
                  {t(
                    'Service radius (km)',
                    'सेवा दायरा (किमी)',
                    'सेवा त्रिज्या (किमी)',
                  )}
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={p.radiusKm ?? ''}
                    onChange={(e) =>
                      setP({
                        ...p,
                        radiusKm: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  />
                </label>
                <label>
                  {t('Years of experience', 'अनुभव के वर्ष', 'अनुभवाची वर्षे')}
                  <input
                    type="number"
                    min={0}
                    max={70}
                    value={p.years ?? ''}
                    onChange={(e) =>
                      setP({
                        ...p,
                        years: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  />
                </label>
                <fieldset>
                  <legend>
                    {t('Working languages', 'कार्य की भाषाएँ', 'कामाच्या भाषा')}
                  </legend>
                  {['en', 'hi', 'mr'].map((l) => (
                    <label key={l}>
                      <input
                        type="checkbox"
                        checked={p.languages?.includes(l) ?? false}
                        onChange={() => {
                          const list = toggle(p.languages ?? [], l);
                          setP({
                            ...p,
                            languages: list.length ? list : undefined,
                          });
                        }}
                      />
                      {new Intl.DisplayNames([locale], { type: 'language' }).of(
                        l,
                      )}
                    </label>
                  ))}
                </fieldset>
              </>
            )}
            {step === 1 && (
              <>
                <fieldset>
                  <legend>
                    {t(
                      'Select the skills you offer',
                      'अपने कौशल चुनें',
                      'तुमची कौशल्ये निवडा',
                    )}
                  </legend>
                  {skills.map((s) => (
                    <label key={s.slug}>
                      <input
                        type="checkbox"
                        checked={p.skills?.includes(s.slug) ?? false}
                        onChange={() => {
                          const v = toggle(p.skills ?? [], s.slug);
                          setP({ ...p, skills: v.length ? v : undefined });
                        }}
                      />
                      {s.service} · {s.label}
                    </label>
                  ))}
                </fieldset>
                <fieldset>
                  <legend>
                    {t(
                      'Weekly availability (Pune time)',
                      'साप्ताहिक समय (पुणे)',
                      'आठवड्याची उपलब्धता (पुणे)',
                    )}
                  </legend>
                  {days.map((day, i) => {
                    const h = p.hours?.find((v) => v.day === i);
                    function update(value?: Hours) {
                      const list = [
                        ...(p.hours ?? []).filter((v) => v.day !== i),
                        ...(value ? [value] : []),
                      ];
                      setP({ ...p, hours: list.length ? list : undefined });
                    }
                    return (
                      <div key={day}>
                        <label>
                          <input
                            type="checkbox"
                            checked={!!h}
                            onChange={() =>
                              update(
                                h
                                  ? undefined
                                  : { day: i, start: 540, end: 1020 },
                              )
                            }
                          />
                          {day}
                        </label>
                        {h && (
                          <>
                            <input
                              aria-label={
                                day + ' ' + t('start', 'शुरू', 'सुरू')
                              }
                              type="time"
                              value={clock(h.start)}
                              onChange={(e) =>
                                update({
                                  ...h,
                                  start: fromClock(e.target.value),
                                })
                              }
                            />
                            <input
                              aria-label={
                                day + ' ' + t('end', 'समाप्त', 'समाप्त')
                              }
                              type="time"
                              value={clock(h.end)}
                              onChange={(e) =>
                                update({ ...h, end: fromClock(e.target.value) })
                              }
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                </fieldset>
              </>
            )}
            {step === 2 && (
              <>
                {privacy}
                <p>
                  {t(
                    'PNG, JPEG or PDF, up to 5 MB. Use a redacted driving licence or voter ID.',
                    'PNG, JPEG या PDF, 5 MB तक। छिपे नंबर वाला ड्राइविंग लाइसेंस या मतदाता कार्ड चुनें।',
                    'PNG, JPEG किंवा PDF, 5 MB पर्यंत. क्रमांक झाकलेला वाहन परवाना किंवा मतदार ओळखपत्र वापरा.',
                  )}
                </p>
                {slot(
                  'photo',
                  t(
                    'Profile photo (JPEG or PNG)',
                    'फ़ोटो (JPEG या PNG)',
                    'फोटो (JPEG किंवा PNG)',
                  ),
                )}
                <label>
                  {t('ID type', 'पहचान का प्रकार', 'ओळखपत्राचा प्रकार')}
                  <select
                    value={idType}
                    onChange={(e) => setIdType(e.target.value)}
                  >
                    <option value="driving-licence">
                      {t('Driving licence', 'ड्राइविंग लाइसेंस', 'वाहन परवाना')}
                    </option>
                    <option value="voter-id">
                      {t('Voter ID', 'मतदाता पहचान पत्र', 'मतदार ओळखपत्र')}
                    </option>
                  </select>
                </label>
                {slot(
                  'identity',
                  t(
                    'Masked identity document',
                    'नंबर छिपाया हुआ पहचान पत्र',
                    'क्रमांक झाकलेले ओळखपत्र',
                  ),
                )}
                {selected.map((s) =>
                  slot(
                    'certificate',
                    s.label +
                      ' · ' +
                      t(
                        'Optional certificate',
                        'वैकल्पिक प्रमाणपत्र',
                        'ऐच्छिक प्रमाणपत्र',
                      ),
                    s.slug,
                  ),
                )}
              </>
            )}
            {step === 3 && (
              <>
                {privacy}
                <p>
                  {t(
                    'Upload one short MP4 per skill, up to 24 MB each. Use a safe practice setup.',
                    'हर कौशल के लिए छोटा MP4 डालें, 24 MB तक। सुरक्षित अभ्यास सामग्री का उपयोग करें।',
                    'प्रत्येक कौशल्यासाठी छोटा MP4 द्या, 24 MB पर्यंत. सुरक्षित सराव साहित्य वापरा.',
                  )}
                </p>
                <ul>
                  <li>
                    {t(
                      'Record at least 20 seconds in good light, in one take.',
                      'अच्छी रोशनी में, एक ही बार में कम से कम 20 सेकंड रिकॉर्ड करें।',
                      'चांगल्या उजेडात, एकाच वेळी किमान 20 सेकंद रेकॉर्ड करा.',
                    )}
                  </li>
                  <li>
                    {t(
                      'Keep the phone steady and the work area in view.',
                      'फ़ोन स्थिर रखें और काम की जगह दिखती रहे।',
                      'फोन स्थिर ठेवा आणि कामाची जागा दिसत राहू द्या.',
                    )}
                  </li>
                  <li>
                    {t(
                      'Show your hands doing the task, then show the finished result.',
                      'अपने हाथों से काम करते हुए दिखाएँ, फिर पूरा हुआ काम दिखाएँ।',
                      'हातांनी काम करताना दाखवा, मग पूर्ण झालेले काम दाखवा.',
                    )}
                  </li>
                  <li>
                    {t(
                      'Use your own recording. An automatic check looks only at video quality; a reviewer watches it and decides.',
                      'अपना ही वीडियो डालें। स्वचालित जाँच केवल वीडियो की गुणवत्ता देखती है; समीक्षक वीडियो देखकर निर्णय लेते हैं।',
                      'स्वतःचेच रेकॉर्डिंग वापरा. स्वयंचलित तपासणी फक्त व्हिडिओची गुणवत्ता पाहते; परीक्षक व्हिडिओ पाहून निर्णय घेतात.',
                    )}
                  </li>
                </ul>
                {selected.map((s) => (
                  <div key={s.slug}>
                    <p>{s.instruction}</p>
                    {slot('video', s.label, s.slug)}
                  </div>
                ))}
              </>
            )}
            {step === 4 && (
              <>
                <p>
                  {[p.area, p.city].filter(Boolean).join(', ')} ·{' '}
                  {selected.map((s) => s.label).join(', ')}
                </p>
                <p>
                  {t(
                    'Review your details and evidence before submitting. Each skill is reviewed separately.',
                    'भेजने से पहले विवरण और प्रमाण जाँचें। हर कौशल की अलग समीक्षा होगी।',
                    'पाठवण्यापूर्वी तपशील आणि पुरावे तपासा. प्रत्येक कौशल्य स्वतंत्रपणे तपासले जाईल.',
                  )}
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  {t(
                    'I consent to private evidence processing and human review for professional verification.',
                    'मैं पेशेवर सत्यापन के लिए निजी प्रमाण की जाँच और मानव समीक्षा से सहमत हूँ।',
                    'व्यावसायिक पडताळणीसाठी खाजगी पुराव्यांची प्रक्रिया आणि मानवी तपासणी यांना माझी संमती आहे.',
                  )}
                </label>
              </>
            )}
          </fieldset>
          <div className="applicationActions">
            {step > 0 && (
              <button disabled={busy} onClick={() => setStep(step - 1)}>
                {t('Back', 'पीछे', 'मागे')}
              </button>
            )}
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await save();
                  setMessage(
                    t('Draft saved.', 'ड्राफ्ट सहेजा गया।', 'मसुदा जतन झाला.'),
                  );
                })
              }
            >
              {t('Save draft', 'ड्राफ्ट सहेजें', 'मसुदा जतन करा')}
            </button>
            {step < 4 ? (
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await save();
                    setStep(step + 1);
                  })
                }
              >
                {t(
                  'Save and continue',
                  'सहेजें और आगे बढ़ें',
                  'जतन करून पुढे जा',
                )}
              </button>
            ) : (
              <button
                disabled={busy || !consent}
                onClick={() =>
                  void run(async () => {
                    const version = await save();
                    const files = [
                      latest('photo'),
                      latest('identity'),
                      ...selected.flatMap((s) => [
                        latest('video', s.slug),
                        latest('certificate', s.slug),
                      ]),
                    ].filter((f): f is Evidence => !!f);
                    await api('/submit', 'POST', {
                      version,
                      evidence: files.map((f) => f.id),
                      consent: 'onboarding-v1',
                    });
                    setReload((v) => v + 1);
                  })
                }
              >
                {t(
                  'Submit for review',
                  'समीक्षा के लिए भेजें',
                  'तपासणीसाठी पाठवा',
                )}
              </button>
            )}
          </div>
        </>
      )}
      <p role="status">{message}</p>
      {message && (
        <button disabled={busy} onClick={() => setReload((v) => v + 1)}>
          {t(
            'Reload saved draft',
            'सहेजा ड्राफ्ट लोड करें',
            'जतन केलेला मसुदा उघडा',
          )}
        </button>
      )}
    </section>
  );
}
