# Deployment

The app runs on Vercel with a Neon Postgres database. `vercel.json` puts the functions in Singapore, so create the database there too.

1. Import the repository in Vercel. Set `BETTER_AUTH_SECRET`, `GENIE_API_KEY` and `GENIE_MODEL` for Production. `GENIE_DAILY_TOTAL_LIMIT` caps how many messages Genie answers in a day, and so the model bill. `GENIE_DAILY_USER_LIMIT` does the same for one user.
2. In the project's Storage tab, create a Neon database in Singapore and connect it to Production only, with no connection name. That sets `DATABASE_URL`, and preview deployments never touch the live data.
3. Keep **Enable access to System Environment Variables** on in the project's Environment Variables settings, or set `APP_URL` to the public address yourself. Without either, the app takes its address to be `http://localhost:3000`.
4. From your machine, with `DATABASE_URL` pointing at Neon, run `npm run db:setup` and `npm run db:demo`. Then redeploy, because a deployment only sees the variables that existed when it was made.
5. In the project's Firewall, add one rate limit per IP address that covers `/api/eval/token` and `/api/auth/sign-in/anonymous`. Each new user gets a share of Genie's daily messages. The live app allows 60 requests a minute.

`/api/health` answers 200 once the catalogue is loaded.
