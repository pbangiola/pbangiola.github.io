import csv
import gzip
import json
import re
import struct
from pathlib import Path

import nibabel as nib
import numpy as np
from nibabel.processing import resample_from_to
from scipy import ndimage as ndi
from scipy.io import loadmat
from skimage.measure import marching_cubes
import trimesh

grid = nib.load("cortex.nii.gz")
shape = grid.shape[:3]
target = shape, grid.affine
affine = grid.affine
coords = np.indices(shape, sparse=True)
height = coords[2] + affine[2, 3]

def fixed_volume(image):
    return np.asarray(resample_from_to(image, target, order=0).dataobj)

regions = []
partition = np.zeros(shape, np.uint16)

def add(name, code, group, side, mask, source, minimum=6, reserve_only=False):
    bounds = ndi.find_objects(mask, max_label=1)[0] if mask.any() else None
    if bounds is None:
        raise ValueError(f"Empty parcel: {code}")
    local = mask[bounds]
    labels, count = ndi.label(local, ndi.generate_binary_structure(3, 1))
    counts = np.bincount(labels.ravel())
    counts[0] = 0
    keep = (counts >= minimum) | (counts == counts.max())
    clean = keep[labels]
    offset = np.array([axis.start for axis in bounds])
    region = dict(name=name, code=code, group=group, side=side, source=source,
                  voxels=int(clean.sum()), components=int(keep.sum()))
    idx = len(regions) + 1
    assert not np.any(partition[bounds][clean])
    partition[bounds][clean] = idx if not reserve_only else np.iinfo(partition.dtype).max
    if reserve_only:
        return
    padded = np.pad(clean, 2).astype(np.float32)
    # The binary half-voxel contour preserves the interface of large shared faces.
    for sigma in (0, .45, .60):
        scalar = ndi.gaussian_filter(padded,sigma) if sigma else padded
        vertices, faces, _, _ = marching_cubes(scalar, .499, allow_degenerate=False)
        vertices = nib.affines.apply_affine(affine, vertices + offset - 2)
        model = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
        model.fix_normals(multibody=True)
        if model.is_watertight and model.is_winding_consistent and model.volume > 0:
            break
    else:
        raise ValueError(f"Open, misoriented or empty mesh: {code}")
    if sigma:
        print("Smoothed ambiguous contour:",code,sigma,flush=True)
    # Each piece has its own closed mesh and the assembled positions use MNI RAS.
    region.update(vertices=len(model.vertices), faces=len(model.faces),
                  center=model.bounds.mean(axis=0).round(2).tolist())
    regions.append(region)
    geodata.write(model.vertices.astype("<f4").tobytes())
    geodata.write(model.faces.astype("<u4").tobytes())

def cortical_group(idx):
    if idx in {17,18,39,40,41,48,49,50}: return "Insula"
    if idx in {6,7,8,9,10,23,32,47,67}: return "Limbic cortex"
    if idx in {2,11,19,20,21,22,43,45,58,59,60,61,62,66}: return "Occipital lobe"
    if idx in {33,34,35,36,37,38,44,51,52,73,74,75}: return "Temporal lobe"
    if idx in {25,26,27,28,30,56,57,68,72}: return "Parietal lobe"
    return "Frontal lobe"

def tian_group(code):
    if re.search(r"CAU|PUT|GP|NAc", code): return "Basal ganglia"
    if "THA" in code: return "Thalamus"
    if "AMY" in code: return "Amygdala"
    return "Hippocampus"

def tian_name(code):
    key = code.rsplit("-",1)[0]
    return {"pGP":"Posterior globus pallidus","aGP":"Anterior globus pallidus",
            "lAMY":"Lateral amygdala","mAMY":"Medial amygdala",
            "NAc-core":"Nucleus accumbens core","NAc-shell":"Nucleus accumbens shell"}.get(key,
            key.replace("THA","Thalamus").replace("HIP","Hippocampus").replace("PUT","Putamen")
            .replace("CAU","Caudate").replace("-"," · ",1))

with gzip.open("geometry.bin.gz","wb",compresslevel=6) as geodata:
    ox = fixed_volume(nib.load("in-ox.nii.gz"))
    cereb = fixed_volume(nib.load("in-cereb.nii"))
    tian = nib.load("tian.nii.gz")
    probs = np.asanyarray(tian.dataobj)
    best = np.where(probs.max(axis=3)>0,probs.argmax(axis=3)+1,0).astype(np.uint8)
    tmask = fixed_volume(nib.Nifti1Image(best,tian.affine))
    labels = Path("in-tianlabels").read_text().split()
    mat_labels = loadmat("tianregions.mat",simplify_cells=True)["region_names"]
    assert [name.replace("-","_") for name in labels] == list(mat_labels)
    for idx, code in enumerate(labels,1):
        side = "Left" if code.endswith("lh") else "Right"
        add(tian_name(code),code,tian_group(code),side,tmask==idx,"Tian S4",minimum=4)
    for row in csv.DictReader(Path("in-cerebtsv").open(),delimiter="\t"):
        idx = int(row["index"])
        key, name = row["name"].split("_",1)
        name = {"I_IV":"I–IV","CrusI":"Crus I","CrusII":"Crus II"}.get(name,name)
        if idx <= 28:
            group = "Cerebellar lobules"
            name = ("Vermis " if key == "Vermis" else "Lobule ") + name
        else:
            group = "Cerebellar nuclei"
            name += " nucleus"
        add(name,f"CB-{row['name']}",group,key,(cereb==idx)&(partition==0),
            "Diedrichsen",minimum=4)
    stem = (ox==8)&(partition==0)
    for name,lo,hi in [("Midbrain",-21,5),("Pons",-47,-21),("Medulla",-72,-47)]:
        add(name,f"BS-{name}","Brainstem","Midline",stem&(height>=lo)&(height<hi),
            "Harvard–Oxford · approximate cuts")
    print("Internal and hindbrain pieces:",len(regions),flush=True)
    data = np.load("cortex-winners.npz")
    cortex, peak, total = (data[k] for k in ("label","peak","total"))
    visible = ((total>=.50)|((total>=.25)&np.isin(ox,[2,13]))) & (partition==0)
    # Reserve high-probability cortical voxels where the independently sourced
    # cortical and cerebral white-matter atlases overlap.
    white = np.isin(ox,[1,12])
    visible &= ~white | (peak>=.45)
    for idx,row in enumerate(csv.DictReader(Path("cortex.csv").open()),1):
        key = row["labels"]
        side = "Left" if key.startswith("L_") else "Right"
        local = (idx-1)%74+1
        local += local >= 42
        channel = local + (75 if side == "Right" else 0)
        if local == 75:
            assert key.endswith("S_temporal_transverse") or key.endswith("Unknown"),key
        group = cortical_group(local)
        name = re.sub(r"\s*\((left|right)\)$","",row["label_descriptions"]).strip()
        if not np.any((cortex==channel)&visible):
            print("Omitted empty cortical channel:",idx,key,flush=True)
            continue
        # Preserve the space occupied by standalone sulcal parcels so
        # the white-matter pieces do not fill the exposed grooves.
        reserve_only = key[2:].startswith(("S_", "Lat_Fis-"))
        add(name,key,group,side,(cortex==channel)&visible,"Destrieux",reserve_only=reserve_only)
    for idx,side in [(1,"Left"),(12,"Right")]:
        add("Cerebral white-matter core", "WM-"+side,"White matter",side,
            (ox==idx)&(partition==0),"Harvard–Oxford",minimum=24)
Path("regions.json").write_text(json.dumps(regions,ensure_ascii=False,separators=(",",":")))
with Path("manifest.csv").open("w",newline="") as f:
    columns = ["code","name","group","side","source","voxels","components","vertices","faces","center"]
    writer = csv.DictWriter(f,fieldnames=columns, lineterminator="\n")
    writer.writeheader()
    writer.writerows(regions)
print(len(regions),"pieces,",sum(r["faces"] for r in regions),"triangles,",sum(r["voxels"] for r in regions),"mm3",flush=True)
