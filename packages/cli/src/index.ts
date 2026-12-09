#!/usr/bin/env node

import Infrascan from "@infrascan/sdk";
import { registerAwsScanners } from "@infrascan/aws";
import { CommandLineParser } from "@rushstack/ts-command-line";
import EnvCmd from "./commands/env";
import GraphCmd from "./commands/graph";
import McpCmd from "./commands/mcp";
import QuickstartCmd from "./commands/quickstart";
import RenderCmd from "./commands/render";
import ScanCmd from "./commands/scan";
import VersionCmd from "./commands/version";
import { formatHelp } from "./help";

class InfrascanCLI extends CommandLineParser {
  public constructor() {
    super({
      toolFilename: "infrascan",
      toolDescription: "Scan AWS accounts and graph their infrastructure.",
      toolEpilog: 'Run "infrascan <command> -h" for a command\'s options.',
    });

    const infrascanClient = registerAwsScanners(new Infrascan());
    this.addAction(new EnvCmd());
    this.addAction(new GraphCmd(infrascanClient));
    this.addAction(new McpCmd());
    this.addAction(new QuickstartCmd(infrascanClient));
    this.addAction(new RenderCmd());
    this.addAction(new ScanCmd(infrascanClient));
    this.addAction(new VersionCmd());
    formatHelp(this);
  }

  protected onExecute(): Promise<void> {
    return super.onExecute();
  }
}

const commandLine = new InfrascanCLI();
commandLine.execute();
