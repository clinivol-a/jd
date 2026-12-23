"""Isolated print preparation. All transforms use millimetres and Z-up."""
import json
import os
from pathlib import Path
import sys
import traceback

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'fea'))


def run():
    from plate import inspect, require
    data = json.loads(Path('plan.json').read_bytes())
    action = data['action']
    check, objects = inspect(data['plan'], data['models'])
    if action == 'check':
        return {'check': check}
    for issue in check['issues']:
        require(issue['severity'] != 'error', issue['message'])
    if action == 'slice':
        from slicer import slice_plate
        return {'check': check, **slice_plate(objects, data['plan'], check)}
    if action == 'report':
        from print_report import generate
        return {'document': True, 'pages': generate(data, objects, check)}
    raise ValueError('不支持的作业类型。')


if __name__ == '__main__':
    try:
        result = run()
        encoded = json.dumps(result, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
        if len(encoded) > 64 * 1024**2:
            raise MemoryError()
        Path('result.json').write_text(encoded, encoding='utf-8')
    except Exception as ex:
        if os.getenv('CV_PRINT_DEBUG'):
            traceback.print_exc()
        message = '打印计算异常，请检查配置与模型几何。'
        if isinstance(ex, (FileNotFoundError, ImportError, PermissionError)):
            message = '打印计算环境不可用，请检查 print:setup 和 CV_PRUSA_SLICER。'
        elif isinstance(ex, (MemoryError, OverflowError)):
            message = '模型或切片数据过大，请减少件数或增大层厚。'
        elif type(ex).__name__ in ('AnalysisError', 'PrintError'):
            message = str(ex)
        Path('result.json').write_text(json.dumps({'error': message}), encoding='utf-8')
        sys.exit(1)
