"""Phase 2 public-source snapshot acquisition (standard library only)."""
import hashlib
import json
from pathlib import Path
import urllib.request
from datetime import datetime, timezone
import argparse
import tempfile

ROOT = Path(__file__).resolve().parents[1] / 'research' / 'phase2'


def get(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'GBL-Trainer-Phase2'})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, default=ROOT)
    target = parser.parse_args().output.resolve()
    if target.exists():
        raise ValueError('Output already exists; choose a new snapshot directory: ' + str(target))
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=str(target.parent)) as temp:
        staging = Path(temp) / 'snapshot'
        staging.mkdir()
        acquire(staging)
        # A completed snapshot becomes visible only after every HTTP request succeeds.
        staging.rename(target)


def acquire(root):
    manifest = {'retrievedAt': datetime.now(timezone.utc).isoformat(), 'repositories': {}}
    for repo, branch, key in [('pvpoke/pvpoke', 'master', 'pvpoke'),
                              ('WatWowMap/pogo-data-api', 'main', 'names')]:
        commit = json.loads(get('https://api.github.com/repos/' + repo + '/commits/' + branch))
        sha = commit['sha']
        tree = json.loads(get('https://api.github.com/repos/' + repo + '/git/trees/' + sha + '?recursive=1'))
        folder = root / key
        folder.mkdir(exist_ok=True)
        (folder / 'tree.json').write_text(json.dumps(tree, indent=2), encoding='utf-8')
        (folder / 'commit.json').write_text(json.dumps(commit, indent=2), encoding='utf-8')
        paths = [x['path'] for x in tree['tree'] if x['type'] == 'blob']
        if key == 'pvpoke':
            chosen = [p for p in paths if p in ['src/data/rankings/all/overall/rankings-1500.json',
                       'src/data/gamemaster/moves.json', 'src/js/interface/RankingsInterface.js',
                       'src/js/interface/RankingInterface.js', 'src/js/pokemon/Pokemon.js',
                       'src/js/battle/Battle.js', 'src/modules/config.php',
                       'src/js/pokemon/Move.js', 'src/js/GameMaster.js', 'src/data/gamemaster.json',
                       'src/data/gamemaster.min.json', 'src/rankings.php', 'README.md']
                      or 'license' in p.lower() or ('ja' in p.lower() and 'translation' in p.lower())]
        else:
            chosen = [p for p in paths if p in ['data/v1/moves.json', 'data/v1/translations/en/moves.json',
                       'data/v1/translations/ja/moves.json', 'README.md', 'package.json', 'index.ts']
                      or ('license' in p.lower() and '/' not in p)]
        entry = {'repo': repo, 'revision': sha, 'commitDate': commit['commit']['committer']['date'], 'files': []}
        for path in chosen:
            url = 'https://raw.githubusercontent.com/' + repo + '/' + sha + '/' + path
            raw = get(url)
            target = folder / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
            entry['files'].append({'path': path, 'url': url, 'sha256': hashlib.sha256(raw).hexdigest()})
        manifest['repositories'][key] = entry
        print(key, sha, len(chosen))
    (root / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
