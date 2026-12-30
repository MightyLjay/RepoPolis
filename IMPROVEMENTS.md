# Improvements

Small improvements made after the project was finished and online, one line per round. They're on the branch
`improvements`, and nothing here is pushed or online yet.

## Done

1. **An answer on a phone.** After opening a file, asking a question showed the city as a dot in the middle of the screen; now it fills the width. Stops without room for their name show their number, where they used to have no sign at all. Tested with two new unit tests, a new browser test that fails on the old version, and by hand on a phone, a small phone and a laptop.
2. **Speed tests you can trust.** The seven tests that measure speed could fail at random when the computer was busy with something else; now each counts the shortest of up to 8 tries, with the same limits as before. Tested by running all 202 unit tests twice on a computer at 100%, and by putting five old, slow versions of the code back: every one is still caught.
3. **What a file is for.** A comment about one detail could be shown as the author's description of the whole file: `app.ts` in the demo project said "bootstrapCache is passed in by the server…" and now says "Builds the Express app without starting it." Commands, lists and GitHub's standard notes no longer count as a description either, a long comment is read from its first line, and "It can create and 1 more" became "It can create, and more". Tested with three new unit tests that fail on the old version, and by comparing the sentences of 2,440 files in ten real projects before and after.
4. **A note that covers nothing.** The yellow note about an exact version or a missing file covered half of the search box and both main buttons on a phone and a tablet, and the search results on a laptop. Now it stands below the search box with the buttons under it, the search results come over it, and in the list it's part of the page. On the smallest phones, the two main buttons no longer stick out of the screen. Tested with a new browser test on five screen sizes, four of which fail on the old version, and by looking at each size.
5. **A diagram you can read.** In an answer's diagram, file names were cut in the middle of a word ("StaffDashboard.t" and "sx") and the letters could shrink to 8 pixels. Now names stay whole, the diagram turns from left to right when that fits better, and its letters never get smaller than 11 pixels. Tested with a new browser test that fails on the old version, and by looking at eight different diagrams, by day and by night, on a phone and a laptop.
6. **A share window that says what it's doing.** Its picture takes a few seconds to draw, and until then you saw an empty dark box. When the picture couldn't be made, the box stayed empty. Now it says that the picture is being drawn, or that it isn't available and the links still work. Tested with a new browser test that fails on the old version, and by looking at all three states on a phone and a laptop. The same round checked ten screens for accessibility with axe, by day on a laptop and by night on a phone, and found no problems.
7. **Every stop of a tour in sight, also on a phone.** The camera always kept 190 pixels free for the tour's card, but the card covers between 150 and 257. On a phone held sideways, the sign of a tall building was cut off at the top, and on a small phone a long caption hid the whole building. Now the camera uses the card's real height, and a very long caption scrolls inside the card. The yellow note, which also covered the building on a phone, waits until the tour is over. Tested with new browser tests on a small phone, a sideways phone and a laptop, a camera test with phone sizes, and by walking the Barangay tour on both phone sizes. The two phone faults and the note fail on the old version.
8. **A mistyped link moves nothing.** On the start page, the message about a wrong link took two lines, touched the line below it and pushed the examples and "Pick a folder" down, just as you were about to click. Now it says "Use a link like github.com/owner/repo", which fits on one line, and the smallest phones keep room for two. Tested by extending the browser test to this message and to a small phone, five screen sizes in all, and by putting the old message back in the page: everything moved again. The same round walked through the pages for a wrong address, a project that doesn't exist and a reloaded folder, and found nothing wrong.

## Seen, not fixed yet

- During a tour, a green folder sign can hang in front of the building you're visiting. It's rare: 1 of 36 stops in three real tours.
- With the page zoomed in to 200%, the open box "How to read the city" covers the edge of the button "Take a first tour".

## Ideas for you to decide

Nothing yet.
