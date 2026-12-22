import { InterceptorChain } from '../sdkInterceptors';

describe('InterceptorChain', () => {
  it('runs request interceptors in registration order', async () => {
    const chain = new InterceptorChain<string>();
    chain.useRequest((r) => `${r}-a`);
    chain.useRequest((r) => `${r}-b`);
    expect(await chain.runRequest('req')).toBe('req-a-b');
  });

  it('runs response interceptors in reverse registration order', async () => {
    const chain = new InterceptorChain<unknown, string>();
    chain.useResponse((r) => `${r}-a`);
    chain.useResponse((r) => `${r}-b`);
    expect(await chain.runResponse('res')).toBe('res-b-a');
  });

  it('execute() threads request through fn and response interceptors', async () => {
    const chain = new InterceptorChain<string, string>();
    chain.useRequest((r) => `${r}!`);
    chain.useResponse((r) => `${r}?`);
    const result = await chain.execute('req', async (r) => `handled:${r}`);
    expect(result).toBe('handled:req!?');
  });

  it('routes a thrown error through error interceptors', async () => {
    const chain = new InterceptorChain<string, string>();
    const seen: unknown[] = [];
    chain.useError((e) => {
      seen.push(e);
      return e;
    });
    await expect(
      chain.execute('req', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(seen).toHaveLength(1);
  });

  it('an error interceptor can recover by returning a non-error value', async () => {
    const chain = new InterceptorChain<string, string>();
    chain.useError(() => 'fallback');
    const result = await chain.execute('req', async () => {
      throw new Error('boom');
    });
    expect(result).toBe('fallback');
  });

  it('propagates the error when no error interceptor is registered', async () => {
    const chain = new InterceptorChain<string, string>();
    await expect(
      chain.execute('req', async () => {
        throw new Error('unhandled');
      }),
    ).rejects.toThrow('unhandled');
  });
});
