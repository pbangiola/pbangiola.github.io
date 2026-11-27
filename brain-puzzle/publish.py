"""Split a self-contained build into the Pages viewer and its mesh payload."""
import base64
import re
from pathlib import Path

viewer = Path("Brain_Puzzle.html").read_text()
marker = re.compile(r'(<script type="application/octet-stream" id="full-geometry">)([A-Za-z0-9+/=]+)(</script>)')
match = marker.search(viewer)
if not match:
    raise ValueError("The standalone build is missing its export geometry.")
Path("full-geometry.bin.gz").write_bytes(base64.b64decode(match.group(2), validate=True))
# The data-src attribute makes the export payload lazy on the hosted page.
viewer = marker.sub('<script type="application/octet-stream" id="full-geometry" data-src="full-geometry.bin.gz"></script>', viewer, count=1)
Path("viewer.html").write_text(viewer)
