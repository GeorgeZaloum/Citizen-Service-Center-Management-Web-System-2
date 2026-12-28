from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from .report_writer import ReportFileError, ReportWriter

HEADER_FILL = PatternFill("solid", fgColor="0B5D3B")
TOTAL_FILL = PatternFill("solid", fgColor="F8F6F0")


class ExcelWriter(ReportWriter):
    """Adapter to openpyxl: one right-to-left sheet with the title, the filters, the rows and the totals."""

    @staticmethod
    def write(document: dict) -> bytes:
        try:
            workbook = Workbook()
            sheet = workbook.active
            sheet.title = "Report"
            sheet.sheet_view.rightToLeft = True
            width = max(len(document["headers"]), 2)

            sheet.append([document["title"]])
            sheet["A1"].font = Font(bold=True, size=14)
            sheet.append([document["center_name"]])
            for label, value in document["filters"]:
                sheet.append([label, value])
            sheet.append(["تاريخ التوليد", document["generated_at"]])
            sheet.append([])

            sheet.append(document["headers"])
            header_row = sheet.max_row
            for cell in sheet[header_row]:
                cell.font = Font(bold=True, color="FFFFFF")
                cell.fill = HEADER_FILL
                cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            for row in document["rows"]:
                sheet.append([_cell(value, kind) for value, kind in zip(row, document["kinds"], strict=False)])
            sheet.freeze_panes = sheet.cell(row=header_row + 1, column=1)

            sheet.append([])
            for label, value in document["totals"]:
                sheet.append([label, _cell(value, "number")])
                for cell in sheet[sheet.max_row]:
                    cell.font = Font(bold=True)
                    cell.fill = TOTAL_FILL

            for index in range(1, width + 1):
                letter = get_column_letter(index)
                longest = max((len(str(c.value)) for c in sheet[letter] if c.value is not None), default=8)
                sheet.column_dimensions[letter].width = min(max(longest + 2, 10), 50)

            buffer = BytesIO()
            workbook.save(buffer)
            return buffer.getvalue()
        except Exception as error:  # noqa: BLE001 - any library failure is UC-65 2b
            raise ReportFileError(str(error)) from error


def _cell(value, kind):
    """Numbers stay numbers in the sheet so they can be summed."""
    if kind == "number" and value not in (None, "—"):
        try:
            number = float(value)
            return int(number) if number.is_integer() else number
        except (TypeError, ValueError):
            return value
    return value
