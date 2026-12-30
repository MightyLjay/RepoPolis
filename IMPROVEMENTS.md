# Improvements

Small improvements made after the project was finished and online, one line per round. They're on the branch
`improvements`, and nothing here is pushed or online yet.

## Done

1. **An answer on a phone.** After opening a file, asking a question showed the city as a dot in the middle of the screen; now it fills the width. Stops without room for their name show their number, where they used to have no sign at all. Tested with two new unit tests, a new browser test that fails on the old version, and by hand on a phone, a small phone and a laptop.
2. **Speed tests you can trust.** The seven tests that measure speed could fail at random when the computer was busy with something else; now each counts the shortest of up to 8 tries, with the same limits as before. Tested by running all 202 unit tests twice on a computer at 100%, and by putting five old, slow versions of the code back: every one is still caught.
3. **What a file is for.** A comment about one detail could be shown as the author's description of the whole file: `app.ts` in the demo project said "bootstrapCache is passed in by the server…" and now says "Builds the Express app without starting it." Commands, lists and GitHub's standard notes no longer count as a description either, a long comment is read from its first line, and "It can create and 1 more" became "It can create, and more". Tested with three new unit tests that fail on the old version, and by comparing the sentences of 2,440 files in ten real projects before and after.

## Seen, not fixed yet

- On a phone and a tablet, the yellow note about an exact version covers half of the search box, and both main buttons are gone until you close it.
- The diagram breaks file names in the middle of a word: "StaffDashboard.t" and "sx".
- The share window starts with an empty dark box while its picture is still being made.
- On the start page, an error message of two lines touches the line below it.
- On a phone held sideways, the sign of the stop you're at can be cut off at the top during a tour.

## Ideas for you to decide

Nothing yet.
