import base64
from pathlib import Path
html=Path('layout.html').read_text().replace('__GEOMETRY__',base64.b64encode(Path('preview.bin.gz').read_bytes()).decode())
html=html.replace('__FULL__',base64.b64encode(Path('geometry.bin.gz').read_bytes()).decode())
html=html.replace('__APP__',Path('viewer.bundle.js').read_text())
license=Path('node_modules/three/LICENSE').read_text()
Path('Brain_Puzzle.html').write_text(html+'\n<!--\n'+license+'\n-->\n')
