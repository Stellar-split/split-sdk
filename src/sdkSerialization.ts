/** A registered custom type's encode/decode pair, tagged in the wire
 * format so {@link deserialize} can find it again regardless of key order. */
export interface CustomTypeCodec<T = unknown> {
  tag: string;
  test: (value: unknown) => value is T;
  encode: (value: T) => unknown;
  decode: (encoded: unknown) => T;
}

interface TaggedValue {
  __type: string;
  value: unknown;
}

function isTaggedValue(value: unknown): value is TaggedValue {
  return typeof value === 'object' && value !== null && '__type' in value;
}

/**
 * JSON-based serialization with pluggable custom-type support, so values
 * JSON can't normally round-trip (bigint, Date, Map, Set, or
 * application-defined classes) can be registered once and serialized
 * transparently afterward.
 */
export class SdkSerializer {
  private readonly codecs = new Map<string, CustomTypeCodec<any>>();

  /** Registers a custom type's codec, keyed by its unique `tag`. */
  registerType<T>(codec: CustomTypeCodec<T>): void {
    this.codecs.set(codec.tag, codec);
  }

  private encodeValue(value: unknown): unknown {
    for (const codec of this.codecs.values()) {
      if (codec.test(value)) {
        return { __type: codec.tag, value: codec.encode(value) } satisfies TaggedValue;
      }
    }
    if (Array.isArray(value)) {
      return value.map((v) => this.encodeValue(v));
    }
    if (typeof value === 'object' && value !== null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = this.encodeValue(v);
      }
      return out;
    }
    return value;
  }

  private decodeValue(value: unknown): unknown {
    if (isTaggedValue(value)) {
      const codec = this.codecs.get(value.__type);
      if (!codec) {
        throw new Error(`SdkSerializer: no codec registered for type "${value.__type}"`);
      }
      return codec.decode(value.value);
    }
    if (Array.isArray(value)) {
      return value.map((v) => this.decodeValue(v));
    }
    if (typeof value === 'object' && value !== null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = this.decodeValue(v);
      }
      return out;
    }
    return value;
  }

  /** Serializes `value` to a JSON string, encoding any registered custom
   * types along the way. */
  serialize(value: unknown): string {
    return JSON.stringify(this.encodeValue(value));
  }

  /** Parses a string produced by {@link serialize}, decoding any tagged
   * custom-type values back into their original form. */
  deserialize<T = unknown>(text: string): T {
    return this.decodeValue(JSON.parse(text)) as T;
  }
}
