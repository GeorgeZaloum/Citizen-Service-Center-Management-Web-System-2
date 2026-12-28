"""Column types for filtering a table by each of its columns (ColumnFilterSet).

Each column reads its own query parameters, named after the column key:

    text      ?name=ahm                     contains, case ignored
    choice    ?status=NEW,IN_PROGRESS       one of the values
    id        ?department=3,5  ?assigned_to=none
    number    ?amount_min=10&amount_max=90
    date      ?submitted_at_from=2026-11-01&submitted_at_to=2026-11-30   (whole days, inclusive)
    boolean   ?is_read=true
    sort-only no filter, ordering only (the expected completion date, by the user's decision)
"""

from datetime import date
from decimal import Decimal, InvalidOperation

from django.db.models import Q

TRUE_VALUES = {"true", "1", "yes"}
FALSE_VALUES = {"false", "0", "no"}
MAX_TEXT = 150
MAX_VALUES = 30


class Column:
    type = "text"
    filterable = True

    def __init__(self, field, *, sortable=True, label=""):
        self.field = field
        self.sortable = sortable
        self.label = label

    def params(self, key) -> list[str]:
        return [key]

    def apply(self, queryset, key, query, errors):
        return queryset

    def describe(self, key) -> dict:
        return {
            "key": key,
            "type": self.type,
            "params": self.params(key) if self.filterable else [],
            "sortable": self.sortable,
            **({"label": self.label} if self.label else {}),
        }

    @staticmethod
    def _values(raw):
        values = [value.strip() for value in raw.split(",") if value.strip()]
        return values[:MAX_VALUES]


class TextColumn(Column):
    """Contains, case ignored; several fields are OR-ed (a full name or an email, say)."""

    type = "text"

    def __init__(self, field, *also, **kwargs):
        super().__init__(field, **kwargs)
        self.fields = (field, *also)

    def apply(self, queryset, key, query, errors):
        raw = query.get(key, "").strip()
        if not raw:
            return queryset
        if len(raw) > MAX_TEXT:
            errors[key] = [f"At most {MAX_TEXT} characters."]
            return queryset
        condition = Q()
        for field in self.fields:
            condition |= Q(**{f"{field}__icontains": raw})
        return queryset.filter(condition)


class ChoiceColumn(Column):
    type = "choice"

    def __init__(self, field, choices, **kwargs):
        super().__init__(field, **kwargs)
        self.choices = [value for value, _ in choices] if choices and isinstance(choices[0], tuple) else list(choices)

    def apply(self, queryset, key, query, errors):
        values = self._values(query.get(key, ""))
        if not values:
            return queryset
        unknown = [value for value in values if value not in self.choices]
        if unknown:
            errors[key] = [f"Unknown value(s): {', '.join(unknown)}."]
            return queryset
        return queryset.filter(**{f"{self.field}__in": values})

    def describe(self, key) -> dict:
        return {**super().describe(key), "choices": self.choices}


class IdColumn(Column):
    """A related record by id; `none` for "not set" (an unassigned request, say)."""

    type = "id"

    def apply(self, queryset, key, query, errors):
        values = self._values(query.get(key, ""))
        if not values:
            return queryset
        wants_none = "none" in values
        ids = [value for value in values if value != "none"]
        if any(not value.isdigit() for value in ids):
            errors[key] = ["Comma-separated ids, or none."]
            return queryset
        condition = Q(**{f"{self.field}__in": [int(value) for value in ids]}) if ids else Q(pk__in=[])
        if wants_none:
            condition |= Q(**{f"{self.field}__isnull": True})
        return queryset.filter(condition)


class NumberColumn(Column):
    type = "number"

    def params(self, key):
        return [f"{key}_min", f"{key}_max"]

    def apply(self, queryset, key, query, errors):
        for param, lookup in ((f"{key}_min", "gte"), (f"{key}_max", "lte")):
            raw = query.get(param, "").strip()
            if not raw:
                continue
            try:
                value = Decimal(raw)
            except InvalidOperation:
                errors[param] = ["A number is required."]
                continue
            queryset = queryset.filter(**{f"{self.field}__{lookup}": value})
        return queryset


class DateColumn(Column):
    """Whole days, both ends included; works on date and datetime fields (in the center's time zone)."""

    type = "date"

    def __init__(self, field, *, is_datetime=True, **kwargs):
        super().__init__(field, **kwargs)
        self.is_datetime = is_datetime

    def params(self, key):
        return [f"{key}_from", f"{key}_to"]

    def apply(self, queryset, key, query, errors):
        bounds = {}
        for param, lookup in ((f"{key}_from", "gte"), (f"{key}_to", "lte")):
            raw = query.get(param, "").strip()
            if not raw:
                continue
            try:
                bounds[lookup] = date.fromisoformat(raw)
            except ValueError:
                errors[param] = ["A date is required: YYYY-MM-DD."]
        if "gte" in bounds and "lte" in bounds and bounds["gte"] > bounds["lte"]:
            errors[f"{key}_to"] = ["The end date comes before the start date."]
            return queryset
        target = f"{self.field}__date" if self.is_datetime else self.field
        for lookup, value in bounds.items():
            queryset = queryset.filter(**{f"{target}__{lookup}": value})
        return queryset


class BooleanColumn(Column):
    type = "boolean"

    def apply(self, queryset, key, query, errors):
        raw = query.get(key, "").strip().lower()
        if not raw:
            return queryset
        if raw not in TRUE_VALUES | FALSE_VALUES:
            errors[key] = ["true or false."]
            return queryset
        return queryset.filter(**{self.field: raw in TRUE_VALUES})


class SortOnlyColumn(Column):
    """Shown and sortable, never filtered."""

    type = "sort_only"
    filterable = False

    def params(self, key):
        return []
