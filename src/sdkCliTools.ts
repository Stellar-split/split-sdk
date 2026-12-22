export interface CliCommandContext {
  args: string[];
  options: Record<string, string | boolean>;
}

export type CliCommandHandler = (ctx: CliCommandContext) => string | Promise<string>;

export interface CliCommand {
  name: string;
  description: string;
  handler: CliCommandHandler;
}

/** Splits `argv` (positional args and `--flag`/`--key=value` options) into
 * a command name plus a {@link CliCommandContext}. */
function parseArgv(argv: string[]): { name: string | undefined; ctx: CliCommandContext } {
  const [name, ...rest] = argv;
  const args: string[] = [];
  const options: Record<string, string | boolean> = {};
  for (const token of rest) {
    if (token.startsWith('--')) {
      const body = token.slice(2);
      const eq = body.indexOf('=');
      if (eq === -1) {
        options[body] = true;
      } else {
        options[body.slice(0, eq)] = body.slice(eq + 1);
      }
    } else {
      args.push(token);
    }
  }
  return { name, ctx: { args, options } };
}

/**
 * A minimal CLI command registry: registers named commands with handlers,
 * dispatches a parsed argv array to the matching one, and renders help
 * text for one command or the whole command list.
 */
export class SdkCli {
  private readonly commands = new Map<string, CliCommand>();

  /** Registers `command`, keyed by `command.name`. */
  register(command: CliCommand): void {
    this.commands.set(command.name, command);
  }

  /** Parses `argv` and runs the matching command's handler, returning its
   * output. Throws if the command name isn't registered. */
  async run(argv: string[]): Promise<string> {
    const { name, ctx } = parseArgv(argv);
    if (name === undefined) {
      throw new Error('SdkCli: no command given');
    }
    const command = this.commands.get(name);
    if (!command) {
      throw new Error(`SdkCli: unknown command "${name}"`);
    }
    return command.handler(ctx);
  }

  /** Renders help text: every registered command and its description if
   * called with no argument, or just one command's description. */
  help(name?: string): string {
    if (name !== undefined) {
      const command = this.commands.get(name);
      return command ? `${command.name}: ${command.description}` : `unknown command "${name}"`;
    }
    return Array.from(this.commands.values())
      .map((c) => `${c.name}: ${c.description}`)
      .join('\n');
  }

  /** Every registered command name. */
  listCommands(): string[] {
    return Array.from(this.commands.keys());
  }
}
