"""Verify exact APK web payload, keep all production Worker/Worklet files, make web ZIP."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib, json

root = Path(__file__).resolve().parents[1]
dist = root / 'project/riff-workbench/dist'
apk = root / 'android/app/build/outputs/apk/release/app-release.apk'
expected = {p.relative_to(dist).as_posix(): p.read_bytes() for p in dist.rglob('*') if p.is_file()}
assert 'index.html' in expected and 'audio/tuner-capture.js' in expected
assert any('pitch.worker-' in name for name in expected)
assert not any('qa/' in name or 'lab/' in name for name in expected)
with ZipFile(apk) as archive:
    actual = {n[len('assets/riff/'):]: archive.read(n) for n in archive.namelist() if n.startswith('assets/riff/') and not n.endswith('/')}
assert actual == expected, 'APK web assets differ from the web build'
out = root / 'release-output'
out.mkdir(exist_ok=True)
with ZipFile(out / 'RiffWorkbench-web.zip', 'w', ZIP_DEFLATED) as archive:
    for name, content in sorted(expected.items()): archive.writestr(name, content)
(out / 'payload-manifest.json').write_text(json.dumps({n: hashlib.sha256(b).hexdigest() for n, b in sorted(expected.items())}, indent=2) + '\n')
print(f'All {len(expected)} APK web assets exactly match dist; no lab assets.')
