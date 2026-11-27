# Timesheet & Overtime Approval (Team 11)

Introduction to Cloud Computing project. Employees log their weekly hours, managers approve or return them, and admins get reports with the overtime cost.

| Student | Service | Lambda |
|---|---|---|
| Youssef Alaaeldin (241784) | Timesheet + login & roles | `ts-timesheet-service` |
| Abdelrahman Wael (247845) | Approval | `ts-approval-service` |
| Aya Hassan Ahmed (242329) | Projects & reports | `ts-reporting-service` |

Each student's files are their service folder in `backend/services/`, their pages in `frontend/js/`, their `.sql`, `.http` and deploy script (named after them). Everything else is shared.

## Folders

| Folder | What's in it |
|---|---|
| `frontend/` | the website (HTML, CSS, JS), hosted in an S3 bucket on Floci |
| `backend/` | Express API, one folder per service in `services/`, shared code in `shared/` |
| `backend/db/` | Neon tables and demo data |
| `backend/requests/` | our API tests (VS Code REST Client), one file per student |
| `infra/` | deploy scripts for Floci, IAM policies, Floci docker-compose |

## Run it on the PC

```bash
cd backend
npm install
cp .env.example .env        # then fill in DATABASE_URL, JWT_SECRET, INTERNAL_API_KEY, CALENDARIFIC_API_KEY
npm run db:schema
npm run db:seed
npm run dev                 # http://localhost:3000/api/health

# second terminal
cd frontend
npm install
npm start                   # http://localhost:8080
```

The AWS parts (DynamoDB tables, KMS key, Parameter Store, SES) live in Floci, so start Floci and run `bash infra/setup-all.sh` once first (see below).

Demo accounts (password `Password123`): `admin@demo.com`, `manager1@demo.com`, `manager2@demo.com`, `employee1@demo.com` to `employee4@demo.com`.

## Deploy on Floci

Needs the `floci` AWS profile from the Quick Installation Guide and a filled `backend/.env`. In Git Bash, from the project folder:

```bash
docker compose -f infra/floci/docker-compose.yml up -d
bash infra/setup-all.sh
```

`setup-all.sh` runs `00-shared.sh`, then each student's script (`10-youssef.sh`, `20-abdelrahman.sh`, `30-aya.sh`), then `40-frontend.sh`. The last one prints the website address: http://localhost:4566/ts-frontend-web/index.html

## Secrets

`backend/.env` is in `.gitignore` and is never committed. On Floci the deploy scripts copy the values into the Lambda environment variables.
