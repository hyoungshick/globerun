import unittest
from regression import assess


class ReportTests(unittest.TestCase):
    def test_require_positive_evidence(self):
        ok = '{"checks":{"press":true},"errors":[]}'
        cases = [
            ('debug\n' + ok + '\nPASS', 0, 'pass'),
            ('clip checks skipped\n' + ok, 0, 'incomplete'),
            (ok, 1, 'error'), (ok, None, 'timeout'),
            ('TimeoutError: Page.screenshot', 1, 'timeout'),
            ('PASS', 0, 'missing-report'), ('{"checks":{},"errors":[]}', 0, 'missing-report'),
            ('{"checks":{"press":true}}', 0, 'missing-report'),
            (ok.replace('true', 'false'), 0, 'fail'),
            (ok.replace('true', 'null'), 0, 'fail'),
            (ok.replace('[]', '["pageerror"]'), 0, 'fail'),
        ]
        for text, code, expected in cases:
            with self.subTest(text=text, code=code):
                self.assertEqual(assess(text, code)['status'], expected)


if __name__ == '__main__':
    unittest.main()
