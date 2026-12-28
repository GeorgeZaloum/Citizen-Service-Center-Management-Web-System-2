"""Every module follows the one template, so knowing one module is knowing all of them.

urls.py -> views.py -> serializers.py -> services/ -> repositories/ (writes) | selectors/ (reads) -> models/
"""

import ast
import re
from pathlib import Path

from django.test import SimpleTestCase

APPS = Path(__file__).resolve().parents[1] / "apps"
MODULES = sorted(path.parent for path in APPS.glob("*/apps.py"))
PACKAGES = ["api", "models", "repositories", "selectors", "services", "tests"]
FILES = ["admin.py", "apps.py", "api/urls.py", "api/views.py", "api/serializers.py", "api/permissions.py"]
QUERY_CALLS = {"select_related", "prefetch_related", "annotate", "aggregate", "select_for_update", "bulk_create"}


def _snake(name):
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name).lower()


class ModuleTemplateTests(SimpleTestCase):
    def test_every_module_has_the_same_packages_and_files(self):
        missing = [f"{m.name}/{p}" for m in MODULES for p in PACKAGES if not (m / p / "__init__.py").exists()]
        missing += [f"{m.name}/{f}" for m in MODULES for f in FILES if not (m / f).exists()]
        self.assertEqual(missing, [])

    def test_each_repository_and_service_file_is_named_after_its_class(self):
        wrong = []
        for module in MODULES:
            for layer in ("repositories", "services"):
                for path in (module / layer).glob("*_*.py"):
                    if path.name == "__init__.py" or path.name == "session_store.py":
                        continue
                    body = ast.parse(path.read_text(encoding="utf-8")).body
                    if path.stem not in {_snake(node.name) for node in body if isinstance(node, ast.ClassDef)}:
                        wrong.append(path.relative_to(APPS).as_posix())
        self.assertEqual(wrong, [])

    def test_views_serializers_and_services_hold_no_database_query(self):
        """Reads belong to selectors/, writes to repositories/; a view never reaches a repository."""
        found = []
        for module in MODULES:
            for path in [*(module / "api").glob("*.py"), *(module / "services").glob("*.py")]:
                for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
                    where = f"{path.relative_to(APPS).as_posix()}:{getattr(node, 'lineno', 0)}"
                    if isinstance(node, ast.Attribute) and node.attr in {"objects", *QUERY_CALLS}:
                        found.append(f"{where} .{node.attr}")
                    in_api = path.parent.name == "api" and isinstance(node, ast.ImportFrom)
                    if in_api and ".repositories" in (node.module or ""):
                        found.append(f"{where} imports {node.module}")
        self.assertEqual(found, [])
