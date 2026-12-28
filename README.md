# StayDesk — Complete PG (Paying Guest) Management System

A full-stack, responsive, database-backed Paying Guest Management System built with **React.js**, **Tailwind CSS**, **Recharts**, **Python FastAPI**, and **MySQL** (with zero-config SQLite fallback for quick local testing).

---

## Key Features

- **Modern SaaS Admin Dashboard**: Responsive mobile/tablet/desktop layout, collapsible sidebar, light & dark mode, smooth animations, 8 live KPI cards, and interactive Recharts visualizations (Paid vs Unpaid fees, monthly revenue trend, invoice status distribution).
- **Secure Admin Authentication**: One-time initial admin setup screen, bcrypt password hashing, JWT authentication, protected frontend routes, and server-side token revocation on logout.
- **Customer Management**: Complete CRUD, customer ID auto-generation (`PG-YYYY-0001`), optional photo upload (served only to authenticated admins), search (name/mobile/room), status & fee filters, sorting, active/former history, checkout & rejoin workflows.
- **Room & Bed Management**: Visual status indicators (**Green**: Available, **Yellow**: Partially Occupied, **Red**: Fully Occupied), interactive bed map, room transfers, and strict double-allocation prevention enforced both at the database and API layers.
- **Fee Management**: Monthly rent invoice generation, strict confirmation-only payment recording (Cash, UPI, Bank Transfer — never marked paid without confirmed payment), partial payment tracking with transaction audit trail, automatic overdue detection, payment reminders, and downloadable **PDF receipts**.
- **Joining Date & Stay Management**: Joining dates, expected & actual checkout dates, duration of stay calculation, upcoming checkouts, and complete registration/transfer history.
- **Private Vaccination / Health Records**: Optional records with vaccine name, date, doses, next dose date, status, and **admin-only protected certificate uploads/downloads**.
- **Reports & Exports**: 6 live reports (Active Customers, Vacant Rooms, Monthly Fee Collection, Pending Payments, Joining History, Checkout History) with instant export to **CSV**, **Excel (`.xlsx`)**, and **PDF**.
- **Automated Notifications**: Deduplicated alerts for overdue fees, upcoming fee due dates, new customer registrations, upcoming checkouts, and upcoming vaccine doses.
- **Optional Demo Mode**: Clean empty database on startup (no hardcoded fake customer data). Load or cleanly remove tagged demo data anytime from **Settings** or the empty dashboard banner.

---

## Project Structure

```
pg-management-system/
├── database/
│   └── schema.sql               # Complete MySQL 8.0 relational schema
├── backend/
│   ├── .env.example             # Environment configuration template
│   ├── requirements.txt         # Python dependencies
│   ├── Dockerfile
│   ├── app/
│   │   ├── main.py              # FastAPI app & middleware
│   │   ├── config.py            # Environment settings
│   │   ├── database.py          # SQLAlchemy engine (MySQL & SQLite)
│   │   ├── models.py            # Relational ORM models
│   │   ├── schemas.py           # Pydantic v2 validation schemas
│   │   ├── security.py          # bcrypt + JWT + revocation
│   │   ├── services/            # Exports (CSV/Excel/PDF/Receipt), alerts, demo mode
│   │   └── routers/             # All REST API routers
│   └── tests/test_api.py        # End-to-end pytest suite
├── frontend/
│   ├── .env.example
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── src/
│       ├── api/client.js        # Authenticated fetch & download client
│       ├── context/             # Auth, Theme, Toast contexts
│       ├── components/          # Layout, UI kit, AuthImage
│       └── pages/               # Dashboard, Customers, Rooms, Fees, Joining, Health, Reports, Notifications, Settings, Login
└── docker-compose.yml           # Full stack: MySQL 8.0 + FastAPI + React/Nginx
```

---

## 1. MySQL Database Setup (Recommended)

1. Install MySQL 8.0+ (or use Docker Compose below).
2. Create the database and tables using the provided schema:

```bash
mysql -u root -p < database/schema.sql
```

3. Update `backend/.env` with your MySQL credentials:

```env
DATABASE_URL=mysql+pymysql://root:yourpassword@localhost:3306/pg_management?charset=utf8mb4
SECRET_KEY=<generate-a-long-random-secret>
```

> **Quick Local Evaluation Without MySQL**: Leaving `DATABASE_URL` unset (or setting `DATABASE_URL=sqlite:///./pg_management.db`) runs against a local SQLite database with foreign keys enabled so you can explore the full application immediately.

---

## 2. Backend Setup (FastAPI)

```bash
cd backend
python -m venv .venv

# Windows (PowerShell)
.\.venv\Scripts\Activate.ps1
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env   # Windows: copy .env.example .env
# Edit .env with your DATABASE_URL and strong SECRET_KEY

uvicorn app.main:app --reload --port 8000
```

Interactive API documentation is available at:
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

Run the automated backend test suite:

```bash
pytest -v
```

---

## 3. Frontend Setup (React + Tailwind CSS)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. On first launch, you will be prompted to **create your primary Administrator account** directly from the UI (no default weak credentials are hardcoded).

For a production static build:

```bash
npm run build
```

---

## 4. Environment Configuration Reference

### `backend/.env`
| Variable | Purpose | Example |
|---|---|---|
| `DATABASE_URL` | SQLAlchemy DB URL | `mysql+pymysql://user:pass@localhost:3306/pg_management?charset=utf8mb4` |
| `SECRET_KEY` | JWT signing key (generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"`) | *(long random string)* |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Session timeout in minutes | `720` |
| `CORS_ORIGINS` | Allowed frontend origins (comma-separated) | `http://localhost:5173` |
| `INITIAL_ADMIN_USERNAME` | Optional auto-seeded admin username | *(leave blank for UI setup)* |
| `INITIAL_ADMIN_PASSWORD` | Optional auto-seeded admin password | *(leave blank for UI setup)* |
| `UPLOAD_DIR` | Private upload directory | `uploads` |
| `MAX_UPLOAD_SIZE_MB` | Upload size limit per file | `5` |
| `PG_NAME` / `PG_ADDRESS` / `PG_PHONE` / `PG_EMAIL` | Brand details printed on PDF receipts & reports | `StayDesk PG Residences` |
| `CURRENCY_SYMBOL` | Currency symbol in UI & reports | `₹` |

### `frontend/.env`
| Variable | Purpose | Example |
|---|---|---|
| `VITE_API_BASE_URL` | Optional API base URL when deployed on a different origin | *(empty uses Vite/Nginx `/api` proxy)* |

---

## 5. Production Deployment (Docker Compose)

The included `docker-compose.yml` deploys **MySQL 8.0 + FastAPI + React/Nginx** with persistent volumes and automatic schema initialization:

```bash
# Set strong secrets before deploying
export MYSQL_ROOT_PASSWORD="change_me_root"
export MYSQL_USER="staydesk"
export MYSQL_PASSWORD="change_me_db"
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"

docker compose up --build -d
```

Then open `http://localhost` (or place behind a TLS reverse proxy such as Caddy, Traefik, or Nginx + Let's Encrypt for HTTPS).

---

## 6. REST API Summary

- **Auth**: `GET /api/auth/status`, `POST /api/auth/setup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password`
- **Dashboard**: `GET /api/dashboard`
- **Rooms**: `GET/POST /api/rooms`, `GET/PUT/DELETE /api/rooms/{id}`, `POST /api/rooms/allocate`
- **Customers**: `GET/POST /api/customers`, `GET/PUT/DELETE /api/customers/{id}`, `POST /api/customers/{id}/checkout`, `POST /api/customers/{id}/rejoin`, `POST/GET /api/customers/{id}/photo`, `GET /api/customers/joining/overview`
- **Payments**: `GET/POST /api/payments`, `GET /api/payments/summary`, `POST /api/payments/generate-monthly`, `POST /api/payments/{id}/record`, `POST /api/payments/{id}/reminder`, `GET /api/payments/{id}/receipt`, `DELETE /api/payments/{id}`
- **Vaccinations (Admin Only)**: `GET/POST /api/vaccinations`, `PUT/DELETE /api/vaccinations/{id}`, `POST/GET /api/vaccinations/{id}/certificate`
- **Reports**: `GET /api/reports/types`, `GET /api/reports/{type}`, `GET /api/reports/{type}/export?format=csv|excel|pdf`
- **Notifications**: `GET /api/notifications`, `GET /api/notifications/unread-count`, `POST /api/notifications/refresh`, `POST /api/notifications/{id}/read`, `POST /api/notifications/read-all`, `DELETE /api/notifications/{id}`
- **Demo Mode**: `GET /api/demo/status`, `POST /api/demo/seed`, `DELETE /api/demo/clear`
