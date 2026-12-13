'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon, useConfirm, useToast, type IconName } from '@skillsetu/ui/kit';
import { locales } from '../content/catalog';
import { useSession } from './session';
import { LocationButton, LocationModal } from './location';
import { NotificationBell } from './notifications';

export function SiteHeader() {
  const { account, logout, locale, t, pickerOpen } = useSession();
  const pathname = usePathname() ?? '/' + locale;
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const rest = pathname.split('/').slice(2).join('/');
  const href = (path: string) => '/' + locale + (path ? '/' + path : '');
  const items: [string, string, IconName][] =
    account?.role === 'professional'
      ? [
          ['pro', t('Overview', 'अवलोकन', 'आढावा'), 'LayoutDashboard'],
          ['pro/jobs', t('My jobs', 'मेरे काम', 'माझी कामे'), 'ClipboardList'],
          ['pro/profile', t('My profile', 'मेरी प्रोफ़ाइल', 'माझे प्रोफाइल'), 'UserRound'],
        ]
      : [
          ['find', t('Find a worker', 'कारीगर खोजें', 'कारागीर शोधा'), 'Search'],
          ['bookings', t('My bookings', 'मेरी बुकिंग', 'माझी बुकिंग'), 'CalendarDays'],
          ['services', t('Services', 'सेवाएँ', 'सेवा'), 'Wrench'],
        ];
  const active = (path: string) => rest === path || (path === 'pro' && rest === 'pro');
  async function signOut() {
    const sure = await confirm({
      title: t('Sign out?', 'साइन आउट करें?', 'साइन आउट करायचे?'),
      confirm: t('Sign out', 'साइन आउट', 'साइन आउट'),
      cancel: t('Stay signed in', 'साइन इन रहें', 'साइन इन राहा'),
    });
    if (!sure) return;
    await logout();
    toast(t('You have been signed out.', 'आप साइन आउट हो गए हैं।', 'तुम्ही साइन आउट झाला आहात.'));
    router.push(href(''));
  }
  return (
    <>
    <header className="topbar">
      <div className="nav-inner">
        <div className="brand-group">
        <Link className="brand" href={href('')}>
          <img src="/brand/skillsetu-mark.png" alt="" className="brand-logo" width={75} height={40} />
          <span className="brand-text">
            skill<span className="brand-accent">setu</span>
            <small>{t('Trusted help, closer to home', 'भरोसेमंद मदद, घर के पास', 'विश्वासू मदत, घराजवळ')}</small>
          </span>
        </Link>
        <LocationButton className="location-desktop" />
        </div>
        <nav className={`nav-links ${open ? 'open' : ''}`} aria-label={t('Main menu', 'मुख्य मेनू', 'मुख्य मेनू')}>
          {items.map(([path, label, icon]) => (
            <Link key={path} href={href(path)} className={active(path) ? 'nav-link active' : 'nav-link'} onClick={() => setOpen(false)} aria-current={active(path) ? 'page' : undefined}>
              <Icon name={icon} size={17} />
              {label}
            </Link>
          ))}
          <Link href={href('how-it-works')} className={rest === 'how-it-works' ? 'nav-link active' : 'nav-link'} onClick={() => setOpen(false)}>
            {t('How it works', 'यह कैसे काम करता है', 'हे कसे चालते')}
          </Link>
          <div className="lang-switch" aria-label={t('Language', 'भाषा', 'भाषा')}>
            {locales.map((l) => (
              <Link key={l} lang={l} hrefLang={l} href={'/' + l + (rest ? '/' + rest : '')} aria-current={l === locale ? 'true' : undefined}>
                {l === 'en' ? 'EN' : l === 'hi' ? 'हिं' : 'मरा'}
              </Link>
            ))}
          </div>
        </nav>
        <div className="nav-actions">
          {account && <NotificationBell />}
          {account ? (
            <div className="user-menu">
              <Link className="user-link" href={href(account.role === 'professional' ? 'pro/profile' : account.role === 'customer' ? 'profile' : '')} aria-label={t(`My profile (${account.display_name})`, `मेरी प्रोफ़ाइल (${account.display_name})`, `माझे प्रोफाइल (${account.display_name})`)}>
                <span className="user-avatar" aria-hidden="true">{account.display_name.slice(0, 1).toUpperCase()}</span>
                <span className="user-name" aria-hidden="true">{account.display_name.split(' ')[0]}</span>
              </Link>
              <button className="icon-btn" onClick={signOut} title={t('Sign out', 'साइन आउट', 'साइन आउट')} aria-label={t('Sign out', 'साइन आउट', 'साइन आउट')}>
                <Icon name="LogOut" size={17} />
              </button>
            </div>
          ) : (
            <Link className="btn btn-dark btn-small" href={href('account')}>
              {t('Log in', 'लॉग इन', 'लॉग इन')} <Icon name="ArrowRight" size={15} />
            </Link>
          )}
          <button className="mobile-toggle icon-btn" onClick={() => setOpen(!open)} aria-label={t('Toggle navigation', 'मेनू खोलें', 'मेनू उघडा')} aria-expanded={open}>
            <Icon name={open ? 'X' : 'Menu'} />
          </button>
        </div>
      </div>
      <div className="location-row">
        <LocationButton className="location-mobile" />
      </div>
    </header>
    {/* Outside the header: its backdrop filter would trap a fixed-position dialog. */}
    {pickerOpen && <LocationModal />}
    </>
  );
}
