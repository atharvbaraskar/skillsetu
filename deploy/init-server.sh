#!/usr/bin/env bash
# Writes .env for the public server, with fresh random secrets generated on the server itself.
# It never prints a secret. Run once, from the repository folder on the server:
#   bash deploy/init-server.sh <public-ip> <email-for-certificate-notices>
# Then add the Gmail sender details to .env yourself (SMTP_USER, SMTP_PASS as an app password,
# MAIL_FROM). See docs/DEPLOYMENT_GUIDE.md.
set -euo pipefail
ip="${1:?usage: bash deploy/init-server.sh <public-ip> <acme-email>}"
acme="${2:?usage: bash deploy/init-server.sh <public-ip> <acme-email>}"
[[ "$ip" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "Not an IPv4 address: $ip" >&2; exit 1; }
[[ "$acme" == *@*.* ]] || { echo "Not an e-mail address" >&2; exit 1; }
if [ -e .env ]; then echo ".env already exists; nothing changed." >&2; exit 1; fi
hex() { openssl rand -hex 32; }
dashed="${ip//./-}"
umask 077
cat > .env <<ENV
# Public server settings, written by deploy/init-server.sh. Never commit this file.
SITE_HOST=skillsetu.${dashed}.sslip.io
STAFF_HOST=staff.${dashed}.sslip.io
ACME_EMAIL=${acme}
POSTGRES_PASSWORD=$(hex)
RUNTIME_DB_PASSWORD=$(hex)
MINIO_ROOT_USER=skillsetu_root
MINIO_ROOT_PASSWORD=$(hex)
EVIDENCE_KEY=$(hex)
EVIDENCE_STORE_PASSWORD=$(hex)
AUTH_KEY=$(hex)
# E-mail codes through your Gmail account (an app password, not your normal password).
OTP_PROVIDER=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
MAIL_FROM=
# Optional: Razorpay TEST keys (rzp_test_...). Webhook: https://skillsetu.${dashed}.sslip.io/api/v1/webhooks/razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
ENV
chmod 600 .env
echo "Wrote .env (secrets not shown). Site: https://skillsetu.${dashed}.sslip.io  Staff: https://staff.${dashed}.sslip.io"
echo "Next: set SMTP_USER, SMTP_PASS and MAIL_FROM in .env, then follow docs/DEPLOYMENT_GUIDE.md step 6."
