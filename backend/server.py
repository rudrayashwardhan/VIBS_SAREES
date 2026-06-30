from fastapi import FastAPI, APIRouter, HTTPException, Depends, Header
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import secrets
import razorpay
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime, timezone


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

ADMIN_USER = os.environ.get('ADMIN_USER', 'admin')
ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', 'vibs2026')
ADMIN_TOKEN = os.environ.get('ADMIN_TOKEN', 'vibs-secret-token-change-me')
WHATSAPP_NUMBER = os.environ.get('WHATSAPP_NUMBER', '919999999999')
RAZORPAY_KEY_ID = os.environ.get('RAZORPAY_KEY_ID', '')
RAZORPAY_KEY_SECRET = os.environ.get('RAZORPAY_KEY_SECRET', '')

razorpay_client = None
if RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET and not RAZORPAY_KEY_ID.endswith('PLACEHOLDER'):
    try:
        razorpay_client = razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))
    except Exception:
        razorpay_client = None

app = FastAPI(title="VIBS Saree API")
api_router = APIRouter(prefix="/api")


def now_iso():
    return datetime.now(timezone.utc).isoformat()


# -------- Models --------
class Product(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    weave: str  # Banarasi Silk, Katan, Georgette, Organza, Tissue
    color: str
    occasion: str  # Bridal, Festive, Reception, Everyday
    price: int  # INR
    short_description: str
    fabric_story: str
    images: List[str] = []
    featured: bool = False
    in_stock: bool = True
    created_at: str = Field(default_factory=now_iso)


class ProductCreate(BaseModel):
    name: str
    weave: str
    color: str
    occasion: str
    price: int
    short_description: str
    fabric_story: str
    images: List[str] = []
    featured: bool = False
    in_stock: bool = True


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    weave: Optional[str] = None
    color: Optional[str] = None
    occasion: Optional[str] = None
    price: Optional[int] = None
    short_description: Optional[str] = None
    fabric_story: Optional[str] = None
    images: Optional[List[str]] = None
    featured: Optional[bool] = None
    in_stock: Optional[bool] = None


class Enquiry(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    phone: str
    email: Optional[str] = None
    message: str
    product_ids: List[str] = []
    created_at: str = Field(default_factory=now_iso)


class EnquiryCreate(BaseModel):
    name: str
    phone: str
    email: Optional[str] = None
    message: str
    product_ids: List[str] = []


class NewsletterSignup(BaseModel):
    email: EmailStr


class LoginRequest(BaseModel):
    username: str
    password: str


class OrderItem(BaseModel):
    product_id: str
    name: str
    price: int
    qty: int


class OrderCreateRequest(BaseModel):
    items: List[OrderItem]
    customer_name: Optional[str] = ""
    customer_email: Optional[str] = ""
    customer_phone: Optional[str] = ""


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
    items: List[OrderItem] = []
    customer_name: str = ""
    customer_email: str = ""
    customer_phone: str = ""
    created_at: str = Field(default_factory=now_iso)


# -------- Auth --------
def require_admin(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unauthorized")
    token = authorization.split(" ", 1)[1]
    if not secrets.compare_digest(token, ADMIN_TOKEN):
        raise HTTPException(status_code=401, detail="Invalid token")
    return True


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
@api_router.post("/orders/create")
async def create_order(body: OrderCreateRequest):
    if not razorpay_client:
        raise HTTPException(status_code=503, detail="Payment gateway not configured")
    if not body.items:
        raise HTTPException(status_code=400, detail="Cart is empty")
    amount_inr = sum(i.price * i.qty for i in body.items)
    amount_paise = amount_inr * 100
    receipt = f"vibs-{uuid.uuid4().hex[:10]}"
    try:
        rz_order = razorpay_client.order.create({
            "amount": amount_paise,
            "currency": "INR",
            "receipt": receipt,
            "payment_capture": 1,
        })
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Razorpay error: {e}")
    record = OrderRecord(
        razorpay_order_id=rz_order["id"],
        amount_inr=amount_inr,
        status="created",
        items=body.items,
        customer_name=body.customer_name or "",
        customer_email=body.customer_email or "",
        customer_phone=body.customer_phone or "",
    )
    await db.orders.insert_one(record.model_dump())
    return {
        "order_id": rz_order["id"],
        "amount_paise": amount_paise,
        "currency": "INR",
        "key_id": RAZORPAY_KEY_ID,
        "receipt": receipt,
    }


@api_router.post("/orders/verify")
async def verify_order(body: OrderVerifyRequest):
    if not razorpay_client:
        raise HTTPException(status_code=503, detail="Payment gateway not configured")
    try:
        razorpay_client.utility.verify_payment_signature({
            "razorpay_order_id": body.razorpay_order_id,
            "razorpay_payment_id": body.razorpay_payment_id,
            "razorpay_signature": body.razorpay_signature,
        })
    except Exception:
        await db.orders.update_one(
            {"razorpay_order_id": body.razorpay_order_id},
            {"$set": {"status": "failed", "razorpay_payment_id": body.razorpay_payment_id}},
        )
        raise HTTPException(status_code=400, detail="Invalid signature")
    await db.orders.update_one(
        {"razorpay_order_id": body.razorpay_order_id},
        {"$set": {"status": "paid", "razorpay_payment_id": body.razorpay_payment_id}},
    )
    return {"status": "paid"}


@api_router.get("/orders", response_model=List[OrderRecord])
async def list_orders(_: bool = Depends(require_admin)):
    docs = await db.orders.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return docs


@api_router.post("/admin/login")
async def admin_login(body: LoginRequest):
    if (secrets.compare_digest(body.username, ADMIN_USER)
            and secrets.compare_digest(body.password, ADMIN_PASSWORD)):
        return {"token": ADMIN_TOKEN}
    raise HTTPException(status_code=401, detail="Invalid credentials")


@api_router.get("/products", response_model=List[Product])
async def list_products(weave: Optional[str] = None, occasion: Optional[str] = None,
                        color: Optional[str] = None, featured: Optional[bool] = None):
    q = {}
    if weave:
        q["weave"] = weave
    if occasion:
        q["occasion"] = occasion
    if color:
        q["color"] = color
    if featured is not None:
        q["featured"] = featured
    docs = await db.products.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    return docs


@api_router.get("/products/{product_id}", response_model=Product)
async def get_product(product_id: str):
    doc = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Product not found")
    return doc


@api_router.post("/products", response_model=Product)
async def create_product(body: ProductCreate, _: bool = Depends(require_admin)):
    product = Product(**body.model_dump())
    await db.products.insert_one(product.model_dump())
    return product


@api_router.put("/products/{product_id}", response_model=Product)
async def update_product(product_id: str, body: ProductUpdate, _: bool = Depends(require_admin)):
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No updates")
    res = await db.products.update_one({"id": product_id}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    doc = await db.products.find_one({"id": product_id}, {"_id": 0})
    return doc


@api_router.delete("/products/{product_id}")
async def delete_product(product_id: str, _: bool = Depends(require_admin)):
    res = await db.products.delete_one({"id": product_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"deleted": True}


@api_router.post("/enquiries", response_model=Enquiry)
async def create_enquiry(body: EnquiryCreate):
    e = Enquiry(**body.model_dump())
    await db.enquiries.insert_one(e.model_dump())
    return e


@api_router.get("/enquiries", response_model=List[Enquiry])
async def list_enquiries(_: bool = Depends(require_admin)):
    docs = await db.enquiries.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return docs


@api_router.post("/newsletter")
async def newsletter_signup(body: NewsletterSignup):
    await db.newsletter.update_one(
        {"email": body.email},
        {"$setOnInsert": {"email": body.email, "created_at": now_iso()}},
        upsert=True,
    )
    return {"subscribed": True}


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
            "https://images.unsplash.com/photo-1583391733956-6c78276477e1?w=1600&q=85"
        ],
        "featured": True,
        "in_stock": True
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
            "https://images.unsplash.com/photo-1583391733956-6c78276477e1?w=1600&q=85"
        ],
        "featured": True,
        "in_stock": True
    },
    {
        "name": "Manikarnika Ivory",
        "weave": "Organza",
        "color": "Ivory",
        "occasion": "Reception",
        "price": 52000,
        "short_description": "Whisper-light organza with hand-embroidered zardozi.",
        "fabric_story": "Featherweight Banarasi organza, dyed in unbleached ivory, then patiently embellished with zardozi blossoms by karigars in Madanpura. Meant to drape like mist over the river at dawn.",
        "images": [
            "https://images.unsplash.com/photo-1572470176170-98fa8abcb741?w=1600&q=85",
            "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=1600&q=85"
        ],
        "featured": True,
        "in_stock": True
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
            "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=1600&q=85"
        ],
        "featured": True,
        "in_stock": True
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
        "in_stock": True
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
        "in_stock": True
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
        "in_stock": True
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
        "in_stock": True
    }
]


@app.on_event("startup")
async def seed_products():
    count = await db.products.count_documents({})
    if count == 0:
        docs = []
        for p in SEED_PRODUCTS:
            product = Product(**p)
            docs.append(product.model_dump())
        await db.products.insert_many(docs)
        logging.info(f"Seeded {len(docs)} products")


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
