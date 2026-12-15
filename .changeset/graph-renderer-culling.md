---
"@infrascan/graph-renderer": patch
---

Draw only the boxes, nodes and edges in or near the view, so that zoomed in on a large graph, a frame costs what is on screen and not the whole graph. Moving the pointer between boxes no longer redraws the graph when nothing that is lit changes.
