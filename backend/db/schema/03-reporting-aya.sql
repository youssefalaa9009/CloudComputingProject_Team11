CREATE TABLE IF NOT EXISTS projects (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code         VARCHAR(20)  NOT NULL UNIQUE,
  name         VARCHAR(100) NOT NULL,
  description  VARCHAR(500),
  status       TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Archived')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_assignments (
  project_id   UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  employee_id  UUID NOT NULL,
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, employee_id)
);

CREATE TABLE IF NOT EXISTS team_members (
  employee_id  UUID PRIMARY KEY,
  manager_id   UUID NOT NULL,
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (employee_id <> manager_id)
);

CREATE INDEX IF NOT EXISTS team_members_manager_idx ON team_members (manager_id);
CREATE INDEX IF NOT EXISTS project_assignments_employee_idx ON project_assignments (employee_id);
