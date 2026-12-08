# -*- coding: utf-8 -*-
"""Deterministic synthetic CT phantom for interface acceptance, never patient data."""
from pathlib import Path
import sys, zipfile
import numpy as np
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, CTImageStorage

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
size, depth = 128, 48
yy, xx = np.mgrid[:size, :size]
paths = []
for index in range(depth):
    z = (index - (depth - 1) / 2) / 27
    radius = ((xx - 63.5) / 44) ** 2 + ((yy - 63.5) / 53) ** 2 + z ** 2
    pixels = np.full((size, size), -1000, dtype=np.int16)
    pixels[radius < 1] = 40
    shell = (radius > 0.82) & (radius < 1)
    pixels[shell] = (850 + 90 * np.sin(xx[shell] / 5)).astype(np.int16)
    # Three internal reference objects make cross-plane position changes visible.
    pixels[((xx - 51) ** 2 + (yy - 60) ** 2 < 7 ** 2) & (abs(z) < .65)] = 300
    pixels[((xx - 76) ** 2 + (yy - 60) ** 2 < 7 ** 2) & (abs(z) < .65)] = 300
    pixels[((xx - 64) ** 2 + (yy - 82) ** 2 < 8 ** 2) & (abs(z) < .55)] = 650
    meta = FileMetaDataset()
    meta.TransferSyntaxUID = ExplicitVRLittleEndian
    meta.MediaStorageSOPClassUID = CTImageStorage
    meta.MediaStorageSOPInstanceUID = '2.25.202612020500.' + str(index + 1)
    path = out / ('phantom-%03d.dcm' % (depth - index))
    ds = FileDataset(str(path), {}, file_meta=meta, preamble=b'\0' * 128)
    ds.SOPClassUID, ds.SOPInstanceUID = CTImageStorage, meta.MediaStorageSOPInstanceUID
    ds.StudyInstanceUID, ds.SeriesInstanceUID = '2.25.2026120205', '2.25.202612020501'
    ds.PatientName, ds.PatientID = 'PHANTOM^DOCTOR_DEMO', 'SYNTHETIC-DOCTOR-05'
    ds.Modality, ds.SeriesDescription = 'CT', 'Synthetic CT phantom'
    ds.StudyDate, ds.StudyTime = '20261202', '090000'
    ds.Rows, ds.Columns = size, size
    ds.SamplesPerPixel, ds.PhotometricInterpretation = 1, 'MONOCHROME2'
    ds.BitsAllocated, ds.BitsStored, ds.HighBit, ds.PixelRepresentation = 16, 16, 15, 1
    ds.ImageOrientationPatient, ds.ImagePositionPatient = [1, 0, 0, 0, 1, 0], [0, 0, index * 1.2]
    ds.PixelSpacing, ds.SliceThickness = [0.8, 0.8], 1.2
    ds.InstanceNumber, ds.SeriesNumber = index + 1, 1
    ds.RescaleIntercept, ds.RescaleSlope = 0, 1
    ds.WindowCenter, ds.WindowWidth = 300, 1600
    ds.PixelData = pixels.tobytes()
    ds.save_as(path, enforce_file_format=True)
    paths.append(path)
with zipfile.ZipFile(out / 'complete-series.zip', 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    for path in paths:
        archive.write(path, 'synthetic-phantom/' + path.name)
print('Synthetic CT phantom: 128 x 128 x 48; no patient information.')
