# Brain Puzzle

An interactive, offline 3D brain puzzle with 241 pieces. Lift out lobes or individual anatomical regions, return them from the tray, and export STLs.

Open the [hosted viewer](https://pbangiola.github.io/brain-puzzle/viewer.html) in a recent WebGL 2 browser. The hosted version loads the full-resolution export geometry on demand. The build instructions below also produce a standalone HTML file that runs offline without Blender. [Piece_Index.csv](Piece_Index.csv) lists the parts.

- In **Lobes & groups** mode, select a lobe or deep structure group. Use **Lift out** and **Put back** to take the assembly apart and reassemble it.
- Choose **Individual pieces**, search for a named region, or use **Deep view** to reveal structures inside the cortex and white matter.
- Export an individual STL, a group, or all 241 pieces in common MNI152NLin6Asym RAS millimeter coordinates. The on-screen model uses a simplified mesh and exports use the original mesh.

The closed meshes describe anatomy. Some parts have disconnected islands, and the midbrain, pons, and medulla are approximate cuts. A physical puzzle still needs tolerances, connectors, and a collision-checked removal sequence.

## Rebuild

Run these commands from the project root with Python 3.12 and Node.js. The fetch script retrieves third-party atlas data from the original providers.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm install
python fetch_data.py
python cortical_labels.py
python mesh.py
python reduce.py
npm run bundle
python pack.py
cp manifest.csv Piece_Index.csv
```

The cortex and deep nuclei are assigned by highest voxel probability inside their respective masks. The build resolves overlapping labels in a common 1 mm voxel grid, generates closed meshes, and packages a simplified preview alongside full-resolution STL export data. Run `python publish.py` to split the generated HTML into the viewer and mesh payload used on GitHub Pages.

## Data and software credits

- **Cortex** uses the CANlab volumetric projection of the Destrieux atlas. Destrieux C, Fischl B, Dale A, Halgren E (2010). *Automatic parcellation of human cortical gyri and sulci using standard anatomical nomenclature.* [Paper](https://doi.org/10.1016/j.neuroimage.2010.06.010) · [CANlab data and methods](https://github.com/canlab/Neuroimaging_Pattern_Masks/tree/master/Atlases_and_parcellations/2009_destrieux)
- **Deep cerebral nuclei** use Tian Scale IV, the Melbourne Subcortex Atlas, in CANlab’s probabilistic rebuild. Tian Y, Margulies DS, Breakspear M, Zalesky A (2020). *Topographic organization of the human subcortex unveiled with functional connectivity gradients.* [Paper](https://doi.org/10.1038/s41593-020-00711-6) · [Upstream atlas and license](https://github.com/yetianmed/subcortex) · [CANlab data and methods](https://github.com/canlab/Neuroimaging_Pattern_Masks/tree/master/Atlases_and_parcellations/2020_Tian_subcortical_v1.1)
- **White matter and whole brainstem** use the Harvard–Oxford subcortical atlas (25% threshold), as distributed by [TemplateFlow](https://github.com/templateflow/tpl-MNI152NLin6Asym). [FSL atlas documentation](https://fsl.fmrib.ox.ac.uk/fsl/docs/other/datasets.html)
- **Cerebellar lobules and deep nuclei** use the Diedrichsen Lab anatomical MNI parcellation. Diedrichsen J, Balsters JH, Flavell J, Cussans E, Ramnani N (2009). *A probabilistic MR atlas of the human cerebellum.* [Paper](https://doi.org/10.1016/j.neuroimage.2009.01.045) · [Atlas data](https://github.com/DiedrichsenLab/cerebellar_atlases/tree/master/Diedrichsen_2009)
- The browser viewer bundles [Three.js](https://github.com/mrdoob/three.js) and [fflate](https://github.com/101arrowz/fflate). The atlas data retain their upstream terms.
