"""Inspect the exact Pages artifact and version local asset URLs. No deployment."""
import argparse
import hashlib
from pathlib import Path
import re
from production_data import ROOT, read, require, validate_bundle

FILES = {'index.html', 'credits.html', 'css/style.css', 'licenses/pvpoke-MIT.txt',
         'js/main.js', 'js/app.js', 'js/auth.js', 'js/data.js', 'js/quiz.js', 'js/timer.js',
         'js/settings.js', 'js/storage.js', 'js/credits.js',
         'data/moves.json', 'data/moves_previous.json', 'data/changed_moves.json', 'data/release.json'}


def inspect(folder):
    actual = set()
    for path in folder.rglob('*'):
        require(not path.is_symlink(), 'artifact symlink: ' + path.name)
        if path.is_file():
            require(path.stat().st_nlink == 1, 'artifact hard link: ' + path.name)
            actual.add(path.relative_to(folder).as_posix())
    require(actual == FILES, 'unexpected/missing artifact files: ' + str(sorted(actual ^ FILES)))
    validate_bundle(folder / 'data')
    for name in actual:
        text = (folder / name).read_text(encoding='utf-8')
        require(not re.search(r'(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)', text), 'possible credential: ' + name)
        require(not re.search(r'[A-Za-z]:[/\\](?:Users|home)[/\\]', text), 'local user path: ' + name)
        require('WatWowMap' not in text and 'research/' not in text, 'unapproved artifact dependency: ' + name)
    license_text = (folder / 'licenses/pvpoke-MIT.txt').read_text(encoding='utf-8')
    require('Copyright (c) 2019 pvpoke' in license_text and 'Permission is hereby granted' in license_text and 'THE SOFTWARE IS PROVIDED "AS IS"' in license_text, 'MIT notice missing')
    require('demo-moves.json' not in (folder / 'js/data.js').read_text(encoding='utf-8'), 'demo fallback')
    return sorted(actual)


def prepare(folder):
    """Run only on the runner checkout after validation, never against remote state.

    One digest versions the whole JS import graph and CSS, including static imports.
    Data files use no-store + a hashed release manifest rather than asset caching.
    """
    inspect(folder)
    assets = sorted(p for p in folder.rglob('*') if p.suffix in ('.html', '.js', '.css'))
    content = {p: re.sub(r'\?v=[0-9a-f]{64}', '', p.read_text(encoding='utf-8')) for p in assets}
    version = hashlib.sha256(''.join(p.relative_to(folder).as_posix() + '\n' + content[p] for p in assets).encode('utf-8')).hexdigest()
    for path, text in content.items():
        # Only relative stylesheet/module URLs; never external links or JSON URLs.
        text = re.sub(r'([\'\"])(\.{1,2}/[^\'\"?]+\.(?:js|css))\1',
                      lambda m: m[1] + m[2] + '?v=' + version + m[1], text)
        path.write_text(text, encoding='utf-8')
    inspect(folder)
    return version


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--folder', type=Path, default=ROOT / 'app')
    parser.add_argument('--prepare', action='store_true')
    args = parser.parse_args()
    try:
        if args.prepare:
            print('Asset version: ' + prepare(args.folder))
        print('\n'.join(inspect(args.folder)))
    except (ValueError, OSError, KeyError, TypeError) as error:
        parser.exit(1, 'Artifact rejected: ' + str(error) + '\n')
