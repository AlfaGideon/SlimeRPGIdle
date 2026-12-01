"""Делает keystore для подписи APK из одной секретной фразы (секрет ANDROID_SIGNING_SEED).

Один и тот же секрет всегда даёт один и тот же ключ, поэтому файл ключа
не нужно хранить и переносить: его пересоздают в каждой сборке.
Usage: python3 make_keystore.py <out.p12>  (фраза читается из переменной окружения ANDROID_SIGNING_SEED)
Печатает строки KEY=VALUE для GITHUB_ENV (пароль не выводится на экран).
"""
import datetime
import hashlib
import hmac
import os
import sys

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

ALIAS = "slime"
ORDER = int(
    "FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551", 16
)  # порядок группы P-256


def _der_len(n: int) -> bytes:
    if n < 0x80:
        return bytes([n])
    b = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(b)]) + b


def _tlv_len(data: bytes, pos: int) -> int:
    """Длина TLV, начинающегося в позиции pos."""
    first = data[pos + 1]
    if first < 0x80:
        return 2 + first
    n = first & 0x7F
    return 2 + n + int.from_bytes(data[pos + 2 : pos + 2 + n], "big")


def _rfc6979_k(d: int, digest: bytes, order: int) -> int:
    """Детерминированный nonce по RFC 6979 (SHA-256, P-256)."""
    qlen = order.bit_length()
    x = d.to_bytes(32, "big")
    h1 = int.from_bytes(digest, "big") % order
    h1 = h1.to_bytes(32, "big")
    v = b"\x01" * 32
    k = b"\x00" * 32
    k = hmac.new(k, v + b"\x00" + x + h1, hashlib.sha256).digest()
    v = hmac.new(k, v, hashlib.sha256).digest()
    k = hmac.new(k, v + b"\x01" + x + h1, hashlib.sha256).digest()
    v = hmac.new(k, v, hashlib.sha256).digest()
    while True:
        v = hmac.new(k, v, hashlib.sha256).digest()
        cand = int.from_bytes(v, "big")
        if 1 <= cand < order:
            return cand
        k = hmac.new(k, v + b"\x00", hashlib.sha256).digest()
        v = hmac.new(k, v, hashlib.sha256).digest()


def _deterministic_cert(key: ec.EllipticCurvePrivateKey, name: x509.Name) -> x509.Certificate:
    """Самоподписанный сертификат с детерминированной подписью.

    Android сравнивает сертификат подписи байт в байт при обновлении APK.
    Обычная подпись ECDSA берёт случайное число, и каждая сборка давала бы
    другой сертификат. Здесь TBS-часть та же, а подпись считается по RFC 6979.
    """
    builder = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(1)
        .not_valid_before(datetime.datetime(2020, 1, 1))
        .not_valid_after(datetime.datetime(2060, 1, 1))
    )
    # Структура TBS не зависит от подписи, берём её из черновой подписи.
    draft = builder.sign(key, hashes.SHA256())
    tbs = draft.tbs_certificate_bytes
    der = draft.public_bytes(serialization.Encoding.DER)
    # внешняя SEQUENCE: заголовок + tbs + sigAlg + BIT STRING
    body_start = der.index(tbs)
    alg_start = body_start + len(tbs)
    alg_len = _tlv_len(der, alg_start)
    alg_der = der[alg_start : alg_start + alg_len]

    digest = hashlib.sha256(tbs).digest()
    d = key.private_numbers().private_value
    order = ORDER
    k = _rfc6979_k(d, digest, order)
    r = ec.derive_private_key(k, ec.SECP256R1()).public_key().public_numbers().x % order
    z = int.from_bytes(digest, "big")
    s = (pow(k, -1, order) * (z + r * d)) % order
    sig = utils.encode_dss_signature(r, s)
    bits = b"\x00" + sig
    bitstr = b"\x03" + _der_len(len(bits)) + bits
    body = tbs + alg_der + bitstr
    cert_der = b"\x30" + _der_len(len(body)) + body
    cert = x509.load_der_x509_certificate(cert_der)
    # подпись проверяем сразу: если сертификат битый, сборка упадёт здесь
    cert.public_key().verify(sig, tbs, ec.ECDSA(hashes.SHA256()))
    return cert


def main() -> None:
    seed = os.environ["ANDROID_SIGNING_SEED"].encode()
    if len(seed) < 16:
        sys.exit("ANDROID_SIGNING_SEED слишком короткий (нужна длинная фраза)")
    material = hashlib.pbkdf2_hmac("sha256", seed, b"slime-rpg-idle apk signing v1", 200_000, 32)
    scalar = int.from_bytes(material, "big") % (ORDER - 1) + 1
    key = ec.derive_private_key(scalar, ec.SECP256R1())

    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Slime RPG Idle")])
    cert = _deterministic_cert(key, name)
    password = material.hex().encode()
    p12 = pkcs12.serialize_key_and_certificates(
        name=ALIAS.encode(),
        key=key,
        cert=cert,
        cas=None,
        encryption_algorithm=serialization.BestAvailableEncryption(password),
    )
    out = sys.argv[1]
    with open(out, "wb") as f:
        f.write(p12)
    values = {
        "ANDROID_KEYSTORE_PATH": os.path.abspath(out),
        "ANDROID_KEYSTORE_PASSWORD": password.decode(),
        "ANDROID_KEY_ALIAS": ALIAS,
        "ANDROID_KEY_PASSWORD": password.decode(),
    }
    gh_env = os.environ.get("GITHUB_ENV")
    for k, v in values.items():
        if k != "ANDROID_KEYSTORE_PATH" and k != "ANDROID_KEY_ALIAS":
            print(f"::add-mask::{v}")  # маскируем пароли в логах
        if gh_env:
            with open(gh_env, "a") as g:
                g.write(f"{k}={v}\n")
    print("keystore готов:", out)


if __name__ == "__main__":
    main()
