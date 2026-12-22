export type RequestInterceptor<TRequest = unknown> = (
  request: TRequest,
) => TRequest | Promise<TRequest>;

export type ResponseInterceptor<TResponse = unknown> = (
  response: TResponse,
) => TResponse | Promise<TResponse>;

export type ErrorInterceptor = (error: unknown) => unknown | Promise<unknown>;

/**
 * A chain of request/response/error interceptors, run in registration
 * order for requests and reverse registration order for responses — the
 * same "onion" ordering most HTTP client interceptor chains use, so the
 * last-registered request interceptor sees the request closest to the
 * wire, and sees the response first on the way back out.
 */
export class InterceptorChain<TRequest = unknown, TResponse = unknown> {
  private readonly requestInterceptors: RequestInterceptor<TRequest>[] = [];
  private readonly responseInterceptors: ResponseInterceptor<TResponse>[] = [];
  private readonly errorInterceptors: ErrorInterceptor[] = [];

  /** Registers a request interceptor, run in registration order. */
  useRequest(interceptor: RequestInterceptor<TRequest>): void {
    this.requestInterceptors.push(interceptor);
  }

  /** Registers a response interceptor, run in reverse registration order. */
  useResponse(interceptor: ResponseInterceptor<TResponse>): void {
    this.responseInterceptors.push(interceptor);
  }

  /** Registers an error interceptor. Each is given the chance to recover
   * (by returning a non-error value) or rethrow/transform the error. */
  useError(interceptor: ErrorInterceptor): void {
    this.errorInterceptors.push(interceptor);
  }

  /** Runs every request interceptor over `request`, in order, returning
   * the final transformed request. */
  async runRequest(request: TRequest): Promise<TRequest> {
    let current = request;
    for (const interceptor of this.requestInterceptors) {
      current = await interceptor(current);
    }
    return current;
  }

  /** Runs every response interceptor over `response`, in reverse
   * registration order, returning the final transformed response. */
  async runResponse(response: TResponse): Promise<TResponse> {
    let current = response;
    for (let i = this.responseInterceptors.length - 1; i >= 0; i--) {
      current = await this.responseInterceptors[i]!(current);
    }
    return current;
  }

  /** Executes `fn`, running `runRequest`/`runResponse` around it and
   * routing any thrown error through every registered error interceptor
   * in order. If an error interceptor returns a value instead of
   * (re)throwing, that value becomes the resolved result. */
  async execute(request: TRequest, fn: (request: TRequest) => Promise<TResponse>): Promise<TResponse> {
    try {
      const transformedRequest = await this.runRequest(request);
      const response = await fn(transformedRequest);
      return await this.runResponse(response);
    } catch (error) {
      let current: unknown = error;
      for (const interceptor of this.errorInterceptors) {
        current = await interceptor(current);
      }
      if (current instanceof Error) {
        throw current;
      }
      return current as TResponse;
    }
  }
}
