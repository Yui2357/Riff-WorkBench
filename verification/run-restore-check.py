"""Reproduce the Node 24 checks without altering the backed-up source files."""
import hashlib, json, re, subprocess, sys, time
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile
root = Path(__file__).resolve().parents[1]
project = root / 'project' / 'riff-workbench'
out = Path(__file__).resolve().parent
archive = root / 'archives' / 'riff-workbench-task-1-3a.zip'
def verify_source():
    with ZipFile(archive) as z:
        for name in z.namelist():
            if name.endswith('/'): continue
            p = root / 'project' / name
            if not p.is_file() or p.read_bytes() != z.read(name): raise RuntimeError('Source mismatch: ' + name)
        return sum(not n.endswith('/') for n in z.namelist())
results = {'note': 'This is a new backup restore check; historical logs in project/qa are preserved unchanged.', 'startedAtUTC': datetime.now(timezone.utc).isoformat(), 'node': subprocess.check_output(['node', '--version'], text=True).strip(), 'npm': subprocess.check_output(['npm', '--version'], text=True, stderr=subprocess.DEVNULL).strip(), 'sourceFilesVerifiedBefore': verify_source(), 'commands': []}
for command, log in [('npm ci','restore-ci.txt'),('npm run typecheck','restore-typecheck.txt'),('npm test','restore-tests.txt'),('npm run build','restore-build.txt')]:
    start = time.perf_counter()
    p = subprocess.run(command.split(), cwd=project, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    (out / log).write_text(p.stdout)
    m = re.search(r'Tests\s+(?:(\d+) failed \| )?(\d+) passed', p.stdout)
    row = {'command':command,'exitCode':p.returncode,'seconds':round(time.perf_counter()-start,3),'passed':int(m[2]) if m else None,'failed':int(m[1] or 0) if m else None,'log':log}
    results['commands'].append(row)
    (out/'restore-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
    print(json.dumps(row),flush=True)
    if p.returncode: raise SystemExit(p.returncode)
results['sourceFilesVerifiedAfter'] = verify_source()
results['finishedAtUTC'] = datetime.now(timezone.utc).isoformat()
(out/'restore-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
print('Restored source unchanged:',results['sourceFilesVerifiedAfter'],flush=True)
