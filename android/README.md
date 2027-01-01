# Level 27 Companion (Android) — source only, NOT BUILT, NOT TESTED ON A PHONE

Written Jan 1, 2027 for V4. This environment can't download the Android SDK, so this project has **never been
compiled**. Expect small fixes when it is first opened in Android Studio. Nothing here claims to work on the
Galaxy A16 or with Mi Fitness until it has been tried there.

## What it does
- Reads **daily steps and sleep** from Health Connect, read only (READ_STEPS, READ_SLEEP). Nothing else.
- Has **no internet permission**, so it can't send your data anywhere. It shares a CSV file
  (`date,steps,sleep minutes`) that you import in Level 27: Body, then Import, then Spreadsheet file.
  Level 27's import fills only empty days unless you choose to replace, so a value you typed always wins.
- A home-screen widget: days left to the countdown date (June 1, 2027) and today's steps. A tap opens
  Level 27. It can't show tasks or money, because it has no sign-in and no internet.
- If Health Connect is missing or permission is refused, it says so; typing in Level 27 keeps working.

## Why a file and not a direct sync
A direct sync would need your Level 27 sign-in inside a second app and a way for it to write to the database.
The file keeps the companion away from your account entirely. A direct sync can come later, with your yes.

## To build (your step, free)
1. Install Android Studio, open this `android` folder, let it add the Gradle wrapper and SDK 35.
2. Build > Build APK, install it on the phone (allow installs from your computer). No Play Store account needed.
3. First check on the phone: Settings > Health Connect > is Mi Fitness listed and writing steps and sleep?
