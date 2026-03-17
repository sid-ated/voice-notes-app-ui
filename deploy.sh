#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy.sh  –  Build & deploy VoiceNotes Angular app to Cloud Run
# Run from:  voice-notes-app/
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

GCLOUD=/tmp/google-cloud-sdk/bin/gcloud
export CLOUDSDK_PYTHON=/opt/homebrew/opt/python@3.13/bin/python3
export GOOGLE_APPLICATION_CREDENTIALS=/tmp/gcp-sa-key.json

PROJECT=project-5d7ebca9-fd62-4c71-92d
REGION=us-central1
SERVICE=voice-notes-ui
IMAGE=us-central1-docker.pkg.dev/${PROJECT}/voice-notes/ui

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "──────────────────────────────────────────"
echo " Step 1: Ensure Artifact Registry repo exists"
echo "──────────────────────────────────────────"
$GCLOUD artifacts repositories create voice-notes \
  --repository-format=docker \
  --location="${REGION}" \
  --project="${PROJECT}" 2>/dev/null || echo "Repo already exists – continuing."

echo ""
echo "──────────────────────────────────────────"
echo " Step 2: Build & push image via Cloud Build"
echo "──────────────────────────────────────────"
$GCLOUD builds submit "${SCRIPT_DIR}" \
  --tag="${IMAGE}:latest" \
  --project="${PROJECT}"

echo ""
echo "──────────────────────────────────────────"
echo " Step 3: Deploy to Cloud Run"
echo "──────────────────────────────────────────"
$GCLOUD run deploy "${SERVICE}" \
  --image="${IMAGE}:latest" \
  --platform=managed \
  --region="${REGION}" \
  --project="${PROJECT}" \
  --allow-unauthenticated \
  --port=8080 \
  --memory=256Mi \
  --cpu=1 \
  --min-instances=0 \
  --max-instances=5

echo ""
echo "══════════════════════════════════════════"
echo " Deployment complete!"
URL=$($GCLOUD run services describe "${SERVICE}" \
  --region="${REGION}" \
  --project="${PROJECT}" \
  --format="value(status.url)")
echo " UI URL: ${URL}"
echo "══════════════════════════════════════════"
