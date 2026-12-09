import os
import re
from io import BytesIO
from pathlib import Path
from typing import List, Sequence

import arabic_reshaper
from bidi.algorithm import get_display
from django.http import HttpResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ARABIC_FONT_NAME = 'SotrahArabic'


def _register_arabic_font() -> str:
    """يسجل خط TTF داعم للعربية (DejaVuSans) في ReportLab لتجنب ظهور مربعات."""
    if ARABIC_FONT_NAME in pdfmetrics.getRegisteredFontNames():
        return ARABIC_FONT_NAME

    candidates = [
        Path(__file__).resolve().parent / 'fonts' / 'DejaVuSans.ttf',
        Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'),
        Path('C:/Windows/Fonts/DejaVuSans.ttf'),
        Path('C:/Windows/Fonts/arial.ttf'),
        Path('C:/Windows/Fonts/tahoma.ttf'),
    ]
    for font_path in candidates:
        if font_path.exists():
            try:
                pdfmetrics.registerFont(TTFont(ARABIC_FONT_NAME, str(font_path)))
                return ARABIC_FONT_NAME
            except Exception:
                continue
    return 'Helvetica'


def _shape_text(val) -> str:
    text = '' if val is None else str(val)
    try:
        reshaped = arabic_reshaper.reshape(text)
        return get_display(reshaped)
    except Exception:
        return text


def export_xlsx_response(filename: str, sheet_title: str, headers: Sequence[str], rows: List[Sequence]) -> HttpResponse:
    wb = Workbook()
    ws = wb.active
    safe_title = re.sub(r'[\\/*?:\[\]]', '-', sheet_title or 'Report').strip() or 'Report'
    ws.title = safe_title[:31]
    ws.sheet_view.rightToLeft = True

    header_fill = PatternFill(start_color='1E3A5F', end_color='1E3A5F', fill_type='solid')
    header_font = Font(color='FFFFFF', bold=True)

    ws.append(list(headers))
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal='center', vertical='center')

    for row in rows:
        ws.append([str(v) if v is not None else '' for v in row])

    for col in ws.columns:
        max_len = max((len(str(c.value or '')) for c in col), default=10)
        ws.column_dimensions[col[0].column_letter].width = min(max(max_len + 4, 12), 45)

    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)

    response = HttpResponse(
        buffer.getvalue(),
        content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    response['Content-Disposition'] = f'attachment; filename="{filename}.xlsx"'
    return response


def export_pdf_response(filename: str, title: str, headers: Sequence[str], rows: List[Sequence]) -> HttpResponse:
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=landscape(A4), topMargin=24, bottomMargin=24)
    font_name = _register_arabic_font()
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        'SotrahTitle',
        parent=styles['Title'],
        fontName=font_name,
        fontSize=14,
        leading=18,
    )
    elements = [
        Paragraph(_shape_text(title), title_style),
        Spacer(1, 12),
    ]

    table_data = [[_shape_text(h) for h in headers]]
    for r in rows:
        table_data.append([_shape_text(v)[:60] for v in r])

    if len(table_data) == 1:
        table_data.append([_shape_text('No records')] + [''] * (len(headers) - 1))

    table = Table(table_data, repeatRows=1)
    table.setStyle(TableStyle([
        ('FONTNAME', (0, 0), (-1, -1), font_name),
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1E3A5F')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
        ('FONTSIZE', (0, 0), (-1, -1), 8),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.whitesmoke, colors.white]),
    ]))
    elements.append(table)
    doc.build(elements)

    pdf_bytes = buffer.getvalue()
    buffer.close()

    response = HttpResponse(pdf_bytes, content_type='application/pdf')
    response['Content-Disposition'] = f'attachment; filename="{filename}.pdf"'
    return response
