export function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
}

export async function readJson(message: Request | Response, limit: number, signal?: AbortSignal): Promise<unknown> {
  const body = message.body;
  if (!body) throw new Error("Missing body");
  if (Number(message.headers.get("content-length")) > limit) {
    void body.cancel().catch(() => {});
    throw new Error("Body exceeds limit");
  }

  const decoder = new TextDecoder("utf-8", { fatal: true });
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  let length = 0;
  let text = "";
  try {
    signal?.throwIfAborted();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw new Error("Body exceeds limit");
      text += decoder.decode(value, { stream: true });
    }
    signal?.throwIfAborted();
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
