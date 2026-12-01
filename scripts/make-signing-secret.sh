#!/usr/bin/env bash
# Создаёт ОДИН секрет ANDROID_SIGNING для подписи APK.
# Запускайте на своём ПК (Linux, macOS, WSL или Git Bash). Нужен keytool (входит в JDK 17).
# Ключ и секрет никуда не отправляются: скрипт только создаёт файлы у вас на диске.
set -euo pipefail

ALIAS="slime"
KEYSTORE="slime-release.jks"
OUT="ANDROID_SIGNING.txt"

command -v keytool >/dev/null || { echo "Нужен keytool (установите JDK 17)"; exit 1; }
[ -e "$KEYSTORE" ] && { echo "Файл $KEYSTORE уже есть. Удалите его или переименуйте, чтобы не потерять старый ключ."; exit 1; }

PASS="$(python3 -c 'import secrets,string;a=string.ascii_letters+string.digits;print("".join(secrets.choice(a) for _ in range(32)))')"

keytool -genkeypair -v -keystore "$KEYSTORE" -storetype PKCS12 -alias "$ALIAS" \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" -dname "CN=Slime RPG Idle" >/dev/null

# Единый секрет: base64 от JSON с файлом ключа и паролями
python3 - "$KEYSTORE" "$PASS" "$ALIAS" "$OUT" <<'PY'
import base64, json, sys
ks, pw, alias, out = sys.argv[1:5]
payload = {
    "keystore": base64.b64encode(open(ks, "rb").read()).decode(),
    "storePassword": pw,
    "keyPassword": pw,
    "alias": alias,
}
secret = base64.b64encode(json.dumps(payload).encode()).decode()
open(out, "w").write(secret + "\n")
PY

echo
echo "Готово."
echo "1) Значение секрета сохранено в файле: $OUT (одна строка)."
echo "2) GitHub → Settings → Secrets and variables → Actions → New repository secret"
echo "   Name: ANDROID_SIGNING   Value: содержимое файла $OUT"
echo "3) Сохраните $KEYSTORE и $OUT в надёжном месте (например, менеджер паролей)."
echo "   Без них нельзя будет выпускать обновления поверх установленной APK."
echo "   Не загружайте их в репозиторий и не отправляйте никому."
