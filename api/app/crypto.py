"""Cryptographic helpers: password hashing, document encryption at rest, TOTP (2-step login), malware scan.

Only the Python standard library and `cryptography` (AES-GCM) are used.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import socket
import struct
import time
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import CLAMAV_HOST, DATA_KEY

# ------------------------------------------------------------------ passwords
PBKDF2_ITERATIONS = 600_000  # OWASP 2023 recommendation for PBKDF2-HMAC-SHA256


def hash_password(pw: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


_DUMMY = None


def verify_password(pw: str, stored: str | None) -> bool:
    """Constant-time check. With no stored hash we still burn the same CPU (no user-enumeration by timing)."""
    global _DUMMY
    if not stored:
        _DUMMY = _DUMMY or hash_password("x")
        stored = _DUMMY
        pw = pw + "\x00never"
    try:
        algo, it, salt, dk = stored.split("$")
        assert algo == "pbkdf2_sha256"
        cand = hashlib.pbkdf2_hmac("sha256", pw.encode(), base64.b64decode(salt), int(it))
        return hmac.compare_digest(cand, base64.b64decode(dk))
    except (ValueError, AssertionError):
        return False


# ------------------------------------------------------------------ encryption at rest
def _key() -> bytes:
    k = DATA_KEY
    return hashlib.sha256(k).digest() if len(k) != 32 else k


def encrypt(data: bytes, context: str) -> bytes:
    """AES-256-GCM. `context` (e.g. the file name) is bound as associated data so files can't be swapped."""
    nonce = secrets.token_bytes(12)
    return b"TG1" + nonce + AESGCM(_key()).encrypt(nonce, data, context.encode())


def decrypt(blob: bytes, context: str) -> bytes:
    if not blob.startswith(b"TG1"):
        raise ValueError("not an encrypted TaxGuard blob")
    return AESGCM(_key()).decrypt(blob[3:15], blob[15:], context.encode())


def write_encrypted(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_bytes(encrypt(data, path.name))
    os.replace(tmp, path)


def read_encrypted(path: Path) -> bytes:
    return decrypt(path.read_bytes(), path.name)


def encrypt_text(s: str, context: str) -> str:
    return base64.b64encode(encrypt(s.encode(), context)).decode()


def decrypt_text(s: str, context: str) -> str:
    return decrypt(base64.b64decode(s), context).decode()


# ------------------------------------------------------------------ TOTP (RFC 6238) for 2-step login
def new_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def totp(secret: str, step: int) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    mac = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    o = mac[-1] & 0x0F
    code = (struct.unpack(">I", mac[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code:06d}"


_last_step: dict[str, int] = {}  # replay protection: a code can be used once


def verify_totp(secret: str, code: str, user_key: str, now: float | None = None) -> bool:
    code = "".join(ch for ch in (code or "") if ch.isdigit())
    if len(code) != 6:
        return False
    step = int((now or time.time()) // 30)
    for s in (step - 1, step, step + 1):  # +/- 30 s clock drift
        if hmac.compare_digest(totp(secret, s), code):
            if _last_step.get(user_key, -1) >= s:
                return False
            _last_step[user_key] = s
            return True
    return False


def otpauth_uri(secret: str, username: str) -> str:
    return f"otpauth://totp/TaxGuard:{username}?secret={secret}&issuer=TaxGuard&algorithm=SHA1&digits=6&period=30"


# ------------------------------------------------------------------ malware scanning (ClamAV clamd, optional)
class ScannerUnavailable(Exception):
    pass


def malware_scan(data: bytes) -> str | None:
    """Return a signature name if infected, None if clean. No-op when LL_CLAMAV_HOST is unset.

    Fails CLOSED: if a scanner is configured but unreachable, raises ScannerUnavailable.
    """
    if not CLAMAV_HOST:
        return None
    host, _, port = CLAMAV_HOST.partition(":")
    try:
        with socket.create_connection((host, int(port or 3310)), timeout=15) as s:
            s.sendall(b"zINSTREAM\0")
            for i in range(0, len(data), 65536):
                chunk = data[i:i + 65536]
                s.sendall(struct.pack(">I", len(chunk)) + chunk)
            s.sendall(struct.pack(">I", 0))
            reply = s.recv(4096).decode(errors="replace").strip("\0\n ")
    except OSError as e:
        raise ScannerUnavailable(str(e))
    if reply.endswith("OK"):
        return None
    if "FOUND" in reply:
        return reply.split(":", 1)[-1].replace("FOUND", "").strip()
    raise ScannerUnavailable(reply)


def scanner_status() -> str:
    return "clamav" if CLAMAV_HOST else "disabled"
