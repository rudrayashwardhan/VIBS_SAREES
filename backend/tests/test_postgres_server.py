from __future__ import annotations

from contextlib import asynccontextmanager
from copy import deepcopy
from datetime import datetime, timezone
from decimal import Decimal
import importlib
import os
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock
import uuid

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


class InMemoryPostgresState:
    """In-memory relational store emulating the 001_initial_vibs_schema.sql tables."""

    def __init__(self):
        self.products: Dict[uuid.UUID, Dict[str, Any]] = {}
        self.product_images: List[Dict[str, Any]] = []
        self.customers: Dict[uuid.UUID, Dict[str, Any]] = {}
        self.orders: Dict[uuid.UUID, Dict[str, Any]] = {}
        self.order_items: List[Dict[str, Any]] = []
        self.payments: List[Dict[str, Any]] = []
        self.enquiries: Dict[uuid.UUID, Dict[str, Any]] = {}
        self.enquiry_products: List[tuple] = []
        self.newsletter_subscribers: Dict[str, Dict[str, Any]] = {}
        self.advisory_locks_acquired: List[str] = []
        self.for_update_queries: List[str] = []
        self.executed_sql: List[str] = []

    def snapshot(self):
        return deepcopy(
            (
                self.products,
                self.product_images,
                self.customers,
                self.orders,
                self.order_items,
                self.payments,
                self.enquiries,
                self.enquiry_products,
                self.newsletter_subscribers,
            )
        )

    def restore(self, snap):
        (
            self.products,
            self.product_images,
            self.customers,
            self.orders,
            self.order_items,
            self.payments,
            self.enquiries,
            self.enquiry_products,
            self.newsletter_subscribers,
        ) = snap


class FakePgCursor:
    def __init__(self, state: InMemoryPostgresState):
        self.state = state
        self._rows: List[Dict[str, Any]] = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def fetchone(self) -> Optional[Dict[str, Any]]:
        return self._rows[0] if self._rows else None

    async def fetchall(self) -> List[Dict[str, Any]]:
        return list(self._rows)

    def _product_with_images(self, p: Dict[str, Any]) -> Dict[str, Any]:
        imgs = sorted(
            [img for img in self.state.product_images if img["product_id"] == p["id"]],
            key=lambda x: (not bool(x["is_primary"]), x["sort_order"], x["created_at"]),
        )
        out = dict(p)
        out["images"] = [img["url"] for img in imgs]
        return out

    async def execute(self, sql: str, params: Any = None):
        norm = " ".join(sql.split())
        self.state.executed_sql.append(norm)
        params = list(params) if params is not None else []
        self._rows = []

        if norm == "SELECT 1":
            self._rows = [{"?column?": 1}]
            return

        if "pg_advisory_xact_lock" in norm:
            self.state.advisory_locks_acquired.append(norm)
            self._rows = [{"pg_advisory_xact_lock": ""}]
            return

        if norm == "SELECT COUNT(*) AS cnt FROM public.products":
            self._rows = [{"cnt": len(self.state.products)}]
            return

        if norm.startswith("INSERT INTO public.products"):
            pid = uuid.uuid4()
            now = datetime.now(timezone.utc)
            row = {
                "id": pid,
                "name": params[0],
                "weave": params[1],
                "color": params[2],
                "occasion": params[3],
                "price_inr": Decimal(str(params[4])),
                "short_description": params[5],
                "fabric_story": params[6],
                "featured": bool(params[7]),
                "in_stock": bool(params[8]),
                "stock_quantity": int(params[9]),
                "created_at": now,
            }
            self.state.products[pid] = row
            self._rows = [dict(row)]
            return

        if norm.startswith("INSERT INTO public.product_images"):
            if "storage_path" in norm:
                self.state.product_images.append(
                    {
                        "id": uuid.uuid4(),
                        "product_id": params[0],
                        "url": params[1],
                        "storage_path": params[2],
                        "alt_text": params[3],
                        "sort_order": int(params[4]),
                        "is_primary": bool(params[5]),
                        "created_at": datetime.now(timezone.utc),
                    }
                )
            else:
                self.state.product_images.append(
                    {
                        "id": uuid.uuid4(),
                        "product_id": params[0],
                        "url": params[1],
                        "storage_path": None,
                        "alt_text": "",
                        "sort_order": int(params[2]),
                        "is_primary": bool(params[3]),
                        "created_at": datetime.now(timezone.utc),
                    }
                )
            return

        if norm == "SELECT id FROM public.products WHERE id = %s":
            pid = params[0]
            self._rows = [{"id": pid}] if pid in self.state.products else []
            return

        if (
            "FROM public.product_images WHERE product_id = %s ORDER BY is_primary DESC"
            in norm
        ):
            pid = params[0]
            imgs = sorted(
                [dict(img) for img in self.state.product_images if img["product_id"] == pid],
                key=lambda x: (not bool(x["is_primary"]), x["sort_order"], x["created_at"]),
            )
            self._rows = imgs
            return

        if (
            norm.startswith("SELECT ")
            and "FROM public.product_images WHERE id = %s AND product_id = %s FOR UPDATE" in norm
        ):
            iid, pid = params[0], params[1]
            self._rows = [
                {"id": img["id"]}
                for img in self.state.product_images
                if img["id"] == iid and img["product_id"] == pid
            ]
            return

        if (
            norm.startswith("SELECT ")
            and "FROM public.product_images WHERE id = %s AND product_id = %s" in norm
        ):
            iid, pid = params[0], params[1]
            self._rows = [
                dict(img)
                for img in self.state.product_images
                if img["id"] == iid and img["product_id"] == pid
            ]
            return

        if norm == "UPDATE public.product_images SET is_primary = FALSE WHERE product_id = %s AND is_primary = TRUE":
            pid = params[0]
            for img in self.state.product_images:
                if img["product_id"] == pid and img["is_primary"]:
                    img["is_primary"] = False
            return

        if norm == "UPDATE public.product_images SET is_primary = TRUE WHERE id = %s AND product_id = %s":
            iid, pid = params[0], params[1]
            for img in self.state.product_images:
                if img["id"] == iid and img["product_id"] == pid:
                    img["is_primary"] = True
            return

        if norm == "DELETE FROM public.product_images WHERE id = %s AND product_id = %s RETURNING is_primary":
            iid, pid = params[0], params[1]
            for idx, img in enumerate(self.state.product_images):
                if img["id"] == iid and img["product_id"] == pid:
                    removed = self.state.product_images.pop(idx)
                    self._rows = [{"is_primary": removed["is_primary"]}]
                    return
            return

        if "FROM public.products p LEFT JOIN public.product_images pi" in norm:
            products = list(self.state.products.values())
            if "WHERE p.id = %s" in norm:
                pid = params[0]
                p = self.state.products.get(pid)
                self._rows = [self._product_with_images(p)] if p else []
                return

            idx = 0
            if "p.weave = %s" in norm:
                val = params[idx]
                idx += 1
                products = [p for p in products if p["weave"] == val]
            if "p.occasion = %s" in norm:
                val = params[idx]
                idx += 1
                products = [p for p in products if p["occasion"] == val]
            if "p.color = %s" in norm:
                val = params[idx]
                idx += 1
                products = [p for p in products if p["color"] == val]
            if "p.featured = %s" in norm:
                val = params[idx]
                idx += 1
                products = [p for p in products if p["featured"] == val]
            products.sort(key=lambda p: p["created_at"], reverse=True)
            self._rows = [self._product_with_images(p) for p in products[:500]]
            return

        if norm.startswith("UPDATE public.products SET"):
            pid = params[-1]
            p = self.state.products.get(pid)
            if not p:
                self._rows = []
                return
            set_part = norm.split("SET ", 1)[1].split(" WHERE ", 1)[0]
            assignments = [c.strip() for c in set_part.split(",")]
            for assignment, val in zip(assignments, params[:-1]):
                col, expr = [part.strip() for part in assignment.split("=", 1)]
                if col == "stock_quantity" and expr.startswith("CASE WHEN stock_quantity <= 0"):
                    if int(p["stock_quantity"]) <= 0:
                        p["stock_quantity"] = int(val)
                elif col == "price_inr":
                    p[col] = Decimal(str(val))
                else:
                    p[col] = val
            self._rows = [{"id": pid}]
            return

        if norm == "SELECT id FROM public.products WHERE id = %s FOR UPDATE":
            self.state.for_update_queries.append(norm)
            pid = params[0]
            self._rows = [{"id": pid}] if pid in self.state.products else []
            return

        if norm == "DELETE FROM public.product_images WHERE product_id = %s":
            pid = params[0]
            self.state.product_images = [
                img for img in self.state.product_images if img["product_id"] != pid
            ]
            return

        if norm == "DELETE FROM public.products WHERE id = %s RETURNING id":
            pid = params[0]
            removed = self.state.products.pop(pid, None)
            if removed is not None:
                self.state.product_images = [
                    img for img in self.state.product_images if img["product_id"] != pid
                ]
                self.state.enquiry_products = [
                    ep for ep in self.state.enquiry_products if ep[1] != pid
                ]
                self._rows = [{"id": pid}]
            return

        if "FROM public.products WHERE id = ANY(%s::uuid[]) ORDER BY id ASC FOR UPDATE" in norm:
            self.state.for_update_queries.append(norm)
            ids = set(params[0])
            matched = [dict(p) for pid, p in self.state.products.items() if pid in ids]
            matched.sort(key=lambda p: p["id"])
            self._rows = matched
            return

        if norm == "SELECT id FROM public.products WHERE id = ANY(%s::uuid[])":
            ids = set(params[0])
            self._rows = [{"id": pid} for pid in self.state.products if pid in ids]
            return

        if norm.startswith("INSERT INTO public.customers"):
            if "ON CONFLICT (email)" in norm:
                name, email, phone = params[0], params[1], params[2]
                # Emulate PostgreSQL customers_email_normalized CHECK constraint
                if email is not None and (email != email.strip().lower() or len(email) <= 3):
                    raise RuntimeError("CheckViolation: customers_email_normalized")
                for c in self.state.customers.values():
                    if c.get("email") == email:
                        if name:
                            c["full_name"] = name
                        if phone:
                            c["phone"] = phone
                        self._rows = [{"id": c["id"]}]
                        return
                cid = uuid.uuid4()
                self.state.customers[cid] = {
                    "id": cid,
                    "full_name": name,
                    "email": email,
                    "phone": phone,
                    "created_at": datetime.now(timezone.utc),
                }
                self._rows = [{"id": cid}]
                return
            else:
                name, phone = params[0], params[1]
                cid = uuid.uuid4()
                self.state.customers[cid] = {
                    "id": cid,
                    "full_name": name,
                    "email": None,
                    "phone": phone,
                    "created_at": datetime.now(timezone.utc),
                }
                self._rows = [{"id": cid}]
                return

        if norm.startswith("SELECT id FROM public.customers WHERE phone = %s"):
            phone = params[0]
            matches = [c for c in self.state.customers.values() if c.get("phone") == phone]
            matches.sort(key=lambda c: c["created_at"], reverse=True)
            self._rows = [{"id": matches[0]["id"]}] if matches else []
            return

        if norm.startswith("INSERT INTO public.orders"):
            oid = uuid.uuid4()
            row = {
                "id": oid,
                "order_number": params[0],
                "customer_id": params[1],
                "payment_gateway": "razorpay",
                "gateway_order_id": None,
                "gateway_payment_id": None,
                "amount_inr": Decimal(str(params[2])),
                "currency": "INR",
                "status": "created",
                "customer_name": params[3],
                "customer_email": params[4],
                "customer_phone": params[5],
                "paid_at": None,
                "created_at": datetime.now(timezone.utc),
            }
            self.state.orders[oid] = row
            self._rows = [{"id": oid}]
            return

        if norm.startswith("INSERT INTO public.order_items"):
            self.state.order_items.append(
                {
                    "id": uuid.uuid4(),
                    "order_id": params[0],
                    "product_id": params[1],
                    "product_name": params[2],
                    "unit_price_inr": Decimal(str(params[3])),
                    "quantity": int(params[4]),
                    "created_at": datetime.now(timezone.utc),
                }
            )
            return

        if norm == "UPDATE public.orders SET gateway_order_id = %s WHERE id = %s":
            gw_id, oid = params[0], params[1]
            if oid in self.state.orders:
                self.state.orders[oid]["gateway_order_id"] = gw_id
            return

        if norm.startswith("UPDATE public.orders SET status = 'failed' WHERE id = %s"):
            oid = params[0]
            order = self.state.orders.get(oid)
            if order and order["status"] not in ("paid", "partially_refunded", "refunded"):
                order["status"] = "failed"
            return

        if norm.startswith("UPDATE public.orders SET status = 'failed', gateway_payment_id = %s"):
            gw_pay, oid = params[0], params[1]
            order = self.state.orders.get(oid)
            if order and order["status"] not in ("paid", "partially_refunded", "refunded"):
                order["status"] = "failed"
                order["gateway_payment_id"] = gw_pay
            return

        if norm.startswith("UPDATE public.orders SET status = 'paid'"):
            gw_pay, oid = params[0], params[1]
            order = self.state.orders.get(oid)
            if order and order["status"] not in ("paid", "partially_refunded", "refunded"):
                order["status"] = "paid"
                order["gateway_payment_id"] = gw_pay
                order["paid_at"] = order["paid_at"] or datetime.now(timezone.utc)
            return

        if norm.startswith(
            "SELECT id, status, amount_inr FROM public.orders WHERE payment_gateway = %s AND gateway_order_id = %s FOR UPDATE"
        ):
            self.state.for_update_queries.append(norm)
            gw, gw_id = params[0], params[1]
            for o in self.state.orders.values():
                if o["payment_gateway"] == gw and o["gateway_order_id"] == gw_id:
                    self._rows = [
                        {"id": o["id"], "status": o["status"], "amount_inr": o["amount_inr"]}
                    ]
                    return
            return

        if "FROM public.orders WHERE payment_gateway = %s AND gateway_order_id = %s" in norm:
            gw, gw_id = params[0], params[1]
            for o in self.state.orders.values():
                if o["payment_gateway"] == gw and o["gateway_order_id"] == gw_id:
                    self._rows = [dict(o)]
                    return
            return

        if "FROM public.orders o LEFT JOIN public.order_items oi" in norm:
            orders = sorted(
                self.state.orders.values(), key=lambda o: o["created_at"], reverse=True
            )
            results = []
            for o in orders[:500]:
                o_items = sorted(
                    [it for it in self.state.order_items if it["order_id"] == o["id"]],
                    key=lambda it: it["created_at"],
                )
                row = dict(o)
                row["items"] = [
                    {
                        "product_id": str(it["product_id"]) if it["product_id"] else None,
                        "name": it["product_name"],
                        "price": it["unit_price_inr"],
                        "qty": it["quantity"],
                    }
                    for it in o_items
                ]
                results.append(row)
            self._rows = results
            return

        if norm.startswith("INSERT INTO public.payments"):
            if "'initiated'" in norm:
                self.state.payments.append(
                    {
                        "id": uuid.uuid4(),
                        "order_id": params[0],
                        "gateway": "razorpay",
                        "gateway_order_id": params[1],
                        "gateway_payment_id": None,
                        "amount_inr": Decimal(str(params[2])),
                        "status": "initiated",
                        "signature_verified": False,
                    }
                )
            elif "'failed'" in norm:
                gw, gw_ord, gw_pay = params[1], params[2], params[3]
                if not any(
                    p["gateway"] == gw and p["gateway_payment_id"] == gw_pay
                    for p in self.state.payments
                ):
                    self.state.payments.append(
                        {
                            "id": uuid.uuid4(),
                            "order_id": params[0],
                            "gateway": gw,
                            "gateway_order_id": gw_ord,
                            "gateway_payment_id": gw_pay,
                            "amount_inr": Decimal(str(params[4])),
                            "status": "failed",
                            "signature_verified": False,
                            "failure_reason": params[5],
                        }
                    )
            elif "'captured'" in norm:
                gw, gw_ord, gw_pay = params[1], params[2], params[3]
                existing = next(
                    (
                        p
                        for p in self.state.payments
                        if p["gateway"] == gw and p["gateway_payment_id"] == gw_pay
                    ),
                    None,
                )
                if existing:
                    existing["status"] = "captured"
                    existing["signature_verified"] = True
                else:
                    self.state.payments.append(
                        {
                            "id": uuid.uuid4(),
                            "order_id": params[0],
                            "gateway": gw,
                            "gateway_order_id": gw_ord,
                            "gateway_payment_id": gw_pay,
                            "amount_inr": Decimal(str(params[4])),
                            "status": "captured",
                            "signature_verified": True,
                        }
                    )
            return

        if norm.startswith("INSERT INTO public.enquiries"):
            eid = uuid.uuid4()
            row = {
                "id": eid,
                "customer_id": params[0],
                "name": params[1],
                "phone": params[2],
                "email": params[3],
                "message": params[4],
                "created_at": datetime.now(timezone.utc),
            }
            self.state.enquiries[eid] = row
            self._rows = [dict(row)]
            return

        if norm.startswith("INSERT INTO public.enquiry_products"):
            pair = (params[0], params[1])
            if pair not in self.state.enquiry_products:
                self.state.enquiry_products.append(pair)
            return

        if "FROM public.enquiries e LEFT JOIN public.enquiry_products ep" in norm:
            enquiries = sorted(
                self.state.enquiries.values(), key=lambda e: e["created_at"], reverse=True
            )
            out = []
            for e in enquiries[:500]:
                row = dict(e)
                row["product_ids"] = [
                    str(pid) for (eid, pid) in self.state.enquiry_products if eid == e["id"]
                ]
                out.append(row)
            self._rows = out
            return

        if norm.startswith("INSERT INTO public.newsletter_subscribers"):
            email = params[0]
            if email not in self.state.newsletter_subscribers:
                self.state.newsletter_subscribers[email] = {
                    "id": uuid.uuid4(),
                    "email": email,
                    "created_at": datetime.now(timezone.utc),
                }
            return

        raise AssertionError(f"Unhandled SQL in FakePgCursor: {norm}")


class FakePgConnection:
    def __init__(self, state: InMemoryPostgresState):
        self.state = state

    def cursor(self):
        return FakePgCursor(self.state)

    @asynccontextmanager
    async def transaction(self):
        snap = self.state.snapshot()
        try:
            yield
        except Exception:
            self.state.restore(snap)
            raise


class FakeAsyncPgPool:
    def __init__(self):
        self.state = InMemoryPostgresState()
        self.opened = False
        self.closed = False

    async def open(self, wait=True, timeout=5.0):
        self.opened = True

    async def close(self):
        self.closed = True

    @asynccontextmanager
    async def connection(self):
        yield FakePgConnection(self.state)


@pytest.fixture
def pg_client_and_server(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("MONGO_URL", "")
    monkeypatch.setenv("ADMIN_USER", "pg-admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "pg-strong-pass-123")
    monkeypatch.setenv("ADMIN_JWT_SECRET", "pg-unit-test-jwt-secret-key-32-bytes")
    monkeypatch.setenv("ADMIN_TOKEN_TTL_HOURS", "24")
    monkeypatch.setenv("WHATSAPP_NUMBER", "919451588774")
    monkeypatch.setenv("RAZORPAY_KEY_ID", "")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "")
    monkeypatch.setenv("CORS_ORIGINS", "https://vibs-saree.vercel.app/")

    import server
    from db.postgres import PostgresRepository

    importlib.reload(server)
    server.rate_limiter.reset()
    fake_pool = FakeAsyncPgPool()
    server.repo = PostgresRepository("postgresql://fake", pool=fake_pool)
    server.db = None
    server.client = None

    with TestClient(server.app) as test_client:
        yield test_client, server, fake_pool


def test_backend_selection_database_url_vs_mongo_url(monkeypatch):
    import server
    from db.mongo import MongoRepository
    from db.postgres import PostgresRepository

    # DATABASE_URL selects PostgresRepository
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
    )
    monkeypatch.setenv("MONGO_URL", "mongodb://localhost:27017")
    importlib.reload(server)
    assert isinstance(server.repo, PostgresRepository)
    assert server.db is None

    # Empty DATABASE_URL + MONGO_URL falls back to MongoRepository
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("MONGO_URL", "mongodb://localhost:27017")
    importlib.reload(server)
    assert isinstance(server.repo, MongoRepository)
    assert server.db is not None
    if server.client is not None:
        server.client.close()


def test_dsn_sslmode_and_supavisor_pool_kwargs():
    from db.postgres import build_pool_kwargs, normalize_postgres_dsn

    remote = normalize_postgres_dsn(
        "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
    )
    assert "sslmode=require" in remote

    already_ssl = normalize_postgres_dsn(
        "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=verify-full"
    )
    assert "sslmode=verify-full" in already_ssl
    assert "sslmode=require" not in already_ssl

    local = normalize_postgres_dsn("postgresql://postgres:pw@localhost:5432/vibs")
    assert "sslmode=" not in local

    kwargs = build_pool_kwargs()
    assert kwargs["prepare_threshold"] is None
    assert kwargs["connect_timeout"] == 5
    assert "statement_timeout=10000" in kwargs["options"]
    assert "idle_in_transaction_session_timeout=15000" in kwargs["options"]


def test_pg_health_config_and_advisory_locked_seed(pg_client_and_server):
    client, _, fake_pool = pg_client_and_server

    assert len(fake_pool.state.advisory_locks_acquired) == 1
    assert len(fake_pool.state.products) == 8
    assert len(fake_pool.state.product_images) >= 8

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "database": "connected"}

    products = client.get("/api/products").json()
    assert len(products) == 8
    assert all(isinstance(p["price"], int) for p in products)
    assert all(isinstance(p["images"], list) and len(p["images"]) >= 1 for p in products)

    featured = client.get("/api/products", params={"featured": "true"}).json()
    assert len(featured) == 4

    bridal = client.get("/api/products", params={"occasion": "Bridal"}).json()
    assert len(bridal) == 3

    # Invalid UUID returns 404 (not 500)
    assert client.get("/api/products/not-a-valid-uuid").status_code == 404


def test_pg_admin_jwt_and_product_crud_with_images(pg_client_and_server):
    client, _, _ = pg_client_and_server
    login = client.post(
        "/api/admin/login",
        json={"username": "pg-admin", "password": "pg-strong-pass-123"},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['token']}"}

    created = client.post(
        "/api/products",
        headers=headers,
        json={
            "name": "Kashi Moonlit Tissue",
            "weave": "Tissue",
            "color": "Ivory",
            "occasion": "Reception",
            "price": 72000,
            "short_description": "Luminous zari tissue.",
            "fabric_story": "Handwoven in Varanasi.",
            "images": ["https://example.com/a.jpg", "https://example.com/b.jpg"],
            "featured": True,
            "in_stock": True,
        },
    )
    assert created.status_code == 200
    body = created.json()
    pid = body["id"]
    assert body["images"] == ["https://example.com/a.jpg", "https://example.com/b.jpg"]
    assert body["price"] == 72000

    # Replace images + update price
    updated = client.put(
        f"/api/products/{pid}",
        headers=headers,
        json={"price": 75000, "images": ["https://example.com/c.jpg"]},
    )
    assert updated.status_code == 200
    assert updated.json()["price"] == 75000
    assert updated.json()["images"] == ["https://example.com/c.jpg"]

    # Delete product cascades images
    deleted = client.delete(f"/api/products/{pid}", headers=headers)
    assert deleted.status_code == 200
    assert client.get(f"/api/products/{pid}").status_code == 404


def test_pg_transactional_order_validation_and_gateway_failure(pg_client_and_server):
    client, server, fake_pool = pg_client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_pg_101"}
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_pg"

    product = next(iter(fake_pool.state.products.values()))
    pid = str(product["id"])
    true_price = int(product["price_inr"])

    # Client attempts price tampering (price=1) and duplicate lines totaling qty=2
    res = client.post(
        "/api/orders/create",
        json={
            "items": [
                {"product_id": pid, "name": "Tampered", "price": 1, "qty": 1},
                {"product_id": pid, "name": "Tampered", "price": 1, "qty": 1},
            ],
            "customer_name": "Ananya",
            "customer_email": "Ananya@Example.com",
            "customer_phone": "+919876543210",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["order_id"] == "order_pg_101"
    assert data["amount_paise"] == true_price * 2 * 100
    assert any("ORDER BY id ASC FOR UPDATE" in q for q in fake_pool.state.for_update_queries)
    assert len(fake_pool.state.customers) == 1
    assert len(fake_pool.state.payments) == 1
    assert fake_pool.state.payments[0]["status"] == "initiated"

    # Insufficient stock rejected (seeded stock_quantity = 5, asking for 6)
    over_stock = client.post(
        "/api/orders/create",
        json={"items": [{"product_id": pid, "name": product["name"], "price": true_price, "qty": 6}]},
    )
    assert over_stock.status_code == 400
    assert "Insufficient stock" in over_stock.json()["detail"]

    # Invalid UUID product_id rejected with 400
    bad_id = client.post(
        "/api/orders/create",
        json={"items": [{"product_id": "bad-id", "name": "X", "price": 100, "qty": 1}]},
    )
    assert bad_id.status_code == 400

    # Gateway failure marks local order failed and returns 502
    mock_rz.order.create.side_effect = RuntimeError("Gateway timeout")
    gw_fail = client.post(
        "/api/orders/create",
        json={"items": [{"product_id": pid, "name": product["name"], "price": true_price, "qty": 1}]},
    )
    assert gw_fail.status_code == 502
    failed_orders = [o for o in fake_pool.state.orders.values() if o["status"] == "failed"]
    assert len(failed_orders) == 1


def test_pg_verify_order_and_paid_immutability(pg_client_and_server):
    client, server, fake_pool = pg_client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_pg_paid"}
    mock_rz.utility.verify_payment_signature.return_value = None
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_pg"

    product = next(iter(fake_pool.state.products.values()))
    create = client.post(
        "/api/orders/create",
        json={
            "items": [
                {
                    "product_id": str(product["id"]),
                    "name": product["name"],
                    "price": int(product["price_inr"]),
                    "qty": 1,
                }
            ]
        },
    )
    assert create.status_code == 200

    ok = client.post(
        "/api/orders/verify",
        json={
            "razorpay_order_id": "order_pg_paid",
            "razorpay_payment_id": "pay_pg_legit",
            "razorpay_signature": "sig_ok",
        },
    )
    assert ok.status_code == 200
    order = next(iter(fake_pool.state.orders.values()))
    assert order["status"] == "paid"
    assert order["gateway_payment_id"] == "pay_pg_legit"

    # Subsequent forged verification MUST fail with 400 and NEVER downgrade the paid order
    mock_rz.utility.verify_payment_signature.side_effect = ValueError("bad sig")
    bad = client.post(
        "/api/orders/verify",
        json={
            "razorpay_order_id": "order_pg_paid",
            "razorpay_payment_id": "pay_pg_forged",
            "razorpay_signature": "sig_bad",
        },
    )
    assert bad.status_code == 400
    assert order["status"] == "paid"
    assert order["gateway_payment_id"] == "pay_pg_legit"

    # Admin GET /api/orders returns exact OrderRecord contract
    login = client.post(
        "/api/admin/login",
        json={"username": "pg-admin", "password": "pg-strong-pass-123"},
    )
    orders_res = client.get(
        "/api/orders", headers={"Authorization": f"Bearer {login.json()['token']}"}
    )
    assert orders_res.status_code == 200
    orders = orders_res.json()
    assert len(orders) == 1
    assert orders[0]["razorpay_order_id"] == "order_pg_paid"
    assert orders[0]["razorpay_payment_id"] == "pay_pg_legit"
    assert orders[0]["status"] == "paid"
    assert len(orders[0]["items"]) == 1


def test_pg_enquiries_and_case_insensitive_newsletter(pg_client_and_server):
    client, _, fake_pool = pg_client_and_server
    product = next(iter(fake_pool.state.products.values()))

    enq = client.post(
        "/api/enquiries",
        json={
            "name": "Kavya",
            "phone": "+919800000001",
            "email": "Kavya@Example.com",
            "message": "Interested in bridal silk",
            "product_ids": [str(product["id"]), "not-a-uuid"],
        },
    )
    assert enq.status_code == 200
    assert enq.json()["product_ids"] == [str(product["id"])]

    login = client.post(
        "/api/admin/login",
        json={"username": "pg-admin", "password": "pg-strong-pass-123"},
    )
    inbox = client.get(
        "/api/enquiries", headers={"Authorization": f"Bearer {login.json()['token']}"}
    )
    assert inbox.status_code == 200
    assert len(inbox.json()) == 1
    assert inbox.json()[0]["product_ids"] == [str(product["id"])]

    # Case-insensitive idempotent newsletter signup
    assert client.post("/api/newsletter", json={"email": "Meera@Example.com"}).status_code == 200
    assert client.post("/api/newsletter", json={"email": "meera@example.com"}).status_code == 200
    assert len(fake_pool.state.newsletter_subscribers) == 1
    assert "meera@example.com" in fake_pool.state.newsletter_subscribers


def test_pg_order_queries_filter_by_payment_gateway(pg_client_and_server):
    client, server, fake_pool = pg_client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_shared_id"}
    mock_rz.utility.verify_payment_signature.return_value = None
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_pg"

    # Seed a Cashfree order with the same gateway_order_id to confirm gateway isolation
    cf_oid = uuid.uuid4()
    fake_pool.state.orders[cf_oid] = {
        "id": cf_oid,
        "order_number": "vibs-cf-001",
        "customer_id": None,
        "payment_gateway": "cashfree",
        "gateway_order_id": "order_shared_id",
        "gateway_payment_id": None,
        "amount_inr": Decimal("50000"),
        "currency": "INR",
        "status": "created",
        "customer_name": "",
        "customer_email": "",
        "customer_phone": "",
        "paid_at": None,
        "created_at": datetime.now(timezone.utc),
    }

    # Before a Razorpay order exists, Razorpay verify MUST return 404 (not match Cashfree row)
    not_found = client.post(
        "/api/orders/verify",
        json={
            "razorpay_order_id": "order_shared_id",
            "razorpay_payment_id": "pay_rz_1",
            "razorpay_signature": "sig_1",
        },
    )
    assert not_found.status_code == 404
    assert fake_pool.state.orders[cf_oid]["status"] == "created"

    # Create Razorpay order with same gateway_order_id and test both failed and succeeded paths
    product = next(iter(fake_pool.state.products.values()))
    assert (
        client.post(
            "/api/orders/create",
            json={
                "items": [
                    {
                        "product_id": str(product["id"]),
                        "name": product["name"],
                        "price": int(product["price_inr"]),
                        "qty": 1,
                    }
                ]
            },
        ).status_code
        == 200
    )

    mock_rz.utility.verify_payment_signature.side_effect = ValueError("bad sig")
    assert (
        client.post(
            "/api/orders/verify",
            json={
                "razorpay_order_id": "order_shared_id",
                "razorpay_payment_id": "pay_rz_bad",
                "razorpay_signature": "sig_bad",
            },
        ).status_code
        == 400
    )
    assert fake_pool.state.orders[cf_oid]["status"] == "created"

    mock_rz.utility.verify_payment_signature.side_effect = None
    assert (
        client.post(
            "/api/orders/verify",
            json={
                "razorpay_order_id": "order_shared_id",
                "razorpay_payment_id": "pay_rz_good",
                "razorpay_signature": "sig_good",
            },
        ).status_code
        == 200
    )
    assert fake_pool.state.orders[cf_oid]["status"] == "created"

    # Confirm every order lookup/lock SELECT query used the composite index predicate
    gateway_selects = [
        q
        for q in fake_pool.state.executed_sql
        if q.startswith("SELECT ") and "gateway_order_id = %s" in q
    ]
    assert len(gateway_selects) == 5
    assert all("payment_gateway = %s AND gateway_order_id = %s" in q for q in gateway_selects)


def test_pg_invalid_short_email_rejected_cleanly(pg_client_and_server):
    import asyncio
    from db.base import ValidationError

    client, server, fake_pool = pg_client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_email_ok"}
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_pg"

    product = next(iter(fake_pool.state.products.values()))
    base_item = {
        "product_id": str(product["id"]),
        "name": product["name"],
        "price": int(product["price_inr"]),
        "qty": 1,
    }

    # Short/malformed emails rejected with 422 (never 500 CheckViolation)
    for bad_email in ["-", "a@b", "x", "not-an-email"]:
        r_order = client.post(
            "/api/orders/create",
            json={"items": [base_item], "customer_email": bad_email},
        )
        assert r_order.status_code == 422

        r_enq = client.post(
            "/api/enquiries",
            json={
                "name": "Test User",
                "phone": "+919800000002",
                "email": bad_email,
                "message": "Hello",
            },
        )
        assert r_enq.status_code == 422

    # Empty / whitespace-only / omitted emails remain accepted
    assert (
        client.post(
            "/api/orders/create",
            json={"items": [base_item], "customer_email": "   "},
        ).status_code
        == 200
    )
    enq_blank = client.post(
        "/api/enquiries",
        json={
            "name": "Blank Email",
            "phone": "+919800000003",
            "email": "   ",
            "message": "No email provided",
        },
    )
    assert enq_blank.status_code == 200
    assert enq_blank.json()["email"] is None

    # Repository-level defense-in-depth raises ValidationError (never DB CheckViolation)
    with pytest.raises(ValidationError):
        asyncio.run(
            server.repo.create_enquiry(
                {
                    "name": "Direct Call",
                    "phone": "+919800000004",
                    "email": "a@b",
                    "message": "Direct invalid email",
                    "product_ids": [],
                }
            )
        )


def test_pg_stock_synchronization_on_in_stock_toggle(pg_client_and_server):
    client, server, fake_pool = pg_client_and_server
    mock_rz = MagicMock()
    mock_rz.order.create.return_value = {"id": "order_stock_ok"}
    server.razorpay_client = mock_rz
    server.RAZORPAY_KEY_ID = "rzp_test_pg"

    login = client.post(
        "/api/admin/login",
        json={"username": "pg-admin", "password": "pg-strong-pass-123"},
    )
    headers = {"Authorization": f"Bearer {login.json()['token']}"}

    # 1. Create an out-of-stock product -> stock_quantity is 0 and ordering fails with 400
    created = client.post(
        "/api/products",
        headers=headers,
        json={
            "name": "Heirloom Restock Test",
            "weave": "Katan",
            "color": "Crimson",
            "occasion": "Bridal",
            "price": 85000,
            "short_description": "Test saree",
            "fabric_story": "Story",
            "images": ["https://example.com/saree.jpg"],
            "featured": False,
            "in_stock": False,
        },
    )
    assert created.status_code == 200
    pid = created.json()["id"]
    pid_uuid = uuid.UUID(pid)
    assert fake_pool.state.products[pid_uuid]["stock_quantity"] == 0

    oos_order = client.post(
        "/api/orders/create",
        json={
            "items": [
                {"product_id": pid, "name": "Heirloom Restock Test", "price": 85000, "qty": 1}
            ]
        },
    )
    assert oos_order.status_code == 400
    assert "out of stock" in oos_order.json()["detail"].lower()

    # 2. Mark in_stock=True -> stock_quantity synchronizes to positive (>0) and ordering succeeds
    restocked = client.put(f"/api/products/{pid}", headers=headers, json={"in_stock": True})
    assert restocked.status_code == 200
    assert restocked.json()["in_stock"] is True
    assert fake_pool.state.products[pid_uuid]["stock_quantity"] > 0

    ok_order = client.post(
        "/api/orders/create",
        json={
            "items": [
                {"product_id": pid, "name": "Heirloom Restock Test", "price": 85000, "qty": 1}
            ]
        },
    )
    assert ok_order.status_code == 200

    # 3. Updating in_stock=True while stock_quantity is already positive (e.g., 3) preserves it
    fake_pool.state.products[pid_uuid]["stock_quantity"] = 3
    keep_stock = client.put(
        f"/api/products/{pid}", headers=headers, json={"in_stock": True, "price": 86000}
    )
    assert keep_stock.status_code == 200
    assert fake_pool.state.products[pid_uuid]["stock_quantity"] == 3

    # 4. Toggling back to in_stock=False zeroes stock_quantity and blocks orders
    sold_out = client.put(f"/api/products/{pid}", headers=headers, json={"in_stock": False})
    assert sold_out.status_code == 200
    assert sold_out.json()["in_stock"] is False
    assert fake_pool.state.products[pid_uuid]["stock_quantity"] == 0

    blocked_again = client.post(
        "/api/orders/create",
        json={
            "items": [
                {"product_id": pid, "name": "Heirloom Restock Test", "price": 86000, "qty": 1}
            ]
        },
    )
    assert blocked_again.status_code == 400
    assert "out of stock" in blocked_again.json()["detail"].lower()


def test_pg_product_validation_rejects_blank_required_fields(pg_client_and_server):
    client, _, _ = pg_client_and_server
    login = client.post(
        "/api/admin/login",
        json={"username": "pg-admin", "password": "pg-strong-pass-123"},
    )
    headers = {"Authorization": f"Bearer {login.json()['token']}"}

    base = {
        "name": "Kashi Crimson",
        "weave": "Banarasi Silk",
        "color": "Crimson",
        "occasion": "Bridal",
        "price": 92000,
        "short_description": "Pure silk",
        "fabric_story": "Handwoven",
        "images": [],
        "featured": False,
        "in_stock": True,
    }

    for field in ("name", "weave", "color", "occasion"):
        for bad_val in ("", "   "):
            res = client.post("/api/products", headers=headers, json={**base, field: bad_val})
            assert res.status_code == 422

    created = client.post("/api/products", headers=headers, json=base)
    assert created.status_code == 200
    pid = created.json()["id"]

    for field in ("name", "weave", "color", "occasion"):
        for bad_val in ("", "   "):
            res = client.put(f"/api/products/{pid}", headers=headers, json={field: bad_val})
            assert res.status_code == 422

    # Valid update still works
    ok = client.put(f"/api/products/{pid}", headers=headers, json={"name": "  Kashi Royal  "})
    assert ok.status_code == 200
    assert ok.json()["name"] == "Kashi Royal"


@pytest.mark.skipif(
    not os.environ.get("TEST_DATABASE_URL"),
    reason="Set TEST_DATABASE_URL to run live Supabase PostgreSQL integration test",
)
def test_live_supabase_postgres_smoke(monkeypatch):
    """Opt-in smoke test against a real Supabase PostgreSQL database with 001_initial_vibs_schema applied."""
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    monkeypatch.setenv("MONGO_URL", "")
    monkeypatch.setenv("SEED_ON_STARTUP", "false")
    monkeypatch.setenv("ADMIN_USER", "live-test-admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "live-test-pass")
    monkeypatch.setenv("ADMIN_JWT_SECRET", "live-test-secret-32-bytes-minimum")

    import server

    importlib.reload(server)
    with TestClient(server.app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok", "database": "connected"}
        products = client.get("/api/products")
        assert products.status_code == 200
        assert isinstance(products.json(), list)
