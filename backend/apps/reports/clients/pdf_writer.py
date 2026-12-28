from io import BytesIO
from pathlib import Path

import arabic_reshaper
from django.conf import settings
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

try:
    from bidi import get_display
except ImportError:  # python-bidi before 0.5
    from bidi.algorithm import get_display

from .report_writer import ReportFileError, ReportWriter

FONT_NAME = "ReportArabic"
# Fonts with Arabic letters found on the usual systems, when REPORT_PDF_FONT is not set.
FONT_CANDIDATES = [
    "C:/Windows/Fonts/tahoma.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
]
CELL_MAX = 70
GREEN = colors.HexColor("#0B5D3B")
CREAM = colors.HexColor("#F8F6F0")


def shape(text) -> str:
    """Joins the Arabic letters and puts the line in visual order, as reportlab draws left to right."""
    return get_display(arabic_reshaper.reshape(str(text)))


def labelled(label, value) -> str:
    """ "label: value" in visual order. A value without Arabic letters (dates, numbers) is kept as it
    is, on the left, so the bidi pass cannot reorder its digits and dashes."""
    if any("؀" <= char <= "ۿ" for char in str(value)):
        return shape(f"{label}: {value}")
    return f"{value} :{shape(label)}"


def _register_font() -> str:
    if FONT_NAME in pdfmetrics.getRegisteredFontNames():
        return FONT_NAME
    candidates = [settings.REPORT_PDF_FONT] if settings.REPORT_PDF_FONT else FONT_CANDIDATES
    for path in candidates:
        if path and Path(path).is_file():
            pdfmetrics.registerFont(TTFont(FONT_NAME, path))
            return FONT_NAME
    raise ReportFileError("No font with Arabic letters was found. Set REPORT_PDF_FONT.")


class PdfWriter(ReportWriter):
    """Adapter to reportlab: an A4 landscape page, right to left, with the title, the filters,
    the rows and the totals. Long cells are shortened (the Excel file keeps the full text)."""

    @staticmethod
    def write(document: dict) -> bytes:
        try:
            font = _register_font()
            buffer = BytesIO()
            page = SimpleDocTemplate(
                buffer,
                pagesize=landscape(A4),
                rightMargin=12 * mm,
                leftMargin=12 * mm,
                topMargin=12 * mm,
                bottomMargin=12 * mm,
                title=document["title"],
            )
            title = ParagraphStyle("title", fontName=font, fontSize=16, leading=22, alignment=2, textColor=GREEN)
            line = ParagraphStyle("line", fontName=font, fontSize=10, leading=15, alignment=2)
            story = [
                Paragraph(shape(document["title"]), title),
                Paragraph(shape(document["center_name"]), line),
            ]
            for label, value in [*document["filters"], ("تاريخ التوليد", document["generated_at"])]:
                story.append(Paragraph(labelled(label, value), line))
            story.append(Spacer(1, 6 * mm))

            # Right to left: the first column is drawn on the right.
            headers = [shape(h) for h in reversed(document["headers"])]
            rows = [[shape(_short(v)) for v in reversed(row)] for row in document["rows"]]
            table = Table([headers, *rows], repeatRows=1, hAlign="RIGHT")
            table.setStyle(
                TableStyle(
                    [
                        ("FONTNAME", (0, 0), (-1, -1), font),
                        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                        ("BACKGROUND", (0, 0), (-1, 0), GREEN),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#C9C2B0")),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, CREAM]),
                    ]
                )
            )
            story.append(table)
            story.append(Spacer(1, 6 * mm))
            totals = Table([[shape(value), shape(label)] for label, value in document["totals"]], hAlign="RIGHT")
            totals.setStyle(
                TableStyle(
                    [
                        ("FONTNAME", (0, 0), (-1, -1), font),
                        ("FONTSIZE", (0, 0), (-1, -1), 10),
                        ("BACKGROUND", (1, 0), (1, -1), CREAM),
                        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#C9C2B0")),
                        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ]
                )
            )
            story.append(totals)
            page.build(story)
            return buffer.getvalue()
        except ReportFileError:
            raise
        except Exception as error:  # noqa: BLE001 - any library failure is UC-65 2b
            raise ReportFileError(str(error)) from error


def _short(value) -> str:
    text = str(value).replace("\n", " ")
    return text if len(text) <= CELL_MAX else text[: CELL_MAX - 1] + "…"
