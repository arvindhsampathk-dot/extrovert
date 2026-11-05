# Extrovert (v0)

Make a plan, set a minimum, share one link. Friends tap yes / maybe / no. Only yes counts. At the deadline it's on or off.

## Run it locally
    npm install
    npm run dev        # http://localhost:3000, data goes to .data/db.json

## Deploy (Supabase + Vercel, both free tiers)
1. Supabase: new project, SQL editor, paste and run `db/schema.sql`.
2. Settings > API: copy the project URL and the `service_role` key.
3. Push this folder to a GitHub repo, import it in Vercel.
4. In Vercel, add env vars `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`, then deploy.

The service key is only used on the server (API routes). Never put it in client code.

## How it behaves
- Plan links are 12 random characters. Anyone with the link can answer, no signup.
- One seat per browser (random id in localStorage, not a fingerprint). Same name from another device is refused.
- Locking is computed from the deadline, nothing runs on a timer. Before the deadline: open or enough. After: on or off.
- Off plans stop taking answers. The organiser gets a one-tap replacement that pre-fills the form.
- Link previews only show the plan title. No counts, no place.

## Known limits
- Rate limiting is in memory, per server instance. Good enough for friends, not for the public internet.
- A shared phone counts as one seat.
- No notifications. The organiser sends the invite and the check-in through WhatsApp.
