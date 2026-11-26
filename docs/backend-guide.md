# Backend developer guide

The backend of the Coastline Survey Planner is a small Django REST API. It handles user accounts (registration, email verification, JWT sign-in, password reset, data-usage terms) and keeps a record of the bathymetry grids that users upload. The grid files themselves never pass through the API: the API hands the browser short-lived presigned URLs, and the browser uploads to and downloads from S3-compatible object storage directly. The code is in a separate repository, [Coast_Line_Simulator_backend](https://github.com/yusuf00hasan/Coast_Line_Simulator_backend). This guide is for developers who are new to the project. For the frontend, see the [developer guide](developer-guide.md).

![Python](https://img.shields.io/badge/Python-3-3776AB?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/Django-5.2-092E20?logo=django&logoColor=white)
![DRF](https://img.shields.io/badge/DRF-3.15%2B-A30000?logo=django&logoColor=white)
![SimpleJWT](https://img.shields.io/badge/SimpleJWT-5.3%2B-000000?logo=jsonwebtokens&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18%20(Neon)-4169E1?logo=postgresql&logoColor=white)
![S3](https://img.shields.io/badge/Storage-S3%20compatible-569A31?logo=amazons3&logoColor=white)
![Gunicorn](https://img.shields.io/badge/Gunicorn-WSGI-499848?logo=gunicorn&logoColor=white)
![Render](https://img.shields.io/badge/Hosted%20on-Render-46E3B7?logo=render&logoColor=white)

## Contents

1. [Tech stack](#tech-stack)
2. [How it fits with the frontend](#how-it-fits-with-the-frontend)
3. [Codebase map](#codebase-map)
4. [Data model](#data-model)
5. [API reference](#api-reference)
6. [Authentication](#authentication)
7. [File storage](#file-storage)
8. [Configuration](#configuration)
9. [Run locally](#run-locally)
10. [Testing](#testing)
11. [Deployment](#deployment)
12. [Admin and operations](#admin-and-operations)
13. [Known issues](#known-issues)

## Tech stack

Versions are the ranges in `requirements.txt`. Packages without a range install the latest release at build time.

| Layer | Technology | Version | Used for |
|---|---|---|---|
| Language | Python | 3.11.9 (set on Render by the `PYTHON_VERSION` environment variable; not pinned in the repository) | Runtime |
| Web framework | Django | `>=5.0,<6.0` (migrations were generated with 5.2.19) | Models, ORM, migrations, admin, settings |
| REST API | Django REST framework | `>=3.15` | API views, serializers, permissions |
| Auth tokens | djangorestframework-simplejwt (with `token_blacklist` app) | `>=5.3` | JWT access/refresh tokens, refresh rotation, logout blacklist |
| CORS | django-cors-headers | unpinned | Lets the Vercel site (another origin) call the API |
| Object storage client | boto3 | unpinned | Presigned PUT/GET URLs, `head_object`, bucket CORS |
| Object storage | Neon object storage (S3-compatible), region `us-east-2`, reached through `S3_ENDPOINT_URL` with path-style addressing | n/a | Stores the uploaded grid files. |
| Database | PostgreSQL on Neon (serverless), via psycopg 3 (`psycopg[binary]`) | PostgreSQL 18.7 (per `schema.sql`) | All tables. Falls back to SQLite when `DB_NAME` is not set |
| Config loading | python-dotenv | unpinned | Reads `.env` at startup |
| App server | gunicorn | unpinned | WSGI server on Render |
| Static files | whitenoise | unpinned | Serves the Django admin's CSS/JS on Render |
| Email | Django SMTP backend with SendGrid (`smtp.sendgrid.net`, port 587); console backend when `EMAIL_HOST` is empty | n/a | Verification and password-reset emails. Email verification is **off** in production (`EMAIL_VERIFICATION_ENABLED=False`), so no email is sent at present and password reset uses administrator approval instead. Before you switch it on, set a real SendGrid API key in `EMAIL_HOST_PASSWORD` and a real sender in `DEFAULT_FROM_EMAIL`. |
| Hosting | Render (web service) | n/a | Runs the API at `https://coast-line-simulator-backend.onrender.com` |

## How it fits with the frontend

```mermaid
flowchart LR
    B["Browser<br/>coastlinesimulator.vercel.app<br/>(static site on Vercel)"]
    API["Django API on Render<br/>coast-line-simulator-backend.onrender.com"]
    DB[("PostgreSQL<br/>Neon")]
    S3[("S3-compatible<br/>object storage")]
    M["SMTP email provider"]
    U["UptimeRobot<br/>(free plan)"]

    B -- "JSON + JWT<br/>/api/..." --> API
    API -- "SQL (TLS)" --> DB
    API -- "presign, head_object,<br/>put_bucket_cors" --> S3
    B -- "PUT file / GET file<br/>with presigned URL" --> S3
    API -- "verification and reset emails" --> M
    M -. "link to FRONTEND_URL/?token= or /?reset=" .-> B
    U -- "periodic GET" --> API
```

- The browser talks to the API with `fetch`, sending `Authorization: Bearer <access>`.
- File bytes go **straight between the browser and the bucket**. The API only signs URLs and checks that the object exists.
- UptimeRobot calls the API at a regular interval so the Render free-plan service does not go to sleep: it calls <https://coast-line-simulator-backend.onrender.com/api/health/> every 5 minutes (owner: Yusuf Hasan).

## Codebase map

<details>
<summary>Every file in the backend repository (click to expand)</summary>

| Path | What it does | Why it is needed |
|---|---|---|
| `manage.py` | Django command-line entry point; sets `DJANGO_SETTINGS_MODULE=config.settings`. | Runs `migrate`, `runserver`, `test`, `createsuperuser`, `setup_s3_cors`. |
| `config/settings.py` | All settings: apps, middleware, database switch (Neon or SQLite), JWT, throttle rates (`DEFAULT_THROTTLE_RATES`), CORS/CSRF, email, verification toggle, terms version, S3, production security. Reads env vars after `load_dotenv()`. | One place for all configuration. See [Configuration](#configuration). |
| `config/urls.py` | Root URL map: `admin/`, `api/` (accounts), `api/` (surveys), `api/token/refresh/`. | Routes requests to the apps. |
| `config/wsgi.py` | WSGI `application` object. | Used by gunicorn on Render. |
| `config/asgi.py` | ASGI `application` object. | Not used by the current deployment; kept from the Django template. |
| `config/__init__.py` | Empty package marker. | Makes `config` importable. |
| `accounts/models.py` | Custom `User` model (UUID primary key, email login, reset token hash and expiry), `UserManager`, and `PasswordResetRequest` (a reset request waiting for administrator approval). | `AUTH_USER_MODEL = "accounts.User"`. |
| `accounts/password_reset.py` | Reset-token helpers: `issue_token()` (new random token, stores only its SHA-256 hash, 1-hour expiry), `hash_token()`, `reset_link()` (`FRONTEND_URL/?reset=<token>`), `issued_recently()` (60-second guard for the email link), `clear_token()` (makes the user's current reset token unusable). | Shared by the reset views. See [Password reset](#password-reset). |
| `accounts/serializers.py` | `RegisterSerializer` (profile fields, password checks), `LoginSerializer` (email + password). | Input validation for register and login. |
| `accounts/views.py` | `RegisterView`, `VerifyEmailView`, `LoginView`, `LogoutView`, `MeView`, `HealthView`, `AcceptTermsView`, `PasswordResetView`, `PasswordResetStatusView`, `PasswordResetCancelView`, `PasswordResetConfirmView`, `ResendVerificationView` (and the `_ThrottledJSON` mixin that turns a throttle into `429 {error}`). Verification-email helpers: `_issue_verify_token()`, `_send_verification_email()`, `_verify_link_sent_recently()` (60-second guard), with `VERIFY_LIFETIME` (24 hours) and `VERIFY_MIN_INTERVAL` (60 seconds). | The account API. |
| `accounts/urls.py` | Maps the account views under `/api/`. | Routing. |
| `accounts/admin.py` | Registers `User` (list columns and search) and `PasswordResetRequest` (read-only, with the **Approve selected requests** and **Reject selected requests** actions) in the Django admin. | Manual user management; approving password resets while email is off. |
| `accounts/apps.py` | App config. | Django app registration. |
| `accounts/tests.py` | Tests for register, verification email, resend of the verification email, terms, filename sanitising, health, password reset (email link and administrator approval). | See [Testing](#testing). |
| `accounts/migrations/0001_initial.py` | Creates `accounts_user` (email, verified, verify token/expiry, flags). | Database schema. |
| `accounts/migrations/0002_user_profile_fields.py` | Adds `first_name`, `last_name`, `organization`, `phone`, `country`. | Registration profile. |
| `accounts/migrations/0003_terms_acceptance.py` | Adds `terms_accepted_at`, `terms_version`. | Data-usage terms. |
| `accounts/migrations/0004_password_reset.py` | Adds `reset_token_hash` (indexed) and `reset_expires` to `accounts_user`. | Password reset by email link. |
| `accounts/migrations/0005_password_reset_request.py` | Creates `accounts_passwordresetrequest`. | Password reset by administrator approval. |
| `accounts/migrations/0006_password_reset_cancelled.py` | Adds `cancelled` to the `status` choices of `accounts_passwordresetrequest` (`AlterField`; no column change). | Requests the user withdrew with **Cancel this request**. |
| `surveys/models.py` | `Survey` model: one row per uploaded file. | Tracks uploads and their bucket keys. |
| `surveys/views.py` | Module-level boto3 client; `PresignedUploadView`, `ConfirmUploadView`, `SurveyListView`, `RecentSetsView`, `SetDownloadView`; `safe_filename()`; the 7-day "recent" logic. | The upload/download API. |
| `surveys/urls.py` | Maps the survey views under `/api/surveys/`. | Routing. |
| `surveys/admin.py` | Registers `Survey` in the admin (filter by date, search by name or user email). | Manual data management. |
| `surveys/apps.py` | App config. | Django app registration. |
| `surveys/tests.py` | Tests for recent sets, 7-day window, download links, confirm flag (S3 mocked). | See [Testing](#testing). |
| `surveys/migrations/0001_initial.py` | Creates `surveys_survey`. | Database schema. |
| `surveys/management/commands/setup_s3_cors.py` | `python manage.py setup_s3_cors [--dry-run]`: writes the bucket CORS policy from `CORS_ALLOWED_ORIGINS` + `FRONTEND_URL`. | The browser can only PUT/GET to the bucket if the bucket allows the site's origin. |
| `schema.sql` | `pg_dump --schema-only` of the Neon database taken 2026-11-17 after `accounts.0003` (so it does not have the password-reset columns and table). | Reference only. Migrations are the source of truth. |
| `build.sh` | Render build script: install, `collectstatic`, `migrate`, `setup_s3_cors`. | See [Deployment](#deployment). |
| `requirements.txt` | Python dependencies. | `pip install -r requirements.txt`. |
| `.env.example` | Names of the environment variables, with empty values. | Template for a local `.env`. |
| `.gitignore` | Ignores `.env`, `.env.*` (except `.env.example`), virtualenvs, `db.sqlite3`, `staticfiles/`, `media/`. | Keeps secrets and local files out of Git. |

</details>

## Data model

```mermaid
erDiagram
    accounts_user ||--o{ surveys_survey : "uploads (CASCADE)"
    accounts_user ||--o{ accounts_passwordresetrequest : "reset requests (CASCADE)"
    accounts_user |o--o{ accounts_passwordresetrequest : "decided_by (SET_NULL)"
    accounts_user ||--o{ token_blacklist_outstandingtoken : "issued refresh tokens"
    token_blacklist_outstandingtoken ||--o| token_blacklist_blacklistedtoken : "revoked"
```

### `accounts_user` (model `accounts.User`)

| Field | Type | Notes |
|---|---|---|
| `id` | UUID, primary key | Generated (`uuid4`). Also used in bucket keys. |
| `email` | email, unique | The login name (`USERNAME_FIELD`). |
| `password` | hashed | Django password hash. |
| `first_name`, `last_name`, `country` | text | Required at registration (the model allows blank; the serializer does not). |
| `organization`, `phone` | text | Optional. |
| `verified` | bool, default `False` | Set `True` by `/api/verify-email/`, at once when verification is disabled, or by a password reset from an emailed link (not by an administrator-approved reset). |
| `verify_token` | text, nullable | `secrets.token_urlsafe(32)`. Replaced by each new link from `/api/resend-verification/`. Cleared after verification, and cleared at registration when the email could not be sent. |
| `verify_expires` | datetime, nullable | Issue time of the current link (registration or resend) + 24 hours. The 60-second resend guard computes the issue time from it. |
| `reset_token_hash` | text (64), nullable, indexed | SHA-256 hex digest of the current password-reset token. The raw token is never stored. Cleared after a successful reset. |
| `reset_expires` | datetime, nullable | Token issue time + 1 hour. Cleared after a successful reset. |
| `terms_version` | text | Version of the data-usage terms the user last accepted (empty = never). |
| `terms_accepted_at` | datetime, nullable | When they accepted. |
| `is_active`, `is_staff`, `is_superuser` | bool | Standard Django flags. `is_active=False` blocks sign-in. |
| `last_login`, `created_at` | datetime | `created_at` is set on insert. |

Groups and permissions come from `PermissionsMixin` (`accounts_user_groups`, `accounts_user_user_permissions`). They are not used by the API.

### `accounts_passwordresetrequest` (model `accounts.PasswordResetRequest`)

One row per password-reset request made while email is off (`EMAIL_VERIFICATION_ENABLED=False`). An administrator approves or rejects it in the Django admin. Added by migration `0005_password_reset_request`.

| Field | Type | Notes |
|---|---|---|
| `id` | bigint, primary key | Auto. |
| `user` | FK to `accounts_user`, `on_delete=CASCADE` | The account whose password is reset. |
| `code_hash` | text (64), indexed | SHA-256 hex digest of the request code. The raw code (`secrets.token_urlsafe(24)`) is only in the requesting browser (`localStorage` key `mbes_reset_req`). |
| `status` | text (10), indexed, default `pending` | `pending`, `approved`, `rejected`, `used` (the password was changed), `expired` (too old, or replaced by a newer request) or `cancelled` (the user withdrew it; added by migration `0006_password_reset_cancelled`). |
| `created_at` | datetime | Set on insert. A `pending` request expires 7 days after this (`PENDING_LIFETIME`). |
| `decided_at` | datetime, nullable | When an administrator approved or rejected it, or when the user cancelled it. An `approved` request expires 24 hours after this (`APPROVED_LIFETIME`). |
| `decided_by` | FK to `accounts_user`, nullable, `on_delete=SET_NULL` | The staff user who decided. Empty for a cancelled request. |
| `requester_ip` | IP address, nullable | First address in `X-Forwarded-For`, or `REMOTE_ADDR`. Shown to the administrator only. |
| `user_agent` | text (255) | The requesting browser's `User-Agent`, cut to 255 characters. |

Expiry is applied lazily: `check_expiry()` marks a row `expired` when `/api/password-reset/status/` reads it, and the admin list marks old rows `expired` each time it is opened. There is no scheduled job.

### `surveys_survey` (model `surveys.Survey`)

One row per **file**. The files uploaded together for one dashboard session (an elevation grid and, optionally, a TID grid) form a **set**, linked by `meta.group_id`.

| Field | Type | Notes |
|---|---|---|
| `id` | UUID, primary key | Generated by the view before the row is created, and used in the bucket key. |
| `user` | FK to `accounts_user`, `on_delete=CASCADE` | Deleting a user deletes their rows (not their bucket objects). |
| `name` | text (255) | Original file name as sent by the browser. |
| `description` | text | Free text; used as the region name fallback. |
| `s3_key` | text (1024) | `surveys/<user_id>/<survey_id>/<safe_filename>`. |
| `file_size` | bigint, nullable | Bytes. Set from the browser's value on register, then replaced by the real object size on confirm. |
| `created_at` | datetime | Upload registration time. Drives the 7-day window. |
| `meta` | JSON | Free-form session metadata (see below). |

Keys in `meta` that the backend reads:

| Key | Set by | Meaning |
|---|---|---|
| `confirmed` | backend | `False` on register, `True` after `/confirm/`. Rows without the key (older rows) count as confirmed. |
| `group_id` | frontend | Links the files of one set. Missing = the row is a set of its own (`id`). |
| `role` | frontend | `elevation` or `tid`. Missing = `elevation`. |
| `region` | frontend | Region name shown on the recent-data tile. |
| `sonar`, `vehicle` | frontend | Echosounder and vehicle parameters, returned as is. |
| `file` | frontend | `{ name, size, info }` for the tile. |

The frontend also stores other session details in `meta` (time zone, user agent; see the frontend [Backend API](developer-guide.md#backend-api) section). The backend stores them but does not read them.

### Other tables

`token_blacklist_outstandingtoken` and `token_blacklist_blacklistedtoken` (SimpleJWT, every issued refresh token and the revoked ones), `django_session`, `django_admin_log`, `django_content_type`, `django_migrations`, `auth_group`, `auth_group_permissions`, `auth_permission`.

### `schema.sql` versus migrations

> [!IMPORTANT]
> The Django migrations are the source of truth. `schema.sql` is a reference snapshot (`pg_dump --schema-only` of Neon, taken 2026-11-17 after `accounts.0003`). Never apply it to a database by hand, and change the schema only with `makemigrations` + `migrate`. Regenerate the snapshot after a schema change if you want to keep it current.

## API reference

All paths are relative to the base URL (`https://coast-line-simulator-backend.onrender.com` in production). Requests and responses are JSON. **Auth** "JWT" means `Authorization: Bearer <access token>`; a missing or invalid token returns `401` with DRF's `{"detail": "..."}` body. The default permission in `settings.py` is `IsAuthenticated`, so every endpoint not marked "public" needs a token.

Error shapes vary by view:

- Validation errors from serializers (register, login): `400` with `{ "<field>": ["message", ...] }` or `{ "non_field_errors": ["Invalid credentials"] }`.
- Errors written in the views: `{ "error": "message" }`, sometimes with extra keys.
- Throttled password-reset and resend-verification requests: `429 { "error": "Too many requests. Try again later." }` with a `Retry-After` header (seconds).

| Method | Path | Auth | Request | Response | Notes | Frontend |
|---|---|---|---|---|---|---|
| `POST` | `/api/register/` | public | `email`, `password` (min 8, Django validators), `password2` (optional; must match if sent), `first_name`, `last_name`, `country`, `organization` (optional), `phone` (optional) | `201`. Verification **on**: `{ message: "Registration successful. Check your email to verify.", email, email_sent: true }`; if the email could not be sent: `{ message: "Your account is created, but the verification email could not be sent. Select Send the email again.", email, email_sent: false }`. Verification **off**: `{ message, email, verified: true, dev_token, dev_hint }` | `400` field errors (duplicate email, weak password, mismatch, missing field). Sends the email only when verification is on. A failed `send_mail` keeps the user, logs the error and clears the verification token (so an immediate resend sends a link). | `auth.js` |
| `GET` | `/api/verify-email/?token=<t>` | public | query `token` | `200 { message, access, refresh }` | `400 {error:"Token missing"}`; `400 {error:"Invalid or expired token"}`. Signs the user in. | `auth.js` |
| `POST` | `/api/resend-verification/` | public, no authentication classes | `email` | `200 { message: "We sent a new verification link to <email>. The link works for 24 hours.", verified: false }`; within 60 seconds of the last link: `200 { message: "We sent a verification link to <email> less than a minute ago. Check your inbox. The link works for 24 hours.", verified: false }` (no new email); already verified: `200 { message: "This email is already verified. You can sign in.", verified: true }` | `400 {error:"Enter your email address."}`; `400 { error: "Email verification is turned off on this server. You can sign in.", code: "verification_off" }` (the production answer at present); `404 { error: "There is no account with this email.", code: "no_account" }` for an unknown or inactive email; `503 { error: "Could not send the email. Try again later.", code: "email_failed" }` (the error is logged; the earlier link stays valid); `429` (throttle scope `verification_resend`, 5/hour per client; all answers count). A new link gets a new 24-hour token, and the earlier link stops working. | `auth.js` |
| `POST` | `/api/login/` | public | `email`, `password` | `200 { access, refresh }` | `400 {non_field_errors:["Invalid credentials"]}` (also for inactive users); `403 {error:"Email not verified"}` only when verification is on. | `auth.js` |
| `POST` | `/api/token/refresh/` | public (refresh token in body) | `refresh` | `200 { access, refresh }` (rotation is on, so a new refresh token is returned) | `401` if the refresh token is invalid, expired or blacklisted. SimpleJWT's `TokenRefreshView`. | `auth.js` |
| `POST` | `/api/logout/` | JWT | `refresh` | `205 { message: "Logged out" }` | Blacklists the refresh token. `400 {error:"Invalid token"}` on a missing or bad token. | `auth.js` |
| `GET` | `/api/me/` | JWT | none | `200 { id, email, first_name, last_name, organization, phone, country, verified, terms_version, terms_accepted_at, terms_current, required_terms_version }` | `terms_current` is `terms_version == TERMS_VERSION`. | `auth.js`, `app.js` |
| `POST` | `/api/accept-terms/` | JWT | `version` (optional; defaults to the current version) | `200 { terms_version, terms_accepted_at, terms_current: true }` | `409 { error: "Stale terms version.", required_terms_version }` if `version` is not the current one. | `app.js` |
| `GET` | `/api/password-reset/` | public, no authentication classes | none | `200 { email_enabled }` (the value of `EMAIL_VERIFICATION_ENABLED`) | Not throttled. The frontend calls it when the Forgot password screen opens, to choose the label and the note. | `auth.js` |
| `POST` | `/api/password-reset/` | public, no authentication classes | `email` | Email **on**: `200 { message: "We sent a link to <email>. The link works for 1 hour.", email_enabled: true }`; within 60 seconds of the last link: `200 { message: "We sent a link to <email> less than a minute ago. Check your inbox. The link works for 1 hour.", email_enabled: true }`. Email **off**: `200 { message, email_enabled: false, request_code }` | `400 {error:"Enter your email address."}`; `404 { error: "There is no account with this email.", code: "no_account" }` for an unknown or inactive email, in both modes (nothing is sent or stored); `429` (throttle scope `password_reset`, 5/hour per client; 404 answers count too). Email on: sends the reset email unless a token was issued in the last 60 seconds (then no new email; the earlier link stays valid). Email off: every request is stored and gets a new `request_code`; the user's earlier `pending` and `approved` requests become `expired`, and a token from an earlier approval is cleared. | `auth.js` |
| `POST` | `/api/password-reset/status/` | public, no authentication classes | `request_code` | `200 { status }`, where `status` is `pending`, `approved`, `rejected`, `used`, `expired` or `cancelled`. When `approved`: `200 { status: "approved", token }` | Unknown, empty or made-up codes answer `{ status: "pending" }`. Each `approved` answer issues a **new** reset token (1 hour), which replaces the previous one. An approved request of an inactive user answers `expired`. `429` (scope `password_reset_status`, 60/hour per client). | `auth.js` |
| `POST` | `/api/password-reset/cancel/` | public, no authentication classes | `request_code` | `200 { status: "cancelled" }`, always (also for unknown codes and for requests that are already `rejected`, `used`, `expired` or `cancelled`; those rows do not change) | `400 { error: "request_code required" }` for a missing, empty or non-string code. A `pending` or `approved` request becomes `cancelled` (`decided_at` set); for an `approved` one the user's reset token is cleared too. `429` (shares scope `password_reset_status`, 60/hour per client, with the status endpoint). | `auth.js` |
| `POST` | `/api/password-reset/confirm/` | public, no authentication classes | `token`, `password`, `password2` | `200 { message: "Your password is changed. Sign in with the new password." }` | `400 { error: "This reset link is not valid or has expired. Ask for a new one.", code: "invalid_token" }` (missing, unknown, expired or used token, or inactive user); `400 { error: "The passwords do not match.", code: "mismatch" }`; `400 { error: "<validator messages joined by spaces>", code: "weak_password" }`. Not throttled. On success: sets the password, clears the token, marks the user's `approved` requests `used`, sets `verified=True` only for a token from an emailed link (an administrator-approved reset leaves `verified` unchanged), and blacklists all the user's outstanding refresh tokens. | `auth.js` |
| `GET` | `/api/health/` | public, no authentication classes | none | `200 { status: "ok" }` | Does not touch the database. | not called by the app; meant for the keep-alive monitor |
| `POST` | `/api/surveys/` | JWT | `file_name` (required), `file_size` (required, bytes), `description`, `meta` (object) | `200 { survey_id, upload_url }` | `400 {error:"file_name required"}` or `{error:"file_size required (bytes)"}`; `413 { error: "File too large: the limit is 40 MB (this file is n MB).", max_upload_mb }` when `file_size` is over `MAX_UPLOAD_MB`; `403 { error: "Data-usage terms not accepted.", required_terms_version }`; `500 {error:"Storage is not available at the moment. Try again later."}` if signing fails (the row is deleted; the real error is in the server log). `upload_url` is a presigned PUT, valid 1 hour. | `app.js` |
| `POST` | `/api/surveys/<uuid>/confirm/` | JWT | none | `200 { status: "confirmed", survey_id }` | `404 {error:"Not found"}` (not yours or no such id); `400 {error:"File not found in S3"}` if the object is not in the bucket; `413` (same body as above) if the stored object is larger than `MAX_UPLOAD_MB`: the object and the row are deleted. On success `file_size` is set to the real object size. | `app.js` |
| `GET` | `/api/surveys/list/` | JWT | none | `200 [ { id, name, description, s3_key, file_size, created_at, meta }, ... ]` newest first | All the user's rows, any age, confirmed or not. | defined in `app.js` (`loadSurveyList()`) but not called |
| `GET` | `/api/surveys/recent/` | JWT | none | `200 { days: 7, sets: [ { group_id, uploaded_at, expires_at, region, sonar, vehicle, files: [ { role, name, size, info } ] } ] }` | Metadata only, no URLs. Confirmed sets with an elevation file from the last 7 days, newest first. | `app.js` |
| `GET` | `/api/surveys/sets/<group_id>/download/` | JWT | none | `200 { group_id, files: [ { role, name, size, url } ] }` | `url` is a presigned GET valid 10 minutes. `404 {error:"Not found"}` if `group_id` does not match `^[A-Za-z0-9-]{1,64}$`; `404 {error:"This data is no longer available."}` for old, unconfirmed or other users' sets; `500 {error:"Storage is not available at the moment. Try again later."}` if signing fails (the real error is in the server log). | `app.js` |
| any | `/admin/` | Django session (staff) | n/a | Django admin | See [Admin and operations](#admin-and-operations). | no |

> [!NOTE]
> This list matches the frontend developer guide's [Backend API](developer-guide.md#backend-api) table. When you add or change an endpoint, update both guides and the frontend's Playwright API mock (see [Testing](#testing)).

## Authentication

### JWT settings

From `SIMPLE_JWT` in `config/settings.py`:

| Setting | Value | Effect |
|---|---|---|
| `ACCESS_TOKEN_LIFETIME` | 30 minutes | The frontend refreshes the access token after this. |
| `REFRESH_TOKEN_LIFETIME` | 7 days | After 7 days without a refresh the user must sign in again. |
| `ROTATE_REFRESH_TOKENS` | `True` | `/api/token/refresh/` returns a new refresh token each time. |
| `BLACKLIST_AFTER_ROTATION` | `True` | The old refresh token is blacklisted after rotation, so each refresh token works once. |
| `AUTH_HEADER_TYPES` | `("Bearer",)` | `Authorization: Bearer <access>`. |
| Signing key | `SECRET_KEY` (SimpleJWT default) | Changing `SECRET_KEY` invalidates every token. |

Logout (`POST /api/logout/`) blacklists the refresh token. The access token stays valid until it expires (at most 30 minutes); this is normal for JWT.

### Email verification

The flow depends on `EMAIL_VERIFICATION_ENABLED` (env var, default `False`).

```mermaid
sequenceDiagram
    participant B as Browser (auth.js)
    participant A as API
    participant M as SMTP provider
    B->>A: POST /api/register/
    A->>A: create user, verify_token (24 h)
    alt EMAIL_VERIFICATION_ENABLED = True
        A->>M: send_mail("Verify your Coastline Survey Planner account")
        alt email sent
            A-->>B: 201 { message, email, email_sent: true }
        else send_mail fails
            A->>A: keep user, clear verify_token, log error
            A-->>B: 201 { message, email, email_sent: false }
        end
        opt Send the email again / Send a new link / Send a new verification link
            B->>A: POST /api/resend-verification/ { email }
            A->>A: new verify_token (24 h), unless a link was sent < 60 s ago
            A->>M: send_mail (same email)
            A-->>B: 200 { message, verified: false }
        end
        M-->>B: email with FRONTEND_URL/?token=<token>
        B->>A: GET /api/verify-email/?token=<token>
        A-->>B: 200 { access, refresh }
    else EMAIL_VERIFICATION_ENABLED = False
        A->>A: verified = True
        A-->>B: 201 { verified: true, dev_token, ... }
        Note over B: frontend sees verified and signs in with /api/login/
    end
```

- **Token:** `secrets.token_urlsafe(32)`, stored in `verify_token`; `verify_expires` = issue time + 24 hours (`VERIFY_LIFETIME`). A token is generated even when verification is off. Only one token is valid at a time: a new link from the resend endpoint replaces the earlier token, so the earlier link stops working.
- **Link:** `f"{FRONTEND_URL}/?token={token}"`, which points to the **frontend**, not the API. `js/auth.js` reads `?token=` and calls `GET /api/verify-email/`.
- **Login block:** when verification is on, an unverified user gets `403 {"error": "Email not verified"}` at login.
- **Disabling:** set `EMAIL_VERIFICATION_ENABLED=False` (or leave it unset). Users are verified at once, no email is sent, and the response carries `verified: true` (which the frontend handles) and a `dev_token`.
- **Resend:** `POST /api/resend-verification/ { email }` (`ResendVerificationView`, public, throttle scope `verification_resend`, 5/hour per client IP) sends a new link to an active, unverified user. The answers, in the order the view checks them:
  - empty or missing email: `400 { error: "Enter your email address." }`;
  - verification off: `400 { error: "Email verification is turned off on this server. You can sign in.", code: "verification_off" }`. This is the production answer at present, so users never need the endpoint now;
  - unknown or inactive email: `404 { error: "There is no account with this email.", code: "no_account" }` (the same body as password reset; it reveals whether an account exists, like the reset endpoint);
  - already verified: `200 { message: "This email is already verified. You can sign in.", verified: true }`, no email;
  - a link was issued less than 60 seconds ago (`VERIFY_MIN_INTERVAL`, computed from `verify_expires - VERIFY_LIFETIME`): `200 { message: "We sent a verification link to <email> less than a minute ago. Check your inbox. The link works for 24 hours.", verified: false }`, no new token and no email;
  - otherwise: a new 24-hour token, one email, and `200 { message: "We sent a new verification link to <email>. The link works for 24 hours.", verified: false }`. The response never contains the token.
- **Send failures.** Both views catch an exception from `send_mail` and log it with `logger.exception` (logger `accounts.views`; the SMTP detail goes to the log only, never to the response).
  - In `RegisterView` the user is kept. The token is cleared (no link was delivered, so a resend is not held back by the 60-second guard), and the answer is `201 { message: "Your account is created, but the verification email could not be sent. Select Send the email again.", email, email_sent: false }`. A successful send answers `email_sent: true`.
  - In `ResendVerificationView` the earlier token and expiry are put back (the old link keeps working and a retry is not held back), and the answer is `503 { error: "Could not send the email. Try again later.", code: "email_failed" }`.
- **Manual fix.** An administrator can still verify a user by hand (see [Common tasks](#common-tasks)). Password reset has its own endpoints (see [Password reset](#password-reset)).

> [!WARNING]
> With verification off, `/api/register/` returns the verification token in the response (`dev_token`). That is harmless (the user is already verified), but it means anyone can create an account with any email address. On Render, `EMAIL_VERIFICATION_ENABLED` is `False` at present.

### Password reset

Added in commit `7bb5f70`; unknown emails, the cancel endpoint and one stored request per answer in `2735682`; verified only via an emailed link in `0a7448c`. Code: `accounts/password_reset.py`, the four `PasswordReset*View` classes in `accounts/views.py`, `PasswordResetRequest` in `accounts/models.py` and its admin in `accounts/admin.py`. The mode follows the same switch as verification, `EMAIL_VERIFICATION_ENABLED`; `GET /api/password-reset/` tells the frontend which mode is on.

```mermaid
sequenceDiagram
    participant B as Browser (auth.js)
    participant A as API
    participant M as SMTP provider
    participant S as Administrator (Django admin)
    B->>A: POST /api/password-reset/ { email }
    opt no active user with this email
        A-->>B: 404 { error, code: "no_account" }
    end
    alt EMAIL_VERIFICATION_ENABLED = True (reset link)
        A->>A: issue_token(): store SHA-256 hash, expires in 1 h
        A->>M: send_mail("Reset your Coastline Survey Planner password")
        A-->>B: 200 { message, email_enabled: true }
        M-->>B: email with FRONTEND_URL/?reset=<token>
    else EMAIL_VERIFICATION_ENABLED = False (production: request and approval)
        A->>A: expire earlier pending/approved requests (clear old token)
        A->>A: create PasswordResetRequest (pending, code hash)
        A-->>B: 200 { email_enabled: false, request_code }
        Note over B: request_code saved in localStorage "mbes_reset_req"
        opt Cancel this request
            B->>A: POST /api/password-reset/cancel/ { request_code }
            A-->>B: 200 { status: "cancelled" }
        end
        S->>A: Approve selected requests
        B->>A: POST /api/password-reset/status/ { request_code }
        A->>A: issue_token(): store SHA-256 hash, expires in 1 h
        A-->>B: 200 { status: "approved", token }
    end
    B->>A: POST /api/password-reset/confirm/ { token, password, password2 }
    A->>A: set_password, clear token, blacklist all refresh tokens
    A-->>B: 200 { message }
```

**Reset link mode (email on).**

- `POST /api/password-reset/` looks up an active user by email (case-insensitive). For a known user it calls `issue_token()`, emails `FRONTEND_URL/?reset=<token>` and answers `200 { message: "We sent a link to <email>. The link works for 1 hour." }`.
- Issuing an emailed link marks the user's `approved` `PasswordResetRequest` rows `expired` (the new token replaces the one from the approval). This matters only if email is switched on while an approval is open; confirm uses it to tell the two methods apart.
- If a still-valid token was issued less than 60 seconds ago (`RESET_MIN_INTERVAL`), no new token or email is made; the answer is `200` with "We sent a link to <email> less than a minute ago. Check your inbox. The link works for 1 hour." The earlier link stays valid. (The frontend shows its own "We sent a link…" text in both cases.)
- The frontend reads `?reset=`, removes it from the address bar and history, and shows the Set a new password screen.

**Request and approval mode (email off, production).**

- `POST /api/password-reset/` for a known user creates a `pending` `PasswordResetRequest` with the hash of a new `request_code` (`secrets.token_urlsafe(24)`), the client IP and the user agent, and returns the code. There is no 60-second rule in this mode: every request is stored and gets a real code. In the same transaction the user's earlier `pending` **and** `approved` requests are marked `expired`; if one of them was approved, the user's stored reset token is cleared (`clear_token()`), so a token taken from the old approval stops working. The newest request always wins.
- Nothing notifies the administrator. The user must tell the administrator, who approves the request in the admin (see [Approve a password reset request](#approve-a-password-reset-request)).
- The browser keeps `{ email, request_code, sent_at }` in `localStorage` (`mbes_reset_req`, dropped after 7 days) and calls `POST /api/password-reset/status/` when the Forgot password screen opens or the user presses **Check now**. Only that browser can finish the reset.
- **Cancel this request** in the frontend calls `POST /api/password-reset/cancel/ { request_code }`, then forgets the request in the browser (also when the call fails). A `pending` or `approved` request becomes `cancelled` (`decided_at` is set); for an `approved` one the user's reset token is cleared. The answer is always `200 { status: "cancelled" }`, also for unknown or finished codes, which do not change. An administrator cannot approve or reject a cancelled request.
- An unknown code answers `pending` on the status endpoint. Since unknown emails now get `404`, a browser only holds codes of real requests.
- Lifetimes: `pending` for 7 days after `created_at`; `approved` for 24 hours after `decided_at`. After that the status is `expired`. A successful confirm marks the request `used`.
- Each `approved` status answer issues a new reset token (valid 1 hour) and replaces any earlier token, including an emailed one.

**Unknown emails (owner decision).** For an unknown or inactive email, `POST /api/password-reset/` answers `404 { "error": "There is no account with this email.", "code": "no_account" }` in both modes; nothing is sent or stored. The owner chose this so that users see a typing mistake at once. It reveals whether an account exists for an email (account enumeration). The `password_reset` throttle (5 per hour per client IP, 404 answers included) limits how fast someone can test emails.

**Tokens.**

- Reset tokens are `secrets.token_urlsafe(32)` and request codes `secrets.token_urlsafe(24)`. Only their SHA-256 hex digests are stored (`User.reset_token_hash`, `PasswordResetRequest.code_hash`). The raw values exist only in the email, the API answer and the browser.
- A reset token is valid 1 hour (`RESET_LIFETIME`) and works once: confirm clears `reset_token_hash` and `reset_expires`. A new token replaces the old one, so only the newest token works.

**Confirm.**

- `POST /api/password-reset/confirm/` checks the token first, then `password == password2`, then the same password rules as registration (at least 8 characters, then Django's `validate_password` with the user, so the similarity check uses the user's fields).
- On success, in one transaction, it marks the user's `approved` requests `used`, sets the password and clears the token. If one or more `approved` requests were marked `used`, the token came from an administrator approval and `verified` stays as it was; if none, the token came from an emailed link, which proves the address, so `verified` is set to `True`. Then it blacklists every `OutstandingToken` of the user. All refresh tokens stop working, so every session must sign in again. The frontend also drops the session of its own tab when it opens the Set a new password screen.
- **Intended behaviour:** access tokens already issued stay valid until they expire (up to 30 minutes, `ACCESS_TOKEN_LIFETIME`). The owner accepts this: other open tabs keep working for at most 30 minutes, then fail to refresh and show the sign-in screen. It is not a bug.

**Throttles.** `ScopedRateThrottle` with the rates in `REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]` in `config/settings.py` (the table also lists the resend-verification scope, which is not part of password reset):

| Scope | Endpoint | Rate | Counted |
|---|---|---|---|
| `password_reset` | `POST /api/password-reset/` | `5/hour` | per client IP; `GET` is not counted |
| `password_reset_status` | `POST /api/password-reset/status/` and `POST /api/password-reset/cancel/` | `60/hour` | per client IP; the two endpoints share one counter |
| `verification_resend` | `POST /api/resend-verification/` | `5/hour` | per client IP; every answer counts (also `400` and `404`) |

Over the limit, the `_ThrottledJSON` mixin answers `429 { "error": "Too many requests. Try again later." }` with `Retry-After`. `/api/password-reset/confirm/` has no throttle. The 60-second per-user guards (reset email link and verification resend) are separate from the throttles and give no error. The throttle counters live in Django's default cache (local memory, per process), because `CACHES` is not set.

### Data-usage terms

- The current version is `TERMS_VERSION` (env var, default `"1.0"`).
- `GET /api/me/` reports `terms_version`, `terms_current` and `required_terms_version`.
- `POST /api/accept-terms/` records acceptance of the current version, and rejects any other version with `409`.
- `POST /api/surveys/` refuses uploads (`403`) until the user's `terms_version` equals `TERMS_VERSION`.

> [!TIP]
> To make every user accept the terms again, change `TERMS_VERSION` on Render (for example `1.0` to `1.1`) and redeploy. No migration is needed. Update the terms text in the frontend at the same time.

## File storage

### Upload flow

```mermaid
sequenceDiagram
    participant B as Browser (app.js uploadOne)
    participant A as API
    participant S as Bucket
    B->>A: POST /api/surveys/ {file_name, file_size, description, meta}
    A->>A: check terms, new survey_id, row with meta.confirmed=false
    A-->>B: {survey_id, upload_url} (presigned PUT, 1 h)
    B->>S: PUT upload_url, Content-Type: application/octet-stream
    S-->>B: 200
    B->>A: POST /api/surveys/<survey_id>/confirm/
    A->>S: head_object(s3_key)
    A->>A: real size over MAX_UPLOAD_MB? delete object and row, 413
    A->>A: file_size = real size, meta.confirmed = true
    A-->>B: {status: "confirmed"}
```

- The presigned PUT is signed with `ContentType: application/octet-stream`; the browser must send exactly that `Content-Type` header, or the bucket rejects the signature.
- A row that is never confirmed (failed PUT) stays in the database but is never shown in the recent list.
- Sample regions in the frontend are never uploaded.

### Download of recent sets

1. `GET /api/surveys/recent/` returns tile metadata only.
2. When the user clicks a tile, `GET /api/surveys/sets/<group_id>/download/` returns a presigned GET URL per file (valid 10 minutes).
3. The browser downloads the files straight from the bucket.

### Bucket and key layout

- One bucket: `S3_BUCKET_NAME`, at `S3_ENDPOINT_URL`, region `S3_REGION` (default `us-east-2`), SigV4, path-style addressing.
- Key: `surveys/<user_id>/<survey_id>/<safe_filename>`. `safe_filename()` drops any path, replaces characters outside `A-Za-z0-9._-` with `_`, and keeps at most 200 characters (`"upload"` if empty). The unique `survey_id` means re-uploading the same file name never overwrites an object.
- Bucket CORS: `python manage.py setup_s3_cors` allows `PUT`, `GET`, `HEAD` from every origin in `CORS_ALLOWED_ORIGINS` plus `FRONTEND_URL`, all headers, exposes `ETag`, max age 3600 s. `build.sh` runs it on every deploy; a failure only prints a warning.

### Expiry and cleanup

> [!IMPORTANT]
> The 7-day limit (`RECENT_DAYS = 7` in `surveys/views.py`) only controls **what is offered back to the user**. Older rows stay in the database and older files stay in the bucket. **This is intended: uploaded grids are kept with no time limit.** There is no cleanup command, scheduled job or bucket lifecycle rule, and none is planned.

The `expires_at` value in `/api/surveys/recent/` is `uploaded_at + 7 days`, the time the set disappears from the list.

### Size limits

> [!IMPORTANT]
> One grid file may be at most **`MAX_UPLOAD_MB` (default 40 MB)**, the same as the frontend's limit for text grids (`TEXT_MAX_MB` in `js/app.js`).

The limit is checked twice, because a presigned PUT cannot limit the size of what the browser sends:

1. **Register** (`POST /api/surveys/`): `file_size` must be a number of bytes. A value over the limit is refused with `413` before any URL is signed.
2. **Confirm** (`POST /api/surveys/<id>/confirm/`): the backend reads the real size of the stored object (`head_object` → `ContentLength`). If it is over the limit, it deletes the object and the row and answers `413`. Otherwise it saves the real size in `file_size`.

In the frontend, a refused upload shows "Survey upload failed: File too large: the limit is 40 MB …" in the upload status. The dashboard still opens with the grid; only the copy on the server is not kept. NetCDF grids larger than 40 MB can be opened in the planner but are not uploaded.

The object storage runs on Neon's **free tier**. Its object size and storage quota are those of that plan; see Neon's pricing and limits pages for the current values.

## Configuration

Settings are read from environment variables. Locally they come from `.env` (loaded by `python-dotenv`); on Render they are set in the service's Environment tab.

> [!CAUTION]
> Never commit `.env`, and never paste real values of `SECRET_KEY`, `DB_PASSWORD`, `S3_SECRET_ACCESS_KEY` or `EMAIL_HOST_PASSWORD` into code, docs, issues or chat. `.gitignore` already excludes `.env` and `.env.*`.

<details>
<summary>All environment variables (click to expand)</summary>

| Name | Required | Purpose | Example (placeholder) |
|---|---|---|---|
| `SECRET_KEY` | yes in production | Django signing key, also signs the JWTs. Falls back to an insecure dev value. | `<long random string>` |
| `DEBUG` | yes in production | `"true"` (any case) turns debug on. **Defaults to `True` when unset.** `False` also turns on `SECURE_SSL_REDIRECT` and secure cookies. | `False` |
| `ALLOWED_HOSTS` | yes in production | Comma-separated host names. Default `localhost,127.0.0.1`. | `coast-line-simulator-backend.onrender.com` |
| `RENDER_EXTERNAL_HOSTNAME` | no (Render sets it) | Appended to `ALLOWED_HOSTS` when present. Do not set it yourself (noted in `.env.example`). | set by Render |
| `DB_NAME` | yes in production | If set, PostgreSQL is used; if not, SQLite (`db.sqlite3`). | `<database name>` |
| `DB_USER` | with `DB_NAME` | Database user. | `<user>` |
| `DB_PASSWORD` | with `DB_NAME` | Database password. | `<password>` |
| `DB_HOST` | with `DB_NAME` | Must be Neon's **pooled** (`-pooler`) host. SSL is required. | `<endpoint>-pooler.<region>.aws.neon.tech` |
| `DB_PORT` | no | Default `5432`. | `5432` |
| `S3_ACCESS_KEY_ID` | yes for uploads | Bucket access key. | `<access key id>` |
| `S3_SECRET_ACCESS_KEY` | yes for uploads | Bucket secret key. | `<secret>` |
| `S3_BUCKET_NAME` | yes for uploads | Bucket name. `setup_s3_cors` fails without it. | `<bucket>` |
| `S3_ENDPOINT_URL` | yes for uploads | S3-compatible endpoint. | `https://<storage endpoint>` |
| `S3_REGION` | no | Default `us-east-2` (also when empty). | `us-east-2` |
| `MAX_UPLOAD_MB` | no | Largest grid file a user may upload, in MB. Default `40` (also when empty). | `40` |
| `EMAIL_HOST` | when verification is on | SMTP host (verification and password-reset emails). Empty = emails are printed to the console. | `smtp.sendgrid.net` |
| `EMAIL_PORT` | no | Default `587`. TLS is always on (`EMAIL_USE_TLS = True`). | `587` |
| `EMAIL_HOST_USER` | with `EMAIL_HOST` | SMTP user. | `<smtp user>` |
| `EMAIL_HOST_PASSWORD` | with `EMAIL_HOST` | SMTP password or API key. | `<smtp password>` |
| `DEFAULT_FROM_EMAIL` | with `EMAIL_HOST` | Sender address. Default `noreply@yourdomain.com`. | `noreply@<your domain>` |
| `EMAIL_VERIFICATION_ENABLED` | no | `"true"` = send verification emails, block unverified logins, and reset passwords by emailed link. `False` = no emails, and password reset by administrator approval. Default `False`. | `True` |
| `FRONTEND_URL` | yes in production | Base of the verification link (`/?token=`) and the password-reset link (`/?reset=`); also added to the bucket CORS origins. No trailing slash. Default `http://localhost:3000`. | `https://coastlinesimulator.vercel.app` |
| `CORS_ALLOWED_ORIGINS` | yes in production | Comma-separated origins for API CORS, CSRF trusted origins and bucket CORS. Default `http://localhost:3000`. | `https://coastlinesimulator.vercel.app,http://localhost:8000` |
| `TERMS_VERSION` | no | Current data-usage terms version. Default `1.0` (also when empty). | `1.0` |

</details>

Password reset and the verification resend add no environment variable. The resend settings are in code: the `verification_resend` rate (`5/hour`) in `REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]`, and `VERIFY_LIFETIME` (24 hours) and `VERIFY_MIN_INTERVAL` (60 seconds) in `accounts/views.py`. The password reset settings are in code too: the throttle rates in `REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]` (`config/settings.py`), the token lifetime and the 60-second guard in `accounts/password_reset.py` (`RESET_LIFETIME`, `RESET_MIN_INTERVAL`), and the request lifetimes on `PasswordResetRequest` (`PENDING_LIFETIME`, `APPROVED_LIFETIME`).

### CORS and CSRF

- `CORS_ALLOWED_ORIGINS` is an **exact list** of origins from the env var of the same name (comma-separated). There is no `CORS_ALLOWED_ORIGIN_REGEXES` and no `CORS_ALLOW_ALL_ORIGINS`.
- `CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS` and `CORS_ALLOW_CREDENTIALS = True`.
- The same origins (plus `FRONTEND_URL`) go into the bucket CORS policy through `setup_s3_cors`.

> [!IMPORTANT]
> **Does the API allow `http://localhost:<port>`?** Only the origins listed exactly in `CORS_ALLOWED_ORIGINS`. The code default is `http://localhost:3000` alone. On Render the value is `https://coastlinesimulator.vercel.app,http://localhost:3000,http://localhost:8000`. So a local frontend on `http://localhost:8000` or `http://localhost:3000` works against the Render backend; `http://localhost:4173` (the test server, which mocks the API anyway), `http://127.0.0.1:8000` and Vercel preview URLs do not. Add an origin to the Render value (exact scheme, host and port) to allow it.

### DEBUG and ALLOWED_HOSTS

- `DEBUG` defaults to `True`. In production it must be set to `False`, otherwise error pages show settings and stack traces.
- With `DEBUG=False`: `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE` and `CSRF_COOKIE_SECURE` are on. `SECURE_PROXY_SSL_HEADER` trusts Render's `X-Forwarded-Proto` so the redirect does not loop.
- `ALLOWED_HOSTS` comes from the env var, plus `RENDER_EXTERNAL_HOSTNAME` on Render.

## Run locally

1. Clone and create a virtual environment:

   ```bash
   git clone https://github.com/yusuf00hasan/Coast_Line_Simulator_backend.git mbes-backend
   cd mbes-backend
   python3 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   ```

2. Create `.env` from the template and fill only what you need:

   ```bash
   cp .env.example .env
   ```

   - Leave `DB_NAME` empty to use SQLite (`db.sqlite3`), the simplest option. Set the `DB_*` variables to use a local PostgreSQL or a Neon development branch.
   - Leave `EMAIL_HOST` empty: emails are printed in the `runserver` terminal.
   - Leave `EMAIL_VERIFICATION_ENABLED` empty: new accounts are verified at once.
   - Put your frontend's origin in `CORS_ALLOWED_ORIGINS`, for example `http://localhost:8000` (the frontend's `python3 -m http.server 8000`).
   - Uploads and recent-data downloads need real `S3_*` values. Without them, sign-in works but `/api/surveys/` returns an error.

   > [!WARNING]
   > Do not point a local backend at the production database or bucket. Use SQLite or a separate Neon branch, and a separate bucket.

3. Create the tables and an admin user:

   ```bash
   python manage.py migrate
   python manage.py createsuperuser   # asks for email and password
   ```

4. Start the server:

   ```bash
   python manage.py runserver 8001
   ```

   Use any free port; 8001 avoids a clash with the frontend on 8000. The admin is at <http://localhost:8001/admin/>.

5. Point the frontend at it. In the frontend repository, change `API_BASE` in `js/auth.js` and `API_BASE_SURVEYS` in `js/app.js` to `http://localhost:8001` (see [Change the backend URL](developer-guide.md#change-the-backend-url)). Do not commit that change.

6. If you use a real bucket, allow your local origin on it: `python manage.py setup_s3_cors --dry-run`, then without `--dry-run`.

### Try the API by hand

There is no test console in the repository. Use the Django admin, `curl`, or the frontend pointed at the local backend (step 5). For example:

```bash
curl -s http://localhost:8001/api/health/
curl -s -X POST http://localhost:8001/api/login/ -H "Content-Type: application/json" \
     -d '{"email": "you@example.com", "password": "<password>"}'
```

Uploads need the data-usage terms first: call `POST /api/accept-terms/` with the access token, or presigning answers `403`.

## Testing

### What exists

| File | Classes | Covers |
|---|---|---|
| `accounts/tests.py` | `RegisterTests` | Successful register saves the profile, then login and `/api/me/`; password mismatch; `password2` optional; weak password; required fields; optional fields; duplicate email; verification email links to `FRONTEND_URL/?token=`, the answer has `email_sent: true` and the token verifies (with `override_settings(EMAIL_VERIFICATION_ENABLED=True, ...)`, using Django's `mail.outbox`); a failing `send_mail` keeps the user, answers `201` with `email_sent: false`, and a resend right away sends a working link (`test_mail_failure_keeps_user_and_resend_works`). |
| | `TermsTests` | `/api/me/` before and after acceptance; stale version `409`; accept needs auth; upload blocked until terms accepted; bumping `TERMS_VERSION` blocks uploads again. |
| | `SafeKeyTests` | `safe_filename()` strips paths and unsafe characters. |
| | `HealthTests` | `/api/health/` is public; `/api/me/` needs auth. |
| | `PasswordResetTests` | Reset link mode (`EMAIL_VERIFICATION_ENABLED=True`): unknown and inactive emails get `404 no_account`, no email and no token (`test_unknown_email_404_no_mail`); one email for a known email with the "We sent a link to <email>" message, only the hash stored, link to `FRONTEND_URL/?reset=`; missing email `400`; 60-second guard with the "less than a minute ago" message; `429` after 5 requests (404 answers count); `GET` reports `email_enabled`; confirm changes the password once; invalid and expired token; mismatch; weak password; old refresh tokens refused after a reset; a reset from an emailed link sets `verified` (`test_confirm_from_emailed_link_verifies`). |
| | `AdminApprovedResetTests` | Request and approval mode: unknown and inactive emails get `404 no_account` and create nothing (`test_unknown_email_404_nothing_created`); a known email files a request with a `request_code` and no email (`test_known_email_files_request`); unknown code is `pending`; pending → approved → confirm → `used`; rejected; pending expires after 7 days (and not before); approved expires after 24 hours; two quick requests: the newest wins and the first becomes `expired` (`test_two_quick_requests_newest_wins`); a new request expires an earlier approved one and its token stops working (`test_new_request_expires_earlier_approved`); cancel of a pending request, idempotent (`test_cancel_pending`); cancel of an approved request makes its token invalid (`test_cancel_approved`); cancel does not change a finished request (`test_cancel_does_not_touch_finished`); cancel of an unknown code answers `cancelled`, a missing code `400` (`test_cancel_unknown_and_missing_code`); cancel shares the status throttle (`test_cancel_shares_status_throttle`); `429` after 5 requests and after 60 status checks; admin approve and reject actions; the admin cannot approve a cancelled request (`test_admin_cannot_approve_cancelled`); an approved reset leaves `verified` unchanged (`test_admin_approved_confirm_leaves_verified_unchanged`); an emailed link expires an approved request, and its confirm sets `verified` (`test_emailed_link_expires_approved_request`). |
| | `ResendVerificationTests` | `POST /api/resend-verification/` with verification on: blank or non-string email `400` (`test_blank_email`); verification off `400 verification_off`, no email (`test_verification_off`); unknown and inactive emails `404 no_account` (`test_unknown_and_inactive`); already verified (`test_already_verified`); within 60 seconds no new email and the token is kept (`test_within_60s_no_new_mail`); a new link replaces the old one, the old link is refused and the new one verifies (`test_new_link_replaces_old`); a send failure answers `503 email_failed` with no SMTP detail, logs the error and keeps the old link (`test_send_failure_503_logged_no_detail`); `429` after 5 requests (`test_throttle_429_after_5`). |
| `surveys/tests.py` | `RecentSetsTests` | Elevation and TID grouped into one set; sets older than 7 days hidden but kept; unconfirmed, TID-only and other users' sets hidden; legacy rows without `confirmed` shown; download links only for own recent sets (`404` otherwise, bad `group_id`); recent needs login. |
| | `ConfirmFlagTests` | Upload starts unconfirmed, is not listed, `/confirm/` sets the flag, then it is listed. |
| | `UploadSizeLimitTests` | Register accepts exactly 40 MB and refuses more (`413`, no row, nothing signed); `file_size` must be a valid number; confirm saves the real object size; confirm deletes an object larger than the limit even when the browser reported a small size. |
| | `StorageErrorTests` | A failing storage call answers `500` with a generic message and no internal details, and the real error is logged (upload presign and set download). |

### How to run

```bash
python manage.py test                 # all tests
python manage.py test accounts        # one app
python manage.py test surveys.tests.RecentSetsTests.test_hides_sets_older_than_seven_days
```

> [!WARNING]
> `settings.py` loads `.env`. If your `.env` sets `DB_NAME`, the tests create a `test_<DB_NAME>` database on that PostgreSQL server, which needs the right to create databases. To run on SQLite, run with `DB_NAME` empty, for example `DB_NAME= python manage.py test` (an existing env var is not overridden by `.env`).

### Add a new backend test

1. **Where:** in the app's `tests.py` (`accounts/tests.py` or `surveys/tests.py`). If a file grows too big, turn it into a `tests/` package with `__init__.py` and `test_*.py` files.
2. **Naming:** a `TestCase` subclass named after the feature (`...Tests`) and methods starting with `test_` that say what they check, for example `test_confirm_rejects_other_users_survey`.
3. **Client:** use `rest_framework.test.APIClient`. For an authenticated request either `client.force_authenticate(user)` (fast, as in `surveys/tests.py`) or log in through `/api/login/` and set `client.credentials(HTTP_AUTHORIZATION="Bearer " + access)` (as in `accounts/tests.py`).
4. **Test database:** `django.test.TestCase` wraps every test in a transaction, so data does not leak between tests. Create users with `User.objects.create_user(email=..., password=...)`. To fake an old upload, update `created_at` after creating the row (see `make()` in `surveys/tests.py`), because `auto_now_add` ignores a value passed at creation.
5. **Settings:** change a setting for one test with `@override_settings(...)`, for example `TERMS_VERSION="2.0"` or `EMAIL_VERIFICATION_ENABLED=True`.
6. **Mock S3:** the views use the module-level `surveys.views.s3_client`. Patch it so no network call is made:

   ```python
   from unittest import mock

   @mock.patch("surveys.views.s3_client")
   def test_something(self, s3):
       s3.generate_presigned_url.return_value = "https://s3/put"
       s3.head_object.side_effect = Exception("missing")   # simulate a missing object
       ...
   ```

7. **Email:** Django's test runner swaps in the in-memory email backend; read sent messages from `django.core.mail.outbox`.
8. Run `python manage.py test` and make sure everything passes before you push.

### Frontend tests use a mock of this API

The frontend's Playwright suite does not call this backend. It intercepts every request to the API base URL with `tests/fixtures/api-mock.js` (frontend repository, `qa-playwright-tests` branch).

> [!IMPORTANT]
> When you change an endpoint's path, request or response shape, update `tests/fixtures/api-mock.js` in the frontend repository too, and the [Backend API](developer-guide.md#backend-api) table in the frontend developer guide. Otherwise the frontend tests keep passing against the old contract.

## Deployment

The API runs as a **Render web service** at `https://coast-line-simulator-backend.onrender.com`. There is no `render.yaml` in the repository, so the service is configured in the Render dashboard.

| Item | Value |
|---|---|
| Service type | Web service (Python) |
| Repository and branch | `yusuf00hasan/Coast_Line_Simulator_backend`, `main` |
| Build command | `./build.sh` |
| Start command | `gunicorn config.wsgi:application` |
| Region | Ohio (US East). The database and the object storage are in Neon `us-east-2` (also Ohio), so the API and its data are in the same region. |
| Plan | Free (the service sleeps when idle) |
| Python | 3.11.9 (`PYTHON_VERSION`) |
| Health check path | `/api/health/` (also the URL the UptimeRobot monitor calls) |

`build.sh` does, in order (stopping at the first error, `set -o errexit`):

1. `pip install -r requirements.txt`
2. `python manage.py collectstatic --noinput` (admin static files into `staticfiles/`, served by whitenoise)
3. `python manage.py migrate` (so migrations run on every deploy)
4. `python manage.py setup_s3_cors` (bucket CORS; on failure only prints `WARNING: could not apply S3 CORS policy`)

> [!NOTE]
> `ALLOWED_HOSTS` on Render is `Coast_Line_Simulator_backend.onrender.com`, which is not the real host name. Requests work only because `settings.py` also adds Render's `RENDER_EXTERNAL_HOSTNAME` (`coast-line-simulator-backend.onrender.com`). Set `ALLOWED_HOSTS=coast-line-simulator-backend.onrender.com` so the setting does not depend on that.

**Environment variables to set on Render:** everything marked "yes" in [Configuration](#configuration): `SECRET_KEY`, `DEBUG=False`, `ALLOWED_HOSTS`, `DB_*`, `S3_*`, `EMAIL_*` and `DEFAULT_FROM_EMAIL` (if verification is on), `EMAIL_VERIFICATION_ENABLED`, `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, and optionally `TERMS_VERSION` and `S3_REGION`.

**Free-plan sleep and UptimeRobot:** Render puts an idle free service to sleep, and the first request after that is slow. An UptimeRobot monitor (free plan) calls the API at a regular interval to keep it awake. `/api/health/` is public and does not touch the database, so it is cheap to call; it does not keep the Neon database awake. The old GitHub Actions job in the frontend repository (`.github/workflows/keep_alive.yml`, which called `/api/health/`) is no longer in use. The monitor calls <https://coast-line-simulator-backend.onrender.com/api/health/> every 5 minutes (friendly name `coast-line-simulator-backend.onrender.com`, owner Yusuf Hasan).

### Redeploying: checklist

1. **Migrations.** New model changes need a migration file committed (`python manage.py makemigrations`). `build.sh` runs `migrate`; check the build log for "Applying ..." lines and errors. The password-reset deploy adds `accounts.0004_password_reset` (two nullable columns on `accounts_user`) and `accounts.0005_password_reset_request` (a new table); the cancel feature adds `accounts.0006_password_reset_cancelled` (a new `cancelled` choice on `status`; no column change, and no SQL on PostgreSQL beyond Django's bookkeeping). All three only add, so no backup is needed for them. Deploy the backend with `0006` before (or with) the frontend that calls `/api/password-reset/cancel/`. A migration that drops or renames a column is permanent: take a Neon backup or branch first.
2. **Environment variables.** Every variable in [Configuration](#configuration) is present on Render, especially `DEBUG=False`, `SECRET_KEY`, `ALLOWED_HOSTS` and the `DB_*` values (pooled host).
3. **CORS and allowed origins.** `CORS_ALLOWED_ORIGINS` contains `https://coastlinesimulator.vercel.app` exactly (no trailing slash), plus any local origins the team uses. `FRONTEND_URL` is the Vercel URL.
4. **Email.** If `EMAIL_VERIFICATION_ENABLED=True`, the `EMAIL_*` settings work and `DEFAULT_FROM_EMAIL` is a sender the provider accepts. Register a test account after the deploy and check that the email arrives and its link opens the live site. Do the same for a password reset (the link must open `FRONTEND_URL/?reset=`). If it is `False`, password reset needs administrator approval: check that **Password reset requests** shows in the admin.
5. **Bucket CORS.** Check the build log for `CORS policy applied.` If you see `WARNING: could not apply S3 CORS policy`, browser uploads may fail; run `python manage.py setup_s3_cors` by hand (Render Shell) or set the policy in the storage provider's console.
6. **JWT secret.** Changing `SECRET_KEY` signs everyone out (all access and refresh tokens become invalid). Do it on purpose only.
7. **Terms version.** Changing `TERMS_VERSION` makes every user accept the terms again before their next upload. Ship the new terms text in the frontend at the same time.
8. **Frontend URL.** If the backend URL changes, update `API_BASE` in `js/auth.js` and `API_BASE_SURVEYS` in `js/app.js` in the frontend, and the frontend's `tests/fixtures/api-mock.js` if it hard-codes the base URL.
9. **UptimeRobot.** If the backend URL changes, update the monitored URL.
10. **After the deploy:** open `https://coast-line-simulator-backend.onrender.com/api/health/` (expect `{"status": "ok"}`), then sign in on <https://coastlinesimulator.vercel.app/> and open the recent-data list.
11. **Rollback.** In the Render dashboard, open the service's **Events** (deploy history) and roll back to the previous deploy. A rollback does not undo database migrations; if the new code changed the schema, restore the database separately (Neon branch or point-in-time restore).

## Admin and operations

### Django admin

- URL: `https://coast-line-simulator-backend.onrender.com/admin/` (locally `/admin/`).
- Sign in with a staff account (`python manage.py createsuperuser`, run in the Render Shell for production).
- Registered models:
  - **User** (`accounts`): columns email, first name, last name, organization, country, verified, terms version, terms accepted at, created at, staff. Search by email, name, organization.
  - **Survey** (`surveys`): columns name, user, file size, created at. Filter by created date, search by name or user email.
  - **Password reset requests** (`accounts`): columns user email, status, created at, requester IP, decided at, decided by. Filter by status, search by user email. All fields are read-only and there is no **Add** button: requests come only from the Forgot password screen. The list title shows the number of pending requests, and opening the list marks old requests `expired`.
  - Groups (Django default). The SimpleJWT blacklist models are registered by that app.

> [!WARNING]
> `User` uses a plain `ModelAdmin`, not Django's `UserAdmin`. The admin shows the password hash as a text field and has no "change password" form. Do not create users or set passwords through the admin; a password typed there is stored unhashed and will not work. Use `createsuperuser`, or `set_password()` in `python manage.py shell`.

### Approve a password reset request

While email is off (`EMAIL_VERIFICATION_ENABLED=False`, the production setting), a user who forgot their password sends a request from **Forgot password?** and an administrator approves it. The administrator at present is Yusuf Hasan. The server does not notify anyone, so the user asks the administrator directly.

1. Open `https://coast-line-simulator-backend.onrender.com/admin/` and sign in with a staff account.
2. Under **Accounts**, open **Password reset requests**. The title shows "Password reset requests (N pending)".
3. To see only open requests, select **By status → Pending** in the filter on the right.
4. Find the user's request by **User email** (or use the search box). Check that it is the person who asked you: compare the email, **Created at**, and if needed **Requester ip** and the user agent on the detail page. Approve only a request the user confirmed to you, because the approved browser can set a new password without knowing the old one.
5. Tick the checkbox of the request.
6. In the **Action** list, choose **Approve selected requests** and select **Go**.
7. Check the message "1 request(s) approved." A request that is not `pending` (already approved or rejected, cancelled by the user, or expired) is skipped, and the message says "… skipped (not pending: already decided, cancelled or expired)." A `cancelled` request cannot be approved or rejected; filter **By status → Cancelled** to see them.
8. Tell the user to open the planner again **on the same browser and device** they used for the request, select **Forgot password?** (or **Check it** on the sign-in screen) and set a new password within 24 hours.

**Reject a request:** do steps 1 to 5, then choose **Reject selected requests** and select **Go**. The user sees "Your request was not approved. Contact your administrator." and can send a new request.

Notes:

- A user who sends a new request makes their older `pending` and `approved` requests `expired` (a token from an older approval stops working too). Approve the newest one.
- A user who selects **Cancel this request** makes the request `cancelled`. It stays in the list for the record, but no action applies to it.
- After the approval the request stays `approved` for 24 hours. When the user changes the password it becomes `used`. If they do not, it becomes `expired` and they must send a new request.
- If the user cannot use the original browser any more, reject or ignore the old request and ask them to send a new request from the browser they will use.

### Common tasks

**Verify a user by hand** (for example, the user cannot receive the email). When verification is on, a user with an expired link can get a new one from the planner (`/api/resend-verification/`), so this is seldom needed. In the admin, tick **verified** on the user and save. Or in `python manage.py shell`:

```python
from accounts.models import User
User.objects.filter(email="user@example.com").update(verified=True, verify_token=None, verify_expires=None)
```

**Reset a password by hand** (prefer [Approve a password reset request](#approve-a-password-reset-request); use this only when the user cannot use the planner, and send the new password through a safe channel). This does not sign out the user's other sessions:

```python
u = User.objects.get(email="user@example.com"); u.set_password("<new password>"); u.save()
```

**Delete a user's data.** Deleting the user (admin or shell) deletes their `Survey` rows (cascade), but **not** their files in the bucket. Delete the objects under the prefix `surveys/<user_id>/` in the bucket as well, with the provider's console or a boto3 script.

**Remove data by hand.** Uploaded data is kept with no time limit on purpose; the app only hides sets older than 7 days. To remove a user's data on request, delete their `Survey` rows and the bucket objects (`s3_key`). See [Expiry and cleanup](#expiry-and-cleanup).

**Force everyone to accept new terms.** Change `TERMS_VERSION` on Render.

**Apply bucket CORS after adding a frontend origin.** Add the origin to `CORS_ALLOWED_ORIGINS`, then redeploy (or run `python manage.py setup_s3_cors`).

### Logs

In the Render dashboard, open the service, then **Logs** for runtime output (gunicorn, Python tracebacks) and **Events** for build and deploy logs. When `EMAIL_HOST` is empty, verification emails are written to the logs instead of being sent. A verification email that could not be sent (at registration or resend) logs "Could not send the verification email to user <id>" with the traceback. The service is on Render's **free plan**, so logs are kept only for the short time that plan allows (see Render's plan limits), and there is no external log store or error tracker. Copy a log you need to keep, for example a traceback, when you see it.

## Known issues

| Area | Issue |
|---|---|
| Accounts | `LogoutView` returns `205` with a JSON body; HTTP says a 205 response has no body. Works with `fetch`, but some clients may drop the body. |
| Admin | `User` admin is a plain `ModelAdmin` (see [Admin and operations](#admin-and-operations)). |
| Health | `HealthView`'s docstring refers to "the keep-alive workflow" (the old GitHub Actions job); the keep-alive is now UptimeRobot. |
| Docs | `schema.sql` is a snapshot from 2026-11-17 and must be regenerated by hand after a schema change. |
