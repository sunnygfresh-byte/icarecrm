from pathlib import Path
import argparse,hashlib,shutil
p=argparse.ArgumentParser();p.add_argument('approved_html',type=Path);p.add_argument('output',type=Path);a=p.parse_args()
assert hashlib.sha256(a.approved_html.read_bytes()).hexdigest()=='cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef','Not the exact approved HTML'
assert not a.output.exists() or (a.output.is_dir() and not any(a.output.iterdir())), 'Use a new empty output folder, never existing production public/'
a.output.mkdir(parents=True,exist_ok=True);shutil.copyfile(a.approved_html,a.output/'index.html');shutil.copyfile(Path(__file__).with_name('preview.headers'),a.output/'_headers')
print('Static preview only. No Functions or backend. Verify headers in hosted environment.')
