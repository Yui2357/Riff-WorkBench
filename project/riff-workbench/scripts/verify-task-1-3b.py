"""Run the requested clean checks and keep exact stdout, exit codes, and timings."""
import json, re, subprocess, time
from datetime import datetime, timezone
from pathlib import Path
root = Path(__file__).resolve().parents[1]
out = root / 'qa' / 'task-1-3b'
out.mkdir(parents=True, exist_ok=True)
results = []
for command, name in [('npm ci', 'clean-ci'), ('npm run typecheck', 'clean-typecheck'), ('npm test', 'clean-tests'), ('npm run build', 'clean-build')]:
    start = time.perf_counter()
    p = subprocess.run(command.split(), cwd=root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    (out / (name + '.txt')).write_text(p.stdout)
    count = re.search(r'Tests\s+(?:(\d+) failed \| )?(\d+) passed', p.stdout)
    results.append({'command': command, 'exitCode': p.returncode, 'durationSeconds': round(time.perf_counter() - start, 3), 'passedTests': int(count[2]) if count else None, 'failedTests': int(count[1] or 0) if count else None, 'log': name + '.txt'})
    print(json.dumps(results[-1]), flush=True)
    (out / 'command-results.json').write_text(json.dumps({'at': datetime.now(timezone.utc).isoformat(), 'node': subprocess.check_output(['node', '--version'], text=True).strip(), 'npm': subprocess.check_output(['npm', '--version'], text=True).strip(), 'results': results}, indent=2))
    if p.returncode:
        raise SystemExit(p.returncode)
