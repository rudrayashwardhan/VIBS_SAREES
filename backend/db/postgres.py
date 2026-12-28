from __future__ import annotations

from datetime import datetime, timezone
import logging
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
import uuid

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool
from pydantic import EmailStr, TypeAdapter, ValidationError as PydanticValidationError

from db.base import NotFoundError, ValidationError

_EMAIL_ADAPTER = TypeAdapter(EmailStr)

logger = logging.getLogger("vibs_saree.postgres")

PG_POOL_MIN_SIZE = 2
PG_POOL_MAX_SIZE = 10
PG_POOL_TIMEOUT_SECONDS = 5.0
PG_CONNECT_TIMEOUT_SECONDS = 5
PG_STATEMENT_TIMEOUT_MS = 10000
PG_IDLE_IN_TX_TIMEOUT_MS = 15000
DEFAULT_SEED_STOCK_QUANTITY = 5

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", ""}

_UPDATABLE_PRODUCT_COLUMNS = {
    "name": "name",
    "weave": "weave",
    "color": "color",
    "occasion": "occasion",
    "price": "price_inr",
    "short_description": "short_description",
    "fabric_story": "fabric_story",
    "featured": "featured",
    "in_stock": "in_stock",
}

_PROTECTED_PAID_STATUSES = ("paid", "partially_refunded", "refunded")


def normalize_postgres_dsn(raw_dsn: str) -> str:
    """Enforce sslmode=require for non-local PostgreSQL connections if not explicitly set."""
    dsn = raw_dsn.strip()
    if not dsn:
        raise RuntimeError(
            "DATABASE_URL environment variable is required for PostgreSQL mode."
        )
    parts = urlsplit(dsn)
    host = (parts.hostname or "").lower()
    if host not in _LOCAL_HOSTS:
        query_items = dict(parse_qsl(parts.query, keep_blank_values=True))
        if "sslmode" not in query_items:
            query_items["sslmode"] = "require"
            dsn = urlunsplit(
                (
                    parts.scheme,
                    parts.netloc,
                    parts.path,
                    urlencode(query_items),
                    parts.fragment,
                )
            )
    return dsn


def _parse_uuid(value: str) -> Optional[uuid.UUID]:
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None


def _iso_utc(value: Any) -> str:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat()
    return str(value)


def _serialize_product_image(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(row["id"]),
        "product_id": str(row["product_id"]),
        "url": str(row["url"]),
        "storage_path": row.get("storage_path"),
        "alt_text": row.get("alt_text") or "",
        "sort_order": int(row["sort_order"]),
        "is_primary": bool(row["is_primary"]),
        "created_at": _iso_utc(row["created_at"]),
    }


def _serialize_product(row: Dict[str, Any]) -> Dict[str, Any]:
    images = row.get("images") or []
    return {
        "id": str(row["id"]),
        "name": row["name"],
        "weave": row["weave"],
        "color": row["color"],
        "occasion": row["occasion"],
        "price": int(row["price_inr"]),
        "short_description": row["short_description"],
        "fabric_story": row["fabric_story"],
        "images": [str(u) for u in images if u],
        "featured": bool(row["featured"]),
        "in_stock": bool(row["in_stock"]),
        "created_at": _iso_utc(row["created_at"]),
    }


def _serialize_order(row: Dict[str, Any]) -> Dict[str, Any]:
    raw_items = row.get("items") or []
    items = [
        {
            "product_id": str(it["product_id"]) if it.get("product_id") else "",
            "name": it["name"],
            "price": int(it["price"]),
            "qty": int(it["qty"]),
        }
        for it in raw_items
    ]
    return {
        "id": str(row["id"]),
        "razorpay_order_id": row["gateway_order_id"] or row["order_number"],
        "razorpay_payment_id": row.get("gateway_payment_id"),
        "amount_inr": int(row["amount_inr"]),
        "status": row["status"],
        "items": items,
        "customer_name": row.get("customer_name") or "",
        "customer_email": row.get("customer_email") or "",
        "customer_phone": row.get("customer_phone") or "",
        "created_at": _iso_utc(row["created_at"]),
    }


def _serialize_enquiry(row: Dict[str, Any]) -> Dict[str, Any]:
    product_ids = row.get("product_ids") or []
    return {
        "id": str(row["id"]),
        "name": row["name"],
        "phone": row["phone"],
        "email": row.get("email"),
        "message": row["message"],
        "product_ids": [str(pid) for pid in product_ids if pid],
        "created_at": _iso_utc(row["created_at"]),
    }


def build_pool_kwargs() -> Dict[str, Any]:
    """Connection kwargs safe for both Supavisor Session (:5432) and Transaction (:6543) modes."""
    return {
        "row_factory": dict_row,
        "connect_timeout": PG_CONNECT_TIMEOUT_SECONDS,
        "prepare_threshold": None,
        "options": (
            f"-c statement_timeout={PG_STATEMENT_TIMEOUT_MS} "
            f"-c idle_in_transaction_session_timeout={PG_IDLE_IN_TX_TIMEOUT_MS}"
        ),
    }


class PostgresRepository:
    """Async PostgreSQL repository backed by psycopg 3 AsyncConnectionPool."""

    def __init__(
        self,
        dsn: str,
        *,
        pool: Optional[Any] = None,
        min_size: int = PG_POOL_MIN_SIZE,
        max_size: int = PG_POOL_MAX_SIZE,
        timeout: float = PG_POOL_TIMEOUT_SECONDS,
    ):
        self._dsn = normalize_postgres_dsn(dsn) if pool is None else dsn
        self._pool = pool
        self._external_pool = pool is not None
        self._min_size = min_size
        self._max_size = max_size
        self._timeout = timeout

    def _ensure_pool(self) -> Any:
        if self._pool is None:
            self._pool = AsyncConnectionPool(
                conninfo=self._dsn,
                open=False,
                min_size=self._min_size,
                max_size=self._max_size,
                timeout=self._timeout,
                kwargs=build_pool_kwargs(),
            )
        return self._pool

    async def startup(self, seed_products: List[Dict[str, Any]], seed_on_startup: bool) -> None:
        pool = self._ensure_pool()
        if not self._external_pool:
            await pool.open(wait=True, timeout=self._timeout)

        try:
            async with pool.connection() as conn:
                async with conn.transaction():
                    async with conn.cursor() as cur:
                        await cur.execute("SELECT 1")
                        if not seed_on_startup:
                            return
                        # Advisory transaction lock prevents multi-worker duplicate seeding.
                        await cur.execute(
                            "SELECT pg_advisory_xact_lock(hashtext('vibs_seed_products'))"
                        )
                        await cur.execute("SELECT COUNT(*) AS cnt FROM public.products")
                        row = await cur.fetchone()
                        if row and int(row["cnt"]) > 0:
                            return

                        for product in seed_products:
                            await cur.execute(
                                """
                                INSERT INTO public.products (
                                    name, weave, color, occasion, price_inr,
                                    short_description, fabric_story, featured,
                                    in_stock, stock_quantity
                                )
                                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                                RETURNING id
                                """,
                                (
                                    product["name"],
                                    product["weave"],
                                    product["color"],
                                    product["occasion"],
                                    product["price"],
                                    product.get("short_description", ""),
                                    product.get("fabric_story", ""),
                                    bool(product.get("featured", False)),
                                    bool(product.get("in_stock", True)),
                                    int(product.get("stock_quantity", DEFAULT_SEED_STOCK_QUANTITY)),
                                ),
                            )
                            inserted = await cur.fetchone()
                            product_id = inserted["id"]
                            images = product.get("images") or []
                            for idx, img_url in enumerate(images):
                                await cur.execute(
                                    """
                                    INSERT INTO public.product_images (
                                        product_id, url, sort_order, is_primary
                                    )
                                    VALUES (%s, %s, %s, %s)
                                    """,
                                    (product_id, img_url, idx, idx == 0),
                                )
                        logger.info("Seeded %d products into PostgreSQL", len(seed_products))
        except Exception as exc:
            logger.error("PostgreSQL startup initialization failed: %s", exc)

    async def shutdown(self) -> None:
        if self._pool is not None and not self._external_pool:
            await self._pool.close()

    async def ping(self) -> None:
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute("SELECT 1")
                await cur.fetchone()

    async def list_products(
        self,
        *,
        weave: Optional[str] = None,
        occasion: Optional[str] = None,
        color: Optional[str] = None,
        featured: Optional[bool] = None,
    ) -> List[Dict[str, Any]]:
        clauses: List[str] = []
        params: List[Any] = []
        if weave:
            clauses.append("p.weave = %s")
            params.append(weave)
        if occasion:
            clauses.append("p.occasion = %s")
            params.append(occasion)
        if color:
            clauses.append("p.color = %s")
            params.append(color)
        if featured is not None:
            clauses.append("p.featured = %s")
            params.append(featured)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"""
            SELECT
                p.id, p.name, p.weave, p.color, p.occasion, p.price_inr,
                p.short_description, p.fabric_story, p.featured, p.in_stock, p.created_at,
                COALESCE(
                    array_agg(pi.url ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC)
                    FILTER (WHERE pi.url IS NOT NULL),
                    ARRAY[]::TEXT[]
                ) AS images
            FROM public.products p
            LEFT JOIN public.product_images pi ON pi.product_id = p.id
            {where_sql}
            GROUP BY p.id
            ORDER BY p.created_at DESC
            LIMIT 500
        """
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(sql, params)
                rows = await cur.fetchall()
        return [_serialize_product(r) for r in rows]

    async def get_product(self, product_id: str) -> Optional[Dict[str, Any]]:
        parsed_id = _parse_uuid(product_id)
        if parsed_id is None:
            return None

        sql = """
            SELECT
                p.id, p.name, p.weave, p.color, p.occasion, p.price_inr,
                p.short_description, p.fabric_story, p.featured, p.in_stock, p.created_at,
                COALESCE(
                    array_agg(pi.url ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC)
                    FILTER (WHERE pi.url IS NOT NULL),
                    ARRAY[]::TEXT[]
                ) AS images
            FROM public.products p
            LEFT JOIN public.product_images pi ON pi.product_id = p.id
            WHERE p.id = %s
            GROUP BY p.id
        """
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(sql, (parsed_id,))
                row = await cur.fetchone()
        return _serialize_product(row) if row else None

    async def create_product(self, data: Dict[str, Any]) -> Dict[str, Any]:
        images = [u.strip() for u in (data.get("images") or []) if u and u.strip()]
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.products (
                            name, weave, color, occasion, price_inr,
                            short_description, fabric_story, featured, in_stock, stock_quantity
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        RETURNING id, name, weave, color, occasion, price_inr,
                                  short_description, fabric_story, featured, in_stock, created_at
                        """,
                        (
                            data["name"],
                            data["weave"],
                            data["color"],
                            data["occasion"],
                            data["price"],
                            data.get("short_description", ""),
                            data.get("fabric_story", ""),
                            bool(data.get("featured", False)),
                            bool(data.get("in_stock", True)),
                            DEFAULT_SEED_STOCK_QUANTITY if data.get("in_stock", True) else 0,
                        ),
                    )
                    row = await cur.fetchone()
                    for idx, img_url in enumerate(images):
                        await cur.execute(
                            """
                            INSERT INTO public.product_images (
                                product_id, url, sort_order, is_primary
                            )
                            VALUES (%s, %s, %s, %s)
                            """,
                            (row["id"], img_url, idx, idx == 0),
                        )
                    row["images"] = images
        return _serialize_product(row)

    async def update_product(
        self, product_id: str, updates: Dict[str, Any]
    ) -> Optional[Dict[str, Any]]:
        parsed_id = _parse_uuid(product_id)
        if parsed_id is None:
            return None

        set_clauses: List[str] = []
        params: List[Any] = []
        for field, col in _UPDATABLE_PRODUCT_COLUMNS.items():
            if field in updates:
                set_clauses.append(f"{col} = %s")
                params.append(updates[field])

        if "in_stock" in updates:
            if updates["in_stock"]:
                set_clauses.append(
                    "stock_quantity = CASE WHEN stock_quantity <= 0 THEN %s ELSE stock_quantity END"
                )
                params.append(DEFAULT_SEED_STOCK_QUANTITY)
            else:
                set_clauses.append("stock_quantity = %s")
                params.append(0)

        has_images = "images" in updates
        images = (
            [u.strip() for u in (updates["images"] or []) if u and u.strip()]
            if has_images
            else None
        )

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    if set_clauses:
                        params.append(parsed_id)
                        await cur.execute(
                            f"UPDATE public.products SET {', '.join(set_clauses)} WHERE id = %s RETURNING id",
                            params,
                        )
                        updated = await cur.fetchone()
                        if not updated:
                            return None
                    else:
                        await cur.execute(
                            "SELECT id FROM public.products WHERE id = %s FOR UPDATE",
                            (parsed_id,),
                        )
                        if not await cur.fetchone():
                            return None

                    if has_images and images is not None:
                        await cur.execute(
                            "DELETE FROM public.product_images WHERE product_id = %s",
                            (parsed_id,),
                        )
                        for idx, img_url in enumerate(images):
                            await cur.execute(
                                """
                                INSERT INTO public.product_images (
                                    product_id, url, sort_order, is_primary
                                )
                                VALUES (%s, %s, %s, %s)
                                """,
                                (parsed_id, img_url, idx, idx == 0),
                            )

                    await cur.execute(
                        """
                        SELECT
                            p.id, p.name, p.weave, p.color, p.occasion, p.price_inr,
                            p.short_description, p.fabric_story, p.featured, p.in_stock, p.created_at,
                            COALESCE(
                                array_agg(pi.url ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC)
                                FILTER (WHERE pi.url IS NOT NULL),
                                ARRAY[]::TEXT[]
                            ) AS images
                        FROM public.products p
                        LEFT JOIN public.product_images pi ON pi.product_id = p.id
                        WHERE p.id = %s
                        GROUP BY p.id
                        """,
                        (parsed_id,),
                    )
                    row = await cur.fetchone()
        return _serialize_product(row) if row else None

    async def delete_product(self, product_id: str) -> bool:
        parsed_id = _parse_uuid(product_id)
        if parsed_id is None:
            return False

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        "DELETE FROM public.products WHERE id = %s RETURNING id",
                        (parsed_id,),
                    )
                    return (await cur.fetchone()) is not None

    async def _fetch_product_images_in_cur(
        self, cur: Any, product_uuid: uuid.UUID
    ) -> List[Dict[str, Any]]:
        await cur.execute(
            """
            SELECT id, product_id, url, storage_path, alt_text, sort_order, is_primary, created_at
            FROM public.product_images
            WHERE product_id = %s
            ORDER BY is_primary DESC, sort_order ASC, created_at ASC
            """,
            (product_uuid,),
        )
        rows = await cur.fetchall()
        return [_serialize_product_image(r) for r in rows]

    async def list_product_images(self, product_id: str) -> Optional[List[Dict[str, Any]]]:
        parsed_id = _parse_uuid(product_id)
        if parsed_id is None:
            return None

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT id FROM public.products WHERE id = %s",
                    (parsed_id,),
                )
                if not await cur.fetchone():
                    return None
                return await self._fetch_product_images_in_cur(cur, parsed_id)

    async def get_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[Dict[str, Any]]:
        parsed_pid = _parse_uuid(product_id)
        parsed_iid = _parse_uuid(image_id)
        if parsed_pid is None or parsed_iid is None:
            return None

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT id, product_id, url, storage_path, alt_text, sort_order, is_primary, created_at
                    FROM public.product_images
                    WHERE id = %s AND product_id = %s
                    """,
                    (parsed_iid, parsed_pid),
                )
                row = await cur.fetchone()
        return _serialize_product_image(row) if row else None

    async def add_product_images(
        self,
        product_id: str,
        images: List[Dict[str, Any]],
        *,
        primary_index: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        parsed_pid = _parse_uuid(product_id)
        if parsed_pid is None:
            raise NotFoundError("Product not found")
        if not images:
            raise ValidationError("No images provided")
        if primary_index is not None and (primary_index < 0 or primary_index >= len(images)):
            raise ValidationError("Invalid primary image index")

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT id FROM public.products WHERE id = %s FOR UPDATE",
                        (parsed_pid,),
                    )
                    if not await cur.fetchone():
                        raise NotFoundError("Product not found")

                    existing = await self._fetch_product_images_in_cur(cur, parsed_pid)
                    has_existing_primary = any(img["is_primary"] for img in existing)
                    next_sort = (
                        max((img["sort_order"] for img in existing), default=-1) + 1
                    )

                    if primary_index is not None and has_existing_primary:
                        await cur.execute(
                            """
                            UPDATE public.product_images
                            SET is_primary = FALSE
                            WHERE product_id = %s AND is_primary = TRUE
                            """,
                            (parsed_pid,),
                        )

                    effective_primary = (
                        primary_index
                        if primary_index is not None
                        else (0 if not has_existing_primary else None)
                    )

                    for idx, img in enumerate(images):
                        await cur.execute(
                            """
                            INSERT INTO public.product_images (
                                product_id, url, storage_path, alt_text, sort_order, is_primary
                            )
                            VALUES (%s, %s, %s, %s, %s, %s)
                            """,
                            (
                                parsed_pid,
                                img["url"],
                                img.get("storage_path"),
                                img.get("alt_text") or "",
                                next_sort + idx,
                                effective_primary == idx,
                            ),
                        )

                    return await self._fetch_product_images_in_cur(cur, parsed_pid)

    async def set_primary_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[List[Dict[str, Any]]]:
        parsed_pid = _parse_uuid(product_id)
        parsed_iid = _parse_uuid(image_id)
        if parsed_pid is None or parsed_iid is None:
            return None

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id
                        FROM public.product_images
                        WHERE id = %s AND product_id = %s
                        FOR UPDATE
                        """,
                        (parsed_iid, parsed_pid),
                    )
                    if not await cur.fetchone():
                        return None

                    await cur.execute(
                        """
                        UPDATE public.product_images
                        SET is_primary = FALSE
                        WHERE product_id = %s AND is_primary = TRUE
                        """,
                        (parsed_pid,),
                    )
                    await cur.execute(
                        """
                        UPDATE public.product_images
                        SET is_primary = TRUE
                        WHERE id = %s AND product_id = %s
                        """,
                        (parsed_iid, parsed_pid),
                    )
                    return await self._fetch_product_images_in_cur(cur, parsed_pid)

    async def delete_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[List[Dict[str, Any]]]:
        parsed_pid = _parse_uuid(product_id)
        parsed_iid = _parse_uuid(image_id)
        if parsed_pid is None or parsed_iid is None:
            return None

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        DELETE FROM public.product_images
                        WHERE id = %s AND product_id = %s
                        RETURNING is_primary
                        """,
                        (parsed_iid, parsed_pid),
                    )
                    deleted = await cur.fetchone()
                    if not deleted:
                        return None

                    remaining = await self._fetch_product_images_in_cur(cur, parsed_pid)
                    if deleted["is_primary"] and remaining:
                        next_primary_id = uuid.UUID(remaining[0]["id"])
                        await cur.execute(
                            """
                            UPDATE public.product_images
                            SET is_primary = TRUE
                            WHERE id = %s AND product_id = %s
                            """,
                            (next_primary_id, parsed_pid),
                        )
                        remaining = await self._fetch_product_images_in_cur(cur, parsed_pid)
                    return remaining

    async def prepare_order(
        self,
        *,
        items: List[Dict[str, Any]],
        receipt: str,
        customer_name: str,
        customer_email: str,
        customer_phone: str,
    ) -> Dict[str, Any]:
        # Validate UUIDs and aggregate requested quantity per product_id before locking.
        requested_qty: Dict[uuid.UUID, int] = {}
        ordered_product_ids: List[uuid.UUID] = []
        for item in items:
            pid = _parse_uuid(item["product_id"])
            if pid is None:
                raise ValidationError(f"Product not found: {item['product_id']}")
            qty = int(item["qty"])
            if qty < 1:
                raise ValidationError("Item quantity must be at least 1")
            if pid not in requested_qty:
                ordered_product_ids.append(pid)
                requested_qty[pid] = 0
            requested_qty[pid] += qty

        unique_ids = sorted(requested_qty.keys())
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    # Lock product rows in deterministic UUID order to prevent deadlocks.
                    await cur.execute(
                        """
                        SELECT id, name, price_inr, in_stock, stock_quantity
                        FROM public.products
                        WHERE id = ANY(%s::uuid[])
                        ORDER BY id ASC
                        FOR UPDATE
                        """,
                        (unique_ids,),
                    )
                    rows = await cur.fetchall()
                    products_by_id = {uuid.UUID(str(r["id"])): r for r in rows}

                    verified_items: List[Dict[str, Any]] = []
                    amount_inr = 0
                    for pid in ordered_product_ids:
                        product = products_by_id.get(pid)
                        if not product:
                            raise ValidationError(f"Product not found: {pid}")
                        if not product["in_stock"] or int(product["stock_quantity"]) <= 0:
                            raise ValidationError(
                                f"Product is currently out of stock: {product['name']}"
                            )
                        total_qty = requested_qty[pid]
                        if int(product["stock_quantity"]) < total_qty:
                            raise ValidationError(
                                f"Insufficient stock for product: {product['name']}"
                            )
                        authoritative_price = int(product["price_inr"])
                        if authoritative_price <= 0:
                            raise ValidationError(
                                f"Invalid price configured for product: {product['name']}"
                            )
                        verified_items.append(
                            {
                                "product_id": str(pid),
                                "name": product["name"],
                                "price": authoritative_price,
                                "qty": total_qty,
                            }
                        )
                        amount_inr += authoritative_price * total_qty

                    customer_id = await self._upsert_customer_in_tx(
                        cur,
                        name=customer_name,
                        email=customer_email,
                        phone=customer_phone,
                    )

                    await cur.execute(
                        """
                        INSERT INTO public.orders (
                            order_number, customer_id, payment_gateway,
                            amount_inr, currency, status,
                            customer_name, customer_email, customer_phone
                        )
                        VALUES (%s, %s, 'razorpay', %s, 'INR', 'created', %s, %s, %s)
                        RETURNING id
                        """,
                        (
                            receipt,
                            customer_id,
                            amount_inr,
                            customer_name,
                            customer_email,
                            customer_phone,
                        ),
                    )
                    order_row = await cur.fetchone()
                    local_order_id = str(order_row["id"])

                    for v_item in verified_items:
                        await cur.execute(
                            """
                            INSERT INTO public.order_items (
                                order_id, product_id, product_name, unit_price_inr, quantity
                            )
                            VALUES (%s, %s, %s, %s, %s)
                            """,
                            (
                                order_row["id"],
                                uuid.UUID(v_item["product_id"]),
                                v_item["name"],
                                v_item["price"],
                                v_item["qty"],
                            ),
                        )

        return {
            "local_order_id": local_order_id,
            "amount_inr": amount_inr,
            "verified_items": verified_items,
        }

    async def _upsert_customer_in_tx(
        self,
        cur: Any,
        *,
        name: str,
        email: str,
        phone: str,
    ) -> Optional[uuid.UUID]:
        raw_email = email.strip() if email else ""
        clean_email: Optional[str] = None
        if raw_email:
            try:
                clean_email = str(_EMAIL_ADAPTER.validate_python(raw_email)).lower()
            except PydanticValidationError:
                raise ValidationError("Invalid email address")
            if len(clean_email) <= 3:
                raise ValidationError("Invalid email address")
        clean_phone = phone.strip() if phone and phone.strip() else None
        clean_name = name.strip() if name else ""
        if not clean_email and not clean_phone:
            return None

        if clean_email:
            await cur.execute(
                """
                INSERT INTO public.customers (full_name, email, phone)
                VALUES (%s, %s, %s)
                ON CONFLICT (email) WHERE email IS NOT NULL
                DO UPDATE SET
                    full_name = CASE WHEN EXCLUDED.full_name <> '' THEN EXCLUDED.full_name ELSE public.customers.full_name END,
                    phone = COALESCE(EXCLUDED.phone, public.customers.phone)
                RETURNING id
                """,
                (clean_name, clean_email, clean_phone),
            )
            row = await cur.fetchone()
            return row["id"]

        await cur.execute(
            "SELECT id FROM public.customers WHERE phone = %s ORDER BY created_at DESC LIMIT 1",
            (clean_phone,),
        )
        existing = await cur.fetchone()
        if existing:
            return existing["id"]
        await cur.execute(
            "INSERT INTO public.customers (full_name, phone) VALUES (%s, %s) RETURNING id",
            (clean_name, clean_phone),
        )
        row = await cur.fetchone()
        return row["id"]

    async def attach_gateway_order(
        self,
        *,
        local_order_id: Optional[str],
        gateway_order_id: str,
        amount_inr: int,
        items: List[Dict[str, Any]],
        customer_name: str,
        customer_email: str,
        customer_phone: str,
    ) -> None:
        parsed_order_id = _parse_uuid(local_order_id or "")
        if parsed_order_id is None:
            raise ValidationError("Missing local order ID")

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        UPDATE public.orders
                        SET gateway_order_id = %s
                        WHERE id = %s
                        """,
                        (gateway_order_id, parsed_order_id),
                    )
                    await cur.execute(
                        """
                        INSERT INTO public.payments (
                            order_id, gateway, gateway_order_id, amount_inr, currency, status
                        )
                        VALUES (%s, 'razorpay', %s, %s, 'INR', 'initiated')
                        """,
                        (parsed_order_id, gateway_order_id, amount_inr),
                    )

    async def mark_order_gateway_failed(self, *, local_order_id: Optional[str]) -> None:
        parsed_order_id = _parse_uuid(local_order_id or "")
        if parsed_order_id is None:
            return
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        UPDATE public.orders
                        SET status = 'failed'
                        WHERE id = %s AND status NOT IN ('paid', 'partially_refunded', 'refunded')
                        """,
                        (parsed_order_id,),
                    )

    async def get_order_by_gateway_id(
        self, gateway_order_id: str, payment_gateway: str = "razorpay"
    ) -> Optional[Dict[str, Any]]:
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT id, order_number, gateway_order_id, gateway_payment_id,
                           amount_inr, status, customer_name, customer_email, customer_phone,
                           created_at
                    FROM public.orders
                    WHERE payment_gateway = %s AND gateway_order_id = %s
                    """,
                    (payment_gateway, gateway_order_id),
                )
                row = await cur.fetchone()
        if not row:
            return None
        row["items"] = []
        return _serialize_order(row)

    async def record_order_verification_failed(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
        payment_gateway: str = "razorpay",
        reason: str = "Invalid signature",
    ) -> None:
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id, status, amount_inr
                        FROM public.orders
                        WHERE payment_gateway = %s AND gateway_order_id = %s
                        FOR UPDATE
                        """,
                        (payment_gateway, gateway_order_id),
                    )
                    order = await cur.fetchone()
                    if not order or order["status"] in _PROTECTED_PAID_STATUSES:
                        return

                    await cur.execute(
                        """
                        UPDATE public.orders
                        SET status = 'failed', gateway_payment_id = %s
                        WHERE id = %s AND status NOT IN ('paid', 'partially_refunded', 'refunded')
                        """,
                        (gateway_payment_id, order["id"]),
                    )
                    await cur.execute(
                        """
                        INSERT INTO public.payments (
                            order_id, gateway, gateway_order_id, gateway_payment_id,
                            amount_inr, currency, status, signature_verified, failure_reason
                        )
                        VALUES (%s, %s, %s, %s, %s, 'INR', 'failed', FALSE, %s)
                        ON CONFLICT (gateway, gateway_payment_id) WHERE gateway_payment_id IS NOT NULL
                        DO NOTHING
                        """,
                        (
                            order["id"],
                            payment_gateway,
                            gateway_order_id,
                            gateway_payment_id,
                            order["amount_inr"],
                            reason,
                        ),
                    )

    async def record_order_verification_succeeded(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
        payment_gateway: str = "razorpay",
    ) -> None:
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id, status, amount_inr
                        FROM public.orders
                        WHERE payment_gateway = %s AND gateway_order_id = %s
                        FOR UPDATE
                        """,
                        (payment_gateway, gateway_order_id),
                    )
                    order = await cur.fetchone()
                    if not order or order["status"] in _PROTECTED_PAID_STATUSES:
                        return

                    await cur.execute(
                        """
                        UPDATE public.orders
                        SET status = 'paid',
                            gateway_payment_id = %s,
                            paid_at = COALESCE(paid_at, pg_catalog.now())
                        WHERE id = %s AND status NOT IN ('paid', 'partially_refunded', 'refunded')
                        """,
                        (gateway_payment_id, order["id"]),
                    )
                    await cur.execute(
                        """
                        INSERT INTO public.payments (
                            order_id, gateway, gateway_order_id, gateway_payment_id,
                            amount_inr, currency, status, signature_verified, captured_at
                        )
                        VALUES (%s, %s, %s, %s, %s, 'INR', 'captured', TRUE, pg_catalog.now())
                        ON CONFLICT (gateway, gateway_payment_id) WHERE gateway_payment_id IS NOT NULL
                        DO UPDATE SET
                            status = 'captured',
                            signature_verified = TRUE,
                            captured_at = COALESCE(public.payments.captured_at, pg_catalog.now())
                        """,
                        (
                            order["id"],
                            payment_gateway,
                            gateway_order_id,
                            gateway_payment_id,
                            order["amount_inr"],
                        ),
                    )

    async def list_orders(self) -> List[Dict[str, Any]]:
        sql = """
            SELECT
                o.id, o.order_number, o.gateway_order_id, o.gateway_payment_id,
                o.amount_inr, o.status, o.customer_name, o.customer_email,
                o.customer_phone, o.created_at,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'product_id', oi.product_id::text,
                            'name', oi.product_name,
                            'price', oi.unit_price_inr,
                            'qty', oi.quantity
                        )
                        ORDER BY oi.created_at ASC
                    ) FILTER (WHERE oi.id IS NOT NULL),
                    '[]'::json
                ) AS items
            FROM public.orders o
            LEFT JOIN public.order_items oi ON oi.order_id = o.id
            GROUP BY o.id
            ORDER BY o.created_at DESC
            LIMIT 500
        """
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(sql)
                rows = await cur.fetchall()
        return [_serialize_order(r) for r in rows]

    async def create_enquiry(self, data: Dict[str, Any]) -> Dict[str, Any]:
        raw_product_ids = data.get("product_ids") or []
        parsed_ids = [pid for pid in (_parse_uuid(v) for v in raw_product_ids) if pid is not None]

        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    customer_id = await self._upsert_customer_in_tx(
                        cur,
                        name=data.get("name") or "",
                        email=data.get("email") or "",
                        phone=data.get("phone") or "",
                    )
                    await cur.execute(
                        """
                        INSERT INTO public.enquiries (customer_id, name, phone, email, message)
                        VALUES (%s, %s, %s, %s, %s)
                        RETURNING id, name, phone, email, message, created_at
                        """,
                        (
                            customer_id,
                            data["name"],
                            data["phone"],
                            data.get("email"),
                            data["message"],
                        ),
                    )
                    row = await cur.fetchone()
                    linked_ids: List[str] = []
                    if parsed_ids:
                        await cur.execute(
                            "SELECT id FROM public.products WHERE id = ANY(%s::uuid[])",
                            (parsed_ids,),
                        )
                        existing_rows = await cur.fetchall()
                        for er in existing_rows:
                            await cur.execute(
                                """
                                INSERT INTO public.enquiry_products (enquiry_id, product_id)
                                VALUES (%s, %s)
                                ON CONFLICT DO NOTHING
                                """,
                                (row["id"], er["id"]),
                            )
                            linked_ids.append(str(er["id"]))
                    row["product_ids"] = linked_ids
        return _serialize_enquiry(row)

    async def list_enquiries(self) -> List[Dict[str, Any]]:
        sql = """
            SELECT
                e.id, e.name, e.phone, e.email, e.message, e.created_at,
                COALESCE(
                    array_agg(ep.product_id::text) FILTER (WHERE ep.product_id IS NOT NULL),
                    ARRAY[]::TEXT[]
                ) AS product_ids
            FROM public.enquiries e
            LEFT JOIN public.enquiry_products ep ON ep.enquiry_id = e.id
            GROUP BY e.id
            ORDER BY e.created_at DESC
            LIMIT 500
        """
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(sql)
                rows = await cur.fetchall()
        return [_serialize_enquiry(r) for r in rows]

    async def newsletter_signup(self, email: str) -> None:
        normalized = email.strip().lower()
        pool = self._ensure_pool()
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO public.newsletter_subscribers (email)
                        VALUES (%s)
                        ON CONFLICT (email) DO NOTHING
                        """,
                        (normalized,),
                    )
