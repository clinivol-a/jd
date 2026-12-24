"""Private, restartable imaging indexing. No patient data is emitted to application logs."""
import os, sys, json, hashlib, zipfile, gzip, shutil, stat, time, math
from pathlib import Path, PurePosixPath
import numpy as np
import pydicom
from pydicom.pixels import iter_pixels
import nibabel as nib
import SimpleITK as sitk
os.umask(0o077)

MAX_BYTES = 8_000_000_000
MAX_FILES = 12_000
class ImagingError(Exception): pass
def require(ok, message):
    if not ok: raise ImagingError(message)
def acquire_lock(path):
    # Each worker handles one job. Keep the handle until the process exits
    # so the OS releases the lock even when a job is cancelled.
    handle = open(path, 'a+b')
    if os.name == 'nt':
        import errno, msvcrt
        handle.seek(0)
        while True:
            try:
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError as error:
                if error.errno not in (errno.EACCES, errno.EAGAIN):
                    raise
                time.sleep(0.1)
    else:
        import fcntl
        fcntl.flock(handle, fcntl.LOCK_EX)
    return handle

def atomic(path, value):
    temp = path.with_suffix('.tmp')
    with open(temp, 'w', encoding='utf-8') as stream: json.dump(value, stream, ensure_ascii=False)
    os.replace(temp, path)
def progress(directory, stage): atomic(directory / 'progress.json', {'stage':stage, 'updatedAt':time.time()})
def digest(value): return hashlib.sha256(value.encode()).hexdigest()
def extract_zip(source, destination, budget=MAX_BYTES, file_limit=MAX_FILES):
    files, total, count = [], 0, 0
    try:
        with zipfile.ZipFile(source) as archive:
            require(len(archive.infolist()) <= file_limit, 'ZIP 内文件数量超过12000个。')
            for entry in archive.infolist():
                name = entry.filename; path = PurePosixPath(name)
                require(bool(name) and bool(path.parts), 'ZIP 文件路径无效。')
                require(not (path.is_absolute() or '..' in path.parts or '\\' in name or ':' in path.parts[0] or '\x00' in name), 'ZIP 包含不安全的文件路径。')
                require(not stat.S_ISLNK(entry.external_attr >> 16) and not entry.flag_bits & 1, '不支持带符号链接或加密的 ZIP。')
                if entry.is_dir(): continue
                count += 1; total += entry.file_size
                require(count <= file_limit and total <= budget and entry.file_size <= 2_000_000_000, 'ZIP 解压后的文件数量或总大小超过限制。')
                require(entry.file_size / max(1, entry.compress_size) <= 300, 'ZIP 压缩比例异常，已停止解压。')
                target = destination / str(count)
                with archive.open(entry) as raw, open(target, 'wb') as out:
                    copied = 0
                    while block := raw.read(1024 * 1024):
                        copied += len(block); require(copied <= entry.file_size, 'ZIP 文件长度不一致。'); out.write(block)
                    require(copied == entry.file_size, 'ZIP 文件内容不完整。')
                files.append((target, name))
    except (zipfile.BadZipFile, RuntimeError, EOFError, OSError): raise ImagingError('ZIP 损坏或无法完整解压。')
    return files

def link_or_copy(path, target):
    # Not all Windows shares, removable disks or mounted volumes support hardlinks.
    try:
        os.link(path, target)
    except FileExistsError:
        raise
    except OSError:
        with open(path, 'rb') as src, open(target, 'xb') as dst:
            shutil.copyfileobj(src, dst, length=1024*1024)

def file_digest(path):
    checksum=hashlib.sha256()
    with open(path,'rb') as stream:
        while block:=stream.read(1024*1024): checksum.update(block)
    return checksum.hexdigest()

def unique_instances(records):
    # Grouping by series alone cannot tell an exact copy from a conflicting SOP.
    seen={}; unique=[]
    for record in records:
        path,ds,_=record
        uid=str(getattr(ds,'SOPInstanceUID','')).strip()
        require(uid, 'DICOM 缺少实例标识。')
        if uid in seen:
            original,checksum=seen[uid]
            checksum=checksum or file_digest(original)
            require(checksum==file_digest(path), '同一 DICOM 实例标识对应不同文件内容，无法确定有效版本。')
            seen[uid]=(original,checksum)
        else:
            seen[uid]=(path,None)
            unique.append(record)
    return unique

def index(request, directory):
    shutil.rmtree(directory / 'expanded', ignore_errors=True)
    progress(directory, '正在检查原始文件完整性…')
    sources, nifti, ignored, expanded_bytes = [], [], 0, 0
    issues=[]; duplicates=0
    def issue(ids, error, name=''):
        issues.append({'attachmentIds':sorted(set(ids)), 'message':str(error), 'name':name})
    expanded = directory / 'expanded'; expanded.mkdir(exist_ok=True)
    for source_index, attachment in enumerate(request['attachments']):
        # IDs may contain colons. Only use short generated components on disk.
        stem = 'a' + str(source_index)
        try:
            path = Path(attachment['path']); require(path.is_file() and path.stat().st_size == attachment['size'], '原始文件未完整保存。')
            require(file_digest(path)==attachment.get('sha256'), '原始文件完整性校验失败，请重新上传。')
            if attachment['name'].lower().endswith('.zip'):
                progress(directory, '正在安全解压 DICOM ZIP…')
                unpacked = expanded / stem; unpacked.mkdir(exist_ok=True)
                extracted=extract_zip(path,unpacked,MAX_BYTES-expanded_bytes,MAX_FILES-len(sources))
                expanded_bytes+=sum(p.stat().st_size for p,_ in extracted)
                sources.extend((p,name,attachment['id']) for p,name in extracted)
            elif attachment['name'].lower().endswith(('.nii', '.nii.gz')):
                name = attachment['name'].lower(); target = expanded / (stem + '.nii')
                if name.endswith('.gz'):
                    progress(directory, '正在读取 NIfTI 压缩影像…')
                    try:
                        with gzip.open(path, 'rb') as raw, open(target, 'wb') as out:
                            length=0
                            while block := raw.read(1024 * 1024):
                                length+=len(block); require(length+expanded_bytes <= MAX_BYTES, '影像解压后总大小超过8 GB。'); out.write(block)
                    except (OSError, EOFError): raise ImagingError('NIfTI 压缩文件损坏。')
                else: link_or_copy(path, target)
                require(expanded_bytes+target.stat().st_size<=MAX_BYTES,'影像解压后总大小超过8 GB。')
                expanded_bytes+=target.stat().st_size
                nifti.append((target, attachment['id']))
            else: sources.append((path, attachment['name'], attachment['id']))
        except (ImagingError, OSError, NotImplementedError) as error:
            issue([attachment['id']], error if isinstance(error, ImagingError) else '原始文件损坏、缺失或压缩格式不支持。')
            shutil.rmtree(expanded/stem,ignore_errors=True)
            (expanded/(stem+'.nii')).unlink(missing_ok=True)
    require(len(sources) <= MAX_FILES, '影像文件总数超过12000个。')
    progress(directory, '正在识别检查、序列和影像实例…')
    patients=set(); groups={}
    for path, name, attachment_id in sources:
        try:
            with open(path, 'rb') as raw: raw.seek(128); magic=raw.read(4)
            if magic != b'DICM':
                if name.lower().endswith(('.dcm','.dicom')): raise ImagingError('DICOM 文件损坏或缺少有效文件头。')
                ignored+=1; continue
            try: ds=pydicom.dcmread(path, stop_before_pixels=True)
            except Exception: raise ImagingError('DICOM 文件结构损坏，无法读取元数据。')
            if str(getattr(ds,'SOPClassUID',''))=='1.2.840.10008.1.3.10' or (not hasattr(ds,'Rows') and str(getattr(ds,'Modality','')) in ['SR','PR','DOC']):
                ignored+=1; continue
            require(str(getattr(ds,'StudyInstanceUID','')) and str(getattr(ds,'SeriesInstanceUID','')), 'DICOM 缺少检查或序列标识。')
            patient=digest(str(getattr(ds,'PatientID',''))+'|'+str(getattr(ds,'IssuerOfPatientID',''))+'|'+str(getattr(ds,'PatientBirthDate',''))+'|'+str(getattr(ds,'PatientName','')))
            patients.add(patient); key=(patient,str(ds.StudyInstanceUID),str(ds.SeriesInstanceUID),str(getattr(ds,'FrameOfReferenceUID','')))
            groups.setdefault(key,[]).append((path,ds,attachment_id))
        except (ImagingError,OSError) as error:
            issue([attachment_id],error if isinstance(error,ImagingError) else '影像文件不可读取。')
    require(len(patients)<=1, '包含不一致的患者检查资料，请核对后重新上传。')
    recognized={a for values in groups.values() for _,_,a in values}|{a for _,a in nifti}|{a for entry in issues for a in entry['attachmentIds']}
    for attachment in request['attachments']:
        if attachment['id'] not in recognized:
            issue([attachment['id']], '未识别到有效 DICOM 或 NIfTI 影像。')
    series=[]; output_bytes=0
    def save_volume(xyz, affine, metadata, window=None):
        nonlocal output_bytes
        require(len(xyz.shape)==3 and all(0 < n <= 32768 for n in xyz.shape), '影像尺寸不符合三维序列要求。')
        require(np.isfinite(affine).all() and abs(np.linalg.det(affine[:3,:3]))>1e-9, '影像空间信息无效。')
        direction=affine[:3,:3] / np.linalg.norm(affine[:3,:3],axis=0)
        require(np.allclose(direction.T@direction,np.eye(3),atol=.001), '影像空间包含非正交层间位移，无法建立规则序列。')
        # NiBabel's orientation transforms operate as views of the memory map.
        orientation=nib.orientations.io_orientation(affine)
        transform=nib.orientations.ornt_transform(orientation,nib.orientations.axcodes2ornt(('L','P','S')))
        canonical=nib.orientations.apply_orientation(xyz,transform)
        canonical_affine=affine@nib.orientations.inv_ornt_aff(transform,xyz.shape)
        canonical_direction=canonical_affine[:3,:3]/np.linalg.norm(canonical_affine[:3,:3],axis=0)
        require(np.allclose(canonical_direction,np.diag([-1,-1,1]),atol=.002), '影像为斜位采集，当前索引服务尚不支持正交重采样。')
        x,y,z=canonical.shape
        require(max(x*y,x*z,y*z)<=16_777_216,'影像切面尺寸超过当前显示上限。')
        require(output_bytes+x*y*z*4 <= MAX_BYTES, '解析后的体数据总量超过8 GB。')
        series_id='IS-'+digest(metadata['key'])[:32]; target=directory/(series_id+'.f32'); minimum,maximum=float('inf'),float('-inf')
        with open(target,'wb') as out:
            for k in range(z):
                plane=np.asarray(canonical[:,:,k].T,dtype='<f4')
                finite=plane[np.isfinite(plane)]
                if finite.size: minimum=min(minimum,float(finite.min()));maximum=max(maximum,float(finite.max()))
                plane.tofile(out)
        require(math.isfinite(minimum), '影像未包含有效灰度像素。')
        preview=canonical[::max(1,math.ceil(x/96)),::max(1,math.ceil(y/96)),::max(1,math.ceil(z/96))]
        preview=np.asarray(preview.transpose(2,1,0),dtype='<f4'); preview.tofile(directory/(series_id+'.preview'))
        center,width=window if window and all(math.isfinite(n) for n in window) and window[1]>0 else ((minimum+maximum)/2,max(1,maximum-minimum))
        entry={k:v for k,v in metadata.items() if k!='key'}
        entry.update({'id':series_id,'x':x,'y':y,'z':z,'slices':z,'spacing':np.linalg.norm(canonical_affine[:3,:3],axis=0).tolist(),'affine':canonical_affine.tolist(),'affineCoordinateSystem':'RAS','units':'mm','format':metadata['format'],'windowCenter':center,'windowWidth':max(1,width),'usable':z>=2,'byteLength':x*y*z*4,'previewShape':list(reversed(preview.shape)),'min':minimum,'max':maximum,'file':target.name})
        if z<2:entry['warnings']=['仅有单层影像，无法用于完整三维重建。']
        output_bytes+=x*y*z*4
        series.append(entry)
    def decode_group(group_index,key,records,attachment_ids):
        progress(directory,f'正在检查并解码影像序列（{group_index+1}/{len(groups)}）…')
        require(all(int(getattr(d,'SamplesPerPixel',0))==1 and getattr(d,'PhotometricInterpretation','') in ['MONOCHROME1','MONOCHROME2'] for _,d,_ in records), '当前影像不是支持的灰度医学影像。')
        ds=records[0][1]; rows,columns=int(ds.Rows),int(ds.Columns); require(rows*columns<=16_777_216,'单帧影像尺寸超过当前解析上限。')
        group_dir=expanded/('group-'+str(group_index));group_dir.mkdir(exist_ok=True)
        by_path={}
        for i,(p,d,a) in enumerate(records):
            require(hasattr(d,'ImageOrientationPatient') and hasattr(d,'ImagePositionPatient') and hasattr(d,'PixelSpacing'), 'DICOM 缺少必要的方向、位置或像素间距信息。')
            require(int(d.Rows)==rows and int(d.Columns)==columns and np.allclose(d.ImageOrientationPatient,ds.ImageOrientationPatient,atol=.001) and np.allclose(d.PixelSpacing,ds.PixelSpacing,atol=.001), '影像序列包含不一致的空间参数。')
            link=group_dir/(str(i)+'.dcm');link_or_copy(p,link);by_path[link.name]=(p,d,a)
        ordered=sitk.ImageSeriesReader.GetGDCMSeriesFileNames(str(group_dir),key[2])
        if os.name == 'nt' and len(ordered) != len(records):
            # This worker runs one indexing request in a dedicated process.
            # GDCM may return an empty list for a long absolute Windows path.
            previous = os.getcwd()
            try:
                os.chdir(group_dir)
                ordered = sitk.ImageSeriesReader.GetGDCMSeriesFileNames('.', key[2])
            finally:
                os.chdir(previous)
        require(len(ordered)==len(records), '影像序列无法正确建立或排序。')
        # GDCM can return forward slashes on Windows. Match generated names within this group only.
        names=[Path(p).name for p in ordered]
        require(set(names)==set(by_path),'影像序列文件与排序结果不一致。')
        records=[by_path[name] for name in names]
        orientation=np.asarray(ds.ImageOrientationPatient,dtype=float);normal=np.cross(orientation[:3],orientation[3:]);positions=np.asarray([d.ImagePositionPatient for _,d,_ in records],dtype=float)
        frames=[int(getattr(d,'NumberOfFrames',1)) for _,d,_ in records];total_frames=sum(frames)
        require(total_frames*rows*columns*4<=MAX_BYTES, '影像序列体素数量超过当前解析上限。')
        require(not any(n>1 for n in frames) or len(records)==1,'不支持混合多帧影像实例。')
        if len(records)>1:
            distances=positions@normal;steps=np.diff(distances);step=float(np.median(steps))
            require(step>.001 and np.allclose(steps,step,rtol=.02,atol=.01),'切片位置重复、缺失或层间距不一致。')
            require(np.allclose(positions,positions[0]+np.outer(distances-distances[0],normal),atol=.01),'序列包含不一致的层间位移。')
        else: step=float(getattr(ds,'SpacingBetweenSlices',getattr(ds,'SliceThickness',0)))
        require(step>0,'影像缺少有效层间距。')
        # Frame-specific geometry must be explicit; enhanced multiframe needs per-frame validation.
        require(not hasattr(ds,'PerFrameFunctionalGroupsSequence'),'增强多帧影像尚未接入完整逐帧空间校验。')
        raw_path=directory/('raw-'+str(group_index)+'.f32');mapped=np.memmap(raw_path,dtype='<f4',mode='w+',shape=(total_frames,rows,columns));frame_index=0
        for path,d,_ in records:
            try:
                for pixels in iter_pixels(path,raw=True):
                    require(pixels.shape==(rows,columns),'DICOM 像素尺寸与元数据不一致。')
                    mapped[frame_index]=pixels.astype(np.float32)*float(getattr(d,'RescaleSlope',1))+float(getattr(d,'RescaleIntercept',0));frame_index+=1
            except ImagingError:raise
            except Exception:raise ImagingError('DICOM 像素损坏或压缩编码尚不支持。')
        require(frame_index==total_frames,'DICOM 像素帧数量不完整。');mapped.flush()
        affine=np.eye(4);affine[:3,0]=orientation[:3]*float(ds.PixelSpacing[1]);affine[:3,1]=orientation[3:]*float(ds.PixelSpacing[0]);affine[:3,2]=normal*step;affine[:3,3]=positions[0];affine=np.diag([-1,-1,1,1])@affine
        window=None
        try:window=(float(np.asarray(ds.WindowCenter).flat[0]),float(np.asarray(ds.WindowWidth).flat[0]))
        except Exception:pass
        save_volume(mapped.transpose(2,1,0),affine,{'key':'|'.join(key),'studyId':key[1],'seriesUid':key[2],'seriesNumber':int(getattr(ds,'SeriesNumber',0) or 0),'patientKey':key[0],'frameOfReferenceId':digest(key[3]) if key[3] else None,'attachmentIds':attachment_ids,'name':str(getattr(ds,'SeriesDescription','')).strip() or f'{getattr(ds,"Modality","DICOM")} 序列 {group_index+1}','modality':str(getattr(ds,'Modality','')),'format':'DICOM','instanceCount':len(records),'studyDate':str(getattr(ds,'StudyDate','')),'invert':ds.PhotometricInterpretation=='MONOCHROME1'},window)
        del mapped;raw_path.unlink()
    for group_index,(key,records) in enumerate(groups.items()):
        attachment_ids=sorted({a for _,_,a in records})
        try:
            unique=unique_instances(records)
            decode_group(group_index,key,unique,attachment_ids)
            duplicates+=len(records)-len(unique)
        except Exception as error:
            issue(attachment_ids, error if isinstance(error,ImagingError) else 'DICOM 影像损坏或参数无效。',str(getattr(records[0][1],'SeriesDescription','')))
        finally:
            (directory/('raw-'+str(group_index)+'.f32')).unlink(missing_ok=True)
    for path,attachment_id in nifti:
        progress(directory,'正在检查 NIfTI 体数据与空间信息…')
        try:
            image=nib.load(path,mmap=True);shape=image.shape
            require(len(shape)==3 and all(n>0 for n in shape), 'NIfTI 必须为三维体数据。')
            require(int(image.header['qform_code'])>0 or int(image.header['sform_code'])>0,'NIfTI 缺少有效的 qform/sform 空间信息。')
            require(np.prod(shape)*np.dtype(image.get_data_dtype()).itemsize+image.dataobj.offset<=path.stat().st_size,'NIfTI 体素数据不完整。')
            require(np.prod(shape)*4<=MAX_BYTES,'NIfTI 体数据超过当前解析上限。')
            # Proxy slicing avoids get_fdata(), which materializes the complete volume.
            raw_path=directory/('nifti-'+path.stem+'.f32');mapped=np.memmap(raw_path,dtype='<f4',mode='w+',shape=shape)
            for k in range(shape[2]):mapped[:,:,k]=np.asarray(image.dataobj[:,:,k],dtype=np.float32)
            mapped.flush()
            unit=image.header.get_xyzt_units()[0]
            scale={'meter':1000.,'mm':1.,'micron':.001,'unknown':1.}[unit]
            affine_mm=np.diag([scale,scale,scale,1.]) @ image.affine
            save_volume(mapped,affine_mm,{'key':'NIFTI|'+attachment_id,'sourceSpatialUnit':unit,'studyId':'NIFTI-'+attachment_id,'seriesUid':'NIFTI-'+attachment_id,'attachmentIds':[attachment_id],'name':'NIfTI体数据','modality':'','format':'NIfTI','instanceCount':shape[2],'studyDate':''})
            del mapped;raw_path.unlink()
        except ImagingError as error:issue([attachment_id],error)
        except Exception:issue([attachment_id],'NIfTI 文件损坏或数据类型无法读取。')
        finally:(directory/('nifti-'+path.stem+'.f32')).unlink(missing_ok=True)
    errors=list(dict.fromkeys(i['message'] for i in issues))
    if not series and not errors:errors.append('未识别到有效 DICOM 或 NIfTI 影像。')
    series.sort(key=lambda s:(not s['usable'],s['modality']!='CT',-s['z'],s['spacing'][2],s.get('seriesNumber',0),s['name'],s['id']))
    return {'series':series,'studies':len({s['studyId'] for s in series}),'instanceCount':sum(s['instanceCount'] for s in series),'ignoredFiles':ignored,'patientKeys':sorted(patients),'defaultSeriesId':series[0]['id'] if series else None,'usable':any(s['usable'] for s in series),'issues':issues,'duplicates':duplicates,'errors':errors,'error':'；'.join(errors) if errors and not series else None,'warnings':[] if any(s['usable'] for s in series) else ['未识别到可用于完整三维重建的体数据。']}

if __name__=='__main__':
    mode=sys.argv[1]
    if mode=='reconstruct':
        request_path=Path(sys.argv[2]);directory=request_path.parent
        lock=acquire_lock(directory/'.surface.lock')
        try:
            from surface import generate_surface
            result=generate_surface(json.loads(request_path.read_text(encoding='utf-8')),directory)
            atomic(directory/'result.json',{'ok':True,**result})
        except Exception as error:
            atomic(directory/'result.json',{'ok':False,'error':str(error) if isinstance(error,ValueError) else '重建计算失败，请调整参数或检查计算依赖。'});sys.exit(2)
    elif mode=='index':
        request_path=Path(sys.argv[2]);directory=request_path.parent
        # The OS releases this lock after a crash; two service instances must not
        # unpack or write the same asset concurrently.
        lock=acquire_lock(directory/'.index.lock')
        if (directory/'result.json').exists():sys.exit(0)
        try:
            result=index(json.loads(request_path.read_text(encoding='utf-8')),directory)
            atomic(directory/'result.json',{'ok':bool(result.get('series')),**result})
        except ImagingError as error:atomic(directory/'result.json',{'ok':False,'error':str(error)});sys.exit(2)
        except OSError as exc:
            # Do not include local paths, DICOM tags or raw exception text in responses.
            message = {28:'影像工作目录空间不足，请释放空间后重新解析。',13:'无法读写影像工作目录，请检查权限或文件占用后重新解析。',36:'影像工作路径过长，请将工程移至较短的本地路径后重新解析。'}.get(exc.errno,'无法读写影像工作目录，请检查本地路径、权限和剩余空间后重新解析。')
            atomic(directory/'result.json',{'ok':False,'error':message})
            sys.exit(3)
        except Exception:atomic(directory/'result.json',{'ok':False,'error':'影像解析任务异常，请检查影像服务后重新解析。'});sys.exit(3)
        finally:shutil.rmtree(directory/'expanded',ignore_errors=True)
    elif mode=='validate':
        path=Path(sys.argv[2]);extension=sys.argv[3]
        try:
            if extension=='pdf':
                from pypdf import PdfReader
                with open(path,'rb') as stream:
                    document=PdfReader(stream,strict=True)
                    require(not document.is_encrypted,'不支持加密 PDF，请提供可读取的文件。')
                    require(0<len(document.pages)<=10000,'PDF 页面内容无效或超过当前校验上限。')
            else:
                from PIL import Image
                Image.MAX_IMAGE_PIXELS=32_000_000
                with Image.open(path) as image:
                    require(image.format in (['PNG'] if extension=='png' else ['JPEG']),'图片格式与实际内容不符。')
                    require(image.width*image.height<=32_000_000,'图片尺寸超过安全校验上限。')
                    image.verify()
                with Image.open(path) as image:image.load()
            print(json.dumps({'ok':True}))
        except Exception:
            print(json.dumps({'ok':False,'error':'文件内容损坏、加密或超过当前安全校验范围，请重新选择。'},ensure_ascii=False));sys.exit(2)
    elif mode=='plane':
        directory=Path(sys.argv[2]);manifest=json.loads((directory/'manifest.json').read_text(encoding='utf-8'));series=next(s for s in manifest['series'] if s['id']==sys.argv[3]);axis,index_value=int(sys.argv[4]),int(sys.argv[5]);x,y,z=series['x'],series['y'],series['z'];require(0<=axis<=2 and 0<=index_value<[z,y,x][axis],'切片位置无效。')
        volume=np.memmap(directory/series['file'],dtype='<f4',mode='r',shape=(z,y,x))
        plane=volume[index_value,:,:] if axis==0 else volume[::-1,index_value,:] if axis==1 else volume[::-1,:,index_value]
        sys.stdout.buffer.write(np.asarray(plane,dtype='<f4').tobytes())
