import { NextResponse } from "next/server";
import {
  destroyCurrentSession,
  hasSameOrigin,
} from "@/lib/auth";

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { error: "Request origin not allowed." },
      { status: 403 }
    );
  }

  try {
    await destroyCurrentSession();

    return NextResponse.json({
      message: "Logged out successfully.",
    });
  } catch (error) {
    console.error("Logout failed:", error);

    return NextResponse.json(
      { error: "Logout could not be completed." },
      { status: 500 }
    );
  }
}
