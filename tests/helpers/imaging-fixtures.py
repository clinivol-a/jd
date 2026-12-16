"""Deterministic synthetic acquisition files for transport/index tests; never clinical results."""
import sys, json, zipfile
from pathlib import Path
import numpy as np
import nibabel as nib
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, CTImageStorage

out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
acceptance='--acceptance-37mb' in sys.argv
count=64 if acceptance else int(sys.argv[2]) if len(sys.argv)>2 else 8
rows=512 if count>=60 else 64
rng=np.random.default_rng(1884)
paths=[]
for i in range(count):
    meta=FileMetaDataset();meta.TransferSyntaxUID=ExplicitVRLittleEndian;meta.MediaStorageSOPClassUID=CTImageStorage;meta.MediaStorageSOPInstanceUID='2.25.188400000000'+str(i+1)
    d=FileDataset(None,{},file_meta=meta,preamble=b'\0'*128)
    d.SOPClassUID=CTImageStorage;d.SOPInstanceUID=meta.MediaStorageSOPInstanceUID;d.PatientID='SYNTHETIC-PIPELINE';d.PatientName='SYNTHETIC^PIPELINE';d.StudyInstanceUID='2.25.188400000001';d.SeriesInstanceUID='2.25.188400000002';d.FrameOfReferenceUID='2.25.188400000003';d.Modality='CT';d.SeriesDescription='Synthetic CT pipeline';d.StudyDate='20261202';d.SeriesNumber=1;d.InstanceNumber=i+1
    d.ImageOrientationPatient=[1,0,0,0,1,0];d.ImagePositionPatient=[0,0,i*1.25];d.PixelSpacing=[.75,.75];d.SliceThickness=1.25
    d.Rows=rows;d.Columns=rows;d.SamplesPerPixel=1;d.PhotometricInterpretation='MONOCHROME2';d.BitsAllocated=16;d.BitsStored=16;d.HighBit=15;d.PixelRepresentation=1;d.RescaleSlope=1;d.RescaleIntercept=0;d.WindowCenter=100;d.WindowWidth=1600
    if '--toolbar' in sys.argv:
        # A non-clinical solid with a closed central void on every axial slice.
        region=np.full((rows,rows),-1000,dtype='<i2')
        region[8:-8,8:-8]=1200
        region[28:36,28:36]=-1000
        d.PixelData=region.tobytes()
    else:
        d.PixelData=rng.integers(-1000,1800,(rows,rows),dtype='<i2').tobytes()
    path=out/f'reversed-{count-i:04d}.dcm';d.save_as(path,enforce_file_format=True);paths.append(path)
with zipfile.ZipFile(out/'complete-series.zip','w',compression=zipfile.ZIP_STORED) as z:
    for path in paths:z.write(path,'study/series/'+path.name)
if acceptance:
    from copy import deepcopy
    target=out/'multi-series-37.1MB.zip'
    with zipfile.ZipFile(target,'w',compression=zipfile.ZIP_STORED) as archive:
        for path in paths:archive.write(path,'study/primary/'+path.name)
        for i in range(4):
            other=deepcopy(d);other.StudyInstanceUID='2.25.188400000011';other.SeriesInstanceUID='2.25.188400000012';other.SeriesDescription='Synthetic second study';other.SOPInstanceUID='2.25.188400000020'+str(i+1);other.file_meta.MediaStorageSOPInstanceUID=other.SOPInstanceUID;other.ImagePositionPatient=[0,0,i*1.25];other.InstanceNumber=i+1
            path=out/f'second-{4-i}.dcm';other.save_as(path,enforce_file_format=True);archive.write(path,'study/second/'+path.name)
    name='README-SYNTHETIC.txt';padding=37_100_000-target.stat().st_size-76-2*len(name)
    assert padding>100
    prefix=b'Synthetic transport acceptance data only.\n'
    with zipfile.ZipFile(target,'a',compression=zipfile.ZIP_STORED) as archive:archive.writestr(name,prefix+b' '*(padding-len(prefix)))
    assert target.stat().st_size==37_100_000
with zipfile.ZipFile(out/'unsafe-path.zip','w') as z:z.writestr('../outside.dcm',b'unsafe')
(out/'corrupt.zip').write_bytes(b'PK\x03\x04broken')
data=np.arange(48*40*12,dtype=np.float32).reshape((48,40,12))
image=nib.Nifti1Image(data,np.diag([-1.,-1.,1.25,1.]));image.set_qform(image.affine,code=1);image.set_sform(image.affine,code=1)
nib.save(image,out/'volume.nii');nib.save(image,out/'volume.nii.gz')
from PIL import Image
from pypdf import PdfWriter
Image.new('RGB',(8,8),'white').save(out/'valid.png')
pdf=PdfWriter();pdf.add_blank_page(width=100,height=100)
with open(out/'valid.pdf','wb') as stream:pdf.write(stream)
print(json.dumps({'dicomCount':count,'zipBytes':(out/'complete-series.zip').stat().st_size,'shape':[rows,rows,count]}))
