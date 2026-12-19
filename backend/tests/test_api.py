from fastapi.testclient import TestClient
from app import main

def test_aoi_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DB", str(tmp_path / "t.db"))
    c = TestClient(main.app)
    g = {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}
    assert c.post("/api/aoi", json={"name": "a", "geometry": g}).status_code == 201
    assert c.get("/api/aoi").json()[0]["name"] == "a"
    assert c.post("/api/aoi", json={"name": "", "geometry": g}).status_code == 422

def test_imagery_search_and_preview():
    c = TestClient(main.app)
    q = "/api/imagery/search?bbox=80,13,81,14&start=2018-01-01&end=2023-12-31&cloud=100"
    items = c.get(q).json()
    assert len(items) == 6
    assert c.get(items[0]["preview"]).headers["content-type"] == "image/png"
    assert c.get(q.replace("80,13,81,14", "bad")).status_code == 422

def test_pipeline_and_layers():
    from ml.core import detect
    r = detect("dubai_2018", "dubai_2023")
    assert r["geojson"]["features"] and r["geojson"]["features"][0]["properties"]["area_ha"] >= 5
    c = TestClient(main.app)
    for layer in ("ndvi", "evi", "landcover"):
        assert c.get(f"/api/layers/dubai_2023/{layer}.png").status_code == 200

def test_job_progress(tmp_path, monkeypatch):
    from app import jobs
    monkeypatch.setattr(jobs, "DB", str(tmp_path / "j.db"))
    c = TestClient(main.app)
    assert c.post("/api/analysis/run", json={"region": "dubai", "year_a": 2023, "year_b": 2018}).status_code == 422
    job = c.post("/api/analysis/run", json={"region": "dubai", "year_a": 2018, "year_b": 2023}).json()["id"]
    with c.websocket_connect(f"/ws/analysis/{job}") as ws:
        while (msg := ws.receive_json())["status"] not in ("done", "failed"):
            pass
    assert msg["status"] == "done"
    assert c.get(f"/api/analysis/{job}").json()["result"]["summary"]["polygons"] > 0

def test_export_and_alerts(tmp_path, monkeypatch):
    from app import jobs
    monkeypatch.setattr(jobs, "DB", str(tmp_path / "e.db"))
    c = TestClient(main.app)
    _, job = jobs.query("INSERT INTO analyses(date_a, date_b, status) VALUES('dubai_2018','dubai_2023','queued')")
    jobs.work(job, "dubai_2018", "dubai_2023")
    for fmt in ("pdf", "geojson", "csv", "tif"):
        assert c.post(f"/api/export/{job}?format={fmt}").status_code == 200
    assert c.post("/api/watch", json={"region": "dubai", "threshold": 1}).status_code == 201
    assert c.get("/api/alerts").json()
