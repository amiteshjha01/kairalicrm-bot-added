import { NextResponse } from "next/server";
const GAS_BOOKINGS_URL =
    "https://script.google.com/macros/s/AKfycbzG_1Y18INn0l0mNXoPtNH50s24WjpGq_WIGeKkUcWcMWELSvcK7cHmxtS4iUmiel6eqA/exec";

// Always hit GAS fresh — this data changes as new bookings/checkouts happen.
export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const res = await fetch(GAS_BOOKINGS_URL, {
            method: "GET",
            cache: "no-store",
        });

        if (!res.ok) {
            console.error("[crr-calling/bookings] GAS returned status", res.status);
            return NextResponse.json(
                { success: false, error: `Booking source returned ${res.status}` },
                { status: 502 }
            );
        }

        const json = await res.json();

        if (!json?.success) {
            console.error("[crr-calling/bookings] GAS payload missing success:true", json);
            return NextResponse.json(
                { success: false, error: "Booking source returned an unexpected payload" },
                { status: 502 }
            );
        }

        // Pass the { success, count, data } shape straight through.
        return NextResponse.json(json);
    } catch (err) {
        console.error("[crr-calling/bookings] fetch failed:", err);
        return NextResponse.json(
            { success: false, error: "Could not reach the booking source" },
            { status: 500 }
        );
    }
}

// NEW — passthrough for saving stage form data to GAS (doPost)
export async function POST(req: Request) {
    try {
        const body = await req.json();
        const res = await fetch(GAS_BOOKINGS_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });

        const json = await res.json();

        if (!res.ok || !json?.success) {
            console.error("[crr-calling/bookings] GAS save failed", json);
            return NextResponse.json(
                { success: false, error: json?.error || "Booking source rejected the save" },
                { status: 502 }
            );
        }

        return NextResponse.json(json);
    } catch (err) {
        console.error("[crr-calling/bookings] POST failed:", err);
        return NextResponse.json(
            { success: false, error: "Could not save stage data" },
            { status: 500 }
        );
    }
}