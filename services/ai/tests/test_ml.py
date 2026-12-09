import unittest

try:
    from app import ml
except ImportError:  # scikit-learn is a development dependency (requirements-dev.txt)
    ml = None


@unittest.skipIf(ml is None, 'scikit-learn not installed')
class TrainedComparatorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = ml.train()

    def test_trains_only_on_dev_and_round2(self):
        self.assertEqual(ml.TRAINING_FILES, ('problems_dev.jsonl', 'problems_round2.jsonl'))

    def test_answer_shape(self):
        result = ml.predict(self.model, 'kitchen tap leaking badly')
        self.assertEqual(result['method'], 'problem-ml-v1')
        self.assertEqual(len(result['top3']), 3)
        self.assertNotIn(ml.NONE, result['top3'])
        self.assertTrue(result['trade'] is None or result['trade'] in result['top3'])
        self.assertTrue(0 <= result['confidence'] <= 1)


if __name__ == '__main__':
    unittest.main()
