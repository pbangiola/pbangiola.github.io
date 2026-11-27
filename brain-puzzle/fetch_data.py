"""Download the atlas inputs used to make the original puzzle."""
from pathlib import Path
from urllib.request import urlopen
from shutil import copyfileobj

CANLAB = "https://raw.githubusercontent.com/canlab/Neuroimaging_Pattern_Masks/master/Atlases_and_parcellations/"
DESTRIEUX = CANLAB + "2009_destrieux/"
TIAN = CANLAB + "2020_Tian_subcortical_v1.1/"
CEREBELLUM = "https://raw.githubusercontent.com/DiedrichsenLab/cerebellar_atlases/master/Diedrichsen_2009/"
TEMPLATEFLOW = "https://templateflow.s3.amazonaws.com/tpl-MNI152NLin6Asym/"
DATA = {
    "cortex.nii.gz": DESTRIEUX + "destrieux_MNI152NLin6Asym.nii.gz",
    "cortex.csv": DESTRIEUX + "destrieux_labels.csv",
    "tian.nii.gz": TIAN + "Tian_3T_S4_MNI152NLin6Asym_probability_maps.nii.gz",
    "tianregions.mat": TIAN + "tian_3t_fsl6_atlas_regions.mat",
    "in-tianlabels": "https://raw.githubusercontent.com/yetianmed/subcortex/master/Group-Parcellation/3T/Subcortex-Only/Tian_Subcortex_S4_3T_label.txt",
    "in-cereb.nii": CEREBELLUM + "atl-Anatom_space-MNI_dseg.nii",
    "in-cerebtsv": CEREBELLUM + "atl-Anatom.tsv",
    "in-ox.nii.gz": TEMPLATEFLOW + "tpl-MNI152NLin6Asym_res-01_atlas-HOSPA_desc-th25_dseg.nii.gz",
}

for name, url in DATA.items():
    partial = Path(name + ".part")
    print(f"Downloading {name}", flush=True)
    with urlopen(url, timeout=60) as response, partial.open("wb") as output:
        copyfileobj(response, output)
    partial.replace(name)
