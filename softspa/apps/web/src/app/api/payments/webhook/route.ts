import { PaymentGatewayError } from "@softspa/payments";
import { type NextRequest, NextResponse } from "next/server";
import { getPaymentGateway } from "@/lib/payments/gateway";
import { settlePayment } from "@/lib/payments/settle";

/**
 * The gateway webhook.
 *
 * A public URL whose entire job is to say "this person paid", so the
 * decisions here are all about who is allowed to make it say that:
 *
 *   - The body is read as raw bytes and never parsed before verification.
 *     HyperPay encrypts its notifications, and decryption *is* the
 *     authentication step.
 *   - Anything that fails to authenticate gets 400 and is discarded. There is
 *     no "log it and continue" branch.
 *   - Nothing about the failure is echoed back. A verbose error is a probing
 *     tool for anyone testing forged payloads against the endpoint.
 *
 * Response codes matter to the gateway, not to a person: HyperPay retries on
 * anything that is not a 2xx. So a genuine payment we could not process
 * returns 500 to earn a retry, while a forged one returns 400 to stop them.
 */

export const runtime = "nodejs";
// Never cached, never prerendered.
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const gateway = getPaymentGateway();
  if (!gateway) {
    // Not configured. 503 rather than 404 so the gateway retries once we are.
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  // Raw bytes. Any parsing before verification would be parsing untrusted
  // input, and would break the authentication tag over the exact body.
  const body = new Uint8Array(await request.arrayBuffer());
  const headers = Object.fromEntries(request.headers.entries());

  let event;
  try {
    event = await gateway.parseWebhook({ body, headers });
  } catch (error) {
    const code = error instanceof PaymentGatewayError ? error.options.code : "UNKNOWN";
    // Logged with the code only. The payload is unauthenticated and may be
    // an attacker's; it does not belong in our logs.
    console.warn("[payment-webhook] rejected", { code });
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (event.kind !== "payment") {
    // Refunds and anything else are acknowledged so the gateway stops
    // retrying, and handled elsewhere.
    return NextResponse.json({ ok: true, ignored: event.kind });
  }

  const outcome = await settlePayment(event.payment);

  switch (outcome.kind) {
    case "confirmed":
    case "failed":
    case "pending":
      return NextResponse.json({ ok: true, outcome: outcome.kind });

    case "needs_attention":
      // The customer's money moved and we could not complete the booking.
      // 500 asks the gateway to retry, which may resolve it without anyone
      // noticing; if it does not, the booking is already flagged in Odoo's
      // needs-attention queue for staff.
      console.error("[payment-webhook] needs attention", { code: outcome.code });
      return NextResponse.json({ ok: false }, { status: 500 });
  }
}

/**
 * Some gateways probe the endpoint with a GET before enabling it.
 * Answer plainly, and reveal nothing.
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json({ ok: true });
}
