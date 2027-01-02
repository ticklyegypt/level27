# Password rotation and ending old sessions (procedure, not run)

You do these steps yourself. Claude never sees the password and never changes sign-in settings.

## Before you start
1. On a signed-in device, open **You → Backup** and make an encrypted export. Keep the key apart from the file.
2. Make sure every device shows **Saved** (nothing waiting), so no change is lost when sessions end.

## Change the password
1. In Level 27 sign in with the email link or code (the password is not needed).
2. In the Supabase dashboard for project `level27`: Authentication → Users → your user → **Send password recovery**,
   or set a new password there. Use a new password from a password manager, not one used before.

## End every other session
The supported way is the Supabase client call `auth.signOut({ scope: 'others' })`, run from the device you keep.
It ends every other device's session. V2 has no button for it yet; adding one ("Sign out other devices" in You)
is proposal 4 in the stabilization report. Until then, the dashboard's user page is the place to look for the
option; I couldn't check the dashboard tonight, so I haven't named a button that may not be there.
Each other device shows the sign-in screen at its next token refresh (within about an hour).

## Check
- A device you didn't sign in again can't read or write (row security blocks it).
- The Saved pill is green on each device you signed back in.

## If something goes wrong
Sign in with the email link; your data is in the account and on each device's own copy. Restore from the export only if records are missing, with nothing ticked at first.
