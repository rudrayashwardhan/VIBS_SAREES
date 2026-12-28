from collections import deque
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import logging
import math
import os
from pathlib import Path
import secrets
import sys
import time
from typing import Dict, List, Optional, Tuple
import uuid

import certifi
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
import jwt
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, ConfigDict, EmailStr, Field, TypeAdapter, field_validator
import razorpay
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from db import (  # noqa: E402
    DatabaseRepository,
    MongoRepository,
    NotFoundError,
    PostgresRepository,
    ValidationError,
)
from storage import (  # noqa: E402
    ImageTooLargeError,
    ImageValidationError,
    StorageError,
    SupabaseStorageClient,
    generate_storage_path,
    read_upload_with_limit,
    validate_image_bytes,
)

load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("vibs_saree")


def _parse_positive_int(raw: Optional[str], default: int, name: str) -> int:
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw.strip())
    except ValueError:
        logger.warning("Invalid integer for %s (%r); falling back to %d", name, raw, default)
        return default
    if value <= 0:
        logger.warning("Non-positive integer for %s (%d); falling back to %d", name, value, default)
        return default
    return value


def _parse_cors_origins(raw: str) -> List[str]:
    origins: List[str] = []
    for origin in raw.split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned:
            origins.append(cleaned)
    return origins


DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
MONGO_URL = os.environ.get("MONGO_URL", "").strip()
DB_NAME = os.environ.get("DB_NAME", "vibs_saree").strip() or "vibs_saree"
SEED_ON_STARTUP = os.environ.get("SEED_ON_STARTUP", "true").lower() == "true"

ADMIN_USER = os.environ.get("ADMIN_USER", "").strip()
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "").strip()
ADMIN_JWT_SECRET = (
    os.environ.get("ADMIN_JWT_SECRET") or os.environ.get("ADMIN_TOKEN") or ""
).strip()
ADMIN_TOKEN_TTL_HOURS = _parse_positive_int(
    os.environ.get("ADMIN_TOKEN_TTL_HOURS"), 24, "ADMIN_TOKEN_TTL_HOURS"
)
JWT_ALGORITHM = "HS256"

WHATSAPP_NUMBER = os.environ.get("WHATSAPP_NUMBER", "919451588774").strip()
RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "").strip()
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "").strip()

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip()
SUPABASE_SECRET_KEY = (
    os.environ.get("SUPABASE_SECRET_KEY")
    or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    or ""
).strip()

storage_client: Optional[SupabaseStorageClient] = None
if SUPABASE_URL and SUPABASE_SECRET_KEY:
    storage_client = SupabaseStorageClient(SUPABASE_URL, SUPABASE_SECRET_KEY)

MAX_IMAGES_PER_UPLOAD = 12

razorpay_client = None
if (
    RAZORPAY_KEY_ID
    and RAZORPAY_KEY_SECRET
    and not RAZORPAY_KEY_ID.endswith("PLACEHOLDER")
    and not RAZORPAY_KEY_SECRET.endswith("PLACEHOLDER")
):
    try:
        razorpay_client = razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))
    except Exception as exc:
        logger.warning("Failed to initialize Razorpay client: %s", exc)
        razorpay_client = None


MONGO_SERVER_SELECTION_TIMEOUT_MS = 5000
MONGO_CONNECT_TIMEOUT_MS = 5000
MONGO_SOCKET_TIMEOUT_MS = 10000


def _create_mongo_client(url: str) -> AsyncIOMotorClient:
    if not url:
        raise RuntimeError(
            "MONGO_URL environment variable is required. "
            "See backend/.env.example for configuration."
        )
    kwargs = {
        "serverSelectionTimeoutMS": MONGO_SERVER_SELECTION_TIMEOUT_MS,
        "connectTimeoutMS": MONGO_CONNECT_TIMEOUT_MS,
        "socketTimeoutMS": MONGO_SOCKET_TIMEOUT_MS,
    }
    if url.startswith("mongodb+srv://") or "tls=true" in url.lower():
        kwargs["tlsCAFile"] = certifi.where()
    return AsyncIOMotorClient(url, **kwargs)


client: Optional[AsyncIOMotorClient] = None
db = None
repo: Optional[DatabaseRepository] = None

if DATABASE_URL:
    repo = PostgresRepository(DATABASE_URL)
elif MONGO_URL:
    client = _create_mongo_client(MONGO_URL)
    db = client[DB_NAME]
    repo = MongoRepository(lambda: db)


def get_db():
    if db is None:
        raise HTTPException(status_code=503, detail="Database is not configured")
    return db


def get_repo() -> DatabaseRepository:
    if repo is not None:
        return repo
    if db is not None:
        return MongoRepository(lambda: db)
    raise HTTPException(status_code=503, detail="Database is not configured")


def get_storage() -> SupabaseStorageClient:
    if storage_client is None:
        raise HTTPException(
            status_code=503,
            detail="Image storage is not configured. Set SUPABASE_URL and SUPABASE_SECRET_KEY.",
        )
    return storage_client


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# -------- Models --------
class ProductImageRecord(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    product_id: str
    url: str
    storage_path: Optional[str] = None
    alt_text: str = ""
    sort_order: int = 0
    is_primary: bool = False
    created_at: str


class Product(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    weave: str  # Banarasi Silk, Katan, Georgette, Organza, Tissue
    color: str
    occasion: str  # Bridal, Festive, Reception, Everyday
    price: int = Field(ge=0)  # INR
    short_description: str
    fabric_story: str
    images: List[str] = Field(default_factory=list)
    featured: bool = False
    in_stock: bool = True
    created_at: str = Field(default_factory=now_iso)


def _validate_non_empty_text(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be empty")
    return cleaned


class ProductCreate(BaseModel):
    name: str
    weave: str
    color: str
    occasion: str
    price: int = Field(ge=0)
    short_description: str
    fabric_story: str
    images: List[str] = Field(default_factory=list)
    featured: bool = False
    in_stock: bool = True

    @field_validator("name", "weave", "color", "occasion")
    @classmethod
    def validate_required_text(cls, v: str, info) -> str:
        return _validate_non_empty_text(v, info.field_name)


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    weave: Optional[str] = None
    color: Optional[str] = None
    occasion: Optional[str] = None
    price: Optional[int] = Field(default=None, ge=0)
    short_description: Optional[str] = None
    fabric_story: Optional[str] = None
    images: Optional[List[str]] = None
    featured: Optional[bool] = None
    in_stock: Optional[bool] = None

    @field_validator("name", "weave", "color", "occasion")
    @classmethod
    def validate_optional_text(cls, v: Optional[str], info) -> Optional[str]:
        if v is None:
            return None
        return _validate_non_empty_text(v, info.field_name)


class Enquiry(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    phone: str
    email: Optional[str] = None
    message: str
    product_ids: List[str] = Field(default_factory=list)
    created_at: str = Field(default_factory=now_iso)


_EMAIL_ADAPTER = TypeAdapter(EmailStr)


def _validate_optional_email(value: Optional[str], *, empty_as: Optional[str]) -> Optional[str]:
    if value is None:
        return empty_as
    cleaned = value.strip()
    if not cleaned:
        return empty_as
    validated = _EMAIL_ADAPTER.validate_python(cleaned)
    return str(validated).lower()


class EnquiryCreate(BaseModel):
    name: str
    phone: str
    email: Optional[str] = None
    message: str
    product_ids: List[str] = Field(default_factory=list)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: Optional[str]) -> Optional[str]:
        return _validate_optional_email(v, empty_as=None)


class NewsletterSignup(BaseModel):
    email: EmailStr


class LoginRequest(BaseModel):
    username: str
    password: str


class OrderItem(BaseModel):
    product_id: str
    name: str
    price: int = Field(ge=0)
    qty: int = Field(ge=1)


class OrderCreateRequest(BaseModel):
    items: List[OrderItem]
    customer_name: Optional[str] = ""
    customer_email: Optional[str] = ""
    customer_phone: Optional[str] = ""

    @field_validator("customer_email")
    @classmethod
    def validate_customer_email(cls, v: Optional[str]) -> str:
        return _validate_optional_email(v, empty_as="") or ""


class OrderVerifyRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class OrderRecord(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    razorpay_order_id: str
    razorpay_payment_id: Optional[str] = None
    amount_inr: int
    status: str  # created | paid | failed
    items: List[OrderItem] = Field(default_factory=list)
    customer_name: str = ""
    customer_email: str = ""
    customer_phone: str = ""
    created_at: str = Field(default_factory=now_iso)


# -------- Seed sample products --------
SEED_PRODUCTS = [
    {
        "name": "Kashi Vermillion",
        "weave": "Banarasi Silk",
        "color": "Crimson",
        "occasion": "Bridal",
        "price": 89000,
        "short_description": "Pure katan silk woven with antique zari, born on the looms of Varanasi.",
        "fabric_story": "Hand-woven over forty-two days by master karigars on a pit loom in the old quarters of Kashi. The pallu carries the temple-arch motif passed down four generations, while the body is dense with intricate kalga and bel work in real silver-gilt zari. A heirloom in waiting.",
        "images": [
            "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=1600&q=85",
            "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=1600&q=85",
            "https://images.unsplash.com/photo-1583391733956-6c78276477e1?w=1600&q=85",
        ],
        "featured": True,
        "in_stock": True,
    },
    {
        "name": "Ganga Aarti",
        "weave": "Katan",
        "color": "Saffron",
        "occasion": "Festive",
        "price": 64500,
        "short_description": "A katan silk drape the colour of dusk on Dashashwamedh ghat.",
        "fabric_story": "Inspired by the saffron flames of the evening aarti, this saree is woven in pure katan with a subtle sona-rupa zari border. The buttis bloom across the field like prayer-lamps drifting down the Ganga at twilight.",
        "images": [
            "https://images.unsplash.com/photo-1610030181087-540017dc9d61?w=1600&q=85",
            "https://images.unsplash.com/photo-1583391733956-6c78276477e1?w=1600&q=85",
        ],
        "featured": True,
        "in_stock": True,
    },
    {
        "name": "Manikarnika Ivory",
        "weave": "Organza",
        "color": "Ivory",
        "occasion": "Reception",
        "price": 52000,
        "short_description": "Whisper-light organza with hand-embroidered zardozi.",
        "fabric_story": "Featherweight Banarasi organza, dyed in unbleached ivory, then patiently embellished with zardozi blossoms by karigars in Varanasi. Meant to drape like mist over the river at dawn.",
        "images": [
            "https://images.unsplash.com/photo-1572470176170-98fa8abcb741?w=1600&q=85",
            "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=1600&q=85",
        ],
        "featured": True,
        "in_stock": True,
    },
    {
        "name": "Vishwanath Midnight",
        "weave": "Banarasi Silk",
        "color": "Midnight Blue",
        "occasion": "Bridal",
        "price": 96500,
        "short_description": "A deep midnight silk crowned with kadhwa weave in pure gold zari.",
        "fabric_story": "Each motif on this saree is woven by the kadhwa technique — extra weft inserted by hand, motif by motif, so the gold sits atop the silk like raised relief. The colour is the indigo of a Kashi sky just before the first temple bell.",
        "images": [
            "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=1600&q=85",
            "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=1600&q=85",
        ],
        "featured": True,
        "in_stock": True,
    },
    {
        "name": "Tulsi Green Tissue",
        "weave": "Tissue",
        "color": "Emerald",
        "occasion": "Festive",
        "price": 47800,
        "short_description": "A tissue silk in tulsi-leaf green with shimmering kora zari.",
        "fabric_story": "Tissue woven with a silk warp and a fine zari weft, this saree shifts between green and gold as light touches it. The border carries the meandering lehariya, an echo of the Ganga’s currents.",
        "images": [
            "https://images.unsplash.com/photo-1583391733956-6c78276477e1?w=1600&q=85"
        ],
        "featured": False,
        "in_stock": True,
    },
    {
        "name": "Sankat Mochan Rose",
        "weave": "Georgette",
        "color": "Rose",
        "occasion": "Reception",
        "price": 38500,
        "short_description": "Flowing Banarasi georgette in old-rose with delicate meenakari.",
        "fabric_story": "A modern georgette weight that drapes like water, lit with small meenakari flowers in rose and gold. Designed for the long evenings, the soft music, the candles and the river.",
        "images": [
            "https://images.unsplash.com/photo-1572470176170-98fa8abcb741?w=1600&q=85"
        ],
        "featured": False,
        "in_stock": True,
    },
    {
        "name": "Assi Ghat Gold",
        "weave": "Banarasi Silk",
        "color": "Antique Gold",
        "occasion": "Bridal",
        "price": 112000,
        "short_description": "A heirloom in antique gold, woven entirely in jangla pattern.",
        "fabric_story": "Jangla — the densest of Banarasi patterns — covers this saree from selvedge to selvedge in a forest of vines and flowers. Eighty days on the loom, two karigars, one heirloom for the next generation.",
        "images": [
            "https://images.unsplash.com/photo-1610030181087-540017dc9d61?w=1600&q=85"
        ],
        "featured": False,
        "in_stock": True,
    },
    {
        "name": "Panchganga Pearl",
        "weave": "Organza",
        "color": "Pearl",
        "occasion": "Everyday",
        "price": 28500,
        "short_description": "A featherlight pearl organza for quiet, luminous afternoons.",
        "fabric_story": "Pearl-toned organza with the lightest gold buttis, scattered like river-stones along the border. Pleats fall softly, the saree weighs almost nothing — meant for the long, slow days.",
        "images": [
            "https://images.unsplash.com/photo-1572470176170-98fa8abcb741?w=1600&q=85"
        ],
        "featured": False,
        "in_stock": True,
    },
]


# -------- Rate Limiting --------
class SlidingWindowRateLimiter:
    """Lightweight in-memory sliding-window rate limiter keyed by (scope, client_ip)."""

    def __init__(self, max_buckets: int = 10000):
        self._buckets: Dict[Tuple[str, str], deque] = {}
        self._max_buckets = max_buckets

    def reset(self) -> None:
        self._buckets.clear()

    def _prune(self, now: float, max_window: int) -> None:
        stale_keys = [
            key
            for key, timestamps in self._buckets.items()
            if not timestamps or (now - timestamps[-1]) >= max_window
        ]
        for key in stale_keys:
            self._buckets.pop(key, None)

    def check(self, scope: str, client_ip: str, limit: int, window_seconds: int) -> Optional[int]:
        now = time.monotonic()
        if len(self._buckets) > self._max_buckets:
            self._prune(now, window_seconds)

        key = (scope, client_ip)
        timestamps = self._buckets.setdefault(key, deque())
        cutoff = now - window_seconds
        while timestamps and timestamps[0] <= cutoff:
            timestamps.popleft()

        if len(timestamps) >= limit:
            retry_after = max(1, math.ceil(window_seconds - (now - timestamps[0])))
            return retry_after

        timestamps.append(now)
        return None


rate_limiter = SlidingWindowRateLimiter()


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        first_ip = forwarded.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(scope: str, limit: int, window_seconds: int = 60):
    async def _dependency(request: Request):
        retry_after = rate_limiter.check(scope, _get_client_ip(request), limit, window_seconds)
        if retry_after is not None:
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please wait a moment and try again.",
                headers={"Retry-After": str(retry_after)},
            )

    return _dependency


# -------- Auth --------
def _admin_auth_configured() -> bool:
    return bool(ADMIN_USER and ADMIN_PASSWORD and ADMIN_JWT_SECRET)


def _create_admin_token(username: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": username,
        "role": "admin",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=ADMIN_TOKEN_TTL_HOURS)).timestamp()),
    }
    return jwt.encode(payload, ADMIN_JWT_SECRET, algorithm=JWT_ALGORITHM)


def require_admin(authorization: Optional[str] = Header(None)):
    if not _admin_auth_configured():
        raise HTTPException(status_code=503, detail="Admin authentication is not configured")
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unauthorized")
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(token, ADMIN_JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Session expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    if payload.get("role") != "admin":
        raise HTTPException(status_code=401, detail="Invalid token")
    return True


# -------- Lifespan --------
@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not _admin_auth_configured():
        logger.warning(
            "Admin credentials are not fully configured (ADMIN_USER, ADMIN_PASSWORD, ADMIN_JWT_SECRET). "
            "Admin login and protected endpoints will return 503 until configured."
        )

    active_repo: Optional[DatabaseRepository] = repo
    if active_repo is None and db is not None:
        active_repo = MongoRepository(lambda: db)

    if active_repo is not None:
        await active_repo.startup(SEED_PRODUCTS, SEED_ON_STARTUP)
    else:
        logger.warning(
            "Neither DATABASE_URL nor MONGO_URL is set; database endpoints will return 503."
        )

    yield

    if repo is not None:
        await repo.shutdown()
    if client is not None:
        client.close()


app = FastAPI(title="VIBS Saree API", lifespan=lifespan)
api_router = APIRouter(prefix="/api")


# -------- Health --------
async def _health_payload():
    repository = get_repo()
    try:
        await repository.ping()
    except Exception as exc:
        logger.error("Health check DB ping failed: %s", exc)
        raise HTTPException(status_code=503, detail="Database unreachable")
    return {"status": "ok", "database": "connected"}


@app.get("/health")
async def root_health():
    return await _health_payload()


@api_router.get("/health")
async def api_health():
    return await _health_payload()


# -------- Routes --------
@api_router.get("/")
async def root():
    return {"message": "VIBS Saree API", "whatsapp": WHATSAPP_NUMBER}


@api_router.get("/config")
async def get_config():
    return {
        "whatsapp": WHATSAPP_NUMBER,
        "razorpay_key_id": RAZORPAY_KEY_ID if razorpay_client else "",
        "razorpay_enabled": razorpay_client is not None,
    }


# -------- Razorpay --------
@api_router.post(
    "/orders/create",
    dependencies=[Depends(rate_limit("orders_create", limit=10, window_seconds=60))],
)
async def create_order(body: OrderCreateRequest):
    if not razorpay_client:
        raise HTTPException(status_code=503, detail="Payment gateway not configured")
    if not body.items:
        raise HTTPException(status_code=400, detail="Cart is empty")

    repository = get_repo()
    receipt = f"vibs-{uuid.uuid4().hex[:10]}"
    try:
        prepared = await repository.prepare_order(
            items=[item.model_dump() for item in body.items],
            receipt=receipt,
            customer_name=body.customer_name or "",
            customer_email=body.customer_email or "",
            customer_phone=body.customer_phone or "",
        )
    except ValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    amount_inr = prepared["amount_inr"]
    amount_paise = amount_inr * 100
    try:
        rz_order = await run_in_threadpool(
            razorpay_client.order.create,
            {
                "amount": amount_paise,
                "currency": "INR",
                "receipt": receipt,
                "payment_capture": 1,
            },
        )
    except Exception as exc:
        await repository.mark_order_gateway_failed(local_order_id=prepared["local_order_id"])
        raise HTTPException(status_code=502, detail=f"Razorpay error: {exc}")

    await repository.attach_gateway_order(
        local_order_id=prepared["local_order_id"],
        gateway_order_id=rz_order["id"],
        amount_inr=amount_inr,
        items=prepared["verified_items"],
        customer_name=body.customer_name or "",
        customer_email=body.customer_email or "",
        customer_phone=body.customer_phone or "",
    )
    return {
        "order_id": rz_order["id"],
        "amount_paise": amount_paise,
        "currency": "INR",
        "key_id": RAZORPAY_KEY_ID,
        "receipt": receipt,
    }


@api_router.post(
    "/orders/verify",
    dependencies=[Depends(rate_limit("orders_verify", limit=20, window_seconds=60))],
)
async def verify_order(body: OrderVerifyRequest):
    if not razorpay_client:
        raise HTTPException(status_code=503, detail="Payment gateway not configured")
    repository = get_repo()
    existing = await repository.get_order_by_gateway_id(body.razorpay_order_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Order not found")

    try:
        await run_in_threadpool(
            razorpay_client.utility.verify_payment_signature,
            {
                "razorpay_order_id": body.razorpay_order_id,
                "razorpay_payment_id": body.razorpay_payment_id,
                "razorpay_signature": body.razorpay_signature,
            },
        )
    except Exception:
        # Never downgrade an already-paid order on a subsequent invalid signature request.
        if existing.get("status") not in ("paid", "partially_refunded", "refunded"):
            await repository.record_order_verification_failed(
                gateway_order_id=body.razorpay_order_id,
                gateway_payment_id=body.razorpay_payment_id,
            )
        raise HTTPException(status_code=400, detail="Invalid signature")

    await repository.record_order_verification_succeeded(
        gateway_order_id=body.razorpay_order_id,
        gateway_payment_id=body.razorpay_payment_id,
    )
    return {"status": "paid"}


@api_router.get("/orders", response_model=List[OrderRecord])
async def list_orders(_: bool = Depends(require_admin)):
    repository = get_repo()
    return await repository.list_orders()


@api_router.post(
    "/admin/login",
    dependencies=[Depends(rate_limit("admin_login", limit=5, window_seconds=60))],
)
async def admin_login(body: LoginRequest):
    if not _admin_auth_configured():
        raise HTTPException(status_code=503, detail="Admin authentication is not configured")
    if secrets.compare_digest(body.username, ADMIN_USER) and secrets.compare_digest(
        body.password, ADMIN_PASSWORD
    ):
        return {"token": _create_admin_token(body.username)}
    raise HTTPException(status_code=401, detail="Invalid credentials")


@api_router.get("/products", response_model=List[Product])
async def list_products(
    weave: Optional[str] = None,
    occasion: Optional[str] = None,
    color: Optional[str] = None,
    featured: Optional[bool] = None,
):
    repository = get_repo()
    return await repository.list_products(
        weave=weave,
        occasion=occasion,
        color=color,
        featured=featured,
    )


@api_router.get("/products/{product_id}", response_model=Product)
async def get_product(product_id: str):
    repository = get_repo()
    doc = await repository.get_product(product_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Product not found")
    return doc


@api_router.post("/products", response_model=Product)
async def create_product(body: ProductCreate, _: bool = Depends(require_admin)):
    repository = get_repo()
    return await repository.create_product(body.model_dump())


@api_router.put("/products/{product_id}", response_model=Product)
async def update_product(
    product_id: str, body: ProductUpdate, _: bool = Depends(require_admin)
):
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No updates")
    repository = get_repo()
    doc = await repository.update_product(product_id, updates)
    if not doc:
        raise HTTPException(status_code=404, detail="Product not found")
    return doc


@api_router.delete("/products/{product_id}")
async def delete_product(product_id: str, _: bool = Depends(require_admin)):
    repository = get_repo()
    existing_images = await repository.list_product_images(product_id)
    if existing_images is None:
        raise HTTPException(status_code=404, detail="Product not found")

    storage_paths = [
        img["storage_path"] for img in existing_images if img.get("storage_path")
    ]
    if storage_paths:
        storage = get_storage()
        try:
            await storage.delete_objects(storage_paths)
        except StorageError as exc:
            raise HTTPException(status_code=502, detail=str(exc))

    deleted = await repository.delete_product(product_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"deleted": True}


@api_router.get("/products/{product_id}/images", response_model=List[ProductImageRecord])
async def list_product_images(product_id: str, _: bool = Depends(require_admin)):
    repository = get_repo()
    images = await repository.list_product_images(product_id)
    if images is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return images


@api_router.post("/products/{product_id}/images")
async def upload_product_images(
    product_id: str,
    files: List[UploadFile] = File(...),
    primary_index: Optional[int] = Form(default=None),
    _: bool = Depends(require_admin),
):
    if not files:
        raise HTTPException(status_code=400, detail="Please select at least one image.")
    if len(files) > MAX_IMAGES_PER_UPLOAD:
        raise HTTPException(
            status_code=400,
            detail=f"You can upload at most {MAX_IMAGES_PER_UPLOAD} images at once.",
        )
    if primary_index is not None and (primary_index < 0 or primary_index >= len(files)):
        raise HTTPException(status_code=400, detail="Invalid primary image index.")

    storage = get_storage()
    repository = get_repo()
    product = await repository.get_product(product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    # Validate every file (size + magic bytes + MIME) before uploading anything to Storage.
    validated_uploads = []
    for idx, upload in enumerate(files):
        try:
            data = await read_upload_with_limit(upload)
            mime_type, ext = validate_image_bytes(data, upload.content_type)
        except ImageTooLargeError as exc:
            raise HTTPException(status_code=413, detail=f"File #{idx + 1}: {exc}")
        except ImageValidationError as exc:
            raise HTTPException(status_code=400, detail=f"File #{idx + 1}: {exc}")
        finally:
            await upload.close()
        validated_uploads.append((data, mime_type, ext))

    # Upload to Supabase Storage with automatic cleanup on partial failure.
    uploaded_paths: List[str] = []
    image_records_to_save: List[dict] = []
    try:
        for data, mime_type, ext in validated_uploads:
            storage_path = generate_storage_path(product_id, ext)
            public_url = await storage.upload_object(storage_path, data, mime_type)
            uploaded_paths.append(storage_path)
            image_records_to_save.append(
                {
                    "url": public_url,
                    "storage_path": storage_path,
                    "alt_text": product["name"],
                }
            )
    except Exception as exc:
        if uploaded_paths:
            try:
                await storage.delete_objects(uploaded_paths)
            except Exception as cleanup_exc:
                logger.error("Failed to clean up partial Storage uploads: %s", cleanup_exc)
        if isinstance(exc, StorageError):
            raise HTTPException(status_code=502, detail=str(exc))
        raise HTTPException(status_code=502, detail="Image upload failed.")

    # Persist DB records; roll back uploaded Storage objects if DB insert fails.
    try:
        saved_images = await repository.add_product_images(
            product_id,
            image_records_to_save,
            primary_index=primary_index,
        )
    except Exception as exc:
        if uploaded_paths:
            try:
                await storage.delete_objects(uploaded_paths)
            except Exception as cleanup_exc:
                logger.error("Failed to clean up orphaned Storage uploads: %s", cleanup_exc)
        if isinstance(exc, NotFoundError):
            raise HTTPException(status_code=404, detail=str(exc))
        if isinstance(exc, ValidationError):
            raise HTTPException(status_code=400, detail=str(exc))
        raise HTTPException(status_code=500, detail="Failed to save uploaded image records.")

    return {"images": saved_images}


@api_router.patch("/products/{product_id}/images/{image_id}/primary")
async def set_primary_product_image(
    product_id: str,
    image_id: str,
    _: bool = Depends(require_admin),
):
    repository = get_repo()
    images = await repository.set_primary_product_image(product_id, image_id)
    if images is None:
        raise HTTPException(status_code=404, detail="Product image not found")
    return {"images": images}


@api_router.delete("/products/{product_id}/images/{image_id}")
async def delete_product_image(
    product_id: str,
    image_id: str,
    _: bool = Depends(require_admin),
):
    repository = get_repo()
    image = await repository.get_product_image(product_id, image_id)
    if image is None:
        raise HTTPException(status_code=404, detail="Product image not found")

    storage_path = image.get("storage_path")
    if storage_path:
        storage = get_storage()
        try:
            await storage.delete_objects([storage_path])
        except StorageError as exc:
            raise HTTPException(status_code=502, detail=str(exc))

    remaining = await repository.delete_product_image(product_id, image_id)
    if remaining is None:
        raise HTTPException(status_code=404, detail="Product image not found")
    return {"deleted": True, "images": remaining}


@api_router.post(
    "/enquiries",
    response_model=Enquiry,
    dependencies=[Depends(rate_limit("enquiries_create", limit=10, window_seconds=60))],
)
async def create_enquiry(body: EnquiryCreate):
    repository = get_repo()
    try:
        return await repository.create_enquiry(body.model_dump())
    except ValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@api_router.get("/enquiries", response_model=List[Enquiry])
async def list_enquiries(_: bool = Depends(require_admin)):
    repository = get_repo()
    return await repository.list_enquiries()


@api_router.post(
    "/newsletter",
    dependencies=[Depends(rate_limit("newsletter_signup", limit=10, window_seconds=60))],
)
async def newsletter_signup(body: NewsletterSignup):
    repository = get_repo()
    await repository.newsletter_signup(str(body.email))
    return {"subscribed": True}


app.include_router(api_router)

raw_origins = os.environ.get("CORS_ORIGINS", "http://localhost:3000")
cors_origins = _parse_cors_origins(raw_origins) or ["http://localhost:3000"]
allow_wildcard = "*" in cors_origins
if allow_wildcard:
    logger.warning(
        "CORS_ORIGINS contains '*'; disabling allow_credentials. "
        "Set explicit frontend origin URLs in production."
    )

app.add_middleware(
    CORSMiddleware,
    allow_credentials=not allow_wildcard,
    allow_origins=["*"] if allow_wildcard else cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
