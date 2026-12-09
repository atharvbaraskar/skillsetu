import {Icon} from '@skillsetu/ui/kit';
import {translator, type Locale} from '../content/catalog';

// Read when the page is built (the public pages are static). Unset or malformed values show
// "coming soon" rather than a made-up number or address.
const email = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i.test(process.env.SUPPORT_EMAIL ?? '') ? process.env.SUPPORT_EMAIL! : null;
const phone = /^\+?[0-9 ]{8,16}$/.test(process.env.SUPPORT_PHONE ?? '') ? process.env.SUPPORT_PHONE!.trim() : null;

export function SupportContact({locale}: {locale: Locale}) {
  const t = translator(locale);
  return <div className="subpage-note support-contact">
    <Icon name="Phone" size={20}/>
    <div>
      <strong>{t('Support contact','सहायता संपर्क','मदत संपर्क')}</strong>
      {email || phone
        ? <p>
            {email && <a href={`mailto:${email}`}>{email}</a>}
            {email && phone && ' · '}
            {phone && <a href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</a>}
          </p>
        : <p>{t('Support contact coming soon. Until then, use Report a problem on your booking.','सहायता संपर्क जल्द आ रहा है। तब तक अपनी बुकिंग पर "समस्या बताएँ" का उपयोग करें।','मदत संपर्क लवकरच. तोपर्यंत तुमच्या बुकिंगवर "अडचण कळवा" वापरा.')}</p>}
      <p>{t('In danger right now? Call 112.','अभी ख़तरे में हैं? 112 पर कॉल करें।','आत्ता धोक्यात आहात? 112 वर कॉल करा.')}</p>
    </div>
  </div>;
}
