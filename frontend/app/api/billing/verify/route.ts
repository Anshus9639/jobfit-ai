import crypto from "crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    return NextResponse.json(
      { detail: "Razorpay billing is not configured." },
      { status: 503 }
    );
  }

  const body = await request.json() as {
    razorpay_payment_id?: string;
    razorpay_subscription_id?: string;
    razorpay_signature?: string;
  };
  if (
    !body.razorpay_payment_id ||
    !body.razorpay_subscription_id ||
    !body.razorpay_signature
  ) {
    return NextResponse.json({ detail: "Incomplete payment response." }, { status: 400 });
  }

  const text = `${body.razorpay_payment_id}|${body.razorpay_subscription_id}`;
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(text)
    .digest("hex");
  if (
    expected.length !== body.razorpay_signature.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(body.razorpay_signature))
  ) {
    return NextResponse.json({ detail: "Invalid payment signature." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ detail: "Sign in to manage billing." }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ detail: "Billing database is not configured." }, { status: 503 });
  }

  const response = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}`,
    {
      method: "PATCH",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        plan: "pro",
        subscription_status: "active",
        razorpay_subscription_id: body.razorpay_subscription_id,
      }),
    }
  );
  if (!response.ok) {
    return NextResponse.json(
      { detail: "Unable to activate the subscription." },
      { status: 500 }
    );
  }

  return NextResponse.json({ activated: true });
}
