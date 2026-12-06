# @infrascan/cli

The Infrascan CLI is a thin wrapper around the Infrascan SDK which outputs its state to the local file system.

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
5. Whether to save the environment to a file in the scan config format, so `infrascan quickstart -c` and `infrascan scan -c` can reuse it.

Adding accounts and saving are only offered when credentials aren't given as flags. Regions given with `--region` apply to every account added.

Credentials and regions can also be given as flags, which mirror the `profile` and `roleToAssume` keys of the scan config file:

```sh
infrascan quickstart --profile staging --region eu-west-1 --region us-east-1
infrascan quickstart --role-to-assume arn:aws:iam::000000000000:role/InfrascanReadOnly --region eu-west-1
infrascan quickstart --credential-source env --region eu-west-1
```

quickstart needs a terminal to prompt in, unless it's given an environment file with `--config`, which leaves nothing to prompt for. Without a terminal (e.g. in CI), pass `--config`, or use [`scan`](#scan) and [`graph`](#graph). Anything else exits with an error.

To scan several accounts into one graph, pass an environment file with `--config`. It uses the same format as the [scan config file](#scan), so the same file works with `infrascan scan -c`. As with `scan`, `--region` replaces the regions of every account. Accounts are scanned in turn, and the first failure stops the run.

```sh
infrascan quickstart -c environment.json
```

While scanning, a single status line shows which service is being scanned in which region. Once complete, the graph files are written to the current directory, or to the directory given with `--output`:

- `graph.json`: the visual graph, which can be viewed with `infrascan render --input ./graph.json --browser`
- `graph.informational.json`: the informational graph (see [Graph](#graph)), which an AI assistant can query with [`infrascan mcp`](#mcp)

The run ends with these next steps, filled in with the paths it wrote: the `render` command, the `mcp` command, and how to add the MCP server to Claude Code (a `claude mcp add` command) and to Claude Desktop (a `claude_desktop_config.json` snippet).

The raw scan state (`metadata.json` and a JSON file per service call) and `quickstart.log`, which holds the verbose output from the scan, always go to a new temporary directory, so they don't build up in your working directory. Its path is printed at the end of the run, and the `graph` command can read it again with `infrascan graph --input <path>`.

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

Each entry is one account. If `regions` is left out, every region enabled for the account is scanned: regions that need no opt-in, plus opt-in regions the account has opted into.

The scan command takes our config file and an output directory as arguments. The output directory is where all of the state generated during the scan will be written. This will be used by our graph command to produce an infrastructure diagram.

```sh
infrascan scan -c config.json -o ./state
```

An entry's credentials come from `profile`, then `roleToAssume`, then `"credentialSource": "env"` (environment variables, which a saved quickstart environment can use). An entry with none of these uses the default credential provider chain.

The config file is checked when it's loaded: an unknown key (such as a misspelt `"regoins"`) or a value of the wrong type is an error, and every problem in the file is listed at once.

The state directory should contain JSON files in the format of: `<AccountID>-<Region>-<Service>-<FunctionCalled>.json`.

### Graph

To convert the scan output into a graph, we run the graph command passing the scan output directory as our input:

```sh
infrascan graph --input ./state
```

The graph output will be saved to a `graph.json` file in the state directory. The graph file contains an array of JSON objects representing the Nodes and Edges of the graph. This is formatted to be used with [cytoscape](https://js.cytoscape.org/), however it can be translated into any graphing library (Note: the graphs usually require on being able to create parent-child relationships)

You can view your graph by pasting the contents of your `graph.json` file into: [render.infrascan.io](https://render.infrascan.io).

To use the graph as data instead of rendering it (for example, giving it to an LLM or a script), pass `--serializer informational`:

```sh
infrascan graph --input ./state --serializer informational
```

It is saved to `graph.informational.json` in the state directory, so it doesn't replace the visual `graph.json`. The output keeps every scanned attribute of each node as plain JSON, including its parent id in `$graph.parent`. Edges reference their source and target nodes by id.

### MCP

The `mcp` command lets an AI assistant query your informational graph through the [Model Context Protocol](https://modelcontextprotocol.io): find resources by name, DNS name or IP address, walk their relationships and inspect VPC networking. It serves the tools from [`@infrascan/mcp-tools`](https://www.npmjs.com/package/@infrascan/mcp-tools) over stdio, so it's run by an MCP client rather than by hand. It reads the graph and makes no AWS calls.

Point it at the `graph.informational.json` written by `quickstart` or `graph --serializer informational` (it defaults to `./graph.informational.json`). For example, to add it to Claude Code:

```sh
claude mcp add infrascan -- npx -y @infrascan/cli mcp --input /absolute/path/to/graph.informational.json
```

Or in an MCP client's JSON config:

```json
{
  "mcpServers": {
    "infrascan": {
      "command": "npx",
      "args": [
        "-y",
        "@infrascan/cli",
        "mcp",
        "--input",
        "/absolute/path/to/graph.informational.json"
      ]
    }
  }
}
```

The server reads the graph file again whenever it changes, so a new scan written to the same path is served without restarting it.

The server offers a `list_graphs` tool next to the query tools. It describes the file as one snapshot of the `default` environment, with an id made from the file's modification time (e.g. `default-20261205143012`), and the accounts and regions scanned when a `metadata.json` from `infrascan scan` sits next to the graph. Every query tool takes that id as an optional `graph` argument, which can be left out while there is a single graph.
