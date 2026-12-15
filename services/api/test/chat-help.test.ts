import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskContacts } from '../src/chat.ts';
import { acceptRephrase, matchQuestion } from '../src/help-bot.ts';

// Phase F pure functions: contact masking for booking chat, and the help assistant's rules.
test('booking chat hides phone numbers, e-mail addresses and UPI IDs', () => {
  const hidden: [string, string][] = [
    ['Call me on 98765 43210', 'Call me on [phone hidden]'],
    ['+91-98765-43210 please', '[phone hidden] please'],
    ['my number 9876543210.', 'my number [phone hidden].'],
    ['020 2567 8901 is the office', '[phone hidden] is the office'],
    ['(+91) 98765.43210', '([phone hidden]'],
    ['नंबर ९८७६५४३२१० है', 'नंबर [phone hidden] है'],
    ['mail asha.k+home@example.co.in now', 'mail [email hidden] now'],
    ['write to asha@example.com.', 'write to [email hidden].'],
    ['pay to ramesh.p@okaxis', 'pay to [UPI ID hidden]'],
    ['UPI ramesh@ybl. Thanks', 'UPI [UPI ID hidden]. Thanks'],
  ];
  for (const [input, expected] of hidden) {
    const out = maskContacts(input);
    assert.equal(out.text, expected, input);
    assert.equal(out.masked, true, input);
  }
  for (const kept of ['Come at 10:30, gate 4', 'It costs ₹1,200 or Rs 1200.50', 'on 16-12-2026', 'flat 302, building 7B', 'start code 4321']) {
    assert.deepEqual(maskContacts(kept), { text: kept, masked: false }, kept);
  }
});

test('help assistant picks the topic, refuses medical and legal questions and puts safety first', () => {
  const cases: [string, string, string | null][] = [
    ['How do I book a plumber?', 'faq', 'book'],
    ['where is my start code', 'faq', 'start_code'],
    ['can I pay by UPI', 'faq', 'payment'],
    ['I want to cancel my booking', 'faq', 'cancel'],
    ['the bill is wrong, I want a refund', 'faq', 'dispute'],
    ['are your professionals verified?', 'faq', 'verification'],
    ['I want to talk to a human', 'faq', 'contact'],
    ['how do I join as a professional', 'faq', 'become_pro'],
    ['the painter charged extra for paint', 'faq', 'payment'],
    ['मेरा स्टार्ट कोड कहाँ है', 'faq', 'start_code'],
    ['भुगतान कैसे करें', 'faq', 'payment'],
    ['आगे क्या करना है बुकिंग के लिए', 'faq', 'book'],
    ['पेमेंट कसे करायचे', 'faq', 'payment'],
    ['मला तक्रार करायची आहे', 'faq', 'dispute'],
    ['there is a gas leak in the kitchen', 'safety', 'sos'],
    ['switchboard is sparking', 'safety', 'sos'],
    ['घर में आग लगी है', 'safety', 'sos'],
    ['I got a shock, which medicine should I take', 'refusal', 'medical'],
    ['मुझे डॉक्टर की सलाह चाहिए', 'refusal', 'medical'],
    ['can I sue the professional in court', 'refusal', 'legal'],
    ['मला वकील हवा आहे', 'refusal', 'legal'],
    ['asdf qwerty', 'fallback', null],
  ];
  for (const [q, kind, topic] of cases) assert.deepEqual(matchQuestion(q), { kind, topic }, q);
});

test('a reworded help answer is used only if it keeps the numbers, script and length', () => {
  const en = 'You have 24 hours to pay or raise a dispute. Support replies within 24 hours.';
  assert.equal(acceptRephrase(en, 'Please pay or raise a dispute within 24 hours; support answers within 24 hours.', 'en') !== null, true);
  assert.equal(acceptRephrase(en, 'Please pay or raise a dispute within 48 hours; support answers within 24 hours.', 'en'), null, 'changed number');
  assert.equal(acceptRephrase(en, 'Pay within 24 hours or see https://example.com, 24 hours.', 'en'), null, 'link');
  assert.equal(acceptRephrase(en, 'Pay.', 'en'), null, 'too short');
  assert.equal(acceptRephrase(en, 'Pay or dispute within 24 hours, then ask a doctor or lawyer within 24 hours.', 'en'), null, 'medical or legal words');
  const hi = 'भुगतान करने के लिए आपके पास 24 घंटे हैं।';
  assert.equal(acceptRephrase(hi, 'You have 24 hours to pay for the work.', 'hi'), null, 'wrong language');
  assert.equal(acceptRephrase(hi, 'आपके पास भुगतान के लिए 24 घंटे का समय है।', 'hi') !== null, true);
  assert.equal(acceptRephrase(en, null, 'en'), null);
});
