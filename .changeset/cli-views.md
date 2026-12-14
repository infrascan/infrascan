---
"@infrascan/cli": minor
---

Serve views with `infrascan mcp`. A `views.json` in an environment's folder in the store defines views of its latest snapshot, such as one with noisy resources collapsed into a node by a `reduce` translation:

```json
{
  "views": [
    {
      "name": "no-pr-previews",
      "description": "prod without per-PR preview stacks",
      "version": 1,
      "translations": [
        {
          "type": "reduce",
          "rule": {
            "id": "pr-previews",
            "service": "lambda",
            "glob": "arn:aws:lambda:*:*:function:pr-*"
          }
        }
      ]
    }
  ]
}
```

`list_graphs` lists each view after its snapshot, and every tool reads it through its `graph` argument. The file is read on every call, so an AI assistant that edits it sees its changes without a restart, and an invalid file is reported to the assistant with every problem.
