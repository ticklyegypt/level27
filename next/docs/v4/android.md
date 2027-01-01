# Android companion, Health Connect and watch (research)

Devices: Samsung Galaxy A16, Redmi Watch 5 Active, Mi Fitness. **Nothing here is verified on the real devices**, and manual entry stays available permanently.

## What's known
- **Health Connect** is built into Android 14 and later (Settings). The Galaxy A16 has received One UI 9.0 with Android 17 (SamMobile, Dec 2026), so Health Connect is there on an updated phone.
- A web page (the PWA) **can't read Health Connect**. It needs a native Android app that asks for READ_STEPS and READ_SLEEP and then sends daily totals to Level 27.
- **Mi Fitness:** Xiaomi's help page says it can sync "relevant exercise data" to "some third-party platforms" after you turn on cloud sync, but it doesn't name Health Connect or list steps and sleep. Whether the Redmi Watch 5 Active's steps and sleep reach Health Connect has to be tried on the phone: Mi Fitness → Profile → Third-party data.
- Level 27 already imports a watch export file (Body → Import) and has the daily morning check-in for typed values.

## Proposed companion app (V4+, not built)
- Kotlin, Health Connect client, read-only, steps and sleep only. Daily totals, never minute data.
- Permissions: denied → app shows manual entry; granted → daily sync; revoked → stops and says so (the synthetic connector already models these three).
- A typed value for a day always wins over an imported one (the current watch import already works this way).
- Home-screen widget: today's priorities and a quick-capture button, using the same account session. Feasible with Jetpack Glance; not prototyped tonight.
- Install: sideloaded APK at no cost, or Google Play (one-time developer fee).

## To test when you're back
1. Update the A16, open Settings → Health Connect: is Mi Fitness listed?
2. In Mi Fitness, turn on cloud sync and look for Health Connect under third-party data.
3. If steps and sleep appear in Health Connect, the companion app is worth building.
