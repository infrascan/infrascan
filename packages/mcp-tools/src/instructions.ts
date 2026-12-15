/**
 * The server instructions: what the tools are for and when to reach for them.
 * MCP clients such as Claude Code put them in the model's context, which is
 * what lets a model use the tools for a question about the user's
 * infrastructure that does not mention Infrascan.
 *
 * They are fixed text. A client reads them once, at initialize, while the
 * graphs a server can serve change as new scans are stored, so the scope of
 * each graph comes from list_graphs instead.
 *
 * createInfrascanMcpServer sets them. A server that offers the tools through
 * registerTools can pass them in its own instructions.
 */
export const SERVER_INSTRUCTIONS = [
  "Infrascan: read-only graphs of the user's own cloud infrastructure, where each node is a resource (e.g. a Lambda function, ECS service, load balancer, S3 bucket, subnet or security group) and each edge a relationship between two of them. Each graph is a snapshot from one scan of an environment, such as prod or staging.",
  "Use these tools whenever the user asks about their cloud infrastructure, even without mentioning Infrascan: which resources they have and where; what a resource is connected to, can access or is accessed by (IAM permissions, network paths, triggers); what an IP address, CIDR block or DNS name belongs to; what is in a VPC and how its traffic is routed and allowed (subnets, security groups, route tables, network ACLs, gateways); or what a change to one resource would affect. Look in the graph before guessing or asking the user to run cloud CLI commands.",
  `Call list_graphs first: it lists the environments, each with its latest snapshot, and each graph's id, environment, scan time and the accounts and regions it covers. Every other tool takes a graph argument that names what it reads, by type: { "type": "snapshot", "id": ... } for one scan; { "type": "view", "environment": ..., "name": ... } for a saved view, at its latest version over the latest snapshot; or { "type": "pinned_view", "id": ... } for one exact build of a view. To compare environments or scans, call the same tool with each. A graph listed with a view field is a view of a snapshot, with noisy resources collapsed, hidden or removed: read it by name with type view, which keeps working when the view changes or the environment is scanned again. Its snapshot holds every resource in full.`,
  "To find ids, use search_infrastructure (by id, name, DNS name, IP address or CIDR block, region, account, category, security group, subnet or load balancer) or list_vpc_resources (by VPC id); summarise_infrastructure summarises a graph by category, with how many resources each holds and how many are connected to nothing, and gives the values of the category filter. Follow relationships with get_neighbouring_node_ids, and read full detail with get_infrastructure_entities.",
  "A graph is a point-in-time scan, not a live view, and the tools make no cloud API calls. A resource can have changed since the scan or not have been scanned: say so rather than concluding it does not exist.",
].join("\n\n");

/**
 * Added to the server instructions when the server serves views and lets the
 * model write them (createInfrascanMcpServer's `views` option).
 */
export const VIEW_INSTRUCTIONS = `When the user describes how they want to see their infrastructure, such as with noisy resources collapsed (many similar functions, tasks, queues or log groups) or without resources connected to nothing or particular resources they name, write them a view of one environment, which every view tool takes as its environment argument from list_graphs (ask the user which environment when it is not clear): find what is noisy with summarise_infrastructure on its latest snapshot, then try translations with preview_view until its report matches the request, then save them as a new view with fork_view and read it with the graph it returns, { "type": "view", "environment": ..., "name": ... }, which keeps working when the view is changed. To change a saved view, preview it by name, then ask the user whether to replace it (overwrite_view) or keep it and save the change as a new view (fork_view), as views keep no history. Saving writes only view metadata, never cloud resources.`;
