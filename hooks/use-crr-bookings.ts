"use client";

import { useCallback, useEffect, useState } from "react";
import type { Guest, StageInfo, StageStatus } from "@/types/crr";


interface GasBookingRow {
    timestamp: string;
    checkInDate: string;
    checkOutDate: string;
    clientName: string;
    gender: string;
    mobile: number | string;
    country: string;
    countryCode: string;
    email: string;
    bookingId: string;
    daysOfStay: number;
    packageName: string;
    roomType: string;
    roomCategory: string;
    invoiceAmount: number;
    bookingTakenBy: string;
    mid: string;
    bookingNo: string;
    bookingUrl: string;
    uid: string;
    bookingStatus: string;
    rowNumber: number;
    stages?: StageInfo[]; // NEW — per-stage lock/planned-date info from GAS
}

interface GasBookingsResponse {
    success: boolean;
    count: number;
    data: GasBookingRow[];
    error?: string;
}


function mapRow(row: GasBookingRow): Guest {

    const room =
        row.roomCategory && row.roomType
            ? `${row.roomCategory} - ${row.roomType}`
            : row.roomType || row.roomCategory || "";

    const stages: StageInfo[] = row.stages ?? [];

    // Derive real progress from GAS instead of hardcoded defaults:
    // stageStatus[i] = "Complete" only when that stage's Status column === "Done".
    // currentStage = first not-completed stage (1-indexed); 9 if all 8 are complete.
    // allComplete = every stage marked completed.
    const stageStatus: StageStatus[] = Array.from({ length: 8 }, (_, i) => {
        const info = stages.find((s) => s.stage === i + 1);
        return info?.completed ? "Complete" : "Pending";
    });
    const firstIncompleteIdx = stageStatus.findIndex((s) => s === "Pending");
    const currentStage = firstIncompleteIdx === -1 ? 9 : firstIncompleteIdx + 1;
    const allComplete = firstIncompleteIdx === -1;

    return {
        id: row.rowNumber,
        timestamp: row.timestamp,
        bookingId: row.bookingId,
        checkin: row.checkInDate,
        checkout: row.checkOutDate,
        name: row.clientName,
        mobile: String(row.mobile ?? ""),
        email: row.email,
        gender: row.gender,
        country: row.country,
        days: row.daysOfStay,
        programme: row.packageName,
        room,
        bookingNo: row.bookingNo,
        takenBy: row.bookingTakenBy,
        invoice:
            typeof row.invoiceAmount === "number"
                ? "₹" + row.invoiceAmount.toLocaleString("en-IN")
                : String(row.invoiceAmount ?? ""),
        piLink: row.bookingUrl,
        mid: row.mid,
        uid: row.uid,
        bookingStatus: row.bookingStatus,

        currentStage,
        allComplete,
        stageStatus,
        stages,
    };
}

export function useCrrBookings() {
    const [guests, setGuests] = useState<Guest[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchBookings = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch("/api/crr-calling/bookings", { cache: "no-store" });
            const json: GasBookingsResponse = await res.json();

            if (!res.ok || !json.success) {
                throw new Error(json.error || "Failed to load bookings");
            }


            const mapped = json.data.map(mapRow).sort((a, b) => b.id - a.id);
            setGuests(mapped);
        } catch (err) {
            console.error("[useCrrBookings] fetch failed:", err);
            setError(err instanceof Error ? err.message : "Failed to load bookings");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchBookings();
    }, [fetchBookings]);

    return { guests, setGuests, loading, error, refetch: fetchBookings };
}

/* =========================================================
   NEW — stage lock helpers + save call, for use in page.tsx
   ========================================================= */

export function isStageLocked(guest: Guest, stageNo: number): boolean {
    const info = guest.stages.find((s) => s.stage === stageNo);
    if (!info || !info.available) return true; // unconfigured stages (2, 4, 8) stay locked
    return info.locked;
}

export function getStagePlannedDate(guest: Guest, stageNo: number): string | null {
    const info = guest.stages.find((s) => s.stage === stageNo);
    return info?.plannedDate ?? null;
}

export async function saveStage(
    bookingId: string,
    stage: number,
    fields: Record<string, any>
): Promise<{ success: boolean; error?: string }> {
    const res = await fetch("/api/crr-calling/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, stage, fields }),
    });
    const json = await res.json();
    if (!json.success) {
        throw new Error(json.error || "Save failed");
    }
    return json;
}