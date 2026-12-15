'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { useSession } from './session';
import { MicButton } from './voice-input';

// Guided help assistant (Phase F). The server answers from fixed rules in the page language
// and links to the right page. It never gives medical or legal advice. Questions are not stored.

interface Topic { id: string; label: string }
interface Reply {
  kind: 'faq' | 'safety' | 'refusal' | 'fallback';
  topic: string | null;
  answer: string;
  links: { label: string; href: string }[];
  rephrased: boolean;
  suggestions: Topic[];
}
type Turn = { id: number; from: 'you'; text: string } | { id: number; from: 'bot'; reply: Reply };

export function HelpAssistant() {
  const { api, t, locale } = useSession();
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState<{ question?: string; topic?: string } | null>(null);
  const next = useRef(1);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api<{ topics: Topic[] }>(`/market/help/assistant?locale=${locale}`)
      .then((r) => live && setTopics(r.topics))
      .catch(() => live && setTopics([]));
    return () => {
      live = false;
    };
  }, [api, locale]);
  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [turns.length]);

  async function ask(input: { question?: string; topic?: string }, shown: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setTurns((list) => [...list, { id: next.current++, from: 'you', text: shown }]);
    try {
      const reply = await api<Reply>('/market/help/assistant', { body: { locale, ...input } });
      setTurns((list) => [...list, { id: next.current++, from: 'bot', reply }]);
      setRetry(null);
    } catch (e) {
      setError(errorText(e));
      setRetry(input);
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setQuestion('');
    void ask({ question: q }, q);
  }
  const lastBot = [...turns].reverse().find((x) => x.from === 'bot');
  const chips = lastBot && lastBot.from === 'bot' ? lastBot.reply.suggestions : topics ?? [];

  return (
    <section className="help-assistant" aria-labelledby="assistant-title">
      <div className="help-assistant-head">
        <span className="ai-icon small"><Icon name="Bot" size={20} /></span>
        <div>
          <h2 id="assistant-title">{t('Help assistant', 'सहायता सहायक', 'मदत सहाय्यक')}</h2>
          <p className="fine-print u-m-0">
            {t(
              'Fixed answers from our help pages, not a person. It can’t give medical or legal advice. In danger, call 112.',
              'हमारे सहायता पेजों से तय उत्तर, कोई व्यक्ति नहीं। यह चिकित्सा या कानूनी सलाह नहीं दे सकता। खतरे में 112 पर कॉल करें।',
              'आमच्या मदत पानांतील ठरलेली उत्तरे, व्यक्ती नाही. हे वैद्यकीय किंवा कायदेशीर सल्ला देऊ शकत नाही. धोक्यात 112 वर कॉल करा.',
            )}
          </p>
        </div>
      </div>
      <div className="assistant-log" role="log" aria-label={t('Conversation with the help assistant', 'सहायता सहायक से बातचीत', 'मदत सहाय्यकाशी संवाद')}>
        <div className="chat-msg theirs">
          <p>{t('Hi! What do you need help with? Pick a topic or type a question.', 'नमस्ते! किस बारे में मदद चाहिए? कोई विषय चुनें या प्रश्न लिखें।', 'नमस्कार! कशाबद्दल मदत हवी? विषय निवडा किंवा प्रश्न लिहा.')}</p>
        </div>
        {turns.map((turn) =>
          turn.from === 'you' ? (
            <div key={turn.id} className="chat-msg mine"><p>{turn.text}</p></div>
          ) : (
            <div key={turn.id} className={`chat-msg theirs ${turn.reply.kind === 'safety' || turn.reply.kind === 'refusal' ? 'assistant-alert' : ''}`}>
              {turn.reply.kind === 'safety' && <strong className="assistant-flag"><Icon name="Siren" size={14} /> {t('Safety first', 'पहले सुरक्षा', 'आधी सुरक्षा')}</strong>}
              <p>{turn.reply.answer}</p>
              {turn.reply.links.length > 0 && (
                <div className="assistant-links">
                  {turn.reply.links.map((l) => <Link key={l.href} className="btn btn-outline btn-small" href={l.href}>{l.label} <Icon name="ArrowRight" size={14} /></Link>)}
                </div>
              )}
              {turn.reply.rephrased && <span className="chat-meta">{t('Reworded by a local AI model; the facts are from our help pages.', 'स्थानीय AI मॉडल ने शब्द बदले; तथ्य हमारे सहायता पेजों से हैं।', 'स्थानिक AI मॉडेलने शब्द बदलले; तथ्ये आमच्या मदत पानांतील आहेत.')}</span>}
            </div>
          ),
        )}
        {busy && <div className="chat-msg theirs"><p className="fine-print u-m-0">{t('Finding the answer…', 'उत्तर खोज रहे हैं…', 'उत्तर शोधत आहे…')}</p></div>}
        <div ref={end} aria-hidden="true" className="chat-end" />
      </div>
      {error && (
        <div className="form-error" role="alert">
          {error}{' '}
          {retry && <button className="link-button" onClick={() => { setTurns((l) => l.slice(0, -1)); void ask(retry, retry.question ?? topics?.find((x) => x.id === retry.topic)?.label ?? ''); }}>{t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button>}
        </div>
      )}
      {chips.length > 0 && (
        <div className="example-chips" role="group" aria-label={t('Topics', 'विषय', 'विषय')}>
          {chips.map((c) => <button key={c.id} type="button" className="chip" disabled={busy} onClick={() => void ask({ topic: c.id }, c.label)}>{c.label}</button>)}
        </div>
      )}
      <form className="chat-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="assistant-question">{t('Your question', 'आपका प्रश्न', 'तुमचा प्रश्न')}</label>
        <input id="assistant-question" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} placeholder={t('e.g. Where is my start code?', 'जैसे, मेरा स्टार्ट कोड कहाँ है?', 'उदा. माझा स्टार्ट कोड कुठे आहे?')} autoComplete="off" />
        <MicButton value={question} onChange={setQuestion} maxLength={300} />
        <button className="btn btn-primary chat-send" type="submit" disabled={busy || !question.trim()} aria-label={t('Ask', 'पूछें', 'विचारा')}><Icon name="Send" size={18} /></button>
      </form>
    </section>
  );
}
