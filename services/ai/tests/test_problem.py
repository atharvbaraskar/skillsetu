import unittest

from fastapi.testclient import TestClient

from app.main import app
from app.problem import classify


class ProblemClassifierTests(unittest.TestCase):
    def test_english_fan_noise(self):
        result = classify('My ceiling fan is making a grinding noise')
        self.assertEqual(result['trade'], 'electrician')
        self.assertIn('noise', result['symptoms'])
        self.assertTrue(result['advisory'])
        self.assertEqual(result['confidenceKind'], 'heuristic')

    def test_hinglish_sink_leak(self):
        result = classify('Kitchen sink ke niche se pani leak ho raha hai.')
        self.assertEqual(result['trade'], 'plumber')
        self.assertEqual(result['language'], 'hinglish')

    def test_marathi_tap(self):
        result = classify('माझ्या घरातील नळातून पाणी गळत आहे.')
        self.assertEqual(result['trade'], 'plumber')
        self.assertEqual(result['language'], 'mr')

    def test_hindi_ac(self):
        result = classify('एसी ठंडा नहीं कर रहा है')
        self.assertEqual(result['trade'], 'ac-technician')
        self.assertEqual(result['language'], 'hi')

    def test_fridge_not_cooling_is_appliance(self):
        self.assertEqual(classify('My fridge is not cooling')['trade'], 'appliance-technician')

    def test_sparking_is_emergency_with_safety_advice(self):
        result = classify('The switchboard is sparking')
        self.assertEqual(result['urgency'], 'emergency')
        self.assertIn('electrical', result['hazards'])
        self.assertTrue(result['safety'])

    def test_unknown_text_abstains_and_asks(self):
        result = classify('something is wrong, please help')
        self.assertIsNone(result['trade'])
        self.assertIsNotNone(result['clarifyingQuestion'])

    def test_skills_are_known_slugs(self):
        known = {'electrical-tools', 'switch-fitting', 'pipe-fitting', 'tap-washer', 'wood-joint', 'hinge-fitting',
                 'surface-prep', 'paint-finish', 'filter-care', 'ac-parts', 'appliance-parts', 'appliance-inspection',
                 'tyre-inspection', 'hand-tools', 'brick-layout', 'mortar-joint'}
        for text in ('door hinge broken', 'wall crack', 'bike puncture', 'paint peeling', 'socket loose'):
            self.assertTrue(set(classify(text)['skills']) <= known, text)


class ClassifyEndpointTests(unittest.TestCase):
    def test_endpoint(self):
        with TestClient(app) as client:
            response = client.post('/v1/classify', json={'text': 'My split AC is not cooling'})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()['trade'], 'ac-technician')

    def test_rejects_extra_fields_and_long_text(self):
        with TestClient(app) as client:
            self.assertEqual(client.post('/v1/classify', json={'text': 'fan', 'x': 1}).status_code, 422)
            self.assertEqual(client.post('/v1/classify', json={'text': 'a' * 601}).status_code, 422)
