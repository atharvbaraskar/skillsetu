'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@skillsetu/ui/kit';
import { useSession } from './session';

// Voice input for problem boxes (Phase F). It uses the browser's own Web Speech API in the
// page language (en-IN, hi-IN or mr-IN). SkillSetu never receives or uploads audio: only the
// text the browser returns is typed into the box, where the person can edit it before sending.
// Browsers without the API get a polite note and the box works as before.

interface Alternative { transcript: string }
interface Result { isFinal: boolean; length: number; [index: number]: Alternative }
interface RecognitionEvent { resultIndex: number; results: { length: number; [index: number]: Result } }
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionClass = new () => Recognition;

/** The browser's speech recogniser, or null when it has none (Firefox, many in-app browsers). */
export function speechRecognition(): RecognitionClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** The recognition language for the page language. */
export const speechLang = (locale: 'en' | 'hi' | 'mr') => (locale === 'hi' ? 'hi-IN' : locale === 'mr' ? 'mr-IN' : 'en-IN');
type Mode = 'idle' | 'listening' | 'unsupported' | 'blocked' | 'no-speech' | 'failed' | 'language';

/**
 * A 44 px microphone button. While listening, what the browser hears is added after the text
 * that was already in the box (`value`), and `onChange` receives the combined text.
 */
export function MicButton({ value, onChange, maxLength, className = '' }: { value: string; onChange: (text: string) => void; maxLength: number; className?: string }) {
  const { t, locale } = useSession();
  const [mode, setMode] = useState<Mode>('idle');
  const recogniser = useRef<Recognition | null>(null);
  const base = useRef('');
  useEffect(() => () => recogniser.current?.abort(), []);

  function start() {
    const Speech = speechRecognition();
    if (!Speech) return setMode('unsupported');
    const r = new Speech();
    r.lang = speechLang(locale);
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    base.current = value.trim() ? value.trim() + ' ' : '';
    r.onresult = (e) => {
      const heard = Array.from(e.results as ArrayLike<Result>, (x) => x[0]?.transcript ?? '').join('');
      onChange((base.current + heard.trim()).slice(0, maxLength));
    };
    r.onerror = (e) => {
      setMode(
        e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'blocked'
          : e.error === 'no-speech' ? 'no-speech'
            : e.error === 'language-not-supported' ? 'language'
              : e.error === 'aborted' ? 'idle' : 'failed',
      );
    };
    r.onend = () => {
      recogniser.current = null;
      setMode((m) => (m === 'listening' ? 'idle' : m));
    };
    recogniser.current = r;
    setMode('listening');
    try {
      r.start();
    } catch {
      setMode('failed');
    }
  }
  function toggle() {
    if (mode === 'listening') recogniser.current?.stop();
    else start();
  }

  const language = t('English', 'हिंदी', 'मराठी');
  const notes = new Map<Mode, string>(Object.entries({
    listening: t(
      'Listening… Speak now. Your browser turns speech into text; SkillSetu receives only the text, never the audio.',
      'सुन रहे हैं… अब बोलिए। आपका ब्राउज़र आवाज़ को टेक्स्ट में बदलता है; स्किलसेतु को केवल टेक्स्ट मिलता है, आवाज़ कभी नहीं।',
      'ऐकत आहे… आता बोला. तुमचा ब्राउझर आवाजाचे मजकुरात रूपांतर करतो; स्किलसेतूला फक्त मजकूर मिळतो, आवाज कधीच नाही.',
    ),
    unsupported: t(
      'Voice input isn’t available in this browser. Please type instead; everything works the same.',
      'इस ब्राउज़र में आवाज़ से लिखना उपलब्ध नहीं है। कृपया टाइप करें; सब कुछ वैसे ही काम करता है।',
      'या ब्राउझरमध्ये आवाजाने लिहिणे उपलब्ध नाही. कृपया टाइप करा; सगळे तसेच चालते.',
    ),
    blocked: t(
      'Microphone access is blocked. Allow it in your browser settings, or type instead.',
      'माइक्रोफ़ोन की अनुमति बंद है। ब्राउज़र सेटिंग में अनुमति दें, या टाइप करें।',
      'मायक्रोफोनची परवानगी बंद आहे. ब्राउझर सेटिंगमध्ये परवानगी द्या, किंवा टाइप करा.',
    ),
    'no-speech': t('We didn’t hear anything. Tap the microphone and try again.', 'हमें कुछ सुनाई नहीं दिया। माइक दबाकर फिर कोशिश करें।', 'आम्हाला काही ऐकू आले नाही. माइक दाबून पुन्हा प्रयत्न करा.'),
    language: t(
      `This browser can’t recognise ${language} speech yet. Please type, or change the page language.`,
      `यह ब्राउज़र अभी ${language} आवाज़ नहीं पहचान सकता। कृपया टाइप करें, या पेज की भाषा बदलें।`,
      `हा ब्राउझर अजून ${language} आवाज ओळखू शकत नाही. कृपया टाइप करा, किंवा पानाची भाषा बदला.`,
    ),
    failed: t('Voice input stopped unexpectedly. Please try again, or type instead.', 'आवाज़ से लिखना अचानक रुक गया। फिर कोशिश करें, या टाइप करें।', 'आवाजाने लिहिणे अचानक थांबले. पुन्हा प्रयत्न करा, किंवा टाइप करा.'),
  }) as [Mode, string][]);
  const listening = mode === 'listening';
  return (
    <>
      <button
        type="button"
        className={`mic-button ${listening ? 'listening' : ''} ${className}`}
        onClick={toggle}
        aria-pressed={listening}
        aria-label={listening ? t('Stop voice input', 'आवाज़ से लिखना रोकें', 'आवाजाने लिहिणे थांबवा') : t(`Speak instead of typing (${language})`, `टाइप करने की जगह बोलें (${language})`, `टाइप करण्याऐवजी बोला (${language})`)}
        title={listening ? t('Stop', 'रोकें', 'थांबवा') : t('Speak', 'बोलें', 'बोला')}
      >
        <Icon name={listening ? 'MicOff' : 'Mic'} size={20} />
      </button>
      <p className="mic-note" role="status" aria-live="polite">{notes.get(mode) ?? ''}</p>
    </>
  );
}
