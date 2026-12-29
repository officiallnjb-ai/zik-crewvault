# Stage 6 — Organization operations

## Implemented in this source patch

- Employee task reads are limited to tasks assigned to the active employee membership.
- Employee task responses omit the linked organization/project budget record. Only task-level `budgetAmount` and approved fund allocations explicitly addressed to that employee and task are returned.
- Employee project responses contain project basics only; organization-wide budget details and budget/task counts are omitted.
- Task evidence upload is limited to the assigned employee and uses server-generated storage keys, a 10 MB size limit, MIME/signature checks, SHA-256 digests, private file permissions, and an authenticated download route.
- Employees can read only evidence they uploaded for tasks currently assigned to them. Owner and manager roles can review evidence; the finance role can read evidence but cannot review it.
- Evidence review and upload are recorded in the organization audit trail.

## Private storage deployment requirement

Set `CREWVAULT_EVIDENCE_DIR` to a persistent directory outside the public web root. The default is `/home/boxd/.local/share/zik-crewvault/evidence`. Before starting the app, create it and grant read/write access to the application service account, for example:

```bash
mkdir -p /home/boxd/.local/share/zik-crewvault/evidence && chmod 700 /home/boxd/.local/share/zik-crewvault/evidence
```

Do not place this directory under `public/`, `static/`, or any path served directly by the web server. Back it up alongside the database. If the application later moves to multiple app instances, replace local disk storage with shared private object storage before enabling uploads across instances.

## Scope still requiring production acceptance

The source patch does not configure a system service, object-storage provider, antivirus scanner, retention policy, or backup job. Those must not be represented as complete merely because the application stores evidence privately on the VPS filesystem.
