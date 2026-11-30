"""Verify every backed-up byte and the pristine v0.3.0 project. No network required."""
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / 'integrity' / 'MANIFEST.json').read_text())
errors = []
for row in manifest['files']:
    path = root / row['path']
    if not path.is_file():
        errors.append('Missing: ' + row['path'])
    elif path.stat().st_size != row['bytes'] or hashlib.sha256(path.read_bytes()).hexdigest() != row['sha256']:
        errors.append('Changed: ' + row['path'])
for path in root.rglob('*.zip'):
    try:
        with ZipFile(path) as archive:
            bad = archive.testzip()
            if bad:
                errors.append(f'CRC: {path.relative_to(root)} / {bad}')
    except Exception as exc:
        errors.append(f'ZIP: {path.relative_to(root)} / {exc}')
base = root / 'archives' / 'riff-workbench-task-1-3a.zip'
source_files = 0
with ZipFile(base) as archive:
    for name in archive.namelist():
        if name.endswith('/'):
            continue
        source_files += 1
        path = root / 'project' / name
        if not path.is_file() or path.read_bytes() != archive.read(name):
            errors.append('Pristine source mismatch: ' + name)
print(json.dumps({'manifestFilesChecked':len(manifest['files']),'canonicalSourceFilesChecked':source_files,'errors':errors,'ok':not errors},ensure_ascii=False,indent=2))
raise SystemExit(1 if errors else 0)
