'use client';
import {useParams} from 'next/navigation';
import {Feedback} from '@skillsetu/ui/feedback';
import {isLocale, translator} from '../../content/catalog';

export default function ErrorBoundary({reset}: {reset: () => void}) {
  const {locale} = useParams<{locale:string}>();
  const t = translator(isLocale(locale) ? locale : 'en');
  return <main id="main"><Feedback state="error" title={t('This page could not load','पेज नहीं खुल सका','पान उघडता आले नाही')} action={{label:t('Try again','फिर कोशिश करें','पुन्हा प्रयत्न करा'),run:reset}} /></main>;
}
