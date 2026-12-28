from __future__ import annotations

from typing import Any, Dict, List, Optional, Protocol


class RepositoryError(Exception):
    """Base domain error raised by database repositories."""


class ValidationError(RepositoryError):
    """Raised when input fails domain/database validation (maps to HTTP 400)."""


class NotFoundError(RepositoryError):
    """Raised when a requested resource does not exist (maps to HTTP 404)."""


class DatabaseRepository(Protocol):
    async def startup(self, seed_products: List[Dict[str, Any]], seed_on_startup: bool) -> None: ...

    async def shutdown(self) -> None: ...

    async def ping(self) -> None: ...

    async def list_products(
        self,
        *,
        weave: Optional[str] = None,
        occasion: Optional[str] = None,
        color: Optional[str] = None,
        featured: Optional[bool] = None,
    ) -> List[Dict[str, Any]]: ...

    async def get_product(self, product_id: str) -> Optional[Dict[str, Any]]: ...

    async def create_product(self, data: Dict[str, Any]) -> Dict[str, Any]: ...

    async def update_product(
        self, product_id: str, updates: Dict[str, Any]
    ) -> Optional[Dict[str, Any]]: ...

    async def delete_product(self, product_id: str) -> bool: ...

    async def list_product_images(self, product_id: str) -> Optional[List[Dict[str, Any]]]: ...

    async def get_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[Dict[str, Any]]: ...

    async def add_product_images(
        self,
        product_id: str,
        images: List[Dict[str, Any]],
        *,
        primary_index: Optional[int] = None,
    ) -> List[Dict[str, Any]]: ...

    async def set_primary_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[List[Dict[str, Any]]]: ...

    async def delete_product_image(
        self, product_id: str, image_id: str
    ) -> Optional[List[Dict[str, Any]]]: ...

    async def prepare_order(
        self,
        *,
        items: List[Dict[str, Any]],
        receipt: str,
        customer_name: str,
        customer_email: str,
        customer_phone: str,
    ) -> Dict[str, Any]: ...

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
    ) -> None: ...

    async def mark_order_gateway_failed(self, *, local_order_id: Optional[str]) -> None: ...

    async def get_order_by_gateway_id(self, gateway_order_id: str) -> Optional[Dict[str, Any]]: ...

    async def record_order_verification_failed(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
        reason: str = "Invalid signature",
    ) -> None: ...

    async def record_order_verification_succeeded(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
    ) -> None: ...

    async def list_orders(self) -> List[Dict[str, Any]]: ...

    async def create_enquiry(self, data: Dict[str, Any]) -> Dict[str, Any]: ...

    async def list_enquiries(self) -> List[Dict[str, Any]]: ...

    async def newsletter_signup(self, email: str) -> None: ...
