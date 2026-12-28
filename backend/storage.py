from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple
import uuid

import httpx

logger = logging.getLogger("vibs_saree.storage")

PRODUCT_IMAGES_BUCKET = "product-images"
MAX_IMAGE_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB (matches storage.buckets.file_size_limit)
_CHUNK_SIZE_BYTES = 256 * 1024

ALLOWED_MIME_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/avif": "avif",
}

_MIME_ALIASES = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
}


class StorageError(Exception):
    """Raised when an upstream Supabase Storage API request fails."""


class ImageValidationError(Exception):
    """Raised when an uploaded file fails format or content validation (HTTP 400)."""


class ImageTooLargeError(ImageValidationError):
    """Raised when an uploaded file exceeds MAX_IMAGE_SIZE_BYTES (HTTP 413)."""


def _is_avif(data: bytes) -> bool:
    """Validate ISO BMFF ftyp box carrying an avif or avis brand."""
    if len(data) < 12 or data[4:8] != b"ftyp":
        return False
    box_size = int.from_bytes(data[0:4], "big")
    if box_size < 12:
        box_size = len(data)
    header_end = min(box_size, len(data), 128)
    major_brand = data[8:12]
    if major_brand in (b"avif", b"avis"):
        return True
    # Compatible brands start at byte 16 in 4-byte chunks (bytes 12..16 are minor_version).
    for offset in range(16, header_end - 3, 4):
        if data[offset : offset + 4] in (b"avif", b"avis"):
            return True
    return False


def detect_image_format(data: bytes) -> Optional[Tuple[str, str]]:
    """Detect allowed image format strictly from file signature (magic bytes)."""
    if len(data) >= 3 and data[:3] == b"\xff\xd8\xff":
        return ("image/jpeg", "jpg")
    if len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return ("image/png", "png")
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ("image/webp", "webp")
    if _is_avif(data):
        return ("image/avif", "avif")
    return None


def validate_image_bytes(
    data: bytes, declared_content_type: Optional[str] = None
) -> Tuple[str, str]:
    """Validate size, magic bytes, and declared MIME type. Returns (mime_type, ext)."""
    if not data:
        raise ImageValidationError("Image file is empty.")
    if len(data) > MAX_IMAGE_SIZE_BYTES:
        raise ImageTooLargeError("Image exceeds the 20 MB per-file limit.")

    detected = detect_image_format(data)
    if detected is None:
        raise ImageValidationError(
            "Unsupported or corrupted image file. Allowed formats: JPEG, PNG, WebP, AVIF."
        )

    detected_mime, ext = detected
    if declared_content_type:
        declared_clean = declared_content_type.split(";", 1)[0].strip().lower()
        declared_clean = _MIME_ALIASES.get(declared_clean, declared_clean)
        if declared_clean and declared_clean != "application/octet-stream":
            if declared_clean not in ALLOWED_MIME_TYPES:
                raise ImageValidationError(
                    f"Unsupported MIME type '{declared_clean}'. Allowed: JPEG, PNG, WebP, AVIF."
                )
            if declared_clean != detected_mime:
                raise ImageValidationError(
                    f"File content ({detected_mime}) does not match declared MIME type ({declared_clean})."
                )

    return detected_mime, ext


async def read_upload_with_limit(
    upload_file: Any, max_bytes: int = MAX_IMAGE_SIZE_BYTES
) -> bytes:
    """Read an UploadFile in bounded chunks, aborting early if max_bytes is exceeded."""
    chunks: List[bytes] = []
    total = 0
    while True:
        chunk = await upload_file.read(_CHUNK_SIZE_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ImageTooLargeError("Image exceeds the 20 MB per-file limit.")
        chunks.append(chunk)
    return b"".join(chunks)


def generate_storage_path(product_id: str, ext: str) -> str:
    """Generate a unique, path-traversal-proof object path scoped to the product."""
    safe_ext = ext.lstrip(".").lower()
    return f"products/{product_id}/{uuid.uuid4().hex}.{safe_ext}"


class SupabaseStorageClient:
    """Async server-side Supabase Storage client using httpx (never exposed to browser)."""

    def __init__(
        self,
        supabase_url: str,
        secret_key: str,
        *,
        bucket: str = PRODUCT_IMAGES_BUCKET,
        timeout: float = 60.0,
    ):
        self._base_url = supabase_url.strip().rstrip("/")
        self._secret_key = secret_key.strip()
        self._bucket = bucket
        self._timeout = timeout

    def _auth_headers(self) -> Dict[str, str]:
        headers = {"apikey": self._secret_key}
        # New opaque sb_secret_... keys are translated from `apikey` by Supabase's gateway;
        # legacy JWT service_role keys require Authorization: Bearer as well.
        if not self._secret_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {self._secret_key}"
        return headers

    def public_url(self, storage_path: str) -> str:
        clean_path = storage_path.lstrip("/")
        return f"{self._base_url}/storage/v1/object/public/{self._bucket}/{clean_path}"

    async def upload_object(
        self, storage_path: str, data: bytes, content_type: str
    ) -> str:
        clean_path = storage_path.lstrip("/")
        endpoint = f"{self._base_url}/storage/v1/object/{self._bucket}/{clean_path}"
        headers = {
            **self._auth_headers(),
            "Content-Type": content_type,
            "x-upsert": "false",
            "cache-control": "max-age=31536000",
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(endpoint, content=data, headers=headers)
        except httpx.HTTPError as exc:
            logger.error("Supabase Storage upload network error: %s", exc)
            raise StorageError("Unable to reach image storage service.") from exc

        if resp.status_code not in (200, 201):
            logger.error(
                "Supabase Storage upload failed (status=%d, path=%s)",
                resp.status_code,
                clean_path,
            )
            raise StorageError(f"Storage upload failed (HTTP {resp.status_code}).")

        return self.public_url(clean_path)

    async def delete_objects(self, storage_paths: List[str]) -> None:
        clean_paths = [p.lstrip("/") for p in storage_paths if p and p.strip()]
        if not clean_paths:
            return

        endpoint = f"{self._base_url}/storage/v1/object/{self._bucket}"
        headers = {
            **self._auth_headers(),
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                for start in range(0, len(clean_paths), 100):
                    batch = clean_paths[start : start + 100]
                    resp = await client.request(
                        "DELETE",
                        endpoint,
                        json={"prefixes": batch},
                        headers=headers,
                    )
                    if resp.status_code not in (200, 204):
                        logger.error(
                            "Supabase Storage delete failed (status=%d, count=%d)",
                            resp.status_code,
                            len(batch),
                        )
                        raise StorageError(
                            f"Storage deletion failed (HTTP {resp.status_code})."
                        )
        except httpx.HTTPError as exc:
            logger.error("Supabase Storage delete network error: %s", exc)
            raise StorageError("Unable to reach image storage service.") from exc
