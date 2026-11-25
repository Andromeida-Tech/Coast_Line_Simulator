# Backend developer guide

The backend of the Coastline Survey Planner is a small Django REST API. It handles user accounts (registration, email verification, JWT sign-in, data-usage terms) and keeps a record of the bathymetry grids that users upload. The grid files themselves never pass through the API: the API hands the browser short-lived presigned URLs, and the browser uploads to and downloads from S3-compatible object storage directly. The code is in a separate repository, [Coast_Line_Simulator_backend](https://github.com/yusuf00hasan/Coast_Line_Simulator_backend). This guide is for developers who are new to the project. For the frontend, see the [developer guide](developer-guide.md).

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
| Email | Django SMTP backend with SendGrid (`smtp.sendgrid.net`, port 587); console backend when `EMAIL_HOST` is empty | n/a | Verification emails. Email verification is **off** in production (`EMAIL_VERIFICATION_ENABLED=False`), so no email is sent at present. Before you switch it on, set a real SendGrid API key in `EMAIL_HOST_PASSWORD` and a real sender in `DEFAULT_FROM_EMAIL`. |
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
    API -- "verification email" --> M
    M -. "link to FRONTEND_URL/?token=" .-> B
    U -- "periodic GET" --> API
```

- The browser talks to the API with `fetch`, sending `Authorization: Bearer <access>`.
- File bytes go **straight between the browser and the bucket**. The API only signs URLs and checks that the object exists.
- UptimeRobot calls the API at a regular interval so the Render free-plan service does not go to sleep. [TODO: confirm the monitored URL; `/api/health/` was built for this.]

## Codebase map

<details>
<summary>Every file in the backend repository (click to expand)</summary>

| Path | What it does | Why it is needed |
|---|---|---|
| `manage.py` | Django command-line entry point; sets `DJANGO_SETTINGS_MODULE=config.settings`. | Runs `migrate`, `runserver`, `test`, `createsuperuser`, `setup_s3_cors`. |
| `config/settings.py` | All settings: apps, middleware, database switch (Neon or SQLite), JWT, CORS/CSRF, email, verification toggle, terms version, S3, production security. Reads env vars after `load_dotenv()`. | One place for all configuration. See [Configuration](#configuration). |
| `config/urls.py` | Root URL map: `admin/`, `api/` (accounts), `api/` (surveys), `api/token/refresh/`. | Routes requests to the apps. |
| `config/wsgi.py` | WSGI `application` object. | Used by gunicorn on Render. |
| `config/asgi.py` | ASGI `application` object. | Not used by the current deployment; kept from the Django template. |
| `config/__init__.py` | Empty package marker. | Makes `config` importable. |
| `accounts/models.py` | Custom `User` model (UUID primary key, email login) and `UserManager`. | `AUTH_USER_MODEL = "accounts.User"`. |
| `accounts/serializers.py` | `RegisterSerializer` (profile fields, password checks), `LoginSerializer` (email + password). | Input validation for register and login. |
| `accounts/views.py` | `RegisterView`, `VerifyEmailView`, `LoginView`, `LogoutView`, `MeView`, `HealthView`, `AcceptTermsView`. | The account API. |
| `accounts/urls.py` | Maps the account views under `/api/`. | Routing. |
| `accounts/admin.py` | Registers `User` in the Django admin (list columns and search). | Manual user management. |
| `accounts/apps.py` | App config. | Django app registration. |
| `accounts/tests.py` | Tests for register, verification email, terms, filename sanitising, health. | See [Testing](#testing). |
| `accounts/migrations/0001_initial.py` | Creates `accounts_user` (email, verified, verify token/expiry, flags). | Database schema. |
| `accounts/migrations/0002_user_profile_fields.py` | Adds `first_name`, `last_name`, `organization`, `phone`, `country`. | Registration profile. |
| `accounts/migrations/0003_terms_acceptance.py` | Adds `terms_accepted_at`, `terms_version`. | Data-usage terms. |
| `surveys/models.py` | `Survey` model: one row per uploaded file. | Tracks uploads and their bucket keys. |
| `surveys/views.py` | Module-level boto3 client; `PresignedUploadView`, `ConfirmUploadView`, `SurveyListView`, `RecentSetsView`, `SetDownloadView`; `safe_filename()`; the 7-day "recent" logic. | The upload/download API. |
| `surveys/urls.py` | Maps the survey views under `/api/surveys/`. | Routing. |
| `surveys/admin.py` | Registers `Survey` in the admin (filter by date, search by name or user email). | Manual data management. |
| `surveys/apps.py` | App config. | Django app registration. |
| `surveys/tests.py` | Tests for recent sets, 7-day window, download links, confirm flag (S3 mocked). | See [Testing](#testing). |
| `surveys/migrations/0001_initial.py` | Creates `surveys_survey`. | Database schema. |
| `surveys/management/commands/setup_s3_cors.py` | `python manage.py setup_s3_cors [--dry-run]`: writes the bucket CORS policy from `CORS_ALLOWED_ORIGINS` + `FRONTEND_URL`. | The browser can only PUT/GET to the bucket if the bucket allows the site's origin. |
| `schema.sql` | `pg_dump --schema-only` of the Neon database taken 2026-11-17 after `accounts.0003`. | Reference only. Migrations are the source of truth. |
| `build.sh` | Render build script: install, `collectstatic`, `migrate`, `setup_s3_cors`. | See [Deployment](#deployment). |
| `requirements.txt` | Python dependencies. | `pip install -r requirements.txt`. |
| `.env.example` | Names of the environment variables, with empty values. | Template for a local `.env`. |
| `.gitignore` | Ignores `.env`, `.env.*` (except `.env.example`), virtualenvs, `db.sqlite3`, `staticfiles/`, `media/`. | Keeps secrets and local files out of Git. |

</details>

## Data model

```mermaid
erDiagram
    accounts_user ||--o{ surveys_survey : "uploads (CASCADE)"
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
| `verified` | bool, default `False` | Set `True` by `/api/verify-email/`, or at once when verification is disabled. |
| `verify_token` | text, nullable | `secrets.token_urlsafe(32)`, cleared after verification. |
| `verify_expires` | datetime, nullable | Registration time + 24 hours. |
| `terms_version` | text | Version of the data-usage terms the user last accepted (empty = never). |
| `terms_accepted_at` | datetime, nullable | When they accepted. |
| `is_active`, `is_staff`, `is_superuser` | bool | Standard Django flags. `is_active=False` blocks sign-in. |
| `last_login`, `created_at` | datetime | `created_at` is set on insert. |

Groups and permissions come from `PermissionsMixin` (`accounts_user_groups`, `accounts_user_user_permissions`). They are not used by the API.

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

| Method | Path | Auth | Request | Response | Notes | Frontend |
|---|---|---|---|---|---|---|
| `POST` | `/api/register/` | public | `email`, `password` (min 8, Django validators), `password2` (optional; must match if sent), `first_name`, `last_name`, `country`, `organization` (optional), `phone` (optional) | `201`. Verification **on**: `{ message, email }`. Verification **off**: `{ message, email, verified: true, dev_token, dev_hint }` | `400` field errors (duplicate email, weak password, mismatch, missing field). Sends the email only when verification is on. | `auth.js` |
| `GET` | `/api/verify-email/?token=<t>` | public | query `token` | `200 { message, access, refresh }` | `400 {error:"Token missing"}`; `400 {error:"Invalid or expired token"}`. Signs the user in. | `auth.js` |
| `POST` | `/api/login/` | public | `email`, `password` | `200 { access, refresh }` | `400 {non_field_errors:["Invalid credentials"]}` (also for inactive users); `403 {error:"Email not verified"}` only when verification is on. | `auth.js` |
| `POST` | `/api/token/refresh/` | public (refresh token in body) | `refresh` | `200 { access, refresh }` (rotation is on, so a new refresh token is returned) | `401` if the refresh token is invalid, expired or blacklisted. SimpleJWT's `TokenRefreshView`. | `auth.js` |
| `POST` | `/api/logout/` | JWT | `refresh` | `205 { message: "Logged out" }` | Blacklists the refresh token. `400 {error:"Invalid token"}` on a missing or bad token. | `auth.js` |
| `GET` | `/api/me/` | JWT | none | `200 { id, email, first_name, last_name, organization, phone, country, verified, terms_version, terms_accepted_at, terms_current, required_terms_version }` | `terms_current` is `terms_version == TERMS_VERSION`. | `auth.js`, `app.js` |
| `POST` | `/api/accept-terms/` | JWT | `version` (optional; defaults to the current version) | `200 { terms_version, terms_accepted_at, terms_current: true }` | `409 { error: "Stale terms version.", required_terms_version }` if `version` is not the current one. | `app.js` |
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
        A-->>B: 201 { message, email }
        M-->>B: email with FRONTEND_URL/?token=<token>
        B->>A: GET /api/verify-email/?token=<token>
        A-->>B: 200 { access, refresh }
    else EMAIL_VERIFICATION_ENABLED = False
        A->>A: verified = True
        A-->>B: 201 { verified: true, dev_token, ... }
        Note over B: frontend sees verified and signs in with /api/login/
    end
```

- **Token:** `secrets.token_urlsafe(32)`, stored in `verify_token`; `verify_expires` = registration time + 24 hours. A token is generated even when verification is off.
- **Link:** `f"{FRONTEND_URL}/?token={token}"`, which points to the **frontend**, not the API. `js/auth.js` reads `?token=` and calls `GET /api/verify-email/`.
- **Login block:** when verification is on, an unverified user gets `403 {"error": "Email not verified"}` at login.
- **Disabling:** set `EMAIL_VERIFICATION_ENABLED=False` (or leave it unset). Users are verified at once, no email is sent, and the response carries `verified: true` (which the frontend handles) and a `dev_token`.
- There is no "resend verification email" endpoint and no password-reset endpoint. An expired token can only be fixed by hand (see [Admin and operations](#admin-and-operations)).

> [!WARNING]
> With verification off, `/api/register/` returns the verification token in the response (`dev_token`). That is harmless (the user is already verified), but it means anyone can create an account with any email address. [TODO: confirm the value of `EMAIL_VERIFICATION_ENABLED` on Render.]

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

In the frontend, a refused upload shows "Survey upload failed: File too large: the limit is 40 MB …" in the upload status. The dashboard still opens with the grid; only the copy on the server is not kept. NetCDF grids larger than 40 MB can be opened in the planner but are not uploaded. [TODO: the storage provider's maximum object size and storage quota.]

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
| `EMAIL_HOST` | when verification is on | SMTP host. Empty = emails are printed to the console. | `smtp.sendgrid.net` |
| `EMAIL_PORT` | no | Default `587`. TLS is always on (`EMAIL_USE_TLS = True`). | `587` |
| `EMAIL_HOST_USER` | with `EMAIL_HOST` | SMTP user. | `<smtp user>` |
| `EMAIL_HOST_PASSWORD` | with `EMAIL_HOST` | SMTP password or API key. | `<smtp password>` |
| `DEFAULT_FROM_EMAIL` | with `EMAIL_HOST` | Sender address. Default `noreply@yourdomain.com`. | `noreply@<your domain>` |
| `EMAIL_VERIFICATION_ENABLED` | no | `"true"` = send verification emails and block unverified logins. Default `False`. | `True` |
| `FRONTEND_URL` | yes in production | Base of the verification link; also added to the bucket CORS origins. No trailing slash. Default `http://localhost:3000`. | `https://coastlinesimulator.vercel.app` |
| `CORS_ALLOWED_ORIGINS` | yes in production | Comma-separated origins for API CORS, CSRF trusted origins and bucket CORS. Default `http://localhost:3000`. | `https://coastlinesimulator.vercel.app,http://localhost:8000` |
| `TERMS_VERSION` | no | Current data-usage terms version. Default `1.0` (also when empty). | `1.0` |

</details>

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
| `accounts/tests.py` | `RegisterTests` | Successful register saves the profile, then login and `/api/me/`; password mismatch; `password2` optional; weak password; required fields; optional fields; duplicate email; verification email links to `FRONTEND_URL/?token=` and the token verifies (with `override_settings(EMAIL_VERIFICATION_ENABLED=True, ...)`, using Django's `mail.outbox`). |
| | `TermsTests` | `/api/me/` before and after acceptance; stale version `409`; accept needs auth; upload blocked until terms accepted; bumping `TERMS_VERSION` blocks uploads again. |
| | `SafeKeyTests` | `safe_filename()` strips paths and unsafe characters. |
| | `HealthTests` | `/api/health/` is public; `/api/me/` needs auth. |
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
| Repository and branch | `yusuf00hasan/Coast_Line_Simulator_backend`, [TODO: confirm branch; probably `main`] |
| Build command | `./build.sh` [TODO: confirm in the Render dashboard] |
| Start command | [TODO: confirm in the Render dashboard; expected `gunicorn config.wsgi:application`] |
| Region | [TODO: Render region. The database and the object storage are in Neon `us-east-2`.] |
| Plan | Free (the service sleeps when idle) |
| Python | 3.11.9 (`PYTHON_VERSION`) |
| Health check path | [TODO: confirm; `/api/health/` is the intended one] |

`build.sh` does, in order (stopping at the first error, `set -o errexit`):

1. `pip install -r requirements.txt`
2. `python manage.py collectstatic --noinput` (admin static files into `staticfiles/`, served by whitenoise)
3. `python manage.py migrate` (so migrations run on every deploy)
4. `python manage.py setup_s3_cors` (bucket CORS; on failure only prints `WARNING: could not apply S3 CORS policy`)

> [!NOTE]
> `ALLOWED_HOSTS` on Render is `Coast_Line_Simulator_backend.onrender.com`, which is not the real host name. Requests work only because `settings.py` also adds Render's `RENDER_EXTERNAL_HOSTNAME` (`coast-line-simulator-backend.onrender.com`). Set `ALLOWED_HOSTS=coast-line-simulator-backend.onrender.com` so the setting does not depend on that.

**Environment variables to set on Render:** everything marked "yes" in [Configuration](#configuration): `SECRET_KEY`, `DEBUG=False`, `ALLOWED_HOSTS`, `DB_*`, `S3_*`, `EMAIL_*` and `DEFAULT_FROM_EMAIL` (if verification is on), `EMAIL_VERIFICATION_ENABLED`, `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, and optionally `TERMS_VERSION` and `S3_REGION`.

**Free-plan sleep and UptimeRobot:** Render puts an idle free service to sleep, and the first request after that is slow. An UptimeRobot monitor (free plan) calls the API at a regular interval to keep it awake. `/api/health/` is public and does not touch the database, so it is cheap to call; it does not keep the Neon database awake. The old GitHub Actions job in the frontend repository (`.github/workflows/keep_alive.yml`, which called `/api/health/`) is no longer in use. [TODO: the monitored URL, interval and account owner of the UptimeRobot monitor.]

### Redeploying: checklist

1. **Migrations.** New model changes need a migration file committed (`python manage.py makemigrations`). `build.sh` runs `migrate`; check the build log for "Applying ..." lines and errors. A migration that drops or renames a column is permanent: take a Neon backup or branch first.
2. **Environment variables.** Every variable in [Configuration](#configuration) is present on Render, especially `DEBUG=False`, `SECRET_KEY`, `ALLOWED_HOSTS` and the `DB_*` values (pooled host).
3. **CORS and allowed origins.** `CORS_ALLOWED_ORIGINS` contains `https://coastlinesimulator.vercel.app` exactly (no trailing slash), plus any local origins the team uses. `FRONTEND_URL` is the Vercel URL.
4. **Email.** If `EMAIL_VERIFICATION_ENABLED=True`, the `EMAIL_*` settings work and `DEFAULT_FROM_EMAIL` is a sender the provider accepts. Register a test account after the deploy and check that the email arrives and its link opens the live site.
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
  - Groups (Django default). The SimpleJWT blacklist models are registered by that app.

> [!WARNING]
> `User` uses a plain `ModelAdmin`, not Django's `UserAdmin`. The admin shows the password hash as a text field and has no "change password" form. Do not create users or set passwords through the admin; a password typed there is stored unhashed and will not work. Use `createsuperuser`, or `set_password()` in `python manage.py shell`.

### Common tasks

**Verify a user by hand** (for example, the 24-hour link expired). In the admin, tick **verified** on the user and save. Or in `python manage.py shell`:

```python
from accounts.models import User
User.objects.filter(email="user@example.com").update(verified=True, verify_token=None, verify_expires=None)
```

**Reset a password:**

```python
u = User.objects.get(email="user@example.com"); u.set_password("<new password>"); u.save()
```

**Delete a user's data.** Deleting the user (admin or shell) deletes their `Survey` rows (cascade), but **not** their files in the bucket. Delete the objects under the prefix `surveys/<user_id>/` in the bucket as well, with the provider's console or a boto3 script.

**Remove data by hand.** Uploaded data is kept with no time limit on purpose; the app only hides sets older than 7 days. To remove a user's data on request, delete their `Survey` rows and the bucket objects (`s3_key`). See [Expiry and cleanup](#expiry-and-cleanup).

**Force everyone to accept new terms.** Change `TERMS_VERSION` on Render.

**Apply bucket CORS after adding a frontend origin.** Add the origin to `CORS_ALLOWED_ORIGINS`, then redeploy (or run `python manage.py setup_s3_cors`).

### Logs

In the Render dashboard, open the service, then **Logs** for runtime output (gunicorn, Python tracebacks) and **Events** for build and deploy logs. When `EMAIL_HOST` is empty, verification emails are written to the logs instead of being sent. [TODO: log retention on the free plan, and any external log or error tracking.]

## Known issues

Things found while writing this guide; none of them is fixed here.

| Area | Issue |
|---|---|
| Settings | `SECRET_KEY` falls back to an insecure placeholder when the env var is missing, and the value must be a long random string in production (it also signs the JWTs). Consider failing at startup when `DEBUG` is off and `SECRET_KEY` is unset. |
| Accounts | If `send_mail` fails during registration, the request errors after the user was created; the user cannot get a new email (no resend endpoint) and registering again fails with "duplicate email". |
| Accounts | No resend-verification and no password-reset endpoints. |
| Accounts | `LogoutView` returns `205` with a JSON body; HTTP says a 205 response has no body. Works with `fetch`, but some clients may drop the body. |
| Admin | `User` admin is a plain `ModelAdmin` (see [Admin and operations](#admin-and-operations)). |
| Health | `HealthView`'s docstring refers to "the keep-alive workflow" (the old GitHub Actions job); the keep-alive is now UptimeRobot. |
| Docs | `schema.sql` is a snapshot from 2026-11-17 and must be regenerated by hand after a schema change. |
