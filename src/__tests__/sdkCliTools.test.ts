import { SdkCli } from '../sdkCliTools';

describe('SdkCli', () => {
  it('registers and runs a command', async () => {
    const cli = new SdkCli();
    cli.register({ name: 'greet', description: 'says hello', handler: () => 'hello' });
    expect(await cli.run(['greet'])).toBe('hello');
  });

  it('passes positional args and options to the handler', async () => {
    const cli = new SdkCli();
    cli.register({
      name: 'echo',
      description: 'echoes input',
      handler: (ctx) => `${ctx.args.join(',')}|${JSON.stringify(ctx.options)}`,
    });
    const result = await cli.run(['echo', 'a', 'b', '--loud', '--name=world']);
    expect(result).toBe('a,b|{"loud":true,"name":"world"}');
  });

  it('throws for an unregistered command', async () => {
    const cli = new SdkCli();
    await expect(cli.run(['missing'])).rejects.toThrow('unknown command');
  });

  it('throws when argv is empty', async () => {
    const cli = new SdkCli();
    await expect(cli.run([])).rejects.toThrow('no command given');
  });

  it('help() lists every registered command when called with no argument', () => {
    const cli = new SdkCli();
    cli.register({ name: 'a', description: 'does a', handler: () => '' });
    cli.register({ name: 'b', description: 'does b', handler: () => '' });
    const help = cli.help();
    expect(help).toContain('a: does a');
    expect(help).toContain('b: does b');
  });

  it('help(name) describes a single command, or reports it unknown', () => {
    const cli = new SdkCli();
    cli.register({ name: 'a', description: 'does a', handler: () => '' });
    expect(cli.help('a')).toBe('a: does a');
    expect(cli.help('missing')).toBe('unknown command "missing"');
  });
});
