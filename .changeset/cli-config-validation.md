---
"@infrascan/cli": minor
---

The scan config file is validated when it's loaded, by `scan -c` and `quickstart -c`. An unknown key, such as a misspelt `"regoins"` that used to be ignored (and so scanned every region), is now an error that names the key. Every problem in the file is reported at once, e.g. `Account 2, "regions[1]": Expected a region name`.
