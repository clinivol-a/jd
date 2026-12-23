"""Opt-in smoke test with the model publisher's public test input, never a user order."""
import sys
import json
import hashlib
from pathlib import Path
import numpy as np
import nibabel as nib

if __name__ == '__main__':
    sys.path.insert(0, str(Path('server/imaging').resolve()))
    from surface import generate_surface
    directory = Path(sys.argv[1])
    if sys.argv[-1] in ('airways', 'pulmonary'):
        import SimpleITK as sitk
        source = directory / 'chest.nrrd'
        assert hashlib.sha256(source.read_bytes()).hexdigest() == '4507b664690840abb6cb9af2d919377ffc4ef75b167cb6fd0f747befdb12e38e'
        # Restrict the smoke test to the central chest to bound memory.
        ct = sitk.ReadImage(str(source))[112:400,112:400,36:108]
        affine = np.eye(4)
        affine[:3, :3] = np.reshape(ct.GetDirection(), (3, 3)) @ np.diag(ct.GetSpacing())
        affine[:3, 3] = ct.GetOrigin()
        image = nib.Nifti1Image(sitk.GetArrayFromImage(ct).T.astype(np.float32), np.diag([-1,-1,1,1]) @ affine)
    else:
        source = directory / 'example_ct.nii.gz'
        assert hashlib.sha256(source.read_bytes()).hexdigest() == 'dbd3ae6d614d1d7ef3a46925c30c70038ed52da6b37fdd6afdc7b9b71387e3e1'
        image = nib.load(source)
    x, y, z = image.shape
    if sys.argv[2] == '--dicom':
        # The public NIfTI fixture is in RAS. Build uncompressed axial CT
        # instances in LPS without adding any identifying information.
        import io
        import zipfile
        import pydicom as dcm
        from pydicom.uid import CTImageStorage, ExplicitVRLittleEndian, generate_uid
        assert np.array_equal(image.affine[:3, :3], np.eye(3) * 3)
        voxels = np.rint(image.get_fdata()).astype('<i2')
        frame, study, series_uid = generate_uid(), generate_uid(), generate_uid()
        with zipfile.ZipFile(directory / 'reference.zip', 'w') as archive:
            for i in range(z):
                ds = dcm.Dataset()
                ds.file_meta = dcm.dataset.FileMetaDataset()
                ds.file_meta.TransferSyntaxUID = ExplicitVRLittleEndian
                ds.SOPClassUID = CTImageStorage
                ds.SOPInstanceUID = generate_uid()
                ds.SeriesInstanceUID, ds.StudyInstanceUID, ds.FrameOfReferenceUID = series_uid, study, frame
                ds.InstanceNumber, ds.Modality, ds.SeriesNumber = i+1, 'CT', 1
                ds.SeriesDescription = 'Public CT fixture'
                ds.ImageOrientationPatient = [-1, 0, 0, 0, -1, 0]
                ds.ImagePositionPatient = [-float(image.affine[0,3]), -float(image.affine[1,3]), float(image.affine[2,3])+i*3]
                ds.PixelSpacing, ds.SliceThickness = [3, 3], 3
                ds.Columns, ds.Rows = x, y
                ds.PhotometricInterpretation, ds.SamplesPerPixel = 'MONOCHROME2', 1
                ds.BitsAllocated, ds.BitsStored, ds.HighBit, ds.PixelRepresentation = 16, 16, 15, 1
                ds.RescaleSlope, ds.RescaleIntercept = 1, 0
                ds.PixelData = voxels[:,:,i].T.tobytes()
                data = io.BytesIO()
                ds.save_as(data, enforce_file_format=True)
                archive.writestr(f'{i:03}.dcm', data.getvalue())
        sys.exit(0)
    image.get_fdata(dtype=np.float32).T.astype('<f4').tofile(directory / 'ct.f32')
    series = dict(id='ct', usable=True, modality='CT', file='ct.f32', x=x, y=y, z=z,
                  affine=image.affine.tolist(), spacing=np.linalg.norm(image.affine[:3,:3], axis=0).tolist(), min=-1024, max=2000)
    (directory / 'manifest.json').write_text(json.dumps(dict(series=[series])))
    model = json.loads(sys.argv[2])
    job = directory / sys.argv[3]
    job.mkdir()
    result = generate_surface(dict(operation=dict(tool='ai'), sourceDirectory=str(directory),
                                   seriesId='ct', anatomy=model), job)
    assert result['mask']['voxels'] > 0 and result['triangles'] > 0
    assert result['algorithm'] == 'totalsegmentator-' + model['task']
    assert result['sourceShape'] == list(image.shape)
    assert (job / 'surface.stl').stat().st_size == 84 + 50 * result['triangles']
    print(sys.argv[3], result['algorithm'], result['device'], result['mask']['voxels'], result['triangles'], flush=True)
