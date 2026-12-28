from __future__ import annotations

from datetime import datetime, timezone
import logging
from typing import Any, Callable, Dict, List, Optional
import uuid

from db.base import NotFoundError, ValidationError

logger = logging.getLogger("vibs_saree.mongo")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class MongoRepository:
    """Preserves the existing MongoDB (Motor) persistence implementation intact."""

    def __init__(self, get_db_fn: Callable[[], Any]):
        self._get_db = get_db_fn

    def _db(self) -> Any:
        return self._get_db()

    async def startup(self, seed_products: List[Dict[str, Any]], seed_on_startup: bool) -> None:
        database = self._db()
        if database is None:
            return
        try:
            await database.products.create_index("id", unique=True)
            await database.products.create_index([("featured", 1), ("created_at", -1)])
            await database.products.create_index([("created_at", -1)])
            await database.enquiries.create_index([("created_at", -1)])
            await database.orders.create_index("razorpay_order_id", unique=True)
            await database.orders.create_index([("created_at", -1)])
            await database.newsletter.create_index("email", unique=True)

            if seed_on_startup:
                count = await database.products.count_documents({})
                if count == 0:
                    docs = [
                        {
                            "id": str(uuid.uuid4()),
                            "images": [],
                            "featured": False,
                            "in_stock": True,
                            "created_at": _now_iso(),
                            **p,
                        }
                        for p in seed_products
                    ]
                    await database.products.insert_many(docs)
                    logger.info("Seeded %d products into MongoDB", len(docs))
        except Exception as exc:
            logger.error("MongoDB startup initialization failed: %s", exc)

    async def shutdown(self) -> None:
        # MongoDB client lifecycle remains managed by server.py for backward compatibility.
        return None

    async def ping(self) -> None:
        await self._db().command("ping")

    async def list_products(
        self,
        *,
        weave: Optional[str] = None,
        occasion: Optional[str] = None,
        color: Optional[str] = None,
        featured: Optional[bool] = None,
    ) -> List[Dict[str, Any]]:
        q: Dict[str, Any] = {}
        if weave:
            q["weave"] = weave
        if occasion:
            q["occasion"] = occasion
        if color:
            q["color"] = color
        if featured is not None:
            q["featured"] = featured
        return await self._db().products.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)

    async def get_product(self, product_id: str) -> Optional[Dict[str, Any]]:
        return await self._db().products.find_one({"id": product_id}, {"_id": 0})

    async def create_product(self, data: Dict[str, Any]) -> Dict[str, Any]:
        doc = {
            "id": str(uuid.uuid4()),
            "created_at": _now_iso(),
            **data,
        }
        await self._db().products.insert_one(dict(doc))
        return doc

    async def update_product(
        self, product_id: str, updates: Dict[str, Any]
    ) -> Optional[Dict[str, Any]]:
        res = await self._db().products.update_one({"id": product_id}, {"$set": updates})
        if res.matched_count == 0:
            return None
        return await self._db().products.find_one({"id": product_id}, {"_id": 0})

    async def delete_product(self, product_id: str) -> bool:
        res = await self._db().products.delete_one({"id": product_id})
        return res.deleted_count > 0

    @staticmethod
    def _normalize_mongo_image_records(product: Dict[str, Any]) -> List[Dict[str, Any]]:
        records = product.get("image_records")
        if records is not None:
            ordered = sorted(
                records, key=lambda r: (not bool(r.get("is_primary")), int(r.get("sort_order", 0)))
            )
            return [dict(r) for r in ordered]
        urls = product.get("images") or []
        return [
            {
                "id": f"legacy-{idx}",
                "product_id": product["id"],
                "url": u,
                "storage_path": None,
                "alt_text": "",
                "sort_order": idx,
                "is_primary": idx == 0,
                "created_at": product.get("created_at") or _now_iso(),
            }
            for idx, u in enumerate(urls)
        ]

    async def _sync_mongo_images(
        self, product_id: str, records: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        ordered = sorted(
            records, key=lambda r: (not bool(r.get("is_primary")), int(r.get("sort_order", 0)))
        )
        urls = [r["url"] for r in ordered]
        await self._db().products.update_one(
            {"id": product_id},
            {"$set": {"images": urls, "image_records": ordered}},
        )
        return ordered

    async def list_product_images(self, product_id: str) -> Optional[List[Dict[str, Any]]]:
        product = await self.get_product(product_id)
        if not product:
            return None
        return self._normalize_mongo_image_records(product)

    async def get_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[Dict[str, Any]]:
        records = await self.list_product_images(product_id)
        if records is None:
            return None
        return next((r for r in records if r["id"] == image_id), None)

    async def add_product_images(
        self,
        product_id: str,
        images: List[Dict[str, Any]],
        *,
        primary_index: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        product = await self.get_product(product_id)
        if not product:
            raise NotFoundError("Product not found")
        if not images:
            raise ValidationError("No images provided")
        if primary_index is not None and (primary_index < 0 or primary_index >= len(images)):
            raise ValidationError("Invalid primary image index")

        existing = self._normalize_mongo_image_records(product)
        has_primary = any(r.get("is_primary") for r in existing)
        next_sort = max((int(r.get("sort_order", 0)) for r in existing), default=-1) + 1

        if primary_index is not None:
            for r in existing:
                r["is_primary"] = False
        effective_primary = (
            primary_index if primary_index is not None else (0 if not has_primary else None)
        )

        for idx, img in enumerate(images):
            existing.append(
                {
                    "id": str(uuid.uuid4()),
                    "product_id": product_id,
                    "url": img["url"],
                    "storage_path": img.get("storage_path"),
                    "alt_text": img.get("alt_text") or "",
                    "sort_order": next_sort + idx,
                    "is_primary": effective_primary == idx,
                    "created_at": _now_iso(),
                }
            )
        return await self._sync_mongo_images(product_id, existing)

    async def set_primary_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[List[Dict[str, Any]]]:
        product = await self.get_product(product_id)
        if not product:
            return None
        records = self._normalize_mongo_image_records(product)
        if not any(r["id"] == image_id for r in records):
            return None
        for r in records:
            r["is_primary"] = r["id"] == image_id
        return await self._sync_mongo_images(product_id, records)

    async def delete_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[List[Dict[str, Any]]]:
        product = await self.get_product(product_id)
        if not product:
            return None
        records = self._normalize_mongo_image_records(product)
        target = next((r for r in records if r["id"] == image_id), None)
        if not target:
            return None
        remaining = [r for r in records if r["id"] != image_id]
        if target.get("is_primary") and remaining:
            remaining[0]["is_primary"] = True
        return await self._sync_mongo_images(product_id, remaining)

    async def prepare_order(
        self,
        *,
        items: List[Dict[str, Any]],
        receipt: str,
        customer_name: str,
        customer_email: str,
        customer_phone: str,
    ) -> Dict[str, Any]:
        database = self._db()
        verified_items: List[Dict[str, Any]] = []
        amount_inr = 0

        for item in items:
            product = await database.products.find_one({"id": item["product_id"]}, {"_id": 0})
            if not product:
                raise ValidationError(f"Product not found: {item['product_id']}")
            if not product.get("in_stock", True):
                raise ValidationError(f"Product is currently out of stock: {product['name']}")
            authoritative_price = int(product["price"])
            if authoritative_price <= 0:
                raise ValidationError(
                    f"Invalid price configured for product: {product['name']}"
                )
            verified_items.append(
                {
                    "product_id": product["id"],
                    "name": product["name"],
                    "price": authoritative_price,
                    "qty": int(item["qty"]),
                }
            )
            amount_inr += authoritative_price * int(item["qty"])

        return {
            "local_order_id": None,
            "amount_inr": amount_inr,
            "verified_items": verified_items,
        }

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
        doc = {
            "id": str(uuid.uuid4()),
            "razorpay_order_id": gateway_order_id,
            "razorpay_payment_id": None,
            "amount_inr": amount_inr,
            "status": "created",
            "items": items,
            "customer_name": customer_name,
            "customer_email": customer_email,
            "customer_phone": customer_phone,
            "created_at": _now_iso(),
        }
        await self._db().orders.insert_one(doc)

    async def mark_order_gateway_failed(self, *, local_order_id: Optional[str]) -> None:
        return None

    async def get_order_by_gateway_id(self, gateway_order_id: str) -> Optional[Dict[str, Any]]:
        return await self._db().orders.find_one(
            {"razorpay_order_id": gateway_order_id}, {"_id": 0}
        )

    async def record_order_verification_failed(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
        reason: str = "Invalid signature",
    ) -> None:
        await self._db().orders.update_one(
            {"razorpay_order_id": gateway_order_id, "status": {"$ne": "paid"}},
            {"$set": {"status": "failed", "razorpay_payment_id": gateway_payment_id}},
        )

    async def record_order_verification_succeeded(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
    ) -> None:
        await self._db().orders.update_one(
            {"razorpay_order_id": gateway_order_id, "status": {"$ne": "paid"}},
            {"$set": {"status": "paid", "razorpay_payment_id": gateway_payment_id}},
        )

    async def list_orders(self) -> List[Dict[str, Any]]:
        return await self._db().orders.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)

    async def create_enquiry(self, data: Dict[str, Any]) -> Dict[str, Any]:
        doc = {
            "id": str(uuid.uuid4()),
            "created_at": _now_iso(),
            **data,
        }
        await self._db().enquiries.insert_one(dict(doc))
        return doc

    async def list_enquiries(self) -> List[Dict[str, Any]]:
        return await self._db().enquiries.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)

    async def newsletter_signup(self, email: str) -> None:
        await self._db().newsletter.update_one(
            {"email": email},
            {"$setOnInsert": {"email": email, "created_at": _now_iso()}},
            upsert=True,
        )
