#!/bin/bash
set -euo pipefail

# Generates a 2048-bit RSA keypair for JWT signing/verification in docker/keys/
KEY_DIR="${1:-./docker/keys}"
mkdir -p "$KEY_DIR"

if [[ -f "$KEY_DIR/private.pem" || -f "$KEY_DIR/public.pem" ]]; then
  echo "Keys already exist in $KEY_DIR. Aborting to prevent overwriting."
  exit 1
fi

openssl genpkey -algorithm RSA -out "$KEY_DIR/private.pem" -pkeyopt rsa_keygen_bits:2048
openssl rsa -pubout -in "$KEY_DIR/private.pem" -out "$KEY_DIR/public.pem"

chmod 600 "$KEY_DIR/private.pem"
chmod 644 "$KEY_DIR/public.pem"

echo "Generated RSA-2048 keys in $KEY_DIR"
