"""Acquire translation provenance and licensing evidence; no publication."""
import json
from phase2_fetch import ROOT, get


def main():
    result = {}
    for repo, branch in [('WatWowMap/pogo-data-generator', 'main'),
                         ('WatWowMap/pogo-translations', 'master')]:
        sha = json.loads(get('https://api.github.com/repos/' + repo + '/commits/' + branch))['sha']
        tree = json.loads(get('https://api.github.com/repos/' + repo + '/git/trees/' + sha + '?recursive=1'))
        paths = [x['path'] for x in tree['tree'] if x['type'] == 'blob']
        folder = ROOT / repo.split('/')[1]
        folder.mkdir(exist_ok=True)
        (folder / 'tree.json').write_text(json.dumps(tree, indent=2), encoding='utf-8')
        chosen = [p for p in paths if p in ['README.md', 'package.json', 'update.js']
                  or ('license' in p.lower() and '/' not in p)
                  or ('translation' in p.lower() and p.endswith('.ts'))]
        for path in chosen:
            target = folder / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(get('https://raw.githubusercontent.com/' + repo + '/' + sha + '/' + path))
        result[repo] = {'revision': sha, 'files': chosen}
    (ROOT / 'upstream-manifest.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
