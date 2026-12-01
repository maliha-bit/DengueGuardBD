from datetime import UTC, date, datetime, timedelta

from app.models.enums import ForecastJobStatus, RiskLevel, TrendDirection
from app.models.forecast import Forecast, ForecastRun
from app.models.geo import Division


async def _make_division(db_session, division_id) -> Division:
    division = Division(
        id=division_id, name_en=division_id.title(), name_bn=division_id,
        center_lat=23.8, center_lng=90.4,
    )
    db_session.add(division)
    await db_session.flush()
    return division


async def _make_run(db_session, status=ForecastJobStatus.succeeded) -> ForecastRun:
    run = ForecastRun(
        status=status,
        progress=1.0 if status == ForecastJobStatus.succeeded else 0.0,
        started_at=datetime(2026, 11, 29, 9, 0, tzinfo=UTC),
        finished_at=datetime(2026, 11, 29, 9, 1, tzinfo=UTC)
        if status == ForecastJobStatus.succeeded
        else None,
    )
    db_session.add(run)
    await db_session.flush()
    return run


async def _make_forecasts(
    db_session, run_id, division_id, start_date=date(2026, 11, 30), base_cases=100
) -> list[Forecast]:
    rows = [
        Forecast(
            forecast_run_id=run_id,
            division_id=division_id,
            target_date=start_date + timedelta(days=i),
            predicted_cases=base_cases + i,
            risk_level=RiskLevel.medium,
            trend=TrendDirection.up,
            drivers={},
            model_version="fc-test",
            generated_at=datetime(2026, 11, 29, 9, 1, tzinfo=UTC),
        )
        for i in range(7)
    ]
    db_session.add_all(rows)
    await db_session.flush()
    return rows


async def test_latest_forecast_returns_404_when_no_run_exists(client, db_session):
    resp = await client.get("/api/v1/forecasts/latest")
    assert resp.status_code == 404


async def test_latest_forecast_ignores_failed_and_running_runs(client, db_session):
    await _make_run(db_session, status=ForecastJobStatus.failed)
    await _make_run(db_session, status=ForecastJobStatus.running)
    await db_session.commit()

    resp = await client.get("/api/v1/forecasts/latest")
    assert resp.status_code == 404


async def test_latest_forecast_returns_seven_days_and_forecasts(client, db_session):
    division = await _make_division(db_session, "t-forecast-latest")
    run = await _make_run(db_session)
    await _make_forecasts(db_session, run.id, division.id)
    await db_session.commit()

    resp = await client.get("/api/v1/forecasts/latest")
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["days"]) == 7
    assert len(body["forecasts"]) == 7
    assert body["forecasts"][0]["divisionId"] == "t-forecast-latest"
    assert body["forecasts"][0]["predictedCases"] == 100


async def test_forecast_for_unknown_division_is_404(client, db_session):
    resp = await client.get("/api/v1/forecasts/no-such-division")
    assert resp.status_code == 404


async def test_forecast_for_known_division_filters_other_divisions(client, db_session):
    division_a = await _make_division(db_session, "t-forecast-a")
    division_b = await _make_division(db_session, "t-forecast-b")
    run = await _make_run(db_session)
    await _make_forecasts(db_session, run.id, division_a.id, base_cases=10)
    await _make_forecasts(db_session, run.id, division_b.id, base_cases=20)
    await db_session.commit()

    resp = await client.get(f"/api/v1/forecasts/{division_a.id}")
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["forecasts"]) == 7
    assert all(f["divisionId"] == "t-forecast-a" for f in body["forecasts"])
    assert body["forecasts"][0]["predictedCases"] == 10


async def test_forecast_for_division_with_no_forecasts_in_latest_run_is_empty(client, db_session):
    division = await _make_division(db_session, "t-forecast-empty")
    await _make_run(db_session)
    await db_session.commit()

    resp = await client.get(f"/api/v1/forecasts/{division.id}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["forecasts"] == []
    assert body["days"] == []


async def test_forecast_summary_returns_one_row_per_division(client, db_session):
    division_a = await _make_division(db_session, "t-summary-a")
    division_b = await _make_division(db_session, "t-summary-b")
    run = await _make_run(db_session)
    await _make_forecasts(db_session, run.id, division_a.id, base_cases=10)
    await _make_forecasts(db_session, run.id, division_b.id, base_cases=20)
    await db_session.commit()

    resp = await client.get("/api/v1/forecasts/summary")
    assert resp.status_code == 200
    body = resp.json()
    by_division = {row["divisionId"]: row for row in body}
    assert set(by_division) == {"t-summary-a", "t-summary-b"}
    assert by_division["t-summary-a"]["predictedCases"] == 10
    assert by_division["t-summary-b"]["predictedCases"] == 20


async def test_multi_disease_summary_has_three_rows_per_division(client, db_session):
    division_a = await _make_division(db_session, "t-multi-a")
    division_b = await _make_division(db_session, "t-multi-b")
    run = await _make_run(db_session)
    await _make_forecasts(db_session, run.id, division_a.id, base_cases=10)
    await _make_forecasts(db_session, run.id, division_b.id, base_cases=20)
    await db_session.commit()

    resp = await client.get("/api/v1/forecasts/multi-disease-summary")
    assert resp.status_code == 200
    body = resp.json()
    for row in body:
        assert {d["disease"] for d in row["diseases"]} == {"dengue", "chikungunya", "malaria"}
