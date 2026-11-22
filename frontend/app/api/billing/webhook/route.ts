import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

async function updateProfileById(
  userId: string,
  update: Record<string, string | null>
) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Supabase service role is not configured.");

  const response = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(update),
    }
  );
  if (!response.ok) throw new Error(`Supabase profile update failed: ${await response.text()}`);
}

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return NextResponse.json(
      { detail: "Razorpay webhook is not configured." },
      { status: 503 }
    );
  }

  const signature = request.headers.get("x-razorpay-signature");
  if (!signature) {
    return NextResponse.json({ detail: "Missing Razorpay signature." }, { status: 400 });
  }

  const rawBody = await request.text();
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  if (
    expected.length !== signature.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
  ) {
    return NextResponse.json({ detail: "Invalid Razorpay signature." }, { status: 400 });
  }

  const payload = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      subscription?: { entity?: Record<string, unknown> };
      payment?: { entity?: Record<string, unknown> };
    };
  };
  const event = payload.event || "";
  const subscription = payload.payload?.subscription?.entity as
    | { id?: string; customer_id?: string; notes?: Record<string, unknown> }
    | undefined;
  const userId = subscription?.notes?.supabase_user_id
    ? String(subscription.notes.supabase_user_id)
    : null;

  if (!userId) {
    return NextResponse.json({ received: true, ignored: "missing_user_id" });
  }

  if (
    event === "subscription.activated" ||
    event === "subscription.charged"
  ) {
    await updateProfileById(userId, {
      plan: "pro",
      subscription_status: "active",
      razorpay_subscription_id: subscription?.id ?? null,
      razorpay_customer_id: subscription?.customer_id ?? null,
    });
  }

  if (event === "subscription.cancelled" || event === "subscription.completed") {
    await updateProfileById(userId, {
      plan: "free",
      subscription_status: event === "subscription.cancelled" ? "cancelled" : "completed",
    });
  }

  if (event === "subscription.halted" || event === "payment.failed") {
    await updateProfileById(userId, {
      plan: "free",
      subscription_status: "past_due",
    });
  }

  return NextResponse.json({ received: true });
}
