// packages/platform-cloudflare/src/CfHttpServer.ts
import {
  HttpApp,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/unstable/http"
import { Effect, Layer, ManagedRuntime, Scope } from "effect"

// CF bindings service — injected per request
export class CloudflareBindings extends Effect.Service<CloudflareBindings>()(
  "@effect/platform-cloudflare/CloudflareBindings",
  { accessors: true, effect: Effect.die("CloudflareBindings not provided") }
) {}

// Convert a CF Request → Effect HttpServerRequest
const fromCfRequest = (request: Request): HttpServerRequest.HttpServerRequest =>
  HttpServerRequest.fromWeb(request)

// The main entrypoint — wraps your Effect app as a CF fetch handler
export const toFetchHandler = <E, R>(
  httpApp: HttpApp.Default<E, R>,
  layer: Layer.Layer
    Exclude<R, HttpServerRequest.HttpServerRequest | Scope.Scope | CloudflareBindings>,
    never,
    never
  >
) => ({
  async fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    const bindingsLayer = Layer.succeed(CloudflareBindings, env as any)
    const runtime = ManagedRuntime.make(Layer.mergeAll(layer, bindingsLayer))

    const program = httpApp.pipe(
      Effect.provideService(
        HttpServerRequest.HttpServerRequest,
        fromCfRequest(request)
      ),
      Effect.map(HttpServerResponse.toWeb)
    )

    let cleanup!: () => void
    ctx.waitUntil(new Promise<void>(r => (cleanup = r)))

    try {
      return await runtime.runPromise(program)
    } finally {
      await runtime.dispose()
      cleanup()
    }
  }
})
