# Self-hosted Supabase (Coolify): Google sign-in on the `supabase-auth` service

Coolify's Supabase template only forwards the variables its compose file lists.
Google is not among them, so add these lines to the `supabase-auth` service's
`environment:` list (Service → **Edit Compose File**):

```yaml
      - 'GOTRUE_EXTERNAL_GOOGLE_ENABLED=${GOTRUE_EXTERNAL_GOOGLE_ENABLED:-false}'
      - 'GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=${GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID}'
      - 'GOTRUE_EXTERNAL_GOOGLE_SECRET=${GOTRUE_EXTERNAL_GOOGLE_SECRET}'
      - 'GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI=${GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI}'
```

Then set the four values under **Environment Variables**, and set
`ENABLE_EMAIL_SIGNUP=false` for Google-only. Set `ENABLED=true` last: GoTrue
refuses to start if a provider is enabled with an empty secret or redirect URI.

Also check **General → PostgreSQL · Database Name**: it must be `postgres`
(where the schema lives). Any other name makes auth, rest and storage
crash-loop with `database "<name>" does not exist`.
