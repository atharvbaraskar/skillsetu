import unittest

from fastapi.testclient import TestClient

from app.main import app


class HealthTests(unittest.TestCase):
    def test_health(self):
        with TestClient(app) as client:
            response = client.get('/health')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {'status': 'ok', 'service': 'ai', 'phase': 1})

    def test_missing_route(self):
        with TestClient(app) as client:
            self.assertEqual(client.get('/unknown').status_code, 404)
