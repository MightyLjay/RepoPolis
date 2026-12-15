# How accurate is the map?

Measured on 2026-12-16 with `npm run accuracy` on 13 public projects, at their newest commit that day.

| Repo | Main language | Files | Exact | Estimated | Roads | Imports found | Missed | Time |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| sindresorhus/ky | typescript | 116 | 99 | 0 | 207 (1 est.) | 206 (100%) | 0 | 888 ms |
| shadcn-ui/taxonomy | tsx | 187 | 134 | 0 | 291 (15 est.) | 276 (100%) | 0 | 168 ms |
| withastro/starlight | typescript | 1125 | 337 | 94 | 757 (137 est.) | 744 (99%) | 3 | 647 ms |
| pallets/flask | python | 236 | 105 | 0 | 231 (32 est.) | 482 (100%) | 0 | 237 ms |
| gin-gonic/gin | go | 129 | 99 | 0 | 216 (204 est.) | 31 (100%) | 0 | 275 ms |
| google/gson | java | 319 | 271 | 0 | 1216 (129 est.) | 1154 (100%) | 0 | 814 ms |
| square/okio | kotlin | 413 | 359 | 0 | 774 (382 est.) | 880 (100%) | 0 | 905 ms |
| sharkdp/fd | rust | 60 | 25 | 0 | 60 (1 est.) | 77 (100%) | 0 | 95 ms |
| sinatra/sinatra | ruby | 292 | 147 | 4 | 242 (94 est.) | 148 (100%) | 0 | 317 ms |
| DaveGamble/cJSON | c | 215 | 117 | 0 | 179 (8 est.) | 171 (77%) | 51 | 339 ms |
| fmtlib/fmt | cpp | 148 | 82 | 0 | 171 (1 est.) | 170 (95%) | 8 | 2667 ms |
| slimphp/Slim | php | 76 | 72 | 0 | 163 (51 est.) | 112 (100%) | 0 | 110 ms |
| DapperLib/Dapper | c_sharp | 237 | 166 | 0 | 241 (239 est.) | 0 (0%) | 2 | 737 ms |

## What the columns mean

- **Exact / Estimated:** files read with tree-sitter (which understands the language) and files read with text search.
- **Roads:** connections drawn on the map. Estimated ones are marked `est.` and drawn differently in the city.
- **Imports found / Missed:** imports that point inside the project, and whether they lead to a building. Imports of outside packages (React, Flask's own dependencies) aren't counted.
- **Time:** reading and connecting every file, without the download, on the laptop this was built on.

## What to know before trusting the numbers

- **"Found" doesn't mean "correct".** It only says the import led somewhere. To check correctness, about 10 random roads per project were compared with the line of code behind them, which turned up mistakes in Ruby, Go and C# that are now fixed and covered by tests.
- **The missed ones are mostly not our mistakes.** In cJSON, 49 of the 51 missed files don't exist in the repo: its tests name made-up headers such as `funky.h` on purpose. The other two are Ruby scripts loaded relative to the folder the command runs in. In fmt, all 8 belong to an outside library. Dapper's 2 are in a website template, where `/` depends on where the site is published.
- **Go, C# and parts of Java, Kotlin, PHP and Ruby have no import to follow.** Files in the same folder (or, in C# and Ruby, the same project) use each other's names directly. We connect them by matching those names, so these roads are always marked as estimated. When two files declare the same name, we draw no road instead of guessing.

## Known gaps

- Swift, Dart, Astro and some smaller languages are read with text search only. The Swift grammar crashes Node, and the Dart one is too new for our version of tree-sitter.
- In Kotlin projects built for several platforms (okio), an import can lead to the version of a file for a different platform.
- C# roads can't tell apart a class and a property with the same name in every case.
