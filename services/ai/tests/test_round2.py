"""AI-03 round 2: water motors and pumps, never a dead end, and the optional local LLM stage."""

import json
import os
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import ClassVar
from unittest import mock

from app import llm
from app.problem import TRADES, classify


class MotorAndPumpTests(unittest.TestCase):
    def assert_motor(self, text: str, language: str):
        result = classify(text)
        self.assertEqual(result['trade'], 'plumber', text)
        self.assertIn('electrician', result['alternatives'], text)
        self.assertEqual(result['suggestions'][:2], ['plumber', 'electrician'], text)
        self.assertEqual(result['language'], language, text)
        self.assertIsNotNone(result['clarifyingQuestion'], text)
        return result

    def test_english_water_motor(self):
        result = self.assert_motor('my water motor is not working', 'en')
        self.assertIn('humming', result['clarifyingQuestion'])
        self.assertIn('lifting water', result['clarifyingQuestion'])

    def test_borewell_pump(self):
        self.assert_motor('borewell pump not lifting water', 'en')

    def test_hindi_motor(self):
        result = self.assert_motor('मोटर नहीं चल रही', 'hi')
        self.assertIn('मोटर', result['clarifyingQuestion'])

    def test_marathi_water_motor(self):
        result = self.assert_motor('पाण्याची मोटर चालत नाही', 'mr')
        self.assertIn('मोटर', result['clarifyingQuestion'])

    def test_hinglish_motor(self):
        self.assert_motor('motor chal nahi rahi', 'hinglish')

    def test_other_motors_keep_their_trade(self):
        expected = {
            'ceiling fan motor is jammed': 'electrician',
            'washing machine motor makes noise': 'appliance-technician',
            'bike starter not working': 'mechanic',
            'motorcycle will not start': 'mechanic',
            'AC outdoor unit capacitor failed': 'ac-technician',
            'tubelight starter is faulty': 'electrician',
        }
        for text, trade in expected.items():
            self.assertEqual(classify(text)['trade'], trade, text)

    def test_doorbell_is_electrical_not_carpentry(self):
        self.assertEqual(classify('Doorbell stopped ringing')['trade'], 'electrician')
        self.assertEqual(classify('the bedroom door is stuck')['trade'], 'carpenter')

    def test_typos(self):
        self.assertEqual(classify('fridg not cooling')['trade'], 'appliance-technician')
        self.assertEqual(classify('frige making noise')['trade'], 'appliance-technician')
        self.assertEqual(classify('washingmachine not spinning')['trade'], 'appliance-technician')
        self.assertEqual(classify('a.c not cooling')['trade'], 'ac-technician')
        self.assertEqual(classify('aircondition blowing warm air')['trade'], 'ac-technician')


class NeverDeadEndTests(unittest.TestCase):
    def test_gibberish_still_offers_three_trades(self):
        for text in ('asdf qwerty zxcv', 'help please', '???', 'kuch toh gadbad hai'):
            result = classify(text)
            self.assertIsNone(result['trade'], text)
            self.assertEqual(len(result['suggestions']), 3, text)
            self.assertTrue(set(result['suggestions']) <= set(TRADES), text)
            self.assertEqual(len(set(result['suggestions'])), 3, text)

    def test_suggestions_start_with_the_trade(self):
        for text in ('tap is dripping', 'paint peeling', 'bike puncture', 'मोटर नहीं चल रही'):
            result = classify(text)
            self.assertEqual(result['suggestions'][0], result['trade'], text)
            self.assertEqual(len(result['suggestions']), 3, text)


class FakeOllama(BaseHTTPRequestHandler):
    reply: ClassVar[dict] = {}
    delay = 0.0
    received: ClassVar[list] = []

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        FakeOllama.received.append(body)
        time.sleep(FakeOllama.delay)
        data = json.dumps({'message': {'content': json.dumps(FakeOllama.reply)}}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


class LocalLlmStageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(('127.0.0.1', 0), FakeOllama)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        FakeOllama.reply, FakeOllama.delay, FakeOllama.received = {}, 0.0, []

    def run_with_llm(self, text: str):
        with mock.patch.dict(os.environ, {'OLLAMA_URL': self.url, 'OLLAMA_MODEL': 'qwen2.5:3b'}):
            return classify(text)

    def test_off_without_ollama_url(self):
        with mock.patch.dict(os.environ, {'OLLAMA_URL': ''}):
            result = classify('the thing in the kitchen is broken')
        self.assertEqual(result['method'], 'multilingual-lexicon-baseline')
        self.assertEqual(FakeOllama.received, [])

    def test_valid_answer_fills_an_undecided_case(self):
        FakeOllama.reply = {'trade': 'appliance-technician', 'skills': ['appliance-inspection']}
        result = self.run_with_llm('the thing in the kitchen is broken, call 98765 43210 or a@b.com')
        self.assertEqual(result['trade'], 'appliance-technician')
        self.assertEqual(result['skills'], ['appliance-inspection'])
        self.assertEqual(result['method'], 'lexicon+ollama:qwen2.5:3b')
        self.assertTrue(result['advisory'])
        self.assertEqual(result['suggestions'][0], 'appliance-technician')
        sent = FakeOllama.received[0]
        self.assertEqual(sent['options'], {'temperature': 0})
        self.assertNotIn('98765', json.dumps(sent))
        self.assertNotIn('a@b.com', json.dumps(sent))
        self.assertIn(None, sent['format']['properties']['trade']['enum'])

    def test_confident_lexicon_answers_skip_the_model(self):
        FakeOllama.reply = {'trade': 'painter', 'skills': []}
        result = self.run_with_llm('Kitchen sink tap is leaking badly')
        self.assertEqual(result['trade'], 'plumber')
        self.assertEqual(FakeOllama.received, [])

    def test_unknown_trade_or_foreign_skill_is_ignored(self):
        for reply in ({'trade': 'astrologer', 'skills': []}, {'trade': 'plumber', 'skills': ['paint-finish']},
                      {'trade': 'plumber', 'skills': [], 'extra': 1}, {'nonsense': True}):
            FakeOllama.reply = reply
            result = self.run_with_llm('asdf qwerty zxcv')
            self.assertIsNone(result['trade'], reply)
            self.assertEqual(result['method'], 'multilingual-lexicon-baseline', reply)
            self.assertEqual(len(result['suggestions']), 3)

    def test_timeout_falls_back_silently(self):
        FakeOllama.reply = {'trade': 'plumber', 'skills': []}
        FakeOllama.delay = 1.0
        with mock.patch.object(llm, 'TIMEOUT_SECONDS', 0.2):
            result = self.run_with_llm('asdf qwerty zxcv')
        self.assertIsNone(result['trade'])
        self.assertEqual(result['method'], 'multilingual-lexicon-baseline')

    def test_unreachable_server_falls_back_silently(self):
        with mock.patch.dict(os.environ, {'OLLAMA_URL': 'http://127.0.0.1:9'}):
            result = classify('asdf qwerty zxcv')
        self.assertIsNone(result['trade'])
        self.assertEqual(len(result['suggestions']), 3)


if __name__ == '__main__':
    unittest.main()
