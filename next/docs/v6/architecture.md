# V6 Life Simulation: architecture and first prototype

Branch `claude/v6-simulation`, built on V5. Preview only, sample data only. Nothing in V6 reads or writes your
real account, and nothing it works out is saved to your records.

## What it is for
Trying a change before making it: "What if I spend 100 less a day?", "Can I afford a 20,000 repair in May?",
"When does the laptop goal land at 2,500 a month?". It answers with months ahead, a range, and the assumptions.

## Rules it keeps
1. **Deterministic.** The same records and the same levers always give the same months. No AI works out numbers.
   (V3's assistant may later explain a result in words; the numbers stay the engine's.)
2. **Built on the real calculations.** The base is the Money screen's own forecast (usual income, spending pace,
   payment plans). A test checks the simulation's first three months match that forecast exactly.
3. **A range, not false precision.** Low and high come from your slowest and fastest spending month of the last
   three. With less history the range is a labelled 15% guess.
4. **Savings are transfers.** Moving money to savings lowers spendable money and raises savings by the same amount,
   as in V2.
5. **A shortfall is flagged, not carried as debt,** so one bad month doesn't make every later month look worse than
   it would be.
6. **Reads only.** A scenario never changes a record. Turning a scenario into action goes through V5: a draft plan or
   task in the approval queue, which you confirm.
7. **Not advice.** Every result says it's a projection from your records.

## Parts
| Part | File | Status |
|---|---|---|
| Money what-if engine (levers, months, range, compare) | `js/sim/engine.js` | Prototype, 11 tests |
| Savings goal what-if (needed per month, month reached) | `js/sim/engine.js` | Prototype |
| What if screen | `js/screens/sim.js`, `#/sim` | Prototype, 1 screen test |
| Time what-if (countdown, extra time, long days) | | Designed, not built |
| Career what-if (learning pace to finish date) | | Designed, not built |
| Scenario saving and sharing | | Not planned until you want it |
| Turning a scenario into a V5 draft | | Designed: via the approval queue only |

## Readiness gate before it can touch your account
- V5 stable on your account first (it isn't connected yet).
- Your review of the preview and your yes.
- Checks against a few of your real past months, with you, to see whether the ranges hold.
