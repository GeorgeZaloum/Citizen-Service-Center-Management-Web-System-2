from abc import ABC, abstractmethod


class ReportFileError(Exception):
    """The report file could not be generated (UC-65 2b)."""


class ReportWriter(ABC):
    """Port for the report file formats (UC-65). Each format is an adapter to one library;
    a new format is a new subclass added to `FORMATS` in ReportService."""

    @staticmethod
    @abstractmethod
    def write(document: dict) -> bytes:
        """The report document (title, filters, headers, rows, totals) as the bytes of one file."""
