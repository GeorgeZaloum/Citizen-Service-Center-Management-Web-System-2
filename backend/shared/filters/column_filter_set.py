from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter

from shared.exceptions import ValidationFailed
from shared.pagination import paginate

ORDERING_PARAM = "ordering"


class ColumnFilterSet:
    """Filtering and sorting a table by any of its columns, declared once per table.

    Used by every list endpoint: `?<column>=…` filters (see shared.filters.columns) and
    `?ordering=-submitted_at,reference_number` sorts. Every error is reported together, under
    the parameter that caused it. The description of the columns goes back in `meta.filters`,
    so the table on screen builds its filter row from the server and never offers a filter
    the server would refuse.
    """

    def __init__(self, columns: dict, *, default_ordering=None):
        self.columns = columns
        self.default_ordering = default_ordering

    def apply(self, queryset, query):
        """(filtered queryset, the parameters that were applied)."""
        errors = {}
        for key, column in self.columns.items():
            if column.filterable:
                queryset = column.apply(queryset, key, query, errors)
        ordering = self._ordering(query.get(ORDERING_PARAM, ""), errors)
        if errors:
            raise ValidationFailed("Some filters are invalid.", code="invalid_filter", details=errors)
        if ordering:
            queryset = queryset.order_by(*ordering, "pk")
        elif self.default_ordering:
            queryset = queryset.order_by(*self.default_ordering)
        applied = {
            param: query.get(param)
            for key, column in self.columns.items()
            for param in column.params(key)
            if column.filterable and query.get(param, "").strip()
        }
        if query.get(ORDERING_PARAM):
            applied[ORDERING_PARAM] = query.get(ORDERING_PARAM)
        return queryset, applied

    def _ordering(self, raw, errors):
        fields = []
        for item in [part.strip() for part in raw.split(",") if part.strip()]:
            descending = item.startswith("-")
            key = item.lstrip("-")
            column = self.columns.get(key)
            if column is None or not column.sortable:
                errors.setdefault(ORDERING_PARAM, []).append(f"Cannot sort by {key}.")
                continue
            fields.append(f"{'-' if descending else ''}{column.field}")
        return fields

    def describe(self) -> list[dict]:
        return [column.describe(key) for key, column in self.columns.items()]

    def meta(self, applied) -> dict:
        return {"columns": self.describe(), "applied": applied}

    def openapi_parameters(self) -> list[OpenApiParameter]:
        parameters = []
        for key, column in self.columns.items():
            for param in column.params(key) if column.filterable else []:
                kind = OpenApiTypes.DATE if column.type == "date" else OpenApiTypes.STR
                parameters.append(
                    OpenApiParameter(param, kind, required=False, description=f"Column filter ({column.type}).")
                )
        sortable = [key for key, column in self.columns.items() if column.sortable]
        parameters.append(
            OpenApiParameter(
                ORDERING_PARAM,
                OpenApiTypes.STR,
                required=False,
                description="Comma-separated columns, `-` for descending: " + ", ".join(sortable),
            )
        )
        return parameters


def filter_and_paginate(request, queryset, column_set):
    """Apply the column filters of `request`, paginate, and return (items, meta with `filters`)."""
    queryset, applied = column_set.apply(queryset, request.query_params)
    items, meta = paginate(request, queryset)
    meta["filters"] = column_set.meta(applied)
    return items, meta
