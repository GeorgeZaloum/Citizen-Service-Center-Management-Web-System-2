# Citizen Service Center Management Web System

Graduation project (Software Engineering, Solo Scrum). A web system that digitizes the
transactions of a citizen service center: citizens submit and track requests, employees
process the requests of their own department, department managers run their department,
and the System Administrator manages the whole center.

## Architecture Statement
The system follows a Client-Server Architecture in three tiers: presentation (React in the browser), application (Django) and data (PostgreSQL).
The backend is organized using a 3-Layer Architecture (Presentation, Business Logic, Data Access)
within a Modular Monolith design. SOLID principles are applied to improve maintainability and code quality.

## Project Documents
| Document | Location |
|---|---|
| Graduation report (seven chapters, references, appendix) | [Report folder](ملفات%20التقرير%20و%20الدراسات%20و%20المراجع/تقرير/) |
| Defense presentation | [Presentation folder](ملفات%20التقرير%20و%20الدراسات%20و%20المراجع/عرض/) |
| Demo video (6 minutes, with chapters; `Parts/` holds one file per part) | [Demo folder](ملفات%20التقرير%20و%20الدراسات%20و%20المراجع/ديمو/) |
| Analysis, planning, architecture and testing documents | [Detailed files](ملفات%20التقرير%20و%20الدراسات%20و%20المراجع/الملفات%20التفصيلية/) |

## Technology Stack
- Backend: Django 5.2 LTS, Django REST Framework, drf-spectacular (OpenAPI), Django sessions with CSRF
- Database: PostgreSQL
- Frontend: React, TypeScript and Vite (`frontend/`), Arabic and English

## Current Status
**Sprint 1 – Account & Access Management: complete on the backend.** 28 requirements
(FR-AUTH-01 – 07, FR-VER-01, FR-DEP-01 – 07, FR-USR-01 – 09, FR-LOG-01, FR-LOG-02, FR-LOG-05,
FR-SET-01), use cases UC-01 – UC-19.

**Sprint 2 – Service Builder & Request Decisions: complete on the backend.** 18 requirements
(FR-SRV-01 – 08, FR-CAT-01 – 03, FR-VER-02, FR-PRC-03 – 08), use cases UC-20 – UC-33. Decisions are tested on
sample requests: the citizen's submission arrives in Sprint 3 and taking a request in Sprint 4.

**Sprint 3 – Request Submission, Payments & Archiving: complete on the backend.** 19 requirements
(FR-REQ-01 – 09, FR-PAY-01 – 06, FR-ARC-01 – 03, FR-SET-03). The citizen applies through a draft, uploads the
documents, reviews and submits; pays on the Stripe Test Mode page; provides the documents an employee asks for;
cancels before processing starts. Completed and rejected requests enter an immutable, searchable archive. Taking a
request (NEW → IN_PROGRESS), tracking and notifications arrive in Sprint 4.

**Sprint 4 – Request Assignment, Tracking & Notifications: complete.** 12 requirements (FR-PRC-01, 02, 09 – 11,
FR-TRK-01, 02, FR-NTF-01 – 04, FR-SET-02), use cases UC-44 – UC-54. An employee takes a request in a locked
transaction; the Department Manager follows and reassigns; the System Administrator views all; the citizen tracks by
reference number and timeline; emails go out after commit, and a mail failure never cancels the operation.

**Sprint 5 – Feedback, Complaints & Performance Reporting: complete.** 19 requirements (FR-FBK-01, 02,
FR-CMP-01 – 06, FR-KPI-01 – 07, FR-RPT-01, 02, FR-LOG-03, 04), use cases UC-55 – UC-67. The citizen rates a completed
request once and files complaints that reach the right administrative level and stay hidden from their subject; the
managers close them with the action taken. Dashboards, stalled requests, revenue, five filterable reports exported as
PDF or Excel, and the activity log screens are read-only queries scoped on the server.

**Sprint 6 – Working Calendar, Delay Escalation & Oversight: complete.** 25 requirements (FR-CAL-01 – 04, FR-NTF-05, 06,
FR-DEP-08 – 11, FR-CAT-04, 05, FR-ARC-04 – 06, FR-SUP-01 – 04, FR-SRV-09, 10, FR-REG-01 – 04), use cases UC-68 – UC-86. Due
dates in the center's working time, a three-level delay ladder, department closure with a deadline, tamper-evident monthly
archives, an oversight board, managed stamp kinds, reviewed English content and the governorates of the landing page.

Totals: 121 requirements, 86 use cases, 13 modules, 32 tables, 161 REST operations. 551 tests passing on PostgreSQL and 215 in
the front end (30 December 2026). Opening or refreshing the site shows a loading screen for at least two seconds
(`frontend/src/app/splash.ts`), until the session, the fonts and the first content are ready.

**Front end (Sprint 2 screens):** the Department Manager's service builder (`/manager/services`), the System
Administrator's services supervision (`/admin/services`), the public catalog (`/services`) and the employee's
requests with their decisions (`/employee/requests`).
**Front end (Sprint 3 screens):** the citizen's requests (`/citizen/requests`: draft form, documents, review,
submission, payment on Stripe and its receipt, requested documents, cancellation), the archive for staff
(`/employee|manager|admin/archive`) and the integration settings (`/admin/integrations`). The mock server (`VITE_USE_MOCKS=true`) answers these
endpoints like the backend; `npm run dev -- --mode real` with a local `.env.real.local` uses the real backend.
**Front end (Sprint 4 screens):** taking a request (`/employee/requests`), following and reassigning (`/manager/requests`),
all requests (`/admin/requests`), tracking (`/citizen/track`), the timeline on the citizen's request page, notifications
(`/notifications`, the bell in the top bar) and the email templates (`/admin/notification-templates`).
**Front end (Sprint 5 screens):** the rating and the complaint on the citizen's request page and `/citizen/complaints`;
`/manager|admin/complaints`, `/manager|admin/dashboard`, `/manager|admin/stalled`, `/manager|admin/reports` and
`/manager|admin/activity-log`.
**Front end (Sprint 6 screens):** `/admin/calendar`, `/admin/automation` (delay policy, monthly archive), `/manager|admin/oversight`,
`/admin/stamps`, `/admin/landing`, the closure and the notice on the department page, the English review in the service builder,
"When will your request be completed?" on the service page, and `/governorates/{slug}`.

---

## Repository Structure

```
Citizen-Service-Center-Management-Web-System/
├── .env.example          copy to .env (never committed)
├── README.md
└── backend/
    ├── manage.py · requirements.txt · pytest.ini · pyproject.toml · conftest.py
    ├── config/           settings/base.py · urls.py · wsgi.py · asgi.py · tests.py (API contract test) ·
    │                     test_module_template.py (every module keeps the template below)
    ├── shared/           code used by every module
    │   ├── constants/    roles, account statuses, role capabilities
    │   ├── exceptions/   domain exceptions + the handler that formats every error
    │   ├── pagination/   ?page= and ?page_size=
    │   ├── permissions/  role permissions + session authentication with CSRF
    │   ├── responses/    success_response(), error_payload(), OpenAPI envelope
    │   ├── utils/        client IP, before/after values for the activity log
    │   └── validators/   password strength, phone, national ID, ID card image
    ├── apps/
    │   ├── accounts/         users, authentication, ID card images (UC-01 – UC-08, UC-15 – UC-18)
    │   ├── departments/      departments and their lifecycle (UC-09 – UC-14)
    │   ├── audit/            immutable activity log (FR-LOG-01, FR-LOG-02, FR-LOG-05)
    │   ├── center_settings/  center information in Arabic and English (UC-19)
    │   ├── services/         service builder, versions and the public catalog (UC-20 – UC-28)
    │   ├── requests/         requests, their status machine, the citizen's submission and the employee's decisions
    │   ├── payments/         payments through the PaymentGateway interface; Stripe Test Mode in clients/
    │   ├── archive/          immutable archive of completed and rejected requests
    │   ├── notifications/    in-system notifications, email templates, overdue alerts; SMTP in clients/
    │   ├── feedback/         ratings and complaints
    │   ├── reports/          dashboards, trends and exported reports (no table of its own); PDF/Excel in clients/
    │   ├── translation/      Arabic to English when content is written (no table of its own); engines in clients/
    │   └── regions/          the 5 regions and 14 governorates of the landing page; Wikimedia Commons in clients/
    └── docs/openapi.yaml     API contract for the front end
```

### The module template (every module, every sprint)

```
apps/<module>/
├── models/          one file per model; __init__.py exports them
├── repositories/    create / get / save / delete: the data access of each model
├── selectors/       read queries (lists, filters, department isolation)
├── services/        one service class per entity, static methods: the business rules
├── api/
│   ├── views.py         thin: validate with a serializer, call the service, return success_response
│   ├── serializers.py   input validation and output shape
│   ├── urls.py          mounted at /api/v1/<module>/ in config/urls.py
│   └── permissions.py   who may call the module's endpoints
├── tests/           APITestCase / TestCase per use case (helpers.py when several files share fixtures)
├── management/commands/   (when needed) seed and scheduled commands
├── clients/         (when needed) adapters to external services: an abstract port + one class per library
├── migrations/
├── admin.py · apps.py
```

**One naming rule, every module.** Each file holds one class (or the functions of one entity) and is named after it,
so knowing one module is knowing all thirteen. `config/test_module_template.py` fails if a module breaks the rule:

| Folder | File | Content | Example |
|---|---|---|---|
| `models/` | `<entity>.py` | `class <Entity>(models.Model)` | `requests/models/request_attachment.py` → `RequestAttachment` |
| `repositories/` | `<entity>_repository.py` | `class <Entity>Repository` (writes, get by id) | `services/repositories/stamp_type_repository.py` → `StampTypeRepository` |
| `selectors/` | `<entity>_selectors.py` | read functions, department isolation | `archive/selectors/archived_request_selectors.py` |
| `services/` | `<entity>_service.py` | `class <Entity>Service`, static methods | `reports/services/kpi_service.py` → `KpiService` |
| `clients/` | `<port>.py` + one file per adapter | abstract port + adapters | `PaymentGateway` → `StripeGateway`; `ReportWriter` → `PdfWriter`, `ExcelWriter`; `MailSender` |
| `api/` | `views.py` · `serializers.py` · `urls.py` · `permissions.py` | the HTTP layer only | `feedback/api/permissions.py` → `CanGiveFeedback` |

Every module has the same packages. `reports` and `translation` have no table, so their `models/` and `repositories/`
packages are empty and they have no migrations; `audit` has no management command.

**Request flow:** `urls.py → views.py → serializers.py (input) → services/ (rules) → repositories/ or selectors/ (database) → models/`,
then back as `{success, message, data, meta}`, or as `{success: false, error: {type, code, details}}` when a
service raises a `shared.exceptions` error. No database query in views, serializers or services (reads go through
`selectors/`, writes through `repositories/`), no business rule in views.

**Adding a sprint:** create the new modules with exactly these folders (Sprint 2: `services`; Sprints 2 – 4:
`requests`; Sprint 3: `payments`, `archive`; Sprint 4: `notifications`; Sprint 5: `feedback`, `reports`; Sprint 6: `regions`, `translation`), add one
line per module to `config/urls.py` and `INSTALLED_APPS`, record every sensitive operation with
`AuditService.log(...)`, and regenerate `docs/openapi.yaml`.

---

## Getting Started

A step-by-step Arabic guide for a new machine, including the demo database and the demo accounts: [دليل التشغيل على جهاز جديد.md](دليل%20التشغيل%20على%20جهاز%20جديد.md).

Requirements: Python 3.12+, PostgreSQL 14+.

```bash
copy .env.example .env          # then set DB_PASSWORD, DJANGO_SECRET_KEY, SEED_ADMIN_PASSWORD
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
createdb -U postgres citizen_service_center
python manage.py migrate
python manage.py seed_data        # departments Municipality, Traffic, Civil Registry; center settings; first System Administrator
python manage.py seed_local_data  # optional demo accounts for the front end
python manage.py seed_demo_services  # optional: 4 published demo services built by the demo managers
python manage.py seed_demo_requests  # optional: 3 sample requests per service (2 IN_PROGRESS with a demo payment, 1 NEW unpaid)
python manage.py archive_closed_requests  # once, after upgrading to Sprint 3: archives requests closed before it
python manage.py runserver        # Swagger UI: http://localhost:8000/api/docs/
```

| Command (from `backend/`) | Purpose |
|---|---|
| `pytest` | All tests |
| `pytest apps/departments` | Tests of one module |
| `ruff check . && ruff format --check .` | Lint and formatting |
| `python manage.py spectacular --file docs/openapi.yaml` | Regenerate the API contract (a test fails if it is outdated) |

### Seeded accounts
- System Administrator: `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env` (default email `admin@csc.local`)
- Demo accounts (`seed_local_data`), password `Demo-Pass1`:
  - Department Managers: `manager.municipality@demo.csc`, `manager.traffic@demo.csc`, `manager.civil-registry@demo.csc`
  - Employees: `employee1.<department>@demo.csc`, `employee2.<department>@demo.csc`
  - Citizens: `citizen1@demo.csc`, `citizen2@demo.csc` (with placeholder ID card images)
- Sample requests (`seed_demo_requests`): log in as `employee1.<department>@demo.csc` to try the decisions.

### Payments in Stripe Test Mode
No real money moves, and the card data never reaches the system (the citizen pays on Stripe's page).
1. Create a Stripe account and copy the **test** keys (`pk_test_…`, `sk_test_…`); live keys are refused.
2. As the System Administrator, save them with `PUT /api/v1/center-settings/integrations/`.
3. Install the Stripe CLI (`winget install Stripe.StripeCli`). Stripe cannot reach localhost, so
   `python manage.py stripe_listen` (started by `start-dev.bat` in its own window) forwards the notifications
   to `/api/v1/payments/webhooks/stripe/` with the saved key, and saves the CLI's signing secret (`whsec_…`).
4. Pay with the test card `4242 4242 4242 4242`, any future date, any CVC.

Without a Stripe account, `STRIPE_API_BASE=http://localhost:12111` points the calls at the official `stripe-mock`
server (`docker run -p 12111:12111 stripe/stripe-mock`); it answers the calls but sends no notifications.

---

## API Contract for the Front End

Base URL `/api/v1/`. Full contract: `backend/docs/openapi.yaml`, or Swagger UI at `/api/docs/`.

```json
{ "success": true, "message": "Users list", "data": { "users": [] }, "meta": { "pagination": { "page": 1, "page_size": 20, "total_items": 0, "total_pages": 0 } } }
```
```json
{ "success": false, "error": { "type": "validation_error", "code": "weak_password", "details": { "detail": "The password is not strong enough.", "password": ["The password must contain a digit."] } } }
```

`error.details` always holds `detail` (a message) and, for invalid input, one list of messages per field.
`error.code` is stable: map it to your own messages.

| HTTP | `type` | `code` |
|---|---|---|
| 400 | `validation_error` | `validation_error`, `weak_password`, `incorrect_current_password`, `password_same_as_current`, `confirmation_mismatch`, `invalid_working_hours`, `completion_option_required`, `invalid_appointment` |
| 400 | `request_error` | `malformed_request` |
| 401 | `authentication_error` | `not_authenticated`, `invalid_credentials`, `account_locked` (details: `locked_until`, `retry_after_seconds`) |
| 403 | `permission_error` | `permission_denied`, `csrf_failed`, `already_authenticated`, `account_disabled`, `immutable_field`, `scope_violation`, `self_action_forbidden`, `audit_log_immutable`, `internal_note_immutable` |
| 404 | `not_found` | `not_found` (also for accounts, services and requests outside your department), `service_unavailable` |
| 405 / 415 | `request_error` | `method_not_allowed`, `unsupported_media_type` |
| 409 | `business_rule_violation` | `account_exists`, `email_taken`, `phone_taken`, `invalid_state_transition`, `department_required`, `no_active_department`, `no_other_active_department`, `department_not_active`, `department_name_taken`, `department_not_suspended`, `department_archived`, `department_has_active_accounts`, `department_has_requests`, `department_has_no_requests`, `service_name_taken`, `service_empty`, `service_not_draft`, `service_not_published`, `service_suspended_by_admin`, `manager_without_department`, `request_not_assigned` |
| 500 | `server_error` | `server_error` |

### Session and CSRF
1. Send every request with credentials (`axios.defaults.withCredentials = true`); CORS allows `CORS_ALLOWED_ORIGINS` from `.env`.
2. `GET /api/v1/auth/csrf/` returns the token and sets the `csrftoken` cookie.
3. Send `X-CSRFToken` on every POST, PUT, PATCH and DELETE, login and registration included.
4. Login rotates the token: read the `csrftoken` cookie again after logging in.
5. `GET /api/v1/auth/me/` returns `role`, `department` and `capabilities`: route each role to its interface from it.
   A `401` means the session ended: go to the login page.
6. ID card images, request attachments and resulting documents are binary responses: download them with the session (as a blob).
7. `POST requests/{id}/complete/` is `multipart/form-data` when it carries the resulting PDF.

---

## Endpoints, Use Cases and Requirements

SA = System Administrator, DM = Department Manager.

| Method | Path (`/api/v1/...`) | Use case | Requirements | Roles |
|---|---|---|---|---|
| GET | `auth/csrf/` | — | — | Everyone |
| POST | `auth/register/` (multipart) | UC-01 | FR-AUTH-01, FR-VER-01, FR-USR-03, FR-LOG-02 | Visitors |
| POST | `auth/login/` | UC-02 | FR-AUTH-02, FR-AUTH-07, FR-USR-05, FR-USR-07 | Everyone |
| POST | `auth/logout/` | UC-06 | FR-AUTH-03 | Logged in |
| GET | `auth/me/` | UC-02 step 4 | FR-AUTH-02, FR-USR-07 | Logged in |
| PATCH | `auth/me/` | UC-08 | FR-AUTH-06 | Logged in |
| POST | `auth/me/password/` | UC-07 | FR-AUTH-05 | Logged in |
| GET, PUT, DELETE | `auth/me/photo/` | UC-08 | FR-AUTH-06 | Employee, DM, SA (optional photo) |
| PUT | `auth/me/identity-documents/{front\|back}/` | UC-08 | FR-AUTH-06, FR-VER-01 | Citizen |
| GET | `auth/users/` | UC-18 | FR-USR-09, FR-USR-08 | DM (own employees), SA |
| POST | `auth/users/` | UC-04, UC-05 | FR-USR-01, FR-USR-02, FR-USR-03, FR-DEP-06, FR-LOG-02 | SA (managers), DM (employees) |
| GET | `auth/users/{id}/` | UC-15 – 17 step 2 | FR-USR-08 | DM (own employees), SA |
| PATCH | `auth/users/{id}/` | UC-15 | FR-USR-04, FR-USR-08, FR-LOG-02 | DM (own employees), SA |
| GET, PUT, DELETE | `auth/users/{id}/photo/` | UC-15 | FR-USR-04, FR-LOG-02 | DM (own employees), SA |
| POST | `auth/users/{id}/reset-password/` | UC-03 | FR-AUTH-04, FR-USR-08, FR-LOG-02 | DM (own employees), SA (managers, citizens) |
| PATCH | `auth/users/{id}/status/` | UC-16 | FR-USR-05, FR-USR-08, FR-LOG-02 | DM (own employees), SA (all but self) |
| POST | `auth/users/{id}/transfer/` | UC-17 | FR-USR-06, FR-USR-08, FR-LOG-02 | SA |
| GET | `auth/users/{id}/identity-documents/{front\|back}/` | — | FR-VER-01 | The citizen, SA |
| GET | `departments/` | UC-14 | FR-DEP-01, FR-DEP-07 | SA |
| POST | `departments/` | UC-09 | FR-DEP-02, FR-DEP-06, FR-LOG-02 | SA |
| GET | `departments/{id}/` | UC-14 steps 3 – 4 | FR-DEP-07 | SA |
| PATCH | `departments/{id}/` | UC-10 | FR-DEP-03, FR-LOG-02 | SA |
| DELETE | `departments/{id}/` (body `confirm_name`) | UC-12 | FR-DEP-05, FR-LOG-02 | SA |
| PATCH | `departments/{id}/status/` | UC-11 | FR-DEP-04, FR-LOG-02 | SA |
| POST | `departments/{id}/archive/` | UC-12 2b | FR-DEP-05, FR-LOG-02 | SA |
| POST | `departments/{id}/managers/{user_id}/remove/` | UC-13 | FR-DEP-06, FR-USR-05, FR-USR-06, FR-LOG-02 | SA |
| GET | `center-settings/` | UC-19 step 2, UC-02 3a | FR-SET-01 | Everyone |
| PUT | `center-settings/` | UC-19 | FR-SET-01, FR-LOG-02 | SA |
| GET | `services/` | UC-26 step 2 (SA), department services (DM) | FR-SRV-08, FR-USR-08 | DM (own), SA (all) |
| POST | `services/` | UC-20 | FR-SRV-01, FR-SRV-04, FR-LOG-02 | DM |
| GET | `services/{id}/` | service page | FR-USR-08 | DM (own), SA |
| PATCH | `services/{id}/` | UC-24 | FR-SRV-05, FR-LOG-02 | DM |
| POST | `services/{id}/fields/` | UC-21 | FR-SRV-02, FR-LOG-02 | DM |
| PUT | `services/{id}/fields/order/` | UC-21 | FR-SRV-02 | DM |
| PATCH, DELETE | `services/{id}/fields/{field_id}/` | UC-21 | FR-SRV-02, FR-SRV-05 | DM |
| POST | `services/{id}/attachments/` | UC-22 | FR-SRV-03, FR-LOG-02 | DM |
| PATCH, DELETE | `services/{id}/attachments/{attachment_id}/` | UC-22 | FR-SRV-03, FR-SRV-05 | DM |
| GET | `services/{id}/preview/` | UC-23 steps 1 – 2 | FR-SRV-07 | DM |
| POST | `services/{id}/publish/` | UC-23 | FR-SRV-07, FR-LOG-02 | DM |
| PATCH | `services/{id}/status/` | UC-25, UC-26 | FR-SRV-06, FR-SRV-08, FR-LOG-02 | DM (own), SA (reason required) |
| GET | `services/stamp-types/` | UC-20, UC-24 | FR-SRV-01 | DM, SA |
| GET | `services/catalog/departments/` | UC-27 | FR-CAT-01, FR-CAT-03 | Everyone (landing page cards, catalog filter) |
| GET | `services/catalog/` | UC-27 | FR-CAT-01, FR-CAT-03 | Everyone |
| GET | `services/catalog/{id}/` | UC-28 | FR-CAT-02 | Everyone |
| GET | `requests/` | UC-29 step 1 | FR-USR-08 | Employee, DM (own department), SA |
| GET | `requests/{id}/` | UC-29 | FR-PRC-03, FR-VER-02 | Employee, DM (own department), SA |
| GET | `requests/{id}/attachments/{attachment_id}/` | UC-29 | FR-PRC-03, FR-LOG-01 | Employee, DM (own department), SA |
| GET | `requests/{id}/identity-documents/{front\|back}/` | UC-29 | FR-VER-02, FR-LOG-01 | Employee, DM (own department), SA |
| GET | `requests/{id}/result-document/` | UC-32 | FR-PRC-07 | Employee, DM (own department), SA |
| POST | `requests/{id}/request-documents/` | UC-30 | FR-PRC-04, FR-PRC-05, FR-LOG-01 | Employee (assigned) |
| POST | `requests/{id}/reject/` | UC-31 | FR-PRC-06, FR-PRC-05, FR-LOG-01 | Employee (assigned) |
| POST | `requests/{id}/complete/` (multipart) | UC-32 | FR-PRC-07, FR-PRC-05, FR-LOG-01 | Employee (assigned) |
| POST | `requests/{id}/notes/` | UC-33 | FR-PRC-08, FR-LOG-01 | Employee (own department) |
| POST | `requests/{id}/take/` | UC-45 | FR-PRC-02, FR-PRC-05, FR-PAY-03, FR-LOG-01 | Employee (own department) |
| GET | `requests/{id}/assignable-employees/` | UC-47 | FR-PRC-10 | DM (own department) |
| POST | `requests/{id}/reassign/` | UC-47 | FR-PRC-10, FR-LOG-01 | DM (own department) |
| GET | `requests/my/track/?reference_number=` | UC-49 | FR-TRK-01 | Citizen (own requests) |
| GET | `requests/my/{id}/timeline/` | UC-50 | FR-TRK-02 | Citizen (own requests) |
| GET | `notifications/` · `notifications/unread-count/` | UC-52 | FR-NTF-03 | Every signed-in user (own) |
| POST | `notifications/{id}/open/` · `notifications/read-all/` | UC-52, UC-53 | FR-NTF-03, FR-NTF-04 | Every signed-in user (own) |
| GET | `notifications/templates/` · `notifications/templates/{event}/` | UC-54 | FR-SET-02 | SA |
| PUT | `notifications/templates/{event}/` | UC-54 | FR-SET-02, FR-LOG-02 | SA |
| POST | `notifications/templates/{event}/restore/` | UC-54 | FR-SET-02, FR-LOG-02 | SA |
| GET | `requests/my/` | — | FR-REQ-07 | Citizen (own requests and drafts) |
| POST | `requests/my/` | — | FR-REQ-01, FR-REQ-06, FR-LOG-01 | Citizen |
| GET | `requests/my/{id}/` | — | FR-REQ-03, FR-REQ-07 | Citizen (own) |
| PATCH | `requests/my/{id}/` | — | FR-REQ-01, FR-REQ-06 | Citizen (own draft) |
| DELETE | `requests/my/{id}/` | — | FR-REQ-06, FR-LOG-01 | Citizen (own draft) |
| POST | `requests/my/{id}/attachments/` (multipart) | — | FR-REQ-02 | Citizen (own draft) |
| GET, DELETE | `requests/my/{id}/attachments/{attachment_id}/` | — | FR-ARC-03, FR-REQ-02 | Citizen (own) |
| POST | `requests/my/{id}/submit/` | — | FR-REQ-04, FR-REQ-05, FR-LOG-01 | Citizen (own draft) |
| POST | `requests/my/{id}/cancel/` | — | FR-REQ-09, FR-PAY-06, FR-LOG-01 | Citizen (own, NEW) |
| POST | `requests/my/{id}/document-requests/{document_request_id}/files/` (multipart) | — | FR-REQ-08 | Citizen (own) |
| POST | `requests/my/{id}/document-requests/{document_request_id}/provide/` | — | FR-REQ-08, FR-LOG-01 | Citizen (own) |
| GET | `requests/my/{id}/result-document/` | — | FR-PRC-07, FR-ARC-03 | Citizen (own) |
| POST | `payments/checkout/` | — | FR-PAY-01, FR-PAY-04, FR-LOG-01 | Citizen (own request) |
| GET | `payments/{id}/receipt/` | — | FR-PAY-05 | Citizen (own payment) |
| POST | `payments/webhooks/stripe/` | — | FR-PAY-02, FR-PAY-04 | Stripe (signed, no session) |
| GET | `archive/` | — | FR-ARC-02 | Employee, DM (own department), SA |
| GET | `archive/{id}/` | — | FR-ARC-01, FR-ARC-03 | Employee, DM (own department), SA |
| GET, PUT | `center-settings/integrations/` | — | FR-SET-03, FR-LOG-02 | SA |
| GET, POST | `feedback/ratings/my/{request_id}/` | UC-55 | FR-FBK-01, FR-FBK-02, FR-LOG-01 | Citizen (own completed request) |
| GET, POST | `feedback/complaints/my/` | UC-56, UC-57 | FR-CMP-01 – 03, FR-LOG-01 | Citizen (own) |
| GET | `feedback/complaints/my/options/{request_id}/` | UC-56 | FR-CMP-02 | Citizen (own submitted request) |
| GET | `feedback/complaints/my/{id}/` | UC-57 | FR-CMP-01 | Citizen (own) |
| GET | `feedback/complaints/` · `feedback/complaints/{id}/` | UC-58, UC-59 | FR-CMP-03, FR-CMP-06 | DM (routed to the department, not against them), SA (all) |
| POST | `feedback/complaints/{id}/open/` · `feedback/complaints/{id}/close/` | UC-58 | FR-CMP-04, FR-CMP-05, FR-LOG-02 | The level the complaint is routed to |
| GET | `reports/filters/` · `reports/dashboard/` | UC-60, UC-62 | FR-KPI-01 – 03, 05, 06 | DM (own department), SA |
| GET | `reports/stalled/` | UC-61 | FR-KPI-04 | DM (own department), SA |
| GET | `reports/revenue/` | UC-63 | FR-KPI-07 | DM (own department), SA |
| GET | `reports/trends/` | UC-60, UC-62, UC-63 | FR-KPI-01 – FR-KPI-07 | DM (own department), SA |
| GET | `reports/run/?type=` | UC-64 | FR-RPT-01 | DM (own department), SA |
| GET | `reports/export/?type=&file_format=pdf\|xlsx` | UC-65 | FR-RPT-02, FR-LOG-02 | DM (own department), SA |
| GET | `activity-logs/` · `activity-logs/filters/` | UC-66, UC-67 | FR-LOG-03 – 05 | DM (own department's staff), SA (all) |
| GET | `center-settings/calendar/?year=&month=` · `center-settings/calendar/expected-date/?days=` | Working calendar | Professor's notes | Everyone |
| GET, POST | `center-settings/calendar/entries/` · GET, PATCH, DELETE `…/entries/{id}/` | Holidays and exceptional working days | Professor's notes | SA (read: everyone) |
| GET, PUT | `notifications/delay-policy/` | Delay alert ladder | FR-NTF-04 (widened) | SA |
| GET | `departments/{id}/closure/preview/` · POST, PATCH, DELETE `departments/{id}/closure/` · POST `…/closure/complete/` | Department closure | FR-DEP (widened) | SA |
| PUT, DELETE | `departments/{id}/notice/` | Notice for the citizens | FR-DEP (widened) | SA |
| GET | `departments/mine/closure/` | Closure banner | — | Employee, DM |
| GET | `services/catalog/departments/{id}/` | Department page with its notice | FR-CAT (widened) | Everyone |
| GET | `archive/monthly/` · `archive/monthly/{id}/` · GET, PUT `archive/monthly/schedule/` | Monthly archive | FR-ARC (widened) | SA |
| POST | `archive/monthly/run/` · `archive/monthly/{id}/verify/` · GET `archive/monthly/{id}/download/` | Monthly archive | FR-ARC, FR-LOG-02 | SA |
| GET | `reports/oversight/summary/` · `reports/oversight/work/` · `reports/oversight/staff/` | Oversight board | FR-KPI, FR-LOG (widened) | DM (own department), SA |
| GET, PUT | `departments/featured/` (body `department_ids`, 0 – 3, in display order) | Featured departments | FR-DEP (widened), FR-LOG-02 | SA |
| GET | `services/catalog/featured-departments/` | Landing page: featured departments | FR-CAT (widened) | Everyone |
| GET | `regions/` · `regions/governorates/` | Landing page eagle: regions (tail) and governorates (wing feathers) | Landing page | Everyone |
| GET | `regions/governorates/{slug}/` · `regions/governorates/{slug}/image/` | Governorate article, landmarks, photo with its credit, previous / next | Landing page | Everyone |
| PATCH | `regions/{slug}/` | Edit the description of a region (Arabic, English) | FR-REG-03, FR-LOG-02 | SA |
| PATCH | `regions/governorates/{slug}/` (`swap` to exchange a taken feather) | Edit a governorate | FR-LOG-02 | SA |
| PUT | `regions/governorates/{slug}/image/` (multipart, author / licence / source required) | Replace the photo | FR-LOG-02 | SA |

FR-USR-07 (role checks) and FR-USR-08 (department isolation) apply to every endpoint; FR-LOG-01 and
FR-LOG-02 are recorded by the services through `AuditService`; FR-LOG-05 is enforced by the audit module.

---

## Security Baseline
- **Sessions, not JWT:** HttpOnly session cookie + CSRF on every unsafe request. Sessions live in the ERD
  table `sessions` with their user, so a password change, a reset or a deactivation ends them.
- **Department isolation on the server:** `apps/accounts/selectors/user_selectors.py` limits every account
  query to the caller's scope; an account outside it answers `404`, and write attempts on it are recorded.
- **Login lockout:** 5 failed attempts lock the account for 15 minutes (`.env`); one generic error message.
- **ID card images:** stored in `backend/media/` (never committed, never served directly), path only in the
  database, downloaded through a permission-checked endpoint.
- **Immutable activity log:** refused by the model, by the queryset and by a PostgreSQL trigger.
- **Email:** notifications only (later sprints). No activation links, recovery links or passwords by email.
- **Payments:** the card data never reaches the system (Stripe's hosted page). A payment is accepted only from a
  notification whose signature is verified with the webhook secret; a forged one is refused and recorded. Only
  Stripe Test Mode keys are accepted.
- **Integration secrets** (Stripe secret key, webhook secret, mail password) are stored encrypted with a key derived
  from `DJANGO_SECRET_KEY`, never returned by the API (only whether each is set and its last four characters), and
  never written to the activity log.
- **Archive:** written once when a request closes and refused by the model and the queryset afterwards; its files
  stay behind the permission-checked request endpoints.

## SOLID and Design Patterns

| Principle / pattern | Where |
|---|---|
| Single responsibility | models hold data; repositories and selectors query; services decide; views translate HTTP; serializers validate input |
| Open/closed | the role tables in `UserService` (`SYSTEM_ADMIN_TARGETS`, `CREATABLE_ROLE`) and `DepartmentService.ALLOWED_TRANSITIONS`: new rules are new entries, not new branches; `shared/constants/capabilities.py` |
| Liskov substitution | module permissions extend the shared ones (`CanManageUsers(IsAccountManager)`); every domain error is a `DomainException` the one handler formats |
| Interface segregation | one small repository per model; selectors separated from writes |
| Dependency inversion | views depend on services, services on repositories and selectors, never the reverse; shared rules live in `shared/` |
| Repository + Selector | `apps/*/repositories/`, `apps/*/selectors/` |
| Service Layer | `apps/*/services/` |
| State transitions table | `DepartmentService.ALLOWED_TRANSITIONS`, `RequestStatusService.ALLOWED_TRANSITIONS` (shared by the citizen's and the employee's services) |
| Adapter + Strategy | `apps/payments/clients/`: the `PaymentGateway` interface and `StripeGateway`; the class is chosen by the `PAYMENT_GATEWAY` setting, so another gateway is a new class only. The same shape in `apps/reports/clients/` (`ReportWriter` → `PdfWriter`, `ExcelWriter`) |
| Snapshot (versioning) | `ServiceVersionService`: every publication and every change of a published service freezes its definition; requests keep their version |
| Explicit audit call (not signals) | `AuditService.log(...)` in every service: only the service knows the actor, the reason and the values before and after, and the entry joins the same transaction |

## Engineering Standards
- Keep business rules in the service layer, transport logic in the API layer, persistence in repositories and selectors.
- Check scope before writing, outside the transaction, so rejected attempts stay in the activity log.
- Every endpoint has an OpenAPI description; regenerate `docs/openapi.yaml` after API changes.
- Every main flow and alternative of the use case specifications has a test.

## Decisions taken in Sprint 1
- Removing a manager by deactivation (UC-13) clears the department link; the account must be transferred
  (UC-17) before it can be reactivated (`department_required`).
- `activity_logs` adds `department_id` (a plain number, so history survives a deleted department and stays
  with the old department after a transfer) and `ip_address`; `user_id` may be empty for anonymous events.
- The System Administrator creates Department Managers only; Department Managers create their employees (UC-05).
- Unique phone for every account; national ID 11 digits; phone `09XXXXXXXX`; password at least 8 characters with
  upper case, lower case and a digit; ID images JPG or PNG up to 5 MB; sessions last 8 hours.
- Archiving (UC-12 2b) applies only to a department linked to requests. Requests arrive in Sprint 3, so for now
  every removable department is deleted; the request and service counts return 0 until then.

## Decisions taken in Sprint 2
- A service starts as a `DRAFT` and appears in the catalog only after publishing (UC-23), which needs at least one
  form field or required attachment and an active department.
- Every publication and every change to a published service saves a `ServiceVersion`; every request points to the
  version it was submitted under (FR-SRV-05). A draft is edited in place.
- A service suspended by the System Administrator (with a mandatory reason) can be reactivated only by the System
  Administrator; the administrator never edits the definition.
- Fees are in new Syrian pounds (100 old = 1 new since 1 January 2026). A service has a fee and a list of stamps
  (fiscal 3, local administration 1, Red Crescent 2; quantity 1 – 99); `total_cost` = fee + stamps,
  computed by the server. Stamps are part of the service version.
- Employees and Department Managers may have an optional photo, set by the account owner or by whoever manages
  the account; a citizen may replace their ID card images. The employee's request search matches the reference
  number, the citizen's name or the service name.
- Limits: completion time 1 – 365 working days; fee not negative, smallest stamp price 1; attachments PDF, JPG
  or PNG, 1 – 10 MB; a drop-down list needs two distinct options; the resulting document is a PDF up to 10 MB.
- Reject from `IN_PROGRESS` or `AWAITING_DOCUMENTS` with a reason of at least 10 characters; complete from
  `IN_PROGRESS` only, with the resulting PDF or an appointment in the future within the center's working hours.
- Decisions belong to the employee the request is assigned to; any employee of the department may add internal notes,
  which cannot be edited or deleted. Opening an attachment or an ID card image through a request is recorded.
- The department counters (services, requests, open requests) now return real values, so UC-12 archives a
  department linked to requests.

## Decisions taken in Sprint 3
- A request starts as a `DRAFT`, the citizen's private working copy: no reference number, invisible to staff and to
  the department counters. Answers are checked by field type on every save; the required ones and the required
  documents only on submission, which reports every missing item at once.
- Submitting gives the reference number `REQ-<year>-<6-digit id>` and routes the request to the service's department.
  If the service changed since the draft was saved, the draft moves to the new version (answers and documents that no
  longer fit are dropped) and the citizen is asked to review it again (`service_version_changed`).
- Documents are checked by their content (PDF, JPG, PNG), against the types and the size of their requirement; a new
  upload replaces the previous one. The documents an employee asks for (UC-30) accept PDF, JPG or PNG up to 10 MB;
  when all of them are uploaded the citizen sends them back and the request returns to `IN_PROGRESS`.
- Payment: the amount is the total of the request's service version. Stripe has no Syrian pound, so Test Mode sends
  the same figure in `PAYMENT_TEST_CURRENCY` (default `usd`). One open payment page per request (30 minutes),
  reused while open. A payment that arrives for a closed or already paid request is refunded at once.
- FR-PAY-03: until the payment of a paid service is confirmed, the employee may only reject the request; the other
  decisions answer `payment_not_confirmed`. Sprint 4's taking of a request uses the same check.
- A rejection refunds a paid request (FR-PAY-06); a demo payment of `seed_demo_requests` (gateway `demo`) moved no
  money and is marked refunded without calling the gateway; a cancellation, possible only while the request is `NEW`, also
  closes an open payment page and refunds a paid fee. If the gateway fails, nothing changes.
- Completed and rejected requests are archived with their answers, documents, decision and payment state; cancelled
  ones are not. `seed_demo_services --reset` (local only) also clears the demo payments and archive entries.

## Decisions taken in Sprint 4
- Taking and reassigning lock the request row (`select_for_update`), so of two employees selecting it at once the
  second sees "already assigned". Cancelling takes the same lock, so it cannot overtake a take.
- `requests.due_at` is the submission date plus the version's completion time in working days (Sunday – Thursday).
- `python manage.py send_overdue_alerts` is the scheduled check of FR-NTF-04: run it from Windows Task Scheduler or cron,
  for example hourly. Each request is alerted once (`overdue_alerted_at`). The project has no background worker.
- An email goes out after commit in the request's own thread, with a 10-second connection limit, so a slow mail server
  delays that response; a failed delivery is recorded on the notification and in the activity log, and the operation stands.
- Default email texts are in Arabic in `apps/notifications/models/notification_template.py` (`DEFAULTS`). An edited text is a row in
  `notification_templates`; restoring the default removes the row. Only exact allowed placeholders are replaced.
- Deactivating or transferring an employee returns their open requests to the unassigned list, with their status kept.

## Decisions taken in Sprint 5
- Two tables, `ratings` (one per request, never modified) and `complaints` (`CMP-<year>-<6 digits>`,
  OPEN → IN_REVIEW → CLOSED). The `reports` module has no tables: every indicator is read from the live tables.
- The citizen chooses a complaint's subject by role. Against the employee: to the department's managers (to the System
  Administrator if the department has no manager). Against the department's manager: to the System Administrator, and
  hidden from every manager of that department. One open complaint per request and subject.
- Processing time runs from the first IN_PROGRESS step to completion. A stalled request is open and past its due date,
  or in one status longer than `STALLED_REQUEST_DAYS` (7). Revenue is succeeded minus refunded test payments.
- A Department Manager's filter outside their department is refused (`outside_scope`) and recorded, never answered.
- PDF reports use reportlab with `arabic-reshaper` and `python-bidi`, and a system font with Arabic letters
  (`REPORT_PDF_FONT` to choose one). Excel reports use openpyxl, right to left.
- `python manage.py seed_demo_feedback` completes one paid request per department through the real decision, rates
  every completed request and files two sample complaints.
- `python manage.py seed_demo_history` adds closed demo requests over the last 180 days (paid, mostly rated, a few
  closed complaints) so the line charts of the dashboards have a history; `--reset` removes them.

## Additions after the professor's review (2026-12-07)

Not yet in the specification, the diagrams or the report: the list of what to update is kept outside the
repository, in the project folder `التعديلات`.

- **Working calendar.** Weekly days off (`center_settings.weekend_days`) and `calendar_entries` (official holidays,
  feasts, exceptional working days; yearly or dated). `shared/utils/working_days.WorkSchedule` does the working-time
  arithmetic: N working days = N x the minutes of a working day, counted inside the working hours only.
- **Due dates** (`RequestDeadlineService`) are derived, never edited: from submission, or from the confirmed payment for
  a paid service; paused while the citizen owes documents (`requests.sla_paused_at`); capped by a department closure;
  computed again on every calendar or working-hours change. A collection appointment never falls on a day off.
- **Delay ladder** (`DelayAlertService`, policy in `delay_alert_policy`): due soon (employee), overdue (employee and
  department managers), escalated (and every System Administrator), with reminders, all in working hours.
- **Department closure** (`department_closures`, status `CLOSING`): a deadline for the open requests, notices to the
  staff and the citizens concerned, reminders, completion when the last request closes (archive, staff moved or
  deactivated). **Notice** (`department_notices`): what citizens read about a department that is not active, with a
  link to the department that took over, and its services kept as a guide or hidden.
- **Monthly archive** (`monthly_archives`, `archive_policy`): one ZIP of JSON Lines per month with a manifest of
  SHA-256 hashes chained to the previous month, built only on a day off, inside the quiet hours, while the system is idle.
- **Oversight board** (`reports/oversight/…`): the work register, the staff workload and the summary.
- **Column filters** (`shared/filters`): every table filters by each of its columns (`?status=A,B`,
  `?submitted_at_from=…`, `?amount_min=…`, `?assigned_to=none`) and sorts (`?ordering=-submitted_at`); the expected
  date sorts only. `meta.filters` describes the columns. An invalid filter answers `invalid_filter`.
- **Featured departments** (`departments.featured_order`, 1 – 3): the System Administrator picks at most three
  active departments for the landing page, in order (`FEATURED_DEPARTMENTS_UPDATED`). A department that leaves ACTIVE
  (suspended, closure scheduled, archived, deleted) leaves the list at once and the others move up; activating it
  again does not feature it again.
- **Regions and governorates** (`apps/regions`, tables `regions` and `governorates`): the landing page's eagle, 14 wing
  feathers for the governorates (7 per wing, unique per wing) and 5 tail feathers for the regions. Each governorate
  has an Arabic article, landmarks and a hero photo stored with its author, licence and source (served by
  `…/image/`, at most 2000 px wide, metadata stripped). `python manage.py seed_governorates` (idempotent, `--reset`,
  `--no-images`) writes the articles and takes one freely licensed photo per governorate from Wikimedia Commons,
  checking the licence on the file page (CC BY, CC BY-SA, CC0 or public domain only).
- **Scheduling.** One entry for Windows Task Scheduler or cron, every 15 minutes:
  `python manage.py run_scheduled_jobs` (delay alerts, closures, monthly archive). After upgrading:
  `python manage.py migrate`, `python manage.py seed_calendar`, `python manage.py recalculate_due_dates`,
  `python manage.py seed_governorates`.

