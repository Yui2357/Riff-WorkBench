"""Restore indexed historical working files from deduplicated backup contents."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
index = json.loads((root/'history/WORKSPACE_SNAPSHOT_INDEX.json').read_text())
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--tree', choices=['ALL', *index['trees']], required=True)
parser.add_argument('--destination', type=Path, required=True)
args = parser.parse_args()
wanted = [r for r in index['files'] if args.tree == 'ALL' or r['source'].startswith(args.tree+'/')]
hashes = {r['sha256'] for r in wanted}
payloads = {}
for folder in ['project', 'deliverables', 'history', 'archives']:
    for path in (root/folder).rglob('*'):
        if not path.is_file() or {'node_modules','dist','__pycache__'}.intersection(path.parts):
            continue
        data = path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        if sha in hashes:
            payloads[sha] = data
        if path.suffix.lower() == '.zip':
            with ZipFile(path) as z:
                for name in z.namelist():
                    if name.endswith('/'):
                        continue
                    data = z.read(name)
                    sha = hashlib.sha256(data).hexdigest()
                    if sha in hashes:
                        payloads[sha] = data
missing = hashes - payloads.keys()
if missing:
    raise SystemExit('Missing byte payloads: ' + ', '.join(sorted(missing)))
for row in wanted:
    rel = Path(row['source'])
    if rel.is_absolute() or '..' in rel.parts:
        raise SystemExit('Invalid relative path')
    path = args.destination / rel
    data = payloads[row['sha256']]
    if path.exists() and (not path.is_file() or path.read_bytes() != data):
        raise SystemExit('Refusing to overwrite differing existing file: ' + str(path))
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(data)
print(json.dumps({'restoredFiles':len(wanted),'tree':args.tree,'destination':str(args.destination.resolve())},indent=2))
