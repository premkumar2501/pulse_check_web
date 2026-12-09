import { assertSafeUrl } from "../utils/ssrf.js";
import { HttpError } from "../utils/httpError.js";
import { ChannelDeliveryError } from "../types/channel.types.js";

export async function postJson(
  url: string,
  body: string,
  headers: Record<string, string> = {},
): Promise<void> {
  await assertSafeUrl(url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body,
      signal: controller.signal,
      redirect: "error",
    });
    if (!response.ok) {
      throw new ChannelDeliveryError(
        `Channel returned HTTP ${response.status}.`,
      );
    }
  } catch (error: unknown) {
    if (error instanceof ChannelDeliveryError) throw error;
    if (error instanceof HttpError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ChannelDeliveryError("Request timed out after 10 seconds.");
    }
    throw new ChannelDeliveryError("HTTP notification delivery failed.");
  } finally {
    clearTimeout(timeout);
  }
}
