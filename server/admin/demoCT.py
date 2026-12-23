"""Generate three synthetic plate volumes from geometry alone. No file or patient inputs."""
import io
import sys
from zipfile import ZIP_DEFLATED, ZipFile
import numpy as np
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import CTImageStorage, ExplicitVRLittleEndian

samples = [('A', 'Original Hole', 6), ('B', 'Large Hole', 9), ('C', 'Small Hole', 4)]
output = io.BytesIO()
y, x = np.mgrid[:44, :88]
x, y = (x - 43.5) * 1.2, (y - 21.5) * 0.8
outline = (abs(x) < 48) & (abs(y) < 16 - 6 * np.clip((abs(x) - 18) / 14, 0, 1))
with ZipFile(output, 'w', compression=ZIP_DEFLATED) as archive:
    for n, (key, label, radius) in enumerate(samples, 1):
        if key not in sys.argv[1]:
            continue
        plate = outline & (x*x + y*y >= radius*radius)
        for i in range(15):
            meta = FileMetaDataset()
            meta.TransferSyntaxUID = ExplicitVRLittleEndian
            meta.MediaStorageSOPClassUID = CTImageStorage
            meta.MediaStorageSOPInstanceUID = f'2.25.2026122301.{n}.{i+1}'
            ds = FileDataset(None, {}, file_meta=meta, preamble=bytes(128))
            ds.SOPClassUID, ds.SOPInstanceUID = CTImageStorage, meta.MediaStorageSOPInstanceUID
            ds.StudyInstanceUID, ds.SeriesInstanceUID = '2.25.2026122301', f'2.25.2026122301.{n}'
            ds.FrameOfReferenceUID = '2.25.2026122302'
            ds.PatientName, ds.PatientID = 'SYNTHETIC^TEST', 'TEST-PLATE-03'
            ds.Modality, ds.SeriesDescription = 'CT', f'{key} - {label}'
            ds.StudyDescription, ds.Manufacturer = 'NONCLINICAL SYNTHETIC TEST PLATES', 'Synthetic'
            ds.StudyDate, ds.StudyTime = '20261223', '090000'
            ds.Rows, ds.Columns = 44, 88
            ds.SamplesPerPixel, ds.PhotometricInterpretation = 1, 'MONOCHROME2'
            ds.BitsAllocated, ds.BitsStored, ds.HighBit, ds.PixelRepresentation = 16, 16, 15, 1
            ds.ImageOrientationPatient = [1, 0, 0, 0, 1, 0]
            ds.ImagePositionPatient = [-52.2, -17.2, round((i-7)*1.6, 1)]
            ds.PixelSpacing, ds.SliceThickness = [0.8, 1.2], 1.6
            ds.InstanceNumber, ds.SeriesNumber = i+1, n
            ds.RescaleIntercept, ds.RescaleSlope = 0, 1
            ds.WindowCenter, ds.WindowWidth = 100, 2200
            ds.PixelData = np.where(plate & (5 <= i <= 9), 950, -1000).astype('<i2').tobytes()
            buf = io.BytesIO()
            ds.save_as(buf, enforce_file_format=True)
            archive.writestr(f'CT-{key}/IM{i+1:04d}.dcm', buf.getvalue())
sys.stdout.buffer.write(output.getvalue())
