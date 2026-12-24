"""Prepare only private, newly uploaded project copies, before indexing."""
import json
import os
import sys
import tempfile
import zipfile
from pathlib import Path, PurePosixPath
import pydicom
from worker import MAX_BYTES, MAX_FILES, ImagingError, extract_zip, require, file_digest

ARCHIVES = ('.7z', '.rar', '.tar', '.tar.gz', '.tar.bz2')
IDENTITY = {'PatientName', 'PatientID', 'OtherPatientIDsSequence', 'OtherPatientNames',
            'IssuerOfPatientID', 'PatientBirthDate', 'PatientBirthTime', 'PatientAddress',
            'PatientTelephoneNumbers', 'PatientComments', 'PatientMotherBirthName',
            'OtherPatientIDs', 'EthnicGroup', 'MedicalRecordLocator', 'AccessionNumber'}
FACILITY = {'InstitutionName', 'InstitutionAddress', 'InstitutionalDepartmentName',
            'ReferringPhysicianName', 'PerformingPhysicianName', 'OperatorsName', 'StationName'}
DATES = {'StudyDate', 'SeriesDate', 'AcquisitionDate', 'AcquisitionDateTime', 'ContentDate',
         'StudyTime', 'SeriesTime', 'AcquisitionTime', 'ContentTime'}


def unpack(path, dest, remaining, count):
    # Only copy regular data to generated names, never extract paths from a header.
    import libarchive
    found = []
    remaining = min(remaining, path.stat().st_size * 300)
    with libarchive.file_reader(str(path)) as reader:
        for number, entry in enumerate(reader, 1):
            require(number <= count, '压缩包文件数量超限。')
            if entry.isdir:
                continue
            name = entry.pathname
            require(isinstance(name, str) and name and '\\' not in name and ':' not in name
                    and not PurePosixPath(name).is_absolute() and '..' not in PurePosixPath(name).parts
                    and entry.isreg and not entry.islnk and not entry.issym, '压缩包包含不支持的路径或链接。')
            require(entry.size is not None and 0 <= entry.size <= min(remaining, 2_000_000_000),
                    '压缩包解压大小或压缩比超限。')
            target = dest / str(number)
            written = 0
            with target.open('xb') as stream:
                for block in entry.get_blocks():
                    written += len(block)
                    require(written <= entry.size, '压缩包文件大小异常。')
                    stream.write(block)
            require(written == entry.size, '压缩包文件不完整。')
            remaining -= written
            found.append((target, name))
    return found


def prepare(directory, manifest):
    options = manifest.get('redact')
    fields = IDENTITY.copy()
    if options and options.get('facility'):
        fields.update(FACILITY)
    if options and options.get('dates'):
        fields.update(DATES)
    left, slots, people, rows = MAX_BYTES, MAX_FILES, set(), []
    for index, item in enumerate(manifest['files'], 1):
        source = directory / (item['id'] + '.bin')
        lower = item['name'].lower()
        archive = lower.endswith(ARCHIVES + ('.zip',))
        if not options and not lower.endswith(ARCHIVES):
            rows.append({})
            continue
        with tempfile.TemporaryDirectory(dir=directory) as tmp:
            if archive:
                decoder = extract_zip if lower.endswith('.zip') else unpack
                paths = decoder(source, Path(tmp), left, slots)
            else:
                paths = [(source, lower)]
            left -= sum(p.stat().st_size for p, _ in paths)
            slots -= len(paths)
            require(left >= 0 and slots >= 0, '解压后影像总大小或文件数量超限。')
            output = Path(tmp) / 'project.zip'
            n = 0
            with zipfile.ZipFile(output, 'w', allowZip64=True) as target:
                for path, name in paths:
                    with path.open('rb') as stream:
                        stream.seek(128)
                        if stream.read(4) != b'DICM':
                            require(not name.lower().endswith(('.dcm', '.dicom')), 'DICOM 文件头损坏。')
                            continue
                    n += 1
                    if options:
                        ds = pydicom.dcmread(path)
                        people.add(tuple(str(getattr(ds, key, '')) for key in
                                         ('PatientID', 'IssuerOfPatientID', 'PatientName', 'PatientBirthDate')))
                        require(len(people) == 1, '包含不一致的患者检查资料，请核对后导入。')
                        ds.remove_private_tags()
                        def strip(dataset, element):
                            if element.keyword in fields or element.VR == 'PN':
                                del dataset[element.tag]
                        ds.walk(strip)
                        ds.PatientName = 'Anonymous'
                        ds.PatientID = 'Anonymous'
                        ds.preamble = bytes(128)
                        path = Path(tmp) / 'slice.dcm'
                        ds.save_as(path, enforce_file_format=True)
                    target.write(path, f'{n:05}.dcm')
                    require(output.stat().st_size <= 2_000_000_000, '单个转换文件超限，请分包导入。')
            require(n, '未找到有效的 DICOM 切片。')
            os.replace(output, source)
            rows.append({'name': f'DICOM-{index}.zip', 'size': source.stat().st_size,
                         'type': 'application/zip', 'sha256': file_digest(source)})
    return rows


if __name__ == '__main__':
    directory = Path(sys.argv[1])
    try:
        result = {'files': prepare(directory, json.loads((directory/'prepare.json').read_text(encoding='utf-8')))}
    except ImagingError as err:
        result = {'error': str(err)}
    except Exception:
        result = {'error': '无法读取影像，请检查文件、压缩格式、加密状态及本地解析依赖。'}
    (directory/'result.json').write_text(json.dumps(result), encoding='utf-8')
