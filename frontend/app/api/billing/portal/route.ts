import Razorpay from "razorpay";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function POST() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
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

  const { data: profile } = await supabase
    .from("profiles")
    .select("razorpay_subscription_id")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.razorpay_subscription_id) {
    return NextResponse.json({ detail: "No active billing subscription found." }, { status: 404 });
  }

  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  await razorpay.subscriptions.cancel(profile.razorpay_subscription_id, false);

  await updateProfile(user.id, {
    plan: "free",
    subscription_status: "cancelled",
  });

  return NextResponse.json({ cancelled: true });
}

async function updateProfile(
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
