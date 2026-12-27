# How accurate is the map?

Measured on 2026-12-25 with `npm run accuracy` on 15 public projects, at their newest commit that day. Measured again on 2026-12-28 on the same commits: the same files, roads, imports and misses.

| Repo | Main language | Files | Exact | Estimated | Roads | Imports found | Missed | Time |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| sindresorhus/ky | typescript | 116 | 99 | 0 | 207 (1 est.) | 206 (100%) | 0 | 533 ms |
| shadcn-ui/taxonomy | tsx | 187 | 134 | 0 | 291 (15 est.) | 276 (100%) | 0 | 112 ms |
| withastro/starlight | typescript | 1138 | 432 | 0 | 762 (16 est.) | 748 (99%) | 3 | 610 ms |
| pallets/flask | python | 236 | 105 | 0 | 231 (32 est.) | 482 (100%) | 0 | 258 ms |
| gin-gonic/gin | go | 133 | 103 | 0 | 223 (211 est.) | 34 (100%) | 0 | 404 ms |
| google/gson | java | 319 | 271 | 0 | 1371 (285 est.) | 1154 (100%) | 0 | 874 ms |
| square/okio | kotlin | 413 | 359 | 0 | 1473 (1120 est.) | 876 (100%) | 0 | 1113 ms |
| sharkdp/fd | rust | 60 | 25 | 0 | 60 (1 est.) | 77 (100%) | 0 | 97 ms |
| sinatra/sinatra | ruby | 292 | 151 | 0 | 242 (94 est.) | 148 (100%) | 0 | 405 ms |
| DaveGamble/cJSON | c | 215 | 117 | 0 | 179 (8 est.) | 171 (77%) | 51 | 366 ms |
| fmtlib/fmt | cpp | 148 | 82 | 0 | 172 (1 est.) | 171 (95%) | 8 | 2273 ms |
| slimphp/Slim | php | 76 | 72 | 0 | 163 (51 est.) | 112 (100%) | 0 | 63 ms |
| DapperLib/Dapper | c_sharp | 240 | 168 | 0 | 244 (239 est.) | 18 (90%) | 2 | 618 ms |
| onevcat/Kingfisher | swift | 330 | 190 | 0 | 695 (682 est.) | 82 (100%) | 0 | 1268 ms |
| felangel/bloc | dart | 1818 | 907 | 0 | 1415 (265 est.) | 1099 (99%) | 3 | 1924 ms |

## What the columns mean

- **Exact / Estimated:** files read with tree-sitter (which understands the language) and files read with text search.
- **Roads:** connections drawn on the map. Estimated ones are marked `est.` and drawn differently in the city.
- **Imports found / Missed:** imports that point inside the project, and whether they lead to a building. Imports of outside packages (React, Flask's own dependencies) aren't counted.
- **Time:** reading and connecting every file, without the download, on the laptop this was built on.

## What to know before trusting the numbers

- **"Found" doesn't mean "correct".** It only says the import led somewhere. To check correctness, about 10 random roads per project were compared with the line of code behind them, which turned up mistakes in Ruby, Go and C# that are now fixed and covered by tests.
- **The missed ones are mostly not our mistakes.** In cJSON, 49 of the 51 missed files don't exist in the repo: its tests name made-up headers such as `funky.h` on purpose. The other two are Ruby scripts loaded relative to the folder the command runs in. In fmt, all 8 belong to an outside library. Dapper's 2 are in a website template, where `/` depends on where the site is published.
- **Go, C#, Swift and parts of Java, Kotlin, PHP and Ruby have no import to follow.** Files in the same folder (or, in C#, Ruby and Swift, the same project) use each other's names directly. A Java or Kotlin test also sees the classes of its own package. We connect them by matching those names, so these roads are always marked as estimated. When two files declare the same name, we draw no road instead of guessing. The same goes for a Java, Kotlin or Scala import of a class kept in a file with another name (`import com.shop.pay.Card` when `Card` is declared in `Cards.kt`): that file is found by matching the name, so its road is an estimate too. Okio has 40 of these, so it has 40 more estimated roads than before this was counted.

## Known gaps

- Some smaller languages are read with text search only. SCSS and Less are read with the CSS grammar: on Bootstrap and Less's own tests, it found every import that text search found, apart from ones in comments, plus 10 that text search missed. Old-style `.sass` files are read the same way, so their imports are followed only when they're in quotes (`@use "theme"`, not `@import theme`).
- A project that takes more than 25 seconds to read is finished with text search, and the map says so. Signal's iOS app (1.5 million lines) used to reach that limit. Since a bug in the Swift grammar was repaired ([lib/grammar-fixes.ts](../lib/grammar-fixes.ts)), it takes 21 seconds and is read in full.
- In Kotlin projects built for several platforms, a source folder with a name of its own (okio's `hashFunctions`) isn't known to belong to a platform, so it's only picked when nothing fits better.
- C#: a project's own additions to `System` and `Microsoft` are left out, because `using System` nearly always means .NET itself.
- C# roads can't tell apart a class and a property with the same name in every case.
