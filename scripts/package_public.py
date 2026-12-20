#!/usr/bin/env python3
"""Create a new public source tree without reading private resource directories.

python3 scripts/package_public.py --out ../reflux-public
Existing destinations are never emptied or overwritten. No Git history is copied.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOP = {
    'README.md', 'README.en.md', 'CHANGELOG.md',
    'LICENSE', 'CONTENT_LICENSE.md', 'CONTRIBUTING.md', 'SECURITY.md', '.gitignore',
    'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'index.html',
    'start-local.ps1', 'start-local.cmd', 'stop-local.cmd',
}
TREES = {'src', 'scripts', 'docs', 'data', 'public', '.github'}
SKIP = {'.local', '.git', 'node_modules', 'dist', 'output', '__pycache__', '.venv', 'venv',
        '.claude', '.codex', '.agents', '.playwright-cli', 'progress', 'ethan-resources'}
TEXT = {'.ts', '.tsx', '.css', '.svg', '.md', '.json', '.mjs', '.js', '.py', '.html',
        '.csv', '.yml', '.yaml', '.webmanifest', '.ps1', '.cmd', '.sh', '.txt', ''}
PUBLIC_SOURCE_DATA = {
    'src/data/ngsl-index.json', 'src/data/ngsl-forms.json', 'src/data/english-inflections.json',
}
REQUIRED = {
    'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'index.html',
    'README.md', 'LICENSE', 'CONTENT_LICENSE.md', 'start-local.ps1', 'start-local.cmd', 'stop-local.cmd',
    'src/main.tsx', *PUBLIC_SOURCE_DATA, 'scripts/progressSync.ts',
    'scripts/progressSync/service.ts', 'scripts/audioImport/storage.ts',
    'scripts/local-speech.ps1', 'scripts/longman_lookup.py', 'scripts/test.mjs',
    'docs/licenses/lemminflect.txt', 'public/atlas/index.json',
    'public/sfx/ethan-correct.wav', 'public/sfx/ethan-complete.wav',
    'public/scene-audio/breakfast/full.mp3', 'public/scene-audio/restaurant/full.mp3',
    'public/scene-audio/transit/full.mp3', 'public/scene-audio/airport/full.mp3',
    'public/scene-audio/checkout/full.mp3',
}
PATTERNS = {
    'API credential pattern': re.compile(rb'\b(?:sk[_-][A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16}|xi-[A-Za-z0-9]{20,})\b'),
    'private home path': re.compile(rb'(?:/Users/|/home/)[A-Za-z0-9_.-]+/|[A-Za-z]:[\\/]Users[\\/][A-Za-z0-9_.~-]+[\\/]'),
    'private key material': re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    'credential in URL': re.compile(rb'https?://[^/\s:@]+:[^/\s@]{4,}@'),
}


def allowed(rel: Path, word_ids: set[str] | None = None) -> bool:
    p = rel.parts
    if not p or rel.is_absolute() or '..' in p:
        return False
    if any(part in SKIP or part.startswith('.env') for part in p):
        return False
    if any(part.lower() in {'funding.yml', 'funding.yaml', 'sponsors', 'sponsorship', 'donations'} for part in p):
        return False
    if rel.suffix.lower() in {'.mdx', '.mdd', '.pem', '.key', '.log', '.zip'}:
        return False
    if len(p) == 1:
        return rel.name in TOP
    if p[0] == 'src':
        return rel.suffix in {'.ts', '.tsx', '.css', '.svg'} or rel.as_posix() in PUBLIC_SOURCE_DATA
    if p[0] == 'scripts':
        return rel.suffix in {'.ts', '.mjs', '.py', '.ps1', '.sh'}
    if p[0] == 'docs':
        return (len(p) == 2 and rel.suffix == '.md') or (len(p) == 3 and p[1] == 'licenses' and rel.suffix in {'.txt', '.md'}) or (
            len(p) == 3 and p[1] == 'assets' and rel.suffix in {'.jpg', '.png', '.gif', '.webp', '.mp4'})
    if p[0] == 'data':
        return len(p) == 2 and p[1] in {'word-atlas.json', 'word-atlas.csv', 'README.md'}
    if p[0] == '.github':
        return rel.as_posix() == '.github/PULL_REQUEST_TEMPLATE.md' or (
            len(p) == 3 and p[1] == 'ISSUE_TEMPLATE' and rel.suffix == '.md') or rel.as_posix() in {
                '.github/workflows/check.yml', '.github/workflows/pages.yml'}
    if p[0] != 'public':
        return False
    if len(p) == 2:
        return p[1] in {'favicon.svg', 'manifest.webmanifest', 'icon-512.png', 'robots.txt', 'sw.js'}
    if p[1] == 'sfx':
        return len(p) == 3 and rel.suffix in {'.mp3', '.wav'}
    if p[1] == 'scene-audio':
        return len(p) == 4 and p[2] in {'breakfast', 'restaurant', 'transit', 'airport', 'checkout'} and rel.suffix == '.mp3'
    if p[1] == 'brand':
        return len(p) == 3 and rel.suffix in {'.webp', '.jpg', '.png', '.svg'} and not re.search(r'alipay|wechat|weixin|sponsor|donat', rel.stem, re.I)
    if p[1] == 'atlas':
        if p[2:] == ('index.json',):
            return True
        if len(p) == 4 and p[2] == 'entries':
            return re.fullmatch(r'\d+\.json', p[3]) is not None
        known = word_ids is None or rel.stem in word_ids
        if len(p) == 4 and p[2] in {'img', 'thumb'}:
            return known and rel.suffix == '.webp'
        if len(p) == 5 and p[2] == 'audio' and p[3] in {'uk', 'us', 'ex', 'ex2'}:
            return known and rel.suffix == '.mp3'
    return False


def candidates(root: Path, word_ids: set[str]):
    for directory, dirs, names in os.walk(root, topdown=True, followlinks=False):
        parent = Path(directory)
        dirs[:] = sorted(d for d in dirs if d not in SKIP and not d.startswith('.env') and
                         not (parent / d).is_symlink() and not getattr(parent / d, 'is_junction', lambda: False)() and
                         (parent != root or d in TREES))
        for name in sorted(names):
            file = parent / name
            if file.is_symlink():
                continue
            rel = file.relative_to(root)
            if allowed(rel, word_ids):
                yield rel, file


def json_problems(data: bytes) -> list[str]:
    try:
        value = json.loads(data)
    except (ValueError, UnicodeDecodeError):
        return ['invalid JSON']
    if not isinstance(value, dict):
        return []
    if value.get('app') == 'word-atlas' and isinstance(value.get('progress'), dict):
        return ['personal learning backup']
    if value.get('version') == 2 and 'datasetId' in value and 'cards' in value:
        return ['personal learning progress']
    if value.get('id') == 'private-' + 'ielts-atlas':
        return ['private vocabulary dataset']
    lines = value.get('lines')
    if isinstance(lines, list) and any(isinstance(line, dict) and {'start', 'end', 'en'} <= line.keys() for line in lines):
        return ['private timed course subtitles']
    return []


def exact_secrets() -> list[bytes]:
    values = []
    for file in filter(None, os.environ.get('ATLAS_SECRET_FILES', '').split(os.pathsep)):
        for line in Path(file).read_text(errors='ignore').splitlines():
            value = line.split('=', 1)[-1].strip()
            if len(value) >= 16 and not value.startswith('http'):
                values.append(value.encode())
    return values


def export_public(root: Path, out: Path) -> dict:
    root, out = root.resolve(), out.resolve()
    if out == root or root in out.parents or out in root.parents:
        raise ValueError('Output must be outside the source tree and cannot be its ancestor.')
    if out.exists():
        raise ValueError('Output already exists. Choose a new directory; existing files are never removed.')
    index = json.loads((root / 'public/atlas/index.json').read_text(encoding='utf-8-sig'))
    word_ids = {row[0] for row in index['words']}
    files, problems = [], []
    secrets = exact_secrets()
    # Preflight every selected file before creating the exported tree.
    for rel, file in candidates(root, word_ids):
        data = file.read_bytes()
        hits = []
        if file.suffix in TEXT:
            hits.extend(label for label, pattern in PATTERNS.items() if pattern.search(data))
            if any(secret in data for secret in secrets):
                hits.append('exact secret match')
            if file.suffix == '.json':
                hits.extend(json_problems(data))
        if hits:
            problems.append(f'{rel.as_posix()}: {", ".join(hits)}')
        files.append({'path': rel.as_posix(), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
    names = {item['path'] for item in files}
    problems.extend(f'{name}: required runtime file missing' for name in sorted(REQUIRED - names))
    if problems:
        raise ValueError('Blocked files:\n  ' + '\n  '.join(problems))
    out.parent.mkdir(parents=True, exist_ok=True)
    # Inherit the destination parent's ACL on Windows; tempfile's private ACL
    # would leave the delivered tree unreadable to the user's normal account.
    stage = out.parent / (out.name + '.staging-' + uuid.uuid4().hex)
    stage.mkdir(mode=0o755)
    try:
        for item in files:
            rel = Path(item['path'])
            source = root / rel
            data = source.read_bytes()
            if source.is_symlink() or hashlib.sha256(data).hexdigest() != item['sha256']:
                raise ValueError(f'Source changed while exporting: {item["path"]}')
            destination = stage / rel
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(data)
        manifest = {'exporter': 'reflux-public-v2', 'files': len(files), 'bytes': sum(item['bytes'] for item in files), 'items': files}
        (stage / 'PUBLIC_MANIFEST.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding='utf-8')
        if out.exists():
            raise ValueError('Output appeared while exporting; refusing to replace it.')
        stage.rename(out)
        return {'out': str(out), 'files': manifest['files'], 'MiB': round(manifest['bytes'] / 1024**2, 2)}
    finally:
        if stage.exists():
            if stage.resolve().parent != out.parent or stage.is_symlink() or getattr(stage, 'is_junction', lambda: False)() or not stage.name.startswith(out.name + '.staging-'):
                raise ValueError('Unsafe temporary directory; refusing cleanup.')
            shutil.rmtree(stage)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(export_public(ROOT, Path(args.out)), ensure_ascii=False))
        return 0
    except (ValueError, OSError) as error:
        print(str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
