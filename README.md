# CampusDrive — Multi-Tenant SaaS File Vault

## 1. Project Overview
- **Project Name:** CampusDrive
- **Student Name:** Ujjawal Jain
- **Roll Number:** `2500320101257`
- **Problem Chosen:** Problem 3 — CampusDrive (Multi-Tenant SaaS File Vault)
- **Summary:** Multi-tenant file vault with quotas, versions, cloud object storage, and expiring share links.

## 2. System Parameters
All system parameters are defined in a single central config file: **[`backend/src/config.js`](backend/src/config.js)**

| Parameter | Value | Config Key |
| --- | --- | --- |
| Quota per tenant | **15 MB** (`15728640` bytes) | `QUOTA_MB` / `QUOTA_BYTES` |
| Share-link expiry | **10 minutes** | `SHARE_EXPIRY_MINUTES` |
| Versions kept per file | **3** (older versions deleted automatically) | `MAX_VERSIONS` |
| Allowed file types | **PDF, PNG, JPG, DOCX** (all others rejected) | `ALLOWED_FILE_TYPES` |

## 3. Technical Architecture

![CampusDrive Cloud Architecture](docs/architecture.svg)

| Layer | Technology | Platform | Service Model | Why Chosen |
| --- | --- | --- | --- | --- |
| **Frontend (UI)** | React, TypeScript, Vite | Vercel Hobby | PaaS / Static CDN | Fast global HTTPS CDN with automatic GitHub deploys |
| **Backend (API)** | Node.js, Express | Render Free Web Service | PaaS (Stateless) | Managed runtime with zero local-disk state and auto TLS |
| **Database** | PostgreSQL | Supabase Postgres Free | BaaS / Managed PaaS | Persistent relational metadata with strict `tenant_id` isolation |
| **Object Storage** | Supabase Storage REST API | Supabase Storage Free | Cloud Object Storage | Private persistent bucket; survives Render restarts/redeploys |
| **Source / CI/CD** | Git | GitHub (Public Repo) | SaaS | Version control and automated deployments on `git push` |

- **Deployment Model:** Public Cloud
- **Stateless Design:** Sessions use HS256 JWT tokens; files are buffered in memory only while streaming straight to Supabase Storage. No user data or files live on Render's ephemeral filesystem.
- **Bonus Features Implemented:**
  1. **SHA-256 Deduplication:** Identical files inside a tenant reuse one cloud object and count once toward quota (reference-counted on delete/prune).
  2. **Usage Over Time Chart:** Lightweight inline SVG area chart tracking tenant storage after uploads, restores, and deletes.
  3. **Browser Previews:** In-modal preview for PDF, PNG, and JPG files.

## 4. Proof of Zero Cost
Every service below runs strictly on a permanently free tier:
- **Vercel Hobby** — free static hosting & CDN
- **Render Free** — free web service (750 hrs/month)
- **Supabase Free** — 500 MB PostgreSQL + 1 GB Object Storage bucket
- **GitHub Free** — public repository

> **Zero-cost confirmation:** No credit or debit card was entered on any platform, and no paid plan or pay-as-you-go trial was started.

## 5. Scaling to 800 Users
If all 800 students access CampusDrive simultaneously:
1. **What fails first:** The single Render Free web service (512 MB RAM, single instance, cold-start after 15 min idle) would hit CPU/memory pressure while buffering concurrent multipart file uploads, followed by PostgreSQL connection limits.
2. **How elasticity handles it:**
   - **Frontend (Vercel CDN):** Scales horizontally automatically at the edge with minimal bottleneck.
   - **Stateless API horizontal scaling:** Because JWT auth and Supabase storage keep zero local state, Render/cloud auto-scaling can run multiple API replicas behind a load balancer.
   - **Direct-to-storage presigned uploads:** Moving uploads to Supabase signed upload URLs removes file bytes from API memory completely.
   - **Connection pooling:** Enabling Supabase's PgBouncer pooler supports hundreds of concurrent database clients safely.

## 6. Setup and API

### Local Setup
1. Run [`supabase/schema.sql`](supabase/schema.sql) in the **Supabase SQL Editor**.
2. Create a **private** Storage bucket in Supabase named `campusdrive-files`.
3. Copy `.env.example` to `backend/.env` and fill in your values.
4. Start backend and frontend:
   ```bash
   cd backend && npm install && npm run dev
   cd frontend && npm install && npm run dev
   ```
5. Run automated tests (uses explicit test-only in-memory DB/storage):
   ```bash
   cd backend && npm test
   ```

### Environment Variables (`.env.example`)
- `ROLL_NO`, `GIT_COMMIT`, `NODE_ENV`, `PORT`, `FRONTEND_ORIGIN`, `PUBLIC_BACKEND_URL`
- `JWT_SECRET`
- `DATABASE_URL`
- `STORAGE_PROVIDER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`
- Frontend: `VITE_API_BASE_URL`

### REST API Endpoints
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Returns `{ "roll_no", "problem": 3, "commit" }` |
| `POST` | `/api/auth/register-tenant` | Public | Create a new tenant and become `owner` |
| `POST` | `/api/auth/join-tenant` | Public | Join existing tenant with `invite_code` as `member` |
| `POST` | `/api/auth/login` | Public | Authenticate and receive stateless JWT |
| `GET` | `/api/auth/me` | JWT | Current user, tenant details, and system limits |
| `GET` | `/api/tenants/:id/usage` | JWT (same tenant) | Used/remaining quota, dedupe savings, and usage chart history |
| `GET` | `/api/tenants/:id/activity` | JWT (same tenant) | Per-tenant audit log |
| `POST` | `/api/tenants/:id/rotate-invite` | JWT (`owner`) | Regenerate tenant invite code |
| `POST` | `/api/files` | JWT | Upload file or new version (validates type, quota, dedupe, prunes >3 versions) |
| `GET` | `/api/files` | JWT | List caller tenant's files |
| `GET` | `/api/files/:id` | JWT | File metadata and version history |
| `GET` | `/api/files/:id/download?version=N&inline=1` | JWT | Download or inline-preview file |
| `POST` | `/api/files/:id/versions/:version/restore` | JWT | Restore an older version as the new latest |
| `POST` | `/api/files/:id/share` | JWT | Create a 10-minute expiring share link |
| `GET` | `/s/:token` | Public | Download via share token (returns **HTTP 410** after expiry) |
| `DELETE` | `/api/files/:id` | JWT | Delete file & unreferenced objects, freeing quota immediately |

## 7. Important Links
- **Live Frontend Demo (Vercel):** https://campusdrive-pi.vercel.app
- **Backend `/health` Endpoint (Render):** https://campusdrive-api-i4u2.onrender.com/health
- **Public GitHub Repository:** https://github.com/UjjawalCodes/campusdrive
- **Evaluator Test Login:** Email: `evaluator.1257@abes.ac.in` · Password: `CampusDrive@2026`

## 8. Declaration
This project is my own individual work built for Fundamental Cloud Computing (25VA302). I understand and can explain every file and design decision in this repository.

**AI Tools Used:** OpenCode (AI coding agent) used for frontend UI redesign, Vercel routing/proxy configuration, deployment, and verification; Antigravity (AI coding assistant) used for backend scaffolding, code generation, test authoring, and documentation review. All architecture and deployment reviewed and understood by the author.
