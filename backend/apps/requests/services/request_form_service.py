from datetime import date
from decimal import Decimal, InvalidOperation

from shared.exceptions import ValidationFailed

MAX_TEXT_LENGTH = 1000


class RequestFormService:
    """FR-REQ-01: the citizen's answers checked against the service version's form.

    Answers are keyed by field id. A draft may be incomplete (`complete=False`); submission
    needs every required field. Each value is checked against its field type.
    """

    @staticmethod
    def clean(definition, form_data, *, complete):
        """The answers to store, or ValidationFailed with {"form_data": {field_id: [messages]}}."""
        fields = {str(field["id"]): field for field in definition.get("fields", [])}
        errors = {key: ["This field is not part of the service form."] for key in form_data if key not in fields}
        cleaned = {}
        for key, field in fields.items():
            value = form_data.get(key)
            if value is None or (isinstance(value, str) and not value.strip()):
                if complete and field["is_required"]:
                    errors[key] = ["This field is required."]
                continue
            problem, clean_value = RequestFormService._check(field, value)
            if problem:
                errors[key] = [problem]
            else:
                cleaned[key] = clean_value
        if errors:
            raise ValidationFailed(
                "Some answers are missing or invalid.", code="invalid_form_data", details={"form_data": errors}
            )
        return cleaned

    @staticmethod
    def valid_answers(definition, form_data):
        """The answers that still fit a newer version of the form; the others are dropped."""
        fields = {str(field["id"]): field for field in definition.get("fields", [])}
        kept = {}
        for key, value in form_data.items():
            if key in fields:
                problem, clean_value = RequestFormService._check(fields[key], value)
                if not problem:
                    kept[key] = clean_value
        return kept

    @staticmethod
    def missing_fields(definition, form_data):
        """The ids of the required fields that are not answered yet."""
        return [
            field["id"]
            for field in definition.get("fields", [])
            if field["is_required"] and form_data.get(str(field["id"])) in (None, "")
        ]

    @staticmethod
    def _check(field, value):
        """(problem, cleaned value) for one answer."""
        kind = field["field_type"]
        if kind == "TEXT":
            if not isinstance(value, str):
                return "Enter text.", None
            value = value.strip()
            if len(value) > MAX_TEXT_LENGTH:
                return f"Enter at most {MAX_TEXT_LENGTH} characters.", None
            return None, value
        if kind == "NUMBER":
            return RequestFormService._number(value)
        if kind == "DATE":
            try:
                return None, date.fromisoformat(str(value)).isoformat()
            except ValueError:
                return "Enter a date in the form YYYY-MM-DD.", None
        if kind == "LIST":
            if value not in field["options"]:
                return "Choose one of the listed options.", None
            return None, value
        return "Unknown field type.", None

    @staticmethod
    def _number(value):
        if isinstance(value, bool):
            return "Enter a number.", None
        try:
            number = Decimal(str(value).strip())
        except InvalidOperation:
            return "Enter a number.", None
        if not number.is_finite():
            return "Enter a number.", None
        return None, int(number) if number == number.to_integral_value() else float(number)
