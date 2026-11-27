CREATE TABLE IF NOT EXISTS timesheets (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id      UUID NOT NULL REFERENCES users(id),
  week_start       DATE NOT NULL CHECK (EXTRACT(DOW FROM week_start) = 0),
  status           TEXT NOT NULL DEFAULT 'Draft'
                   CHECK (status IN ('Draft', 'Submitted', 'Approved', 'Returned')),
  submitted_at     TIMESTAMPTZ,
  decided_at       TIMESTAMPTZ,
  decided_by       UUID REFERENCES users(id),
  manager_comment  VARCHAR(500),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, week_start)
);

CREATE TABLE IF NOT EXISTS time_entries (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timesheet_id       UUID NOT NULL REFERENCES timesheets(id) ON DELETE CASCADE,
  project_id         UUID NOT NULL,
  entry_date         DATE NOT NULL,
  regular_hours      NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (regular_hours BETWEEN 0 AND 24),
  overtime_hours     NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (overtime_hours BETWEEN 0 AND 24),
  overtime_reason    TEXT,
  notes              TEXT,
  is_weekend         BOOLEAN NOT NULL DEFAULT FALSE,
  is_holiday         BOOLEAN NOT NULL DEFAULT FALSE,
  holiday_name       VARCHAR(120),
  overtime_eligible  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (regular_hours + overtime_hours > 0)
);

CREATE INDEX IF NOT EXISTS timesheets_status_idx ON timesheets (status);
CREATE INDEX IF NOT EXISTS time_entries_timesheet_idx ON time_entries (timesheet_id);
CREATE INDEX IF NOT EXISTS time_entries_date_idx ON time_entries (entry_date);

ALTER TABLE time_entries ALTER COLUMN overtime_reason TYPE TEXT;
ALTER TABLE time_entries ALTER COLUMN notes TYPE TEXT;
