from __future__ import annotations

import importlib
from pathlib import Path
import re
import sys
from typing import Dict, List, Optional
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
TESTS_DIR = Path(__file__).resolve().parent
for p in (BACKEND_DIR, TESTS_DIR):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))

from storage import (  # noqa: E402
    MAX_IMAGE_SIZE_BYTES,
    StorageError,
    SupabaseStorageClient,
)
from test_postgres_server import FakeAsyncPgPool  # noqa: E402
from test_server import FakeDB  # noqa: E402

# Minimal valid magic-byte fixtures for all 4 allowed formats
VALID_JPEG = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
VALID_PNG = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" + b"\x00" * 16
VALID_WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 16
VALID_AVIF = b"\x00\x00\x00\x1cftypavif\x00\x00\x00\x00avifmif1" + b"\x00" * 12


class MockSupabaseStorage:
    """In-memory mock of SupabaseStorageClient (never hits live Supabase Storage)."""

    def __init__(self, fail_on_upload_call: Optional[int] = None, fail_delete: bool = False):
        self.objects: Dict[str, bytes] = {}
        self.upload_calls: List[str] = []
        self.delete_calls: List[List[str]] = []
        self.fail_on_upload_call = fail_on_upload_call
        self.fail_delete = fail_delete

    def public_url(self, storage_path: str) -> str:
        return f"https://mock.supabase.co/storage/v1/object/public/product-images/{storage_path}"

    async def upload_object(self, storage_path: str, data: bytes, content_type: str) -> str:
        call_num = len(self.upload_calls) + 1
        self.upload_calls.append(storage_path)
        if self.fail_on_upload_call == call_num:
            raise StorageError("Simulated upstream storage upload failure")
        self.objects[storage_path] = data
        return self.public_url(storage_path)

    async def delete_objects(self, storage_paths: List[str]) -> None:
        self.delete_calls.append(list(storage_paths))
        if self.fail_delete:
            raise StorageError("Simulated upstream storage delete failure")
        for path in storage_paths:
            self.objects.pop(path, None)


def _admin_headers(client: TestClient) -> Dict[str, str]:
    res = client.post(
        "/api/admin/login",
        json={"username": "img-admin", "password": "img-strong-password"},
    )
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['token']}"}


def _create_sample_product(client: TestClient, headers: Dict[str, str]) -> str:
    res = client.post(
        "/api/products",
        headers=headers,
        json={
            "name": "Kashi Silk Test",
            "weave": "Banarasi Silk",
            "color": "Crimson",
            "occasion": "Bridal",
            "price": 95000,
            "short_description": "Pure silk",
            "fabric_story": "Handwoven in Varanasi",
            "images": [],
            "featured": True,
            "in_stock": True,
        },
    )
    assert res.status_code == 200
    return res.json()["id"]


@pytest.fixture
def pg_upload_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("MONGO_URL", "")
    monkeypatch.setenv("SEED_ON_STARTUP", "false")
    monkeypatch.setenv("ADMIN_USER", "img-admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "img-strong-password")
    monkeypatch.setenv("ADMIN_JWT_SECRET", "upload-test-jwt-secret-32-bytes-key")
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")

    import server
    from db.postgres import PostgresRepository

    importlib.reload(server)
    server.rate_limiter.reset()
    fake_pool = FakeAsyncPgPool()
    mock_storage = MockSupabaseStorage()
    server.repo = PostgresRepository("postgresql://fake", pool=fake_pool)
    server.storage_client = mock_storage
    server.db = None
    server.client = None

    with TestClient(server.app) as test_client:
        yield test_client, server, fake_pool, mock_storage


@pytest.fixture
def mongo_upload_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("MONGO_URL", "")
    monkeypatch.setenv("SEED_ON_STARTUP", "false")
    monkeypatch.setenv("ADMIN_USER", "img-admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "img-strong-password")
    monkeypatch.setenv("ADMIN_JWT_SECRET", "upload-test-jwt-secret-32-bytes-key")
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")

    import server

    importlib.reload(server)
    server.rate_limiter.reset()
    fake_db = FakeDB()
    mock_storage = MockSupabaseStorage()
    server.repo = None
    server.db = fake_db
    server.client = None
    server.storage_client = mock_storage

    with TestClient(server.app) as test_client:
        yield test_client, server, fake_db, mock_storage


def test_storage_auth_headers_support_new_and_legacy_keys():
    new_client = SupabaseStorageClient("https://proj.supabase.co/", "sb_secret_abc123")
    h_new = new_client._auth_headers()
    assert h_new == {"apikey": "sb_secret_abc123"}
    assert "Authorization" not in h_new

    legacy_client = SupabaseStorageClient("https://proj.supabase.co", "eyJhbGciOiJIUzI1NiJ9.jwt")
    h_legacy = legacy_client._auth_headers()
    assert h_legacy["apikey"] == "eyJhbGciOiJIUzI1NiJ9.jwt"
    assert h_legacy["Authorization"] == "Bearer eyJhbGciOiJIUzI1NiJ9.jwt"


def test_server_initializes_storage_client_from_env_and_never_exposes_secret(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("MONGO_URL", "")
    monkeypatch.setenv("SEED_ON_STARTUP", "false")
    monkeypatch.setenv("SUPABASE_URL", "https://example-ref.supabase.co")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_test_only_never_expose")

    import server

    importlib.reload(server)
    assert isinstance(server.storage_client, SupabaseStorageClient)
    assert (
        server.storage_client.public_url("products/p1/img.jpg")
        == "https://example-ref.supabase.co/storage/v1/object/public/product-images/products/p1/img.jpg"
    )

    # Confirm public endpoints never leak SUPABASE_SECRET_KEY
    server.repo = None
    server.db = FakeDB()
    with TestClient(server.app) as client:
        for path in ("/api/", "/api/config", "/api/health"):
            res = client.get(path)
            assert res.status_code == 200
            assert "sb_secret_test_only_never_expose" not in res.text
            assert "SUPABASE_SECRET_KEY" not in res.text


def test_image_endpoints_require_admin_auth(pg_upload_env):
    client, _, _, _ = pg_upload_env
    headers = _admin_headers(client)
    pid = _create_sample_product(client, headers)

    assert client.get(f"/api/products/{pid}/images").status_code == 401
    assert (
        client.post(
            f"/api/products/{pid}/images",
            files=[("files", ("a.jpg", VALID_JPEG, "image/jpeg"))],
        ).status_code
        == 401
    )
    assert client.patch(f"/api/products/{pid}/images/fake-id/primary").status_code == 401
    assert client.delete(f"/api/products/{pid}/images/fake-id").status_code == 401


def test_upload_validates_all_allowed_formats_and_rejects_spoofed_or_oversized(pg_upload_env):
    client, _, _, mock_storage = pg_upload_env
    headers = _admin_headers(client)
    pid = _create_sample_product(client, headers)

    # All 4 valid formats succeed
    ok = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[
            ("files", ("My Saree (1).JPG", VALID_JPEG, "image/jpeg")),
            ("files", ("../evil.png", VALID_PNG, "image/png")),
            ("files", ("drape.webp", VALID_WEBP, "image/webp")),
            ("files", ("zari.avif", VALID_AVIF, "image/avif")),
        ],
        data={"primary_index": "2"},
    )
    assert ok.status_code == 200
    imgs = ok.json()["images"]
    assert len(imgs) == 4
    # Unique paths scoped to product_id; never uses original filenames
    path_pattern = re.compile(rf"^products/{re.escape(pid)}/[0-9a-f]{{32}}\.(jpg|png|webp|avif)$")
    for img in imgs:
        assert path_pattern.match(img["storage_path"])
        assert "My Saree" not in img["storage_path"]
        assert "evil" not in img["storage_path"]
        assert img["url"].endswith(img["storage_path"])

    # Chosen primary_index=2 (webp) is primary and returned first in GET /api/products/{id}
    assert imgs[0]["is_primary"] is True
    assert imgs[0]["storage_path"].endswith(".webp")
    product_res = client.get(f"/api/products/{pid}").json()
    assert product_res["images"][0] == imgs[0]["url"]

    # Reject disguised HTML/SVG claiming image/jpeg (no Storage upload triggered)
    uploads_before = len(mock_storage.upload_calls)
    spoofed = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("fake.jpg", b"<svg onload=alert(1)></svg>", "image/jpeg"))],
    )
    assert spoofed.status_code == 400
    assert len(mock_storage.upload_calls) == uploads_before

    # Reject MIME mismatch (PNG bytes declared as image/jpeg)
    mismatch = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("wrong.jpg", VALID_PNG, "image/jpeg"))],
    )
    assert mismatch.status_code == 400
    assert len(mock_storage.upload_calls) == uploads_before

    # Reject empty 0-byte file
    empty = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("empty.jpg", b"", "image/jpeg"))],
    )
    assert empty.status_code == 400

    # Reject file > 20 MB with HTTP 413 without touching Storage
    oversized_bytes = VALID_JPEG + (b"\x00" * (MAX_IMAGE_SIZE_BYTES + 1))
    too_big = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("huge.jpg", oversized_bytes, "image/jpeg"))],
    )
    assert too_big.status_code == 413
    assert "20 MB" in too_big.json()["detail"]
    assert len(mock_storage.upload_calls) == uploads_before


def _make_jpeg_of_exact_size(total_bytes: int) -> bytes:
    """Build a valid JPEG payload with exact byte length (SOI header + padding + EOI)."""
    assert total_bytes >= len(VALID_JPEG)
    header = VALID_JPEG[:-2]
    footer = VALID_JPEG[-2:]
    return header + (b"\x00" * (total_bytes - len(header) - len(footer))) + footer


def test_upload_size_boundaries_below_at_and_above_20mb(pg_upload_env):
    client, _, _, mock_storage = pg_upload_env
    headers = _admin_headers(client)
    pid = _create_sample_product(client, headers)

    assert MAX_IMAGE_SIZE_BYTES == 20 * 1024 * 1024

    # 1. Below 20 MB (e.g., 1 MB) -> accepted, original bytes preserved untouched
    below_bytes = _make_jpeg_of_exact_size(1 * 1024 * 1024)
    res_below = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("below_20mb.jpg", below_bytes, "image/jpeg"))],
    )
    assert res_below.status_code == 200
    below_path = res_below.json()["images"][0]["storage_path"]
    assert len(mock_storage.objects[below_path]) == len(below_bytes)
    assert mock_storage.objects[below_path] == below_bytes

    # 2. Exactly 20 MB (20,971,520 bytes) -> accepted, original bytes preserved untouched
    exact_bytes = _make_jpeg_of_exact_size(MAX_IMAGE_SIZE_BYTES)
    res_exact = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("exact_20mb.jpg", exact_bytes, "image/jpeg"))],
    )
    assert res_exact.status_code == 200
    exact_path = res_exact.json()["images"][-1]["storage_path"]
    assert len(mock_storage.objects[exact_path]) == MAX_IMAGE_SIZE_BYTES
    assert mock_storage.objects[exact_path] == exact_bytes

    # 3. Above 20 MB (20,971,521 bytes) -> rejected with HTTP 413 before hitting Storage
    uploads_before = len(mock_storage.upload_calls)
    above_bytes = _make_jpeg_of_exact_size(MAX_IMAGE_SIZE_BYTES + 1)
    res_above = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("above_20mb.jpg", above_bytes, "image/jpeg"))],
    )
    assert res_above.status_code == 413
    assert "20 MB" in res_above.json()["detail"]
    assert len(mock_storage.upload_calls) == uploads_before


def test_set_primary_and_delete_image_and_product_cleanup(pg_upload_env):
    client, _, _, mock_storage = pg_upload_env
    headers = _admin_headers(client)
    pid = _create_sample_product(client, headers)

    res = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[
            ("files", ("1.jpg", VALID_JPEG, "image/jpeg")),
            ("files", ("2.png", VALID_PNG, "image/png")),
        ],
    )
    assert res.status_code == 200
    imgs = res.json()["images"]
    first_id, second_id = imgs[0]["id"], imgs[1]["id"]
    first_path, second_path = imgs[0]["storage_path"], imgs[1]["storage_path"]
    assert imgs[0]["is_primary"] is True

    # Switch primary to second image
    switched = client.patch(
        f"/api/products/{pid}/images/{second_id}/primary", headers=headers
    )
    assert switched.status_code == 200
    sw_imgs = switched.json()["images"]
    assert sw_imgs[0]["id"] == second_id and sw_imgs[0]["is_primary"] is True

    # Delete current primary (second_id) -> removes Storage object and promotes first_id
    deleted = client.delete(f"/api/products/{pid}/images/{second_id}", headers=headers)
    assert deleted.status_code == 200
    rem = deleted.json()["images"]
    assert len(rem) == 1
    assert rem[0]["id"] == first_id and rem[0]["is_primary"] is True
    assert second_path not in mock_storage.objects
    assert first_path in mock_storage.objects

    # Deleting the entire product also cleans up remaining Storage objects
    del_prod = client.delete(f"/api/products/{pid}", headers=headers)
    assert del_prod.status_code == 200
    assert first_path not in mock_storage.objects


def test_partial_upload_and_db_failure_clean_up_orphans(pg_upload_env):
    client, server, fake_pool, _ = pg_upload_env
    headers = _admin_headers(client)
    pid = _create_sample_product(client, headers)

    # Case 1: 2nd upload fails -> 1st uploaded object is cleaned up and 0 DB rows added
    failing_storage = MockSupabaseStorage(fail_on_upload_call=2)
    server.storage_client = failing_storage
    r_partial = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[
            ("files", ("1.jpg", VALID_JPEG, "image/jpeg")),
            ("files", ("2.png", VALID_PNG, "image/png")),
        ],
    )
    assert r_partial.status_code == 502
    assert len(failing_storage.objects) == 0
    assert len(failing_storage.delete_calls) == 1
    assert len(fake_pool.state.product_images) == 0

    # Case 2: Storage upload succeeds, then DB insert fails -> uploaded objects cleaned up
    ok_storage = MockSupabaseStorage()
    server.storage_client = ok_storage
    server.repo.add_product_images = AsyncMock(side_effect=RuntimeError("DB error"))
    r_db_fail = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("1.jpg", VALID_JPEG, "image/jpeg"))],
    )
    assert r_db_fail.status_code == 500
    assert len(ok_storage.objects) == 0
    assert len(ok_storage.delete_calls) == 1

    # Case 3: Unconfigured storage returns 503 cleanly
    server.storage_client = None
    r_unconf = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("1.jpg", VALID_JPEG, "image/jpeg"))],
    )
    assert r_unconf.status_code == 503


def test_storage_delete_failure_preserves_db_record(pg_upload_env):
    client, server, _, mock_storage = pg_upload_env
    headers = _admin_headers(client)
    pid = _create_sample_product(client, headers)

    res = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[("files", ("1.jpg", VALID_JPEG, "image/jpeg"))],
    )
    img_id = res.json()["images"][0]["id"]

    mock_storage.fail_delete = True
    del_res = client.delete(f"/api/products/{pid}/images/{img_id}", headers=headers)
    assert del_res.status_code == 502

    # DB record remains intact so admin can retry without creating an orphaned Storage file
    still_there = client.get(f"/api/products/{pid}/images", headers=headers).json()
    assert len(still_there) == 1 and still_there[0]["id"] == img_id


def test_mongo_compatibility_for_image_upload_primary_and_delete(mongo_upload_env):
    client, _, _, mock_storage = mongo_upload_env
    headers = _admin_headers(client)
    pid = _create_sample_product(client, headers)

    up = client.post(
        f"/api/products/{pid}/images",
        headers=headers,
        files=[
            ("files", ("a.jpg", VALID_JPEG, "image/jpeg")),
            ("files", ("b.webp", VALID_WEBP, "image/webp")),
        ],
    )
    assert up.status_code == 200
    imgs = up.json()["images"]
    assert len(imgs) == 2 and imgs[0]["is_primary"] is True

    sw = client.patch(f"/api/products/{pid}/images/{imgs[1]['id']}/primary", headers=headers)
    assert sw.status_code == 200
    assert sw.json()["images"][0]["id"] == imgs[1]["id"]

    # GET /api/products/{id} reflects updated primary order
    prod = client.get(f"/api/products/{pid}").json()
    assert prod["images"][0] == imgs[1]["url"]

    dl = client.delete(f"/api/products/{pid}/images/{imgs[1]['id']}", headers=headers)
    assert dl.status_code == 200
    assert len(dl.json()["images"]) == 1
    assert imgs[1]["storage_path"] not in mock_storage.objects
