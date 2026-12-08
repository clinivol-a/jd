"""Read-only independent XLSX verification; Python standard library only."""
from pathlib import Path
from datetime import datetime, date, timezone
from zoneinfo import ZoneInfo
import json
import re
import xml.etree.ElementTree as ET
import zipfile

folder = Path(__file__).resolve().parent
expected = json.loads((folder / 'xlsx-expected-dates.json').read_text())
namespace = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile(folder / 'orders-actual.xlsx') as archive:
    sheet = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
    styles = ET.fromstring(archive.read('xl/styles.xml'))
formats = {int(n.attrib['numFmtId']): n.attrib['formatCode'] for n in styles.findall('s:numFmts/s:numFmt', namespace)}
xfs = styles.findall('s:cellXfs/s:xf', namespace)
cells = {n.attrib['r']: n for n in sheet.findall('s:sheetData/s:row/s:c', namespace)}
def text(cell):
    return ''.join(cell.itertext())
def number(cell):
    assert cell.attrib.get('t', 'n') == 'n', cell.attrib
    assert cell.find('s:f', namespace) is None
    return float(cell.find('s:v', namespace).text)
def code(cell):
    return formats.get(int(xfs[int(cell.attrib['s'])].attrib['numFmtId']))
base = datetime(1899, 12, 30)
counts = {'K_datetime': 0, 'L_date': 0, 'M_date': 0, 'text_placeholders': {}}
values = {col: [] for col in 'KLM'}
for index, row in enumerate(expected['rows'], 4):
    assert text(cells[f'A{index}']) == row['businessNo']
    for col, raw in zip('KLM', row['values']):
        cell = cells[f'{col}{index}']
        calendar = bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}', raw))
        valid_time = col == 'K' and raw not in ('-', '待排期', '')
        if valid_time:
            parsed = datetime.fromisoformat(raw.replace('Z', '+00:00'))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc if calendar else ZoneInfo('Asia/Shanghai'))
            wall_clock = parsed.astimezone(ZoneInfo(expected['timeZone'])).replace(tzinfo=None)
            serial = number(cell)
            assert abs(serial - (wall_clock - base).total_seconds() / 86400) < 1e-8
            assert code(cell) == 'yyyy-mm-dd hh:mm'
            counts['K_datetime'] += 1
            values[col].append(serial)
        elif col in 'LM' and calendar:
            serial = number(cell)
            assert serial.is_integer(), (col, raw, serial)
            assert serial == (date.fromisoformat(raw) - base.date()).days, (col, raw, serial)
            assert code(cell) == 'yyyy-mm-dd'
            counts[col + '_date'] += 1
            values[col].append(serial)
        else:
            assert cell.attrib['t'] == 'inlineStr' and text(cell) == raw
            counts['text_placeholders'][raw] = counts['text_placeholders'].get(raw, 0) + 1
assert all(counts[k] > 0 for k in ['K_datetime', 'L_date', 'M_date'])
assert counts['text_placeholders'].get('待排期', 0) > 0
assert counts['text_placeholders'].get('-', 0) > 0
last_row = len(expected['rows']) + 3
assert sheet.find('s:autoFilter', namespace).attrib['ref'] == f'A3:M{last_row}'
assert len(sheet.findall('s:sheetData/s:row[@r="3"]/s:c', namespace)) == 13
result = {
    'passed': True, 'file': 'orders-actual.xlsx', 'rows': len(expected['rows']),
    'timeZone': expected['timeZone'], 'counts': counts, 'dateOnlyHasFractionalTime': False,
    'calendarDatesMatchOriginalBusinessValues': True, 'fields': 13,
    'autoFilter': f'A3:M{last_row}', 'numericSortAndDateRange': {
        col: {'min': min(data), 'max': max(data), 'count': len(sorted(data))} for col, data in values.items()
    }, 'validation': 'ZIP/XML numeric types, number formats, exact serial values, calendar dates and text placeholders; no database writes',
    'manualExcelDesktopInteraction': 'Not performed; verified actual XLSX internals independently of application serializer',
}
(folder / 'xlsx-validation.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
print(json.dumps(result, ensure_ascii=False, indent=2))
