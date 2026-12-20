import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / 'package_public.py'
spec = importlib.util.spec_from_file_location('package_public', SCRIPT)
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


class PublicPackageTests(unittest.TestCase):
    def test_public_documentation(self):
        for name in ['README.md', 'README.en.md', 'CHANGELOG.md']:
            self.assertTrue(package.allowed(Path(name)), name)
        for image in ('preview', 'dictation', 'reader', 'review'):
            self.assertTrue(package.allowed(Path(f'docs/assets/reflux-{image}.png')))

    def test_source_data_is_opt_in(self):
        for path in ['src/data/lesson.json', 'src/features/courses/subtitles.json',
                     'src/data/backup.json', 'src/features/reading/book.srt',
                     'src/.local/lesson.ts', 'src/features/dictionary/book.mdx']:
            self.assertFalse(package.allowed(Path(path)), path)
        for path in package.PUBLIC_SOURCE_DATA:
            self.assertTrue(package.allowed(Path(path)), path)

    def test_runtime_files_are_allowed_and_private_files_are_not(self):
        for name in package.REQUIRED:
            self.assertTrue(package.allowed(Path(name)), name)
        for name in ['.local/audio-library/ethan/audio.mp3', '.local/progress-sync/config.json',
                     'progress/latest.json', 'word-atlas-backup-2026-11-20.json',
                     'dictionary.mdx', 'docs/dictionary.mdd', '.github/FUNDING.yml',
                     '.github/sponsors/alipay.png', '.env', 'node_modules/a.js',
                     '.git/config', 'public/brand/alipay.png', 'public/audio/ethan.mp3']:
            self.assertFalse(package.allowed(Path(name)), name)
        self.assertFalse(package.allowed(Path('public/atlas/audio/uk/ethan-episode-1.mp3'), {'cat'}))
        self.assertTrue(package.allowed(Path('public/atlas/audio/uk/cat.mp3'), {'cat'}))

    def fixture(self, root):
        source = root / 'source'
        entries = {
            'public/atlas/index.json': json.dumps({'words': [['cat']]}),
            'src/data/ngsl-index.json': '{}',
            'scripts/progressSync/service.ts': 'export const enabled = true;',
            'docs/licenses/lemminflect.txt': 'License notice',
            'public/sfx/ethan-correct.wav': 'UI effect, not course media',
        }
        for rel, value in entries.items():
            file = source / rel
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(value, encoding='utf-8')
        for rel in ['.local/audio-library/ethan/audio.mp3', '.local/progress-sync/token.json',
                    'dictionary.mdx', '.github/FUNDING.yml', '.git/config']:
            file = source / rel
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text('excluded private data', encoding='utf-8')
        return source, set(entries)

    def test_export_never_reads_private_trees_and_keeps_runtime_data(self):
        with tempfile.TemporaryDirectory(prefix='reflux-package-') as temporary:
            root = Path(temporary)
            source, required = self.fixture(root)
            out = root / 'export'
            real_read = Path.read_bytes
            def read(file):
                self.assertNotIn('.local', file.parts)
                self.assertNotIn('.git', file.parts)
                return real_read(file)
            with patch.object(package, 'REQUIRED', required), patch.object(Path, 'read_bytes', read):
                result = package.export_public(source, out)
            manifest = json.loads((out / 'PUBLIC_MANIFEST.json').read_text(encoding='utf-8'))
            self.assertEqual({item['path'] for item in manifest['items']}, required)
            self.assertEqual(result['files'], len(required))
            self.assertFalse((out / '.local').exists())
            self.assertFalse((out / '.github/FUNDING.yml').exists())
            for item in manifest['items']:
                self.assertEqual(package.hashlib.sha256((out / item['path']).read_bytes()).hexdigest(), item['sha256'])

    def test_existing_destinations_and_ancestor_paths_are_not_modified(self):
        with tempfile.TemporaryDirectory(prefix='reflux-package-') as temporary:
            root = Path(temporary)
            source, required = self.fixture(root)
            out = root / 'existing'
            out.mkdir()
            sentinel = out / 'keep.txt'
            sentinel.write_text('keep')
            with patch.object(package, 'REQUIRED', required):
                with self.assertRaisesRegex(ValueError, 'already exists'):
                    package.export_public(source, out)
                with self.assertRaisesRegex(ValueError, 'ancestor'):
                    package.export_public(source, root)
            self.assertEqual(sentinel.read_text(), 'keep')

    def test_disguised_progress_and_credentials_fail_before_output_is_created(self):
        for payload, reason in [
            (json.dumps({'app': 'word-atlas', 'progress': {}}), 'personal learning backup'),
            (json.dumps({'version': 2, 'datasetId': 'word-atlas-open', 'cards': {}}), 'personal learning progress'),
            (json.dumps({'lines': [{'start': 0, 'end': 1, 'en': 'A private subtitle'}]}), 'private timed course subtitles'),
            (json.dumps({'credential': 'sk-' + 'A' * 32}), 'API credential pattern'),
            (json.dumps({'path': 'C:/Users/' + 'sample-person/private.json'}), 'private home path'),
        ]:
            with self.subTest(reason=reason), tempfile.TemporaryDirectory(prefix='reflux-package-') as temporary:
                root = Path(temporary)
                source, required = self.fixture(root)
                (source / 'src/data/ngsl-index.json').write_text(payload, encoding='utf-8')
                out = root / 'export'
                with patch.object(package, 'REQUIRED', required):
                    with self.assertRaisesRegex(ValueError, reason):
                        package.export_public(source, out)
                self.assertFalse(out.exists())


if __name__ == '__main__':
    unittest.main()
