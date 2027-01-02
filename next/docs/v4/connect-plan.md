# Connecting Google Calendar, Drive backups and Health Connect (prepared Jan 2, 2027)

Nothing here is connected. Each step below is yours or needs your yes, and they are asked one at a time. The code for
each part is written and tested on made-up data (calendar gateway, Drive upload client, Health Connect companion).

## Google Calendar (read-only) and Drive backups: what each needs
| Need | Calendar | Drive backups |
|---|---|---|
| Google permission | `calendar.events.readonly`: read your events, change nothing | `drive.file`: only the files Level 27 makes, in one folder |
| Where the Google sign-in lives | Supabase function `l27-calendar`; the refresh token is stored encrypted and never reaches the page | In the page, for each upload; the file is already locked before it leaves the device |
| Your Google Cloud project | Yes (free, no billing) | The same project |
| Secrets you set yourself (Claude never sees them) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `L27_TOKEN_KEY` in Supabase secrets | none (the client id is public) |
| Database change | one table, `l27_connections` (shown to you before it runs) | none |
| Live app change | a Connect button, after the release gate | a Back up to Drive button, after the release gate |

Google's own page (Manage App Audience) says an app in **Personal mode** is limited to the one Google account that made
it, needs no verification, and is not subject to the 7-day token expiry that "Testing" apps have. That fits Level 27.

## The Google steps, in order (one at a time)
1. Create a Google Cloud project, free: https://console.cloud.google.com/projectcreate. No billing account is needed.
2. In Google Auth Platform, Audience: choose Personal use for the project, so only your own Google account can sign in.
3. Turn on the Google Calendar API and the Google Drive API for that project (API Library).
4. Create an OAuth client of type Web application, with the redirect address of the `l27-calendar` function and the
   app's own address as the allowed origin. Google shows a client id and a secret.
5. Put the client id, the secret and a new random token key into Supabase secrets yourself.
6. Approve the `l27_connections` table (SQL shown first), then the function deploy.
7. In Level 27, tap Connect: Google shows the read-only calendar screen; you approve it there.
Undo at any time: Disconnect in Level 27, and remove access at https://myaccount.google.com/permissions.

## Health Connect on the Galaxy A16 (one tap at a time)
Goal of the first test: see whether Mi Fitness puts your watch's steps and sleep into Health Connect. If it doesn't,
the companion app can't read them, and typing them in Level 27 stays the way (it always stays available).
1. Open **Settings**.
2. Tap the search icon at the top and type **Health Connect**. Open it.
   (If nothing is found, the phone needs its Android update first: Settings, Software update.)
3. Tap **App permissions**. Is **Mi Fitness** in the list? (Yes or no is all that's needed.)
4. If yes, tap **Data and access**, then **Activity**, then **Steps**: are there entries from the last few days?
5. Back, then **Sleep**: are there entries from the last few nights?
If Mi Fitness isn't listed: in Mi Fitness, open your profile, look for a Health Connect or third-party data setting and
turn it on. Nothing in these steps shares data with Level 27; they only show what the phone already has.
Google's pages used: "Manage connected apps in Health Connect" and "Find your Health Connect data".
