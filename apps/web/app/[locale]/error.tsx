'use client';
import {useParams} from 'next/navigation';
import {EmptyState} from '@skillsetu/ui/kit';
import {isLocale, translator} from '../../content/catalog';

export default function ErrorBoundary({reset}: {reset: () => void}) {
  const {locale} = useParams<{locale:string}>();
  const t = translator(isLocale(locale) ? locale : 'en');
  return <div className="dashboard-page" role="alert"><EmptyState icon="AlertTriangle" title={t('This page could not load','पेज नहीं खुल सका','पान उघडता आले नाही')} action={<button className="btn btn-primary" onClick={reset}>{t('Try again','फिर कोशिश करें','पुन्हा प्रयत्न करा')}</button>}/></div>;
}
