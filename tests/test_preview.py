from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from serve_local import PreviewHandler


class PreviewIsolationTests(unittest.TestCase):
    def handler(self, tests=False):
        handler = object.__new__(PreviewHandler)
        handler.tests = tests
        return handler

    def test_app_and_module_paths(self):
        handler = self.handler()
        self.assertEqual(Path(handler.translate_path('/')), ROOT / 'app')
        self.assertEqual(Path(handler.translate_path('/js/main.js')), ROOT / 'app/js/main.js')

    def test_repository_paths_are_not_served(self):
        handler = self.handler()
        for path in ['/research/phase2/manifest.json', '/docs/development-environment.md',
                     '/data/move_names_ja.json', '/.git/config', '/%2e%2e/research/phase2/manifest.json',
                     '/%2e%2e%5cresearch/phase2/manifest.json', '/C:/blocked/secret.txt']:
            with self.subTest(path=path):
                target = Path(handler.translate_path(path))
                self.assertFalse(target.is_file())

    def test_test_routes_are_explicit(self):
        self.assertFalse(Path(self.handler().translate_path('/__tests__/phase3.html')).is_file())
        self.assertEqual(Path(self.handler(True).translate_path('/__tests__/phase3.html')), ROOT / 'tests/phase3.html')
        self.assertEqual(Path(self.handler(True).translate_path('/app/js/data.js')), ROOT / 'app/js/data.js')

    def test_javascript_mime(self):
        handler = self.handler()
        self.assertEqual(handler.guess_type('test.js'), 'text/javascript')
        self.assertEqual(handler.guess_type('test.mjs'), 'text/javascript')

    def test_pages_subpath_and_repository_isolation(self):
        handler = self.handler(True)
        handler.base_path = '/gbl-trainer'
        self.assertEqual(Path(handler.translate_path('/gbl-trainer/index.html')), ROOT / 'app/index.html')
        self.assertEqual(Path(handler.translate_path('/gbl-trainer/js/main.js?v=123')), ROOT / 'app/js/main.js')
        self.assertFalse(Path(handler.translate_path('/gbl-trainer/research/phase2/manifest.json')).is_file())


if __name__ == '__main__':
    unittest.main()
