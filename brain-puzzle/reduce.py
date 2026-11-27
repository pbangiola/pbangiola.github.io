import gzip
import json
import numpy as np
from pathlib import Path
import fast_simplification

regions=json.loads(Path("regions.json").read_text())
with gzip.open("geometry.bin.gz","rb") as input, gzip.open("preview.bin.gz","wb",compresslevel=6) as output:
    for region in regions:
        p = np.frombuffer(input.read(12*region["vertices"]),"<f4").reshape(-1,3)
        f = np.frombuffer(input.read(12*region["faces"]),"<u4").reshape(-1,3)
        goal=max(180,round(len(f)*.19))
        if len(f)>goal:
            p,f=fast_simplification.simplify(p.astype(np.float64),f.astype(np.int32),
                                              target_count=goal,agg=6)
        region["previewVertices"], region["previewFaces"] = len(p),len(f)
        output.write(p.astype("<f4").tobytes())
        output.write(f.astype("<u4").tobytes())
    assert not input.read(1)
Path("regions.json").write_text(json.dumps(regions,ensure_ascii=False,separators=(",",":")))
print(sum(r["previewFaces"] for r in regions))
