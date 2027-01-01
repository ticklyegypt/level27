// The home training plan: kept from V1, now with sets, reps or time, rest, how-to and easier/harder versions per exercise.
export const EX = {
  'Push-ups': { how: 'Hands under shoulders, body in one straight line. Lower your chest to a fist above the floor, then push up.', easy: 'Hands on a bed or table', hard: 'Feet on a chair', rest: 90 },
  'Pike push-ups': { how: 'Hips high like an upside-down V. Bend your elbows to bring your head toward the floor, then press up.', easy: 'Hands on a step, smaller bend', hard: 'Feet on a chair', rest: 90 },
  'Chair dips': { how: 'Hands on the edge of a steady chair behind you. Lower until elbows are at 90 degrees, then push up.', easy: 'Bend your knees, feet close', hard: 'Legs straight, feet on a second chair', rest: 75 },
  'Diamond push-ups': { how: 'Thumbs and first fingers touch under your chest. Keep elbows close as you lower.', easy: 'On your knees', hard: 'Pause 2 seconds at the bottom', rest: 75 },
  'Plank': { how: 'Forearms under shoulders, squeeze your belly and glutes, keep hips level. Breathe slowly.', easy: 'On your knees', hard: 'Lift one foot, switch halfway', rest: 45 },
  'Squats': { how: 'Feet shoulder width, sit back and down until thighs are level with the floor, chest up, then stand.', easy: 'Sit onto a chair and stand', hard: 'Jump at the top', rest: 75 },
  'Reverse lunges': { how: 'Step one foot back, lower the back knee near the floor, push through the front heel to stand.', easy: 'Hold a wall', hard: 'Hold a full backpack', rest: 75 },
  'Glute bridges': { how: 'Lie on your back, knees bent. Push through your heels to lift your hips, squeeze, lower.', easy: 'Smaller lift', hard: 'One leg at a time', rest: 60 },
  'Wall sit': { how: 'Back flat on a wall, slide down until knees are at 90 degrees, hold.', easy: 'Sit higher', hard: 'Hold a backpack on your lap', rest: 60 },
  'Dead bug': { how: 'On your back, arms up, knees over hips. Lower the opposite arm and leg slowly, back flat on the floor.', easy: 'Move only the legs', hard: 'Slower, 3 seconds each way', rest: 45 },
  'Door towel rows': { how: 'Wrap a strong towel around the handles of a closed, locked door. Lean back, pull your chest to the door.', easy: 'Stand more upright', hard: 'Lean back further', rest: 90 },
  'Table rows': { how: 'Lie under a sturdy table, grip the edge, body straight, pull your chest up to the table.', easy: 'Bend your knees', hard: 'Feet on a chair', rest: 90 },
  'Superman hold': { how: 'Lie on your front, lift arms, chest and legs off the floor, hold and breathe.', easy: 'Lift only the arms', hard: 'Pulse arms forward and back', rest: 45 },
  'Hollow hold': { how: 'On your back, lift shoulders and legs, press your lower back to the floor, arms by your ears.', easy: 'Knees bent', hard: 'Arms and legs lower', rest: 45 },
  'Max push-ups': { how: 'One set with good form until you can\u2019t do one more. Write the number down.', easy: '', hard: '', rest: 120 },
  'Max rows or pull-ups': { how: 'One set of rows or pull-ups until you can\u2019t do one more. Write the number down.', easy: '', hard: '', rest: 120 },
  'Burpees': { how: 'Squat, hands down, jump feet back, jump feet in, jump up.', easy: 'Step back instead of jumping', hard: 'Add a push-up', rest: 75 },
  'Walk': { how: 'An easy walk outside or around the house.', easy: 'Shorter', hard: 'Brisker pace', rest: 0 },
  'Stretching': { how: 'Chest, thighs, hips and back, 30 seconds each.', easy: '', hard: '', rest: 0 } };
export const PLAN = {
  2: { n: 'Push day', focus: 'Chest, shoulders and arms', x: [['Push-ups', 4, '8 to 15'], ['Pike push-ups', 3, '6 to 10'], ['Chair dips', 3, '8 to 12'], ['Diamond push-ups', 2, '5 to 10'], ['Plank', 3, '30 to 45 s']] },
  3: { n: 'Legs and core', focus: 'Legs, hips and belly', x: [['Squats', 4, '12 to 20'], ['Reverse lunges', 3, '8 to 12 each leg'], ['Glute bridges', 3, '12 to 20'], ['Wall sit', 3, '30 to 60 s'], ['Dead bug', 3, '8 each side']] },
  4: { n: 'Pull day', focus: 'Back and arms', x: [['Door towel rows', 4, '8 to 12'], ['Table rows', 3, '6 to 10'], ['Superman hold', 3, '20 to 30 s'], ['Hollow hold', 3, '20 to 30 s']] },
  5: { n: 'Full body and test', focus: 'A test set to track your progress', x: [['Max push-ups', 1, 'as many as you can'], ['Max rows or pull-ups', 1, 'as many as you can'], ['Squats', 3, '15'], ['Burpees', 3, '8'], ['Plank', 2, '45 s']] } };
export const REST = { n: 'Rest day', focus: 'Recovery', x: [['Walk', 1, '20 to 30 min'], ['Stretching', 1, '10 min']] };
export const WARM = ['Arm circles, 30 seconds each way', '20 jumping jacks', '10 slow squats', '10 hip circles each way', '10 wall push-ups'];
export const COOL = ['Chest stretch in a doorway, 30 seconds', 'Thigh stretch, 30 seconds each leg', "Child's pose, 45 seconds", 'Slow breathing, 1 minute'];
