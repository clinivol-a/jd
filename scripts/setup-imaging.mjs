import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
const base=process.env.CV_IMAGING_BASE_PYTHON||'python3';
const check=spawnSync(base,['-c','import sys; assert sys.version_info >= (3,10), "Python 3.10+ required"'],{encoding:'utf8'});
if(check.status!==0){console.error('需要 Python 3.10 或更新版本。可用 CV_IMAGING_BASE_PYTHON 指定 Python 路径。');process.exit(1);}
const directory=resolve('.local/imaging-python'),python=resolve(directory,process.platform==='win32'?'Scripts/python.exe':'bin/python3');
function run(command,args){const result=spawnSync(command,args,{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
if(!existsSync(python))run(base,['-m','venv',directory]);
run(python,['-m','pip','install','--disable-pip-version-check','-r','server/imaging/requirements.txt']);
run(python,['-c','import pydicom, nibabel, numpy, SimpleITK, pylibjpeg, PIL, pypdf, skimage; print("影像解析与重建依赖检查通过。")']);
console.log('解析器默认使用 '+python+'；自定义服务环境可设置 CV_IMAGING_PYTHON。');
