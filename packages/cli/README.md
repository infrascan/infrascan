# @infrascan/cli

The Infrascan CLI is a thin wrapper around the Infrascan SDK which outputs its state to the local file system.

Scans are kept in your Infrascan store, `~/.infrascan/store`: a directory of environments (such as `prod` or `staging-eu`), each holding immutable snapshots of its scans. `quickstart` and `scan --env` write snapshots into it, `render --env` renders an environment's newest snapshot, and `mcp` serves them to AI assistants. Every command that uses the store takes `--store <path>` to use one somewhere else.

The Infrascan CLI exposes five commands: quickstart, scan, graph, render and mcp. A scan will read in all of the information that it can from your AWS account, and write it to your local file system. You can then run the graph command to take that scan output and convert it into an infrastructure diagram.

## Prerequisite

Infrascan requires read access to your AWS account to generate its graphs. Read access can be given by specifying a profile in your [AWS credentials file](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-files.html), or by using the [default credential provider chain](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html) and providing a role to assume.

## Quickstart

### Quickstart command

The `quickstart` command scans one or more accounts and generates both graphs in one step:

```sh
infrascan quickstart
```

It's interactive, and prompts for anything you didn't pass as a flag:

1. Where to load credentials from: environment variables, a profile from your AWS config/credentials files, an IAM role to assume, or the default credential provider chain.
2. Which profile to use (when using a profile).
3. Which regions to scan. The default region from your AWS config is preselected.
4. Whether to add another account to the environment. Each one goes through the same steps, and every account is scanned into one combined graph.
5. What to name the environment, offering `default`. Pass `--env <name>` to skip this.

Adding accounts is only offered when credentials aren't given as flags. Regions given with `--region` apply to every account added.

Credentials and regions can also be given as flags, which mirror the `profile` and `roleToAssume` keys of the scan config file:

```sh
infrascan quickstart --profile staging --region eu-west-1 --region us-east-1
infrascan quickstart --role-to-assume arn:aws:iam::000000000000:role/InfrascanReadOnly --region eu-west-1
infrascan quickstart --credential-source env --region eu-west-1
```

quickstart needs a terminal to prompt in, unless it's given an environment file with `--config` or names a saved environment with `--env`, which leave nothing to prompt for. Without a terminal (e.g. in CI), pass `--config` or `--env`, or use [`scan`](#scan) and [`graph`](#graph). Anything else exits with an error.

To scan several accounts into one graph, pass an environment file with `--config`. It uses the same format as the [scan config file](#scan), so the same file works with `infrascan scan -c`. As with `scan`, `--region` replaces the regions of every account. Accounts are scanned in turn, and the first failure stops the run.

```sh
infrascan quickstart -c environment.json
```

Every run is saved into your store, without asking, as a new snapshot of the environment: `~/.infrascan/store/<environment>/snapshots/<environment>-YYYYMMDDHHMMSS/`. The environment is the one named with `--env`; otherwise quickstart asks for a name, or uses `default` without a terminal. A new environment's accounts are saved in its `environment.json`, so `infrascan scan --env <name>` can scan it again. An existing environment is reused when it lists the same accounts, and is never overwritten: with different accounts, quickstart asks for another name, or exits with an error without a terminal.

When `--env` names an environment already saved in the store, and neither `--config` nor a credential flag is given, quickstart skips setup and scans the accounts in its `environment.json`, as `infrascan scan --env` does. `--region` replaces their regions for that run only, and the saved environment is left unchanged.

```sh
infrascan quickstart -c environment.json --env prod --store /srv/infrascan
infrascan quickstart --env prod --store /srv/infrascan
infrascan quickstart --env staging-eu --region eu-west-1
```

Services are scanned in parallel, 3 at a time by default. Each stream scans one service at a time, in every region, so a slow service only holds up its own stream. Pass `--service-parallelism <count>` to change how many run at once, or `--service-parallelism 1` to scan one at a time:

```sh
infrascan quickstart --env prod --service-parallelism 5
```

While scanning, a status line shows every service in progress and the region it's scanning, and a line is printed as each service finishes. Once complete, the snapshot holds:

- `graph.json`: the visual graph, which can be viewed with `infrascan render --env <environment> --browser` (see [Render](#render))
- `graph.informational.json`: the informational graph (see [Graph](#graph)), which an AI assistant can query with [`infrascan mcp`](#mcp)
- `snapshot.json`: the snapshot's id, environment, scan start and completion times, and the accounts and regions scanned

The run reports the environment, the snapshot id and the paths it wrote, and ends with next steps: the `render` command, the `mcp` command, how to add the MCP server to Claude Code (a `claude mcp add` command) and to Claude Desktop (a `claude_desktop_config.json` snippet), and the `scan --env` command to scan the environment again.

The raw scan state (`metadata.json` and a JSON file per service call) goes to a new temporary directory, which is deleted once the snapshot is saved and kept when the scan fails. `quickstart.log`, which holds the verbose output from the scan, goes to a temporary directory of its own. Both paths are printed when they're kept.

### Fastest Possible

Run a scan:

```sh
infrascan scan --region us-east-1
```

Generate a graph

```sh
infrascan graph
```

View it in browser:

```sh
infrascan render --browser
```

Or paste it into [render.infrascan.io](https://render.infrascan.io)

### Scan

To run a scan command, we first need to create the config file. The config file will tell the CLI which regions to scan, and how to authenticate with AWS. The config file format is:

```json
[
  {
    "regions": ["eu-west-1", "us-east-1"],
    "profile": "infrascan-read-access-staging"
  },
  {
    "regions": ["eu-west-1"],
    "roleToAssume": "arn:aws:iam::000000000000:role/InfrascanReadOnlyRolePreProd"
  }
]
```

The accounts can also be wrapped in an object, `{ "accounts": [...] }`, the format of a store's `environment.json`.

Each entry is one account. If `regions` is left out, every region enabled for the account is scanned: regions that need no opt-in, plus opt-in regions the account has opted into.

The scan command takes our config file and an output directory as arguments. The output directory is where all of the state generated during the scan will be written. This will be used by our graph command to produce an infrastructure diagram.

```sh
infrascan scan -c config.json -o ./state
```

An entry's credentials come from `profile`, then `roleToAssume`, then `"credentialSource": "env"` (environment variables, which a saved quickstart environment can use). An entry with none of these uses the default credential provider chain.

The config file is checked when it's loaded: an unknown key (such as a misspelt `"regoins"`) or a value of the wrong type is an error, and every problem in the file is listed at once.

The state directory should contain JSON files in the format of: `<AccountID>-<Region>-<Service>-<FunctionCalled>.json`.

To scan an environment saved in your store instead, pass `--env`. It reads the environment's accounts from its `environment.json`, scans them, builds both graphs and writes a new snapshot into the store, where `infrascan mcp` serves it. `--region` replaces the regions of every account for this scan. `--env` can't be combined with `--config` or `--output`.

```sh
infrascan scan --env prod
infrascan scan --env prod --store /srv/infrascan
```

The snapshot's id is the environment and the scan's start time in UTC, e.g. `prod-20261205143012`. Two scans of one environment that start in the same second collide, and the second fails before scanning. A scan that fails leaves no snapshot behind, and keeps its raw scan data in a temporary directory, whose path it prints.

### Graph

To convert the scan output into a graph, we run the graph command passing the scan output directory as our input:

```sh
infrascan graph --input ./state
```

The graph output will be saved to a `graph.json` file in the state directory. The graph file contains an array of JSON objects representing the Nodes and Edges of the graph. `infrascan render` draws it with [`@infrascan/graph-renderer`](../graph-renderer). The format is the element format of [cytoscape](https://js.cytoscape.org/), so it can also be loaded there, or translated for any graphing library that supports parent-child relationships.

You can view your graph by pasting the contents of your `graph.json` file into: [render.infrascan.io](https://render.infrascan.io).

To use the graph as data instead of rendering it (for example, giving it to an LLM or a script), pass `--serializer informational`:

```sh
infrascan graph --input ./state --serializer informational
```

It is saved to `graph.informational.json` in the state directory, so it doesn't replace the visual `graph.json`. The output keeps every scanned attribute of each node as plain JSON, including its parent id in `$graph.parent`. Edges reference their source and target nodes by id.

### Render

The `render` command writes a visual graph into a static webpage, and opens it in your default browser with `--browser`. The page is written to a new temporary directory, or to the path given with `--output`.

To view an environment from your store, pass `--env`. It renders the environment's newest snapshot, and prints the snapshot's id and when it was scanned:

```sh
infrascan render --env prod --browser
infrascan render --env prod --store /srv/infrascan --browser
```

An environment with no snapshots yet is an error, which gives the `scan --env` command to take one. `--env` can't be combined with `--input`.

Without `--env`, `render` reads the graph file given with `--input`: the `graph.json` written by the [graph](#graph) command, or one in a snapshot's folder. It defaults to `./state/graph.json`.

```sh
infrascan render --input ./state/graph.json --browser
```

### Env

The `env` command manages the environments in your store, `~/.infrascan/store` unless `--store` names another:

```sh
infrascan env list        # each environment, its accounts, snapshot count and when it was last scanned
infrascan env get prod    # an environment's accounts and regions, and its snapshots
infrascan env rm prod     # deletes an environment and every snapshot in it
```

`env rm` asks before deleting an environment that holds snapshots, including incomplete ones from a scan that failed or is still running. Pass `--yes` (`-y`) to delete it without asking; without a terminal to ask in, it refuses unless `--yes` is given. An environment with no snapshots is deleted straight away.

### MCP

The `mcp` command lets an AI assistant query the graphs in your store through the [Model Context Protocol](https://modelcontextprotocol.io): list the snapshots of each environment, find resources by name, DNS name or IP address, walk their relationships and inspect VPC networking. It serves the tools from [`@infrascan/mcp-tools`](https://www.npmjs.com/package/@infrascan/mcp-tools) over stdio, so it's run by an MCP client rather than by hand. It reads the store and makes no AWS calls.

It serves `~/.infrascan/store` by default, so it needs no flags. For example, to add it to Claude Code:

```sh
claude mcp add infrascan -- npx -y @infrascan/cli mcp
```

Or in an MCP client's JSON config:

```json
{
  "mcpServers": {
    "infrascan": {
      "command": "npx",
      "args": ["-y", "@infrascan/cli", "mcp"]
    }
  }
}
```

To serve a store somewhere else, add `--store` with its absolute path: `mcp --store /srv/infrascan`. A `--store` path that doesn't exist, or a directory that isn't an Infrascan store, stops the server at startup with an error. A missing default store is served as an empty one.

The server lists the store on every call, so new scans are served without restarting it. A committed snapshot never changes, so its manifest is read once, and its graph is kept while it is among those last read. Its `list_graphs` tool lists the environments with their latest snapshots, and each snapshot's id, environment, scan times, and accounts and regions, and every other tool names the graph it reads in its `graph` argument: a snapshot by id, or a view by environment and name.

#### Seeing a graph in the conversation

In a client that supports [MCP Apps](https://github.com/modelcontextprotocol/ext-apps), ask the assistant to show you an environment or a view and it draws the graph in the conversation, with the `show_view` tool. There you can search, select a resource to see what it connects to, and shape a [view](#views) by clicking: remove a resource, collapse the resources like it into one node, expand a collapsed node, hide the resources connected to nothing, undo, and save what you see as a view. You can also ask for a change in words, in the box under the graph or in the conversation, and the assistant draws the changed graph. Nothing is saved until you save it. Other clients are not offered `show_view`: ask for a view and the assistant describes it with `preview_view` instead.

#### Views

A view is an environment's latest snapshot with noise removed, such as hundreds of similar resources collapsed into one node. Describe the view you want to your AI assistant, such as which resources are noise, and it writes the view with `infrascan mcp`'s `preview_view`, `fork_view` and `overwrite_view` tools. Views are kept in a `views.json` in the environment's folder in the store, e.g. `~/.infrascan/store/prod/views.json`:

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

Each `reduce` translation collapses the nodes its rule matches, under each parent, into one node that keeps their edges and counts them. A rule matches nodes whose category is `service` by id, with either a `glob` or a `regex`. A glob `*` does not match across a `/`, so give each `/`-separated part of an ARN its own pattern, or use a regex. View names and rule ids use lowercase letters, digits and hyphens. A view's `version` counts its changes: raise it with each one, as it is part of the view's id.

A `hide-isolated` translation, `{ "type": "hide-isolated" }`, removes the resources connected to nothing: nodes with no edges and no children, then every parent, such as a VPC or region, that leaves empty. An edge to a security group or other network resource counts as a connection.

A `remove` translation, `{ "type": "remove", "nodes": ["arn:aws:s3:::prod-old-exports"] }`, removes up to 100 nodes by their exact resource ids, with their edges and every node inside them. If a listed id is missing, for example because a newer scan no longer has it, the view fails to build and the assistant is told which id to fix, rather than silently showing the node.

`list_graphs` lists each view after its snapshot, with an id such as `prod-20261205143012~no-pr-previews@v1` and a `view` field. Tools read a view by its environment and name, so it keeps working when the view changes or a new scan arrives. The assistant tries rules with `preview_view`, which reports what each translation collapsed or removed and warns about translations that changed nothing or more than they listed, then saves them with `fork_view`. Views keep no history, so when you change a view the assistant asks whether to replace it (`overwrite_view`) or keep it and save the change as a new view beside it (`fork_view`). Saving writes only `views.json`, never your cloud resources. Each view also records, in `lastRendered`, the last snapshot it was built over without an error. The server reads `views.json` on every call, so you can also edit it by hand without a restart, and an invalid file is reported to the assistant with every problem.
