# Pharmigo — Backend changes still required (Round 7 frontend done)

Frontend (pharmigo-cloud-web, branch fix/round7) now sends
`Authorization: Bearer <session token>` on every `/api/db/*` call and
derives the tenant from the JWT claim when a JWT is present. The
`?tenant=` query param is still attached as a backward-compatible
fallback — remove it once the backend enforces token tenancy.

Backend checklist (pharmigo-backend, needs repo access):

1. **JWT auth on every endpoint.** `/api/saas/verify-tenant-login` must
   return a signed JWT (`token` field) with claims: `tenant` (domain),
   `userId`, `role`, `exp`. Verify the signature on `/api/db/sync`,
   `/api/db/update`, `/api/lan-sync/*` and every other `/api/*` route.
   Reject missing/invalid tokens with 401.
2. **Tenant from token only.** Ignore `?tenant=` for authorization
   decisions. Unknown tenant in token → 403. Unknown tenant slug on
   public routes → clean "tenant not found" response, never a branded
   login for a non-existent tenant.
3. **Password hashing server-side.** Store bcrypt/argon2 hashes in the
   tenants/users tables; verify on login server-side. The web client
   currently hashes locally (SHA-256) as an offline stop-gap — replace
   with server verification and stop accepting client-side password
   fields in `/api/db/update` employee payloads.
4. **Never return passwords to the client.** `/api/db/sync` must strip
   `password` from employees/agencies rows (or move credentials to a
   separate auth table that is never synced). Split the whole-DB sync
   into table-wise authorized endpoints; delta sync preferred.
5. **First-admin provisioning.** Tenant signup creates the first admin
   server-side with a hashed password; no client-side fallback account
   exists anymore (removed in Round 7). Existing tenants whose only
   admin came from the old hardcoded fallback need a one-time
   server-side admin creation/reset path.
6. **Recovery.** Email OTP delivery must actually work (Round 6 school
   test found OTP "unavailable" on the shared backend pattern);
   recovery keys must be bound to the tenant record they were issued
   for and single-use.
7. **Audit log.** Append-only server log for login, price/stock/fee
   changes, sale returns, password resets (who/when/old→new).
8. **Rate limiting** on login + recovery endpoints (per tenant + IP).
9. **Secrets** stay in Railway/Cloudflare env only (DATABASE_URL,
   JWT_SECRET, RESEND_API_KEY, AI keys) — never in either repo.

Frontend behavior until backend lands: local/offline login still works
with hashed local credentials; cloud login stores only the returned
token (or a local session id) and never persists the password.
