---
"@infrascan/node-reducer-plugin": patch
---

Collapse nodes with less work. A rule's glob is parsed once per rule, rather than once for every node it is tested against, and an edge that many collapsed nodes share is added to the collapsed node once, rather than added again and refused for each of them. The collapsed graph is the same.
