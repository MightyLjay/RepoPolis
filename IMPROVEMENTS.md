# Improvements

Small improvements made after the project was finished and online, one line per round. They're on the branch
`improvements`, and nothing here is pushed or online yet.

## Done

1. **An answer on a phone.** After opening a file, asking a question showed the city as a dot in the middle of the screen; now it fills the width. Stops without room for their name show their number, where they used to have no sign at all. Tested with two new unit tests, a new browser test that fails on the old version, and by hand on a phone, a small phone and a laptop.
2. **Speed tests you can trust.** The seven tests that measure speed could fail at random when the computer was busy with something else; now each counts the shortest of up to 8 tries, with the same limits as before. Tested by running all 202 unit tests twice on a computer at 100%, and by putting five old, slow versions of the code back: every one is still caught.

## Seen, not fixed yet

- On a phone, the yellow note about an exact version covers half of the search box.
- The diagram breaks file names in the middle of a word: "StaffDashboard.t" and "sx".
- Some sentences about a file read badly, such as "The code for ky. It can create and 1 more."
- The share window starts with an empty dark box while its picture is still being made.
- On the start page, an error message of two lines touches the line below it.

## Ideas for you to decide

Nothing yet.
