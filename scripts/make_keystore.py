"""Делает keystore для подписи APK из одной секретной фразы (секрет ANDROID_SIGNING_SEED).

Один и тот же секрет всегда даёт один и тот же ключ, поэтому файл ключа
не нужно хранить и переносить: его пересоздают в каждой сборке.
Usage: python3 make_keystore.py <out.p12>  (фраза читается из переменной окружения ANDROID_SIGNING_SEED)
Печатает строки KEY=VALUE для GITHUB_ENV (пароль не выводится на экран).
"""
import datetime
import hashlib
import os
import sys

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

ALIAS = "slime"
ORDER = int(
    "FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551", 16
)  # порядок группы P-256


def main() -> None:
    seed = os.environ["ANDROID_SIGNING_SEED"].encode()
    if len(seed) < 16:
        sys.exit("ANDROID_SIGNING_SEED слишком короткий (нужна длинная фраза)")
    material = hashlib.pbkdf2_hmac("sha256", seed, b"slime-rpg-idle apk signing v1", 200_000, 32)
    scalar = int.from_bytes(material, "big") % (ORDER - 1) + 1
    key = ec.derive_private_key(scalar, ec.SECP256R1())

    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Slime RPG Idle")])
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(1)
        .not_valid_before(datetime.datetime(2020, 1, 1))
        .not_valid_after(datetime.datetime(2060, 1, 1))
        .sign(key, hashes.SHA256())
    )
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
