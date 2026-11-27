import gzip
import nibabel as nib
import numpy as np

i=nib.load('cortex.nii.gz')
shape=i.shape[:3]
size=np.prod(shape)
peak=np.zeros(size,np.float32)
total=peak.copy()
label=np.zeros(size,np.uint8)
with gzip.open('cortex.nii.gz','rb') as f:
 f.seek(i.dataobj.offset)
 for k in range(i.shape[3]):
  x=np.frombuffer(f.read(int(size)*8),dtype='<f8').astype(np.float32)
  wins=x>peak
  peak[wins]=x[wins]
  label[wins]=k+1
  total+=x
print('cover',[(th,int((peak>=th).sum()),int((total>=th).sum())) for th in [.01,.05,.1,.15,.2,.25,.33,.5]])
print('max total',peak.max(),total.max())
np.savez('cortex-winners.npz', label=label.reshape(shape,order='F'),peak=peak.reshape(shape,order='F'),total=total.reshape(shape,order='F'))
