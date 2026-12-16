"""One isolated process per job. All geometry is in mm, forces in N and stress in MPa."""
import json
import os
from pathlib import Path
import sys
import traceback
from datetime import datetime, timezone
from time import monotonic

sys.dont_write_bytecode = True
for key in ['OPENBLAS_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS']:
    os.environ[key] = '1'


def run(payload, pdf):
    from geometry import read_geometry, require, tetrahedralize
    from limits import analysis_limits
    limits = analysis_limits(payload.get('meta', {}).get('local') is True)
    action = payload['action']
    obj, config = payload['object'], payload['config']
    require(config.get('analysisType', 'linear-static') == 'linear-static', '该分析类型尚未接入计算服务。')
    require(config['objectId'] == obj['objectId'], '分析对象与源文件不一致，请重新载入。')
    if action == 'check':
        check = read_geometry(obj, limits)[0]
        print(check['message'], flush=True)
        return {'check': check}
    if action == 'mesh':
        return tetrahedralize(obj, config['size'], limits)
    if action == 'solve':
        from elasticity import solve
        return {'solution': solve(config, payload['mesh'], limits)}
    if action == 'report':
        from report import generate
        generate(payload, pdf)
        return {}
    raise ValueError('Unsupported job')


def main():
    source, dest = map(Path, sys.argv[1:3])
    at = monotonic()
    try:
        print(f"{datetime.now(timezone.utc).isoformat(timespec='seconds')} · 读取分析工程", flush=True)
        from limits import analysis_limits
        if source.stat().st_size > analysis_limits(True)['inputBytes']:
            raise OverflowError()
        payload = json.loads(source.read_bytes())
        if source.stat().st_size > analysis_limits(payload.get('meta', {}).get('local') is True)['inputBytes']:
            raise OverflowError()
        result = run(payload, sys.argv[3] if len(sys.argv) > 3 else None)
        encoded = json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
        dest.write_text(encoded, encoding='utf-8')
        print(f'任务完成，用时 {monotonic()-at:.3f} s', flush=True)
        return 0
    except Exception as exc:
        if isinstance(exc, (ImportError, OSError)):
            message = '计算环境不可用，请检查本机依赖、文件权限和磁盘空间。'
        elif isinstance(exc, (MemoryError, OverflowError)):
            message = '计算超出资源限制，请增大单元尺寸或选择更简单的模型。'
        elif type(exc).__name__ == 'AnalysisError':
            message = str(exc)
        else:
            message = '计算输入异常或数值求解失败，请核对参数、载荷、固定区域和网格。'
            if os.getenv('CV_FEA_DEBUG') == '1':
                traceback.print_exc()
        dest.write_text(json.dumps({'error': message}, ensure_ascii=False), encoding='utf-8')
        print(message, flush=True)
        return 1


if __name__ == '__main__':
    sys.exit(main())
