-- DengueGuard BD - ML & data schema, migration 0001.
-- Portable between PostgreSQL and SQLite; placeholders {PK} and {TS} are filled per dialect by migrate.py.
-- All tables are prefixed ml_ so they never collide with the backend's own tables.
-- division_id holds the same slug as the frontend DivisionId ('dhaka', 'chattogram', ...).
-- Statements are separated by a semicolon at the end of a line.

-- Historical + newly received monthly dengue records (one row per division and month).
CREATE TABLE IF NOT EXISTS ml_dengue_monthly (
    id             {PK},
    division_id    TEXT NOT NULL CHECK (division_id IN ('dhaka','chattogram','khulna','rajshahi','barishal','sylhet','rangpur','mymensingh')),
    period         DATE NOT NULL,
    infected       INTEGER NOT NULL CHECK (infected >= 0),
    deaths         INTEGER CHECK (deaths IS NULL OR deaths >= 0),
    temperature_c  DOUBLE PRECISION,
    humidity       DOUBLE PRECISION CHECK (humidity IS NULL OR (humidity >= 0 AND humidity <= 1)),
    pressure_mbar  DOUBLE PRECISION,
    pollution      SMALLINT,
    density        SMALLINT,
    class_label    TEXT,
    record_origin  TEXT NOT NULL CHECK (record_origin IN ('csv_import','live_ingest','manual')),
    source_ref     TEXT,
    is_provisional SMALLINT NOT NULL DEFAULT 0,
    ingested_at    {TS} NOT NULL,
    updated_at     {TS} NOT NULL,
    UNIQUE (division_id, period)
);
CREATE INDEX IF NOT EXISTS ix_ml_dengue_monthly_div_period ON ml_dengue_monthly (division_id, period);
CREATE INDEX IF NOT EXISTS ix_ml_dengue_monthly_origin ON ml_dengue_monthly (record_origin);

-- Patient-level records imported from dataset2.csv (historical, Dhaka only). Research data;
-- there is no personal identifier in the source file.
CREATE TABLE IF NOT EXISTS ml_clinical_cases (
    id                  {PK},
    row_hash            TEXT NOT NULL UNIQUE,
    gender              TEXT NOT NULL,
    age                 INTEGER NOT NULL CHECK (age >= 0 AND age <= 120),
    ns1                 SMALLINT NOT NULL CHECK (ns1 IN (0,1)),
    igg                 SMALLINT NOT NULL CHECK (igg IN (0,1)),
    igm                 SMALLINT NOT NULL CHECK (igm IN (0,1)),
    area                TEXT,
    area_type           TEXT,
    house_type          TEXT,
    district            TEXT,
    fever_duration_days INTEGER,
    body_temperature_c  DOUBLE PRECISION,
    platelet_count      INTEGER,
    wbc_count           INTEGER,
    joint_pain          TEXT,
    headache            SMALLINT,
    retro_orbital_pain  SMALLINT,
    myalgia             SMALLINT,
    rash                SMALLINT,
    outcome             SMALLINT NOT NULL CHECK (outcome IN (0,1)),
    record_origin       TEXT NOT NULL CHECK (record_origin IN ('csv_import','live_ingest','manual')),
    imported_at         {TS} NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ml_clinical_cases_area ON ml_clinical_cases (area);

-- One row per import / ingestion call (audit of where data came from).
CREATE TABLE IF NOT EXISTS ml_ingest_batches (
    id            {PK},
    kind          TEXT NOT NULL,
    source        TEXT NOT NULL,
    record_origin TEXT NOT NULL,
    received      INTEGER NOT NULL DEFAULT 0,
    inserted      INTEGER NOT NULL DEFAULT 0,
    updated       INTEGER NOT NULL DEFAULT 0,
    rejected      INTEGER NOT NULL DEFAULT 0,
    errors_json   TEXT,
    started_at    {TS} NOT NULL,
    finished_at   {TS}
);

-- Registry of trained models (artifact files live on disk; this table points to them).
CREATE TABLE IF NOT EXISTS ml_model_versions (
    version       TEXT PRIMARY KEY,
    task          TEXT NOT NULL,
    algorithm     TEXT NOT NULL,
    trained_at    {TS} NOT NULL,
    params_json   TEXT,
    metrics_json  TEXT,
    artifact_path TEXT,
    is_active     SMALLINT NOT NULL DEFAULT 0,
    created_at    {TS} NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ml_model_versions_active ON ml_model_versions (task) WHERE is_active = 1;

-- Documented per-division risk thresholds for each model version (SRS FR05).
CREATE TABLE IF NOT EXISTS ml_risk_thresholds (
    model_version TEXT NOT NULL REFERENCES ml_model_versions (version),
    division_id   TEXT NOT NULL,
    medium_min    DOUBLE PRECISION NOT NULL,
    high_min      DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (model_version, division_id)
);

-- One row per forecast run (scheduled or admin-triggered).
CREATE TABLE IF NOT EXISTS ml_forecast_runs (
    id             {PK},
    model_version  TEXT REFERENCES ml_model_versions (version),
    trigger        TEXT NOT NULL CHECK (trigger IN ('scheduled','manual')),
    triggered_by   TEXT,
    status         TEXT NOT NULL CHECK (status IN ('running','succeeded','partial','failed')),
    started_at     {TS} NOT NULL,
    finished_at    {TS},
    data_through   DATE,
    n_ok           INTEGER NOT NULL DEFAULT 0,
    n_unavailable  INTEGER NOT NULL DEFAULT 0,
    message        TEXT
);
CREATE INDEX IF NOT EXISTS ix_ml_forecast_runs_started ON ml_forecast_runs (started_at);

-- Stored predictions: one row per run and division, with model version and run time.
CREATE TABLE IF NOT EXISTS ml_forecasts (
    id                  {PK},
    run_id              INTEGER NOT NULL REFERENCES ml_forecast_runs (id),
    division_id         TEXT NOT NULL,
    status              TEXT NOT NULL CHECK (status IN ('ok','unavailable')),
    reason              TEXT,
    origin_month        DATE,
    target_month        DATE,
    predicted_cases     DOUBLE PRECISION,
    risk_level          TEXT CHECK (risk_level IS NULL OR risk_level IN ('low','medium','high')),
    trend               TEXT CHECK (trend IS NULL OR trend IN ('up','down','stable')),
    last_observed_cases DOUBLE PRECISION,
    drivers_json        TEXT,
    model_version       TEXT,
    generated_at        {TS} NOT NULL,
    UNIQUE (run_id, division_id)
);
CREATE INDEX IF NOT EXISTS ix_ml_forecasts_div_generated ON ml_forecasts (division_id, generated_at);

-- Risk level changes between consecutive runs (the backend sends the alerts, then flags them).
CREATE TABLE IF NOT EXISTS ml_risk_changes (
    id               {PK},
    run_id           INTEGER NOT NULL REFERENCES ml_forecast_runs (id),
    previous_run_id  INTEGER REFERENCES ml_forecast_runs (id),
    division_id      TEXT NOT NULL,
    previous_level   TEXT NOT NULL,
    new_level        TEXT NOT NULL,
    detected_at      {TS} NOT NULL,
    alert_dispatched SMALLINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_ml_risk_changes_pending ON ml_risk_changes (alert_dispatched, detected_at);
