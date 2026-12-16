"""Select fonts on the PDF worker, embedding just the glyphs used by the report."""
from io import BytesIO
import os
from pathlib import Path
import sys
import warnings

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfbase.ttfonts import TTFont, TTFError


def pingfang(path, chars, style):
    # ReportLab cannot embed the PostScript outlines in Apple's TTC directly.
    # Convert only this document's glyphs in memory, keeping text searchable.
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.cu2quPen import Cu2QuPen
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.ttLib import TTCollection

    collection = TTCollection(path, lazy=True)
    try:
        ps_name = 'PingFangSC-' + style
        face = next(f for f in collection.fonts if f['name'].getDebugName(6) == ps_name)
        rights = face['OS/2'].fsType
        if rights & 0x302:
            raise ValueError('Subsetting unavailable')
        if 'glyf' in face:
            return TTFont(ps_name, str(path), subfontIndex=collection.fonts.index(face))
        cmap = face.getBestCmap()
        used = {n: cmap[n] for n in sorted(chars) if n in cmap}
        names = list(dict.fromkeys(['.notdef', *used.values()]))
        glyphs = face.getGlyphSet()
        outlines = {}
        for name in names:
            pen = TTGlyphPen(None)
            glyphs[name].draw(Cu2QuPen(pen, max_err=1, reverse_direction=True))
            outlines[name] = pen.glyph()
        builder = FontBuilder(face['head'].unitsPerEm, isTTF=True)
        builder.setupGlyphOrder(names)
        builder.setupCharacterMap(used)
        builder.setupGlyf(outlines)
        builder.setupHorizontalMetrics({name: face['hmtx'][name] for name in names})
        builder.setupHorizontalHeader(ascent=face['hhea'].ascent, descent=face['hhea'].descent)
        builder.setupNameTable(dict(familyName='PingFang SC', styleName=style, psName=ps_name,
                                    fullName='PingFang SC ' + style))
        builder.setupOS2(fsType=rights, usWeightClass=face['OS/2'].usWeightClass)
        builder.setupPost()
        buf = BytesIO()
        builder.save(buf)
        buf.seek(0)
        return TTFont(ps_name, buf)
    finally:
        collection.close()


def register_fonts(text):
    custom = os.getenv('CV_FEA_CJK_FONT')
    if custom and Path(custom).is_file():
        pdfmetrics.registerFont(TTFont('ReportCN', custom))
        return 'ReportCN', 'ReportCN'
    if sys.platform == 'darwin':
        paths = [Path('/System/Library/Fonts/PingFang.ttc'),
                 *Path('/System/Library/AssetsV2').glob('com_apple_MobileAsset_Font*/*/AssetData/PingFang.ttc')]
        for path in paths:
            if not path.is_file():
                continue
            try:
                chars = set(range(32, 127)) | set(map(ord, text))
                pair = [pingfang(path, chars, style) for style in ('Regular', 'Semibold')]
                for font in pair:
                    pdfmetrics.registerFont(font)
                return tuple(f.fontName for f in pair)
            except (ImportError, OSError, ValueError, KeyError, StopIteration, TTFError) as exc:
                warnings.warn(f'PingFang SC unavailable: {exc}')
    fonts = Path(os.getenv('WINDIR', 'C:/Windows')) / 'Fonts'
    for regular, bold in [(fonts / 'msyh.ttc', fonts / 'msyhbd.ttc'),
                          (fonts / 'msyh.ttf', fonts / 'msyhbd.ttf'),
                          (Path('/System/Library/Fonts/STHeiti Light.ttc'), Path('/System/Library/Fonts/STHeiti Medium.ttc')),
                          (Path('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc'), None)]:
        if regular.is_file():
            pdfmetrics.registerFont(TTFont('ReportCN', str(regular)))
            if bold and bold.is_file():
                pdfmetrics.registerFont(TTFont('ReportBold', str(bold)))
                return 'ReportCN', 'ReportBold'
            return 'ReportCN', 'ReportCN'
    pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'))
    return 'STSong-Light', 'Helvetica-Bold'
