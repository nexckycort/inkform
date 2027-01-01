#!/usr/bin/env bash
set -euo pipefail

project="${1:?Pass the dedicated Google Cloud project ID}"
number=$(gcloud projects describe "$project" --format='value(projectNumber)')
service="inkform-play@$project.iam.gserviceaccount.com"
pool=inkform-github
provider=release
repo_id=1520185490
base="projects/$number/locations/global/workloadIdentityPools/$pool"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com androidpublisher.googleapis.com --project="$project"
if ! gcloud iam service-accounts describe "$service" --project="$project" >/dev/null 2>&1; then
  gcloud iam service-accounts create inkform-play --display-name='Inkform Play publisher' --project="$project"
fi
location=(--location=global --project="$project")
if ! gcloud iam workload-identity-pools describe "$pool" "${location[@]}" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$pool" "${location[@]}" --display-name='Inkform GitHub releases'
fi
scope=("${location[@]}" --workload-identity-pool="$pool")
if ! gcloud iam workload-identity-pools providers describe "$provider" "${scope[@]}" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$provider" "${scope[@]}" \
    --issuer-uri='https://token.actions.githubusercontent.com' \
    --attribute-mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id' \
    --attribute-condition="assertion.repository_id=='$repo_id' && assertion.repository_owner_id=='50475272' && assertion.job_workflow_ref=='nexckycort/inkform/.github/workflows/play-upload.yml@'+assertion.ref && (assertion.ref=='refs/heads/main' || assertion.ref.startsWith('refs/tags/mobile/v'))"
fi
gcloud iam service-accounts add-iam-policy-binding "$service" --project="$project" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$base/attribute.repository_id/$repo_id" >/dev/null
echo "PLAY_WORKLOAD_IDENTITY_PROVIDER=$base/providers/$provider"
echo "PLAY_SERVICE_ACCOUNT=$service"
