"""Help assistant rewording (Phase F): off by default, and a reply is used only if it keeps the numbers."""

import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

from fastapi.testclient import TestClient

from app import llm
from app.main import app

ORIGINAL = 'You have 24 hours to pay or raise a dispute. Call 112 in danger.'


def fake_ollama(reply: str):
    """A local stand-in for Ollama's /api/chat that always answers with `reply`."""
    seen: list[dict] = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            seen.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
            data = json.dumps({'message': {'content': reply}}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    server = HTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, seen


class RephraseTests(unittest.TestCase):
    def test_endpoint_is_off_without_a_local_model(self):
        with mock.patch.dict(os.environ, {'OLLAMA_URL': ''}), TestClient(app) as client:
            r = client.post('/v1/help/rephrase', json={'text': ORIGINAL, 'locale': 'en'})
            self.assertEqual(r.status_code, 200)
            self.assertIsNone(r.json()['text'])

    def test_endpoint_validates_input(self):
        with TestClient(app) as client:
            self.assertEqual(client.post('/v1/help/rephrase', json={'text': ORIGINAL, 'locale': 'fr'}).status_code, 422)
            self.assertEqual(client.post('/v1/help/rephrase', json={'text': ORIGINAL, 'locale': 'en', 'extra': 1}).status_code, 422)

    def test_keeps_a_faithful_rewording(self):
        server, seen = fake_ollama('Please pay or raise a dispute within 24 hours. If you are in danger, call 112.')
        try:
            with mock.patch.dict(os.environ, {'OLLAMA_URL': f'http://127.0.0.1:{server.server_port}'}):
                out = llm.rephrase(ORIGINAL, 'en')
        finally:
            server.shutdown()
            server.server_close()
        self.assertIn('within 24 hours', out)
        # Only the fixed answer is sent, at temperature 0.
        self.assertEqual(seen[0]['messages'][1]['content'], ORIGINAL)
        self.assertEqual(seen[0]['options']['temperature'], 0)

    def test_rejects_changed_numbers_and_wild_lengths(self):
        for reply in ('You have 48 hours to pay or raise a dispute. Call 112 in danger.', 'Pay.', ORIGINAL * 3, ''):
            server, _ = fake_ollama(reply)
            try:
                with mock.patch.dict(os.environ, {'OLLAMA_URL': f'http://127.0.0.1:{server.server_port}'}):
                    self.assertIsNone(llm.rephrase(ORIGINAL, 'en'), reply)
            finally:
                server.shutdown()
                server.server_close()

    def test_unreachable_model_returns_none(self):
        with mock.patch.dict(os.environ, {'OLLAMA_URL': 'http://127.0.0.1:9'}):
            self.assertIsNone(llm.rephrase(ORIGINAL, 'hi'))


if __name__ == '__main__':
    unittest.main()
