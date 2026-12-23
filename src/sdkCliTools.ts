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

export interface CliConfig {
  defaults?: Record<string, string | boolean>;
  aliases?: Record<string, string>;
}

export interface SdkCliOptions {
  config?: CliConfig;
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
  private readonly config: CliConfig;

  constructor(options: SdkCliOptions = {}) {
    this.config = options.config ?? {};
  }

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
    const resolved = this.config.aliases?.[name] ?? name;
    const command = this.commands.get(resolved);
    if (!command) {
      throw new Error(`SdkCli: unknown command "${name}"`);
    }
    ctx.options = { ...(this.config.defaults ?? {}), ...ctx.options };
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

/** Loads CLI configuration from a JSON file, returning an empty config when
 * the file is missing or unreadable. */
export function loadCliConfig(path: string): CliConfig {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs') as typeof import('fs');
    if (!fs.existsSync(path)) return {};
    return JSON.parse(fs.readFileSync(path, 'utf8')) as CliConfig;
  } catch {
    return {};
  }
}
