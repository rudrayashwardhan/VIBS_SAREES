from datetime import datetime, timedelta, timezone
import importlib
from pathlib import Path
import sys
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
import jwt
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


class FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, key, direction):
        self._docs.sort(key=lambda d: d.get(key, ""), reverse=(direction == -1))
        return self

    async def to_list(self, limit):
        return [dict(d) for d in self._docs[:limit]]


class FakeCollection:
    def __init__(self):
        self.docs = []
        self.indexes = []

    async def create_index(self, keys, **kwargs):
        self.indexes.append((keys, kwargs))

    async def count_documents(self, query):
        return len(self._match(query))

    @staticmethod
    def _matches_doc(doc, query):
        for k, v in query.items():
            actual = doc.get(k)
            if isinstance(v, dict):
                if "$ne" in v and actual == v["$ne"]:
                    return False
            elif actual != v:
                return False
        return True

    def _match(self, query):
        return [doc for doc in self.docs if self._matches_doc(doc, query)]

    def find(self, query, projection=None):
        return FakeCursor(self._match(query))

    async def find_one(self, query, projection=None):
        matches = self._match(query)
        return dict(matches[0]) if matches else None

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def insert_many(self, docs):
        for d in docs:
            self.docs.append(dict(d))

    async def update_one(self, query, update, upsert=False):
        matches = self._match(query)
        res = MagicMock()
        if matches:
            target = matches[0]
            if "$set" in update:
                target.update(update["$set"])
            res.matched_count = 1
        else:
            res.matched_count = 0
            if upsert:
                new_doc = {k: v for k, v in query.items() if not isinstance(v, dict)}
                new_doc.update(update.get("$setOnInsert", {}))
                new_doc.update(update.get("$set", {}))
                self.docs.append(new_doc)
        return res

    async def delete_one(self, query):
        res = MagicMock()
        for idx, doc in enumerate(self.docs):
            if self._matches_doc(doc, query):
                self.docs.pop(idx)
                res.deleted_count = 1
                return res
        res.deleted_count = 0
        return res


class FakeDB:
    def __init__(self):
        self.products = FakeCollection()
        self.enquiries = FakeCollection()
        self.orders = FakeCollection()
        self.newsletter = FakeCollection()

    async def command(self, name):
        assert name == "ping"
        return {"ok": 1}


@pytest.fixture
def client_and_server(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("MONGO_URL", "")
    monkeypatch.setenv("SEED_ON_STARTUP", "false")
    monkeypatch.setenv("ADMIN_USER", "test-admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "test-pass-123")
    monkeypatch.setenv("ADMIN_JWT_SECRET", "unit-test-jwt-secret-key-32-bytes")
    monkeypatch.setenv("ADMIN_TOKEN_TTL_HOURS", "24")
    monkeypatch.setenv("WHATSAPP_NUMBER", "919451588774")
    monkeypatch.setenv("RAZORPAY_KEY_ID", "")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "")
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:3000/")

    import server

    importlib.reload(server)
    server.rate_limiter.reset()
    fake_db = FakeDB()
    # Populate in-memory FakeDB directly (never relies on startup seeding or live DB)
    fake_db.products.docs = [server.Product(**p).model_dump() for p in server.SEED_PRODUCTS]
    server.repo = None
    server.db = fake_db
    server.client = None

    with TestClient(server.app) as test_client:
        yield test_client, server, fake_db


def test_mongo_fixture_isolated_from_supabase_and_seeding(client_and_server):
    _, server, _ = client_and_server
    assert server.DATABASE_URL == ""
    assert server.SEED_ON_STARTUP is False
    assert server.repo is None


def test_health_and_config(client_and_server):
    client, _, _ = client_and_server
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "database": "connected"}

    cfg = client.get("/api/config")
    assert cfg.status_code == 200
    assert cfg.json() == {
        "whatsapp": "919451588774",
        "razorpay_key_id": "",
        "razorpay_enabled": False,
    }


def test_seed_products_and_filters(client_and_server):
    client, _, _ = client_and_server
    res = client.get("/api/products")
    assert res.status_code == 200
    products = res.json()
    assert len(products) == 8

    featured = client.get("/api/products", params={"featured": "true"}).json()
    assert len(featured) == 4


def test_admin_jwt_auth_and_product_crud(client_and_server):
    client, _, _ = client_and_server
    # Reject unauthenticated write
    unauth = client.post(
        "/api/products",
        json={
            "name": "Test Saree",
            "weave": "Katan",
            "color": "Gold",
            "occasion": "Bridal",
            "price": 50000,
            "short_description": "Short",
            "fabric_story": "Story",
        },
    )
    assert unauth.status_code == 401

    # Invalid login rejected
    bad = client.post(
        "/api/admin/login", json={"username": "test-admin", "password": "wrong"}
    )
    assert bad.status_code == 401

    # Valid login issues JWT
    ok = client.post(
        "/api/admin/login", json={"username": "test-admin", "password": "test-pass-123"}
    )
    assert ok.status_code == 200
    token = ok.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Create -> Read -> Update -> Delete
    created = client.post(
        "/api/products",
        headers=headers,
        json={
            "name": "Banaras Dusk",
            "weave": "Katan",
            "color": "Gold",
            "occasion": "Festive",
            "price": 55000,
            "short_description": "Woven at dusk",
            "fabric_story": "A story of gold and silk",
            "images": ["https://example.com/1.jpg"],
            "featured": False,
            "in_stock": True,
        },
    )
    assert created.status_code == 200
    pid = created.json()["id"]

    updated = client.put(f"/api/products/{pid}", headers=headers, json={"price": 60000})
    assert updated.status_code == 200
    assert updated.json()["price"] == 60000

    deleted = client.delete(f"/api/products/{pid}", headers=headers)
    assert deleted.status_code == 200
    assert client.get(f"/api/products/{pid}").status_code == 404


def test_expired_jwt_rejected_with_401(client_and_server):
    client, server, _ = client_and_server
    expired_token = jwt.encode(
        {
            "sub": "test-admin",
            "role": "admin",
            "iat": int((datetime.now(timezone.utc) - timedelta(hours=2)).timestamp()),
            "exp": int((datetime.now(timezone.utc) - timedelta(hours=1)).timestamp()),
        },
        server.ADMIN_JWT_SECRET,
        algorithm=server.JWT_ALGORITHM,
    )
    res = client.get("/api/orders", headers={"Authorization": f"Bearer {expired_token}"})
    assert res.status_code == 401
    assert res.json()["detail"] == "Session expired"


def test_order_uses_server_side_price_and_rejects_out_of_stock(client_and_server):
    client, server, fake_db = client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_test_123"}
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_123"

    product = fake_db.products.docs[0]
    true_price = product["price"]

    # Client attempts to tamper with price (sends price=1)
    res = client.post(
        "/api/orders/create",
        json={
            "items": [
                {
                    "product_id": product["id"],
                    "name": "Tampered",
                    "price": 1,
                    "qty": 2,
                }
            ]
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["amount_paise"] == true_price * 2 * 100
    assert fake_db.orders.docs[0]["amount_inr"] == true_price * 2
    assert fake_db.orders.docs[0]["items"][0]["price"] == true_price

    # Out-of-stock item is rejected
    fake_db.products.docs[0]["in_stock"] = False
    oos = client.post(
        "/api/orders/create",
        json={
            "items": [
                {
                    "product_id": product["id"],
                    "name": product["name"],
                    "price": true_price,
                    "qty": 1,
                }
            ]
        },
    )
    assert oos.status_code == 400


def test_paid_order_cannot_be_downgraded_to_failed(client_and_server):
    client, server, fake_db = client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_paid_1"}
    mock_rz.utility.verify_payment_signature.return_value = None
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_123"

    product = fake_db.products.docs[0]
    create_res = client.post(
        "/api/orders/create",
        json={
            "items": [
                {
                    "product_id": product["id"],
                    "name": product["name"],
                    "price": product["price"],
                    "qty": 1,
                }
            ]
        },
    )
    assert create_res.status_code == 200

    # Valid verification transitions order to paid
    verify_ok = client.post(
        "/api/orders/verify",
        json={
            "razorpay_order_id": "order_paid_1",
            "razorpay_payment_id": "pay_legit_1",
            "razorpay_signature": "sig_valid",
        },
    )
    assert verify_ok.status_code == 200
    assert fake_db.orders.docs[0]["status"] == "paid"
    assert fake_db.orders.docs[0]["razorpay_payment_id"] == "pay_legit_1"

    # Subsequent forged/invalid verification MUST return 400 and NEVER alter the paid order
    mock_rz.utility.verify_payment_signature.side_effect = ValueError("bad signature")
    verify_bad = client.post(
        "/api/orders/verify",
        json={
            "razorpay_order_id": "order_paid_1",
            "razorpay_payment_id": "pay_forged_999",
            "razorpay_signature": "sig_invalid",
        },
    )
    assert verify_bad.status_code == 400
    assert fake_db.orders.docs[0]["status"] == "paid"
    assert fake_db.orders.docs[0]["razorpay_payment_id"] == "pay_legit_1"

    # Unknown order returns 404
    missing = client.post(
        "/api/orders/verify",
        json={
            "razorpay_order_id": "order_missing",
            "razorpay_payment_id": "pay_1",
            "razorpay_signature": "sig_1",
        },
    )
    assert missing.status_code == 404


def test_unpaid_order_marks_failed_on_invalid_signature(client_and_server):
    client, server, fake_db = client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_unpaid_1"}
    mock_rz.utility.verify_payment_signature.side_effect = ValueError("bad signature")
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_123"

    product = fake_db.products.docs[0]
    client.post(
        "/api/orders/create",
        json={
            "items": [
                {
                    "product_id": product["id"],
                    "name": product["name"],
                    "price": product["price"],
                    "qty": 1,
                }
            ]
        },
    )

    res = client.post(
        "/api/orders/verify",
        json={
            "razorpay_order_id": "order_unpaid_1",
            "razorpay_payment_id": "pay_bad_1",
            "razorpay_signature": "sig_bad",
        },
    )
    assert res.status_code == 400
    assert fake_db.orders.docs[0]["status"] == "failed"


def test_cors_origin_normalization_and_safe_ttl_parsing(client_and_server, monkeypatch):
    _, server, _ = client_and_server

    assert server._parse_cors_origins(
        " https://vibs-saree.vercel.app/ , https://vibssaree.in/// , , http://localhost:3000/ "
    ) == [
        "https://vibs-saree.vercel.app",
        "https://vibssaree.in",
        "http://localhost:3000",
    ]
    assert server._parse_cors_origins("*") == ["*"]
    assert server.cors_origins == ["http://localhost:3000"]

    assert server._parse_positive_int(None, 24, "ADMIN_TOKEN_TTL_HOURS") == 24
    assert server._parse_positive_int("", 24, "ADMIN_TOKEN_TTL_HOURS") == 24
    assert server._parse_positive_int("   ", 24, "ADMIN_TOKEN_TTL_HOURS") == 24
    assert server._parse_positive_int("not-a-number", 24, "ADMIN_TOKEN_TTL_HOURS") == 24
    assert server._parse_positive_int("0", 24, "ADMIN_TOKEN_TTL_HOURS") == 24
    assert server._parse_positive_int("-5", 24, "ADMIN_TOKEN_TTL_HOURS") == 24
    assert server._parse_positive_int("12", 24, "ADMIN_TOKEN_TTL_HOURS") == 12

    # Reloading module with blank/invalid ADMIN_TOKEN_TTL_HOURS does not crash
    monkeypatch.setenv("ADMIN_TOKEN_TTL_HOURS", "")
    importlib.reload(server)
    assert server.ADMIN_TOKEN_TTL_HOURS == 24

    monkeypatch.setenv("ADMIN_TOKEN_TTL_HOURS", "invalid")
    importlib.reload(server)
    assert server.ADMIN_TOKEN_TTL_HOURS == 24


def test_mongo_client_explicit_timeouts_and_tls(client_and_server):
    _, server, _ = client_and_server
    with patch.object(server, "AsyncIOMotorClient") as mock_motor:
        server._create_mongo_client("mongodb+srv://user:pass@cluster.example.net/vibs")
        _, kwargs = mock_motor.call_args
        assert kwargs["serverSelectionTimeoutMS"] == 5000
        assert kwargs["connectTimeoutMS"] == 5000
        assert kwargs["socketTimeoutMS"] == 10000
        assert "tlsCAFile" in kwargs

    with patch.object(server, "AsyncIOMotorClient") as mock_motor:
        server._create_mongo_client("mongodb://localhost:27017")
        _, kwargs = mock_motor.call_args
        assert kwargs["serverSelectionTimeoutMS"] == 5000
        assert kwargs["connectTimeoutMS"] == 5000
        assert kwargs["socketTimeoutMS"] == 10000
        assert "tlsCAFile" not in kwargs


def test_razorpay_calls_run_in_threadpool(client_and_server):
    client, server, fake_db = client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_tp_1"}
    mock_rz.utility.verify_payment_signature.return_value = None
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_123"

    product = fake_db.products.docs[0]
    called_funcs = []
    real_run_in_threadpool = server.run_in_threadpool

    async def spy_threadpool(func, *args, **kwargs):
        called_funcs.append(func)
        return await real_run_in_threadpool(func, *args, **kwargs)

    with patch.object(server, "run_in_threadpool", side_effect=spy_threadpool):
        c_res = client.post(
            "/api/orders/create",
            json={
                "items": [
                    {
                        "product_id": product["id"],
                        "name": product["name"],
                        "price": product["price"],
                        "qty": 1,
                    }
                ]
            },
        )
        assert c_res.status_code == 200
        v_res = client.post(
            "/api/orders/verify",
            json={
                "razorpay_order_id": "order_tp_1",
                "razorpay_payment_id": "pay_tp_1",
                "razorpay_signature": "sig_tp_1",
            },
        )
        assert v_res.status_code == 200

    assert mock_rz.order.create in called_funcs
    assert mock_rz.utility.verify_payment_signature in called_funcs


def test_rate_limiting_on_admin_login_and_public_writes(client_and_server):
    client, _, _ = client_and_server

    # Admin login allows 5 attempts/min per IP, 6th returns 429
    for _ in range(5):
        r = client.post(
            "/api/admin/login",
            json={"username": "test-admin", "password": "wrong"},
            headers={"X-Forwarded-For": "203.0.113.10"},
        )
        assert r.status_code == 401

    limited = client.post(
        "/api/admin/login",
        json={"username": "test-admin", "password": "test-pass-123"},
        headers={"X-Forwarded-For": "203.0.113.10"},
    )
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers

    # A different IP is not blocked
    other_ip = client.post(
        "/api/admin/login",
        json={"username": "test-admin", "password": "test-pass-123"},
        headers={"X-Forwarded-For": "203.0.113.11"},
    )
    assert other_ip.status_code == 200

    # Enquiries allows 10/min per IP, 11th returns 429
    for i in range(10):
        r = client.post(
            "/api/enquiries",
            json={"name": f"User {i}", "phone": "+919999999999", "message": "Hi"},
            headers={"X-Forwarded-For": "203.0.113.20"},
        )
        assert r.status_code == 200
    assert (
        client.post(
            "/api/enquiries",
            json={"name": "User 11", "phone": "+919999999999", "message": "Hi"},
            headers={"X-Forwarded-For": "203.0.113.20"},
        ).status_code
        == 429
    )

    # Newsletter allows 10/min per IP, 11th returns 429
    for i in range(10):
        r = client.post(
            "/api/newsletter",
            json={"email": f"u{i}@example.com"},
            headers={"X-Forwarded-For": "203.0.113.30"},
        )
        assert r.status_code == 200
    assert (
        client.post(
            "/api/newsletter",
            json={"email": "u11@example.com"},
            headers={"X-Forwarded-For": "203.0.113.30"},
        ).status_code
        == 429
    )


def test_enquiries_and_newsletter(client_and_server):
    client, _, _ = client_and_server
    enq = client.post(
        "/api/enquiries",
        json={"name": "Meera", "phone": "+919999999999", "message": "Interested"},
    )
    assert enq.status_code == 200
    assert enq.json()["name"] == "Meera"

    # Newsletter is idempotent
    n1 = client.post("/api/newsletter", json={"email": "meera@example.com"})
    n2 = client.post("/api/newsletter", json={"email": "meera@example.com"})
    assert n1.status_code == 200 and n2.status_code == 200

    # Invalid short email on enquiry rejected with 422 (MongoDB path parity)
    bad_enq = client.post(
        "/api/enquiries",
        json={"name": "Meera", "phone": "+919999999999", "email": "a@b", "message": "Hi"},
    )
    assert bad_enq.status_code == 422


def test_product_create_and_update_reject_empty_required_text_fields(client_and_server):
    client, _, fake_db = client_and_server
    login = client.post(
        "/api/admin/login", json={"username": "test-admin", "password": "test-pass-123"}
    )
    headers = {"Authorization": f"Bearer {login.json()['token']}"}

    base_payload = {
        "name": "Banaras Gold",
        "weave": "Banarasi Silk",
        "color": "Crimson",
        "occasion": "Bridal",
        "price": 75000,
        "short_description": "Pure katan silk",
        "fabric_story": "Woven in Kashi",
        "images": [],
        "featured": False,
        "in_stock": True,
    }

    for field in ("name", "weave", "color", "occasion"):
        for invalid in ("", "   "):
            bad = dict(base_payload)
            bad[field] = invalid
            res = client.post("/api/products", headers=headers, json=bad)
            assert res.status_code == 422, f"Expected 422 for create {field}={invalid!r}"

    # Valid trimmed create succeeds
    ok = client.post(
        "/api/products",
        headers=headers,
        json={**base_payload, "name": "  Banaras Gold  ", "color": " Crimson "},
    )
    assert ok.status_code == 200
    created = ok.json()
    assert created["name"] == "Banaras Gold"
    assert created["color"] == "Crimson"

    # ProductUpdate rejects empty/whitespace values for any of the 4 fields
    pid = created["id"]
    for field in ("name", "weave", "color", "occasion"):
        for invalid in ("", "   "):
            res = client.put(f"/api/products/{pid}", headers=headers, json={field: invalid})
            assert res.status_code == 422, f"Expected 422 for update {field}={invalid!r}"

    # Partial update omitting those fields remains valid
    partial = client.put(f"/api/products/{pid}", headers=headers, json={"price": 78000})
    assert partial.status_code == 200
    assert partial.json()["price"] == 78000
