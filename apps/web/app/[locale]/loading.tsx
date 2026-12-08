'use client';
import {useParams} from 'next/navigation';
import {Feedback} from '@skillsetu/ui/feedback';
import {isLocale, translator} from '../../content/catalog';

export default function Loading() {
  const {locale} = useParams<{locale:string}>();
  const t = translator(isLocale(locale) ? locale : 'en');
  return <main id="main"><Feedback state="loading" title={t('Loading SkillSetu…','स्किलसेतु लोड हो रहा है…','स्किलसेतू उघडत आहे…')} /></main>;
}
