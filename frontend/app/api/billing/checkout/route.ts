import Razorpay from "razorpay";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function POST() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const planId = process.env.RAZORPAY_PRO_PLAN_ID;
  if (!keyId || !keySecret || !planId) {
    return NextResponse.json(
      { detail: "Razorpay billing is not configured." },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ detail: "Sign in to manage billing." }, { status: 401 });
  }

  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  const subscription = await razorpay.subscriptions.create({
    plan_id: planId,
    total_count: 120,
    quantity: 1,
    customer_notify: 1,
    notes: { supabase_user_id: user.id },
  });

  return NextResponse.json({
    subscriptionId: subscription.id,
    keyId,
  });
}
