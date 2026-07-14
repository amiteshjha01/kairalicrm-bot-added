"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth, type UserRole } from "@/hooks/use-auth";
import { useCrrBookings, isStageLocked, getStagePlannedDate, saveStage } from "@/hooks/use-crr-bookings";
import type {
    Role,
    Resp,
    StageStatus,
    CallStatus,
    YesNo,
    RatingStatus,
    DateRangePreset,
    Stage,
    Guest,
} from "@/types/crr";
import { DashboardLayout } from "@/components/dashboard-layout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Search,
    Users,
    CheckCircle2,
    Clock,
    AlertTriangle,
    BarChart3,
    PhoneCall,
    Award,
    FileText,
    SlidersHorizontal,
    Briefcase,
    Calendar,
    ChevronRight,
    MoreVertical,
    Home,
    Star,
    Send,
    RotateCcw,
    TrendingUp,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
} from "lucide-react";

/* =========================================================
   TYPES
   (Role/Stage/Guest/etc. now live in @/types/crr so the GAS
   bookings hook can type against the exact same Guest shape —
   see the import block at the top of this file.)
========================================================= */

/* =========================================================
   STAGE DEFINITIONS
========================================================= */
const STAGES: Stage[] = [
    { no: 1, name: "Arrival Welcome on Pickup", resp: "GRE", trigger: "Before 2 Hours of Check-in", dateLabel: "Pickup Confirmed Time", remarkLabel: "Pickup / Welcome Remarks" },
    { no: 2, name: "Guest Request & Complaint Mgmt (QR Scan)", resp: "GRE", trigger: "During Stay (Check-in to Check-out)", dateLabel: "Request Logged Date", remarkLabel: "Request / Complaint Remarks" },
    { no: 3, name: "Next Visit Planning & Confirmation", resp: "Doctor", trigger: "After 1 Day of Check-out", dateLabel: "Next Visit Date", remarkLabel: "Remarks for Next Visit Date" },
    { no: 4, name: "Guest Feedback & Outcome Confirmation", resp: "GRE", trigger: "On Check-out Date", dateLabel: "Feedback Collected Date", remarkLabel: "Feedback / Outcome Remarks" },
    { no: 5, name: "Online Rating & Review Request", resp: "GRE", trigger: "On Check-out Date", dateLabel: "Review Request Date", remarkLabel: "Review Request Remarks" },
    { no: 6, name: "Safe Return Confirmation", resp: "GRE", trigger: "Departure + 3 Days", dateLabel: "Return Confirmed Date", remarkLabel: "Safe Return Remarks" },
    { no: 7, name: "Result Tracking & Health Progress Check", resp: "Doctor", trigger: "Departure + 20 Days", dateLabel: "Health Check Date", remarkLabel: "Progress / Health Remarks" },
    { no: 8, name: "Referral Collection & Lead Generation", resp: "FO", trigger: "Departure + 30 Days", dateLabel: "Referral Collected Date", remarkLabel: "Referral Details / Remarks" },
];

/* =========================================================
   EXTERNAL LINKS
========================================================= */
// Guest Feedback & Outcome Confirmation (Stage 4) — Google Apps Script feedback
// collection form. The guest's Booking ID is passed as a query param so the
// form opens pre-scoped to that booking.
const FEEDBACK_FORM_BASE_URL =
    "https://script.google.com/a/macros/kairali.com/s/AKfycby5x4cuxgMbs2SJjd46HzswkLjYGuuw83nOwiFNj9UqcJbfzJoigNBQxxmH__mCq5afRw/exec";

function buildFeedbackFormUrl(bookingId: string) {
    return `${FEEDBACK_FORM_BASE_URL}?bookingId=${encodeURIComponent(bookingId)}`;
}

// Referral Collection & Lead Generation (Stage 8) — Google Apps Script referral
// collection form. The guest's Booking ID is passed as a query param so the
// form opens pre-scoped to that booking.
const REFERRAL_FORM_BASE_URL =
    "https://script.google.com/a/macros/kairali.com/s/AKfycbzrsZGVVLk8pMhota7GSCPzj3BpLn_Ho1MQ5AG5G-laSZpwvJO6UGUfenY9tAfn2R8l/exec";

function buildReferralFormUrl(bookingId: string) {
    return `${REFERRAL_FORM_BASE_URL}?bookingId=${encodeURIComponent(bookingId)}`;
}

/* =========================================================
   DUMMY DATA GENERATION (deterministic, no Math.random -> safe for SSR)
========================================================= */
// Still real/used: employee roster the pending-report table is broken down by.
const TAKEN_BY = ["Pawan Kamra", "Sadik Rehman", "Shoukath Ali Moosa", "Harpal Singh", "Suresh Kumar C"];

function pad(n: number) { return n < 10 ? "0" + n : String(n); }
function fmtDate(d: Date) { return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`; }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

/* ---------- Parse a "DD-MM-YYYY HH:mm" (or plain "DD-MM-YYYY") timestamp into a Date ---------- */
function parseDMY(dateStr: string): Date {
    const datePart = dateStr.split(" ")[0];
    const [d, m, y] = datePart.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}

/* ---------- Resolve a Date Range preset (or custom start/end) into concrete bounds ---------- */
function getDateRangeBounds(
    preset: DateRangePreset,
    customStart: string,
    customEnd: string
): { start: Date | null; end: Date | null } {
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
    const now = new Date();
    const today = startOfDay(now);

    switch (preset) {
        case "today":
            return { start: today, end: endOfDay(now) };
        case "yesterday": {
            const y = addDays(today, -1);
            return { start: y, end: endOfDay(y) };
        }
        case "thisWeek": {
            const day = today.getDay();
            const diffToMonday = day === 0 ? 6 : day - 1;
            const start = addDays(today, -diffToMonday);
            return { start, end: endOfDay(now) };
        }
        case "lastWeek": {
            const day = today.getDay();
            const diffToMonday = day === 0 ? 6 : day - 1;
            const thisWeekStart = addDays(today, -diffToMonday);
            const start = addDays(thisWeekStart, -7);
            const end = addDays(thisWeekStart, -1);
            return { start, end: endOfDay(end) };
        }
        case "thisMonth": {
            const start = new Date(today.getFullYear(), today.getMonth(), 1);
            return { start, end: endOfDay(now) };
        }
        case "lastMonth": {
            const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
            const end = new Date(today.getFullYear(), today.getMonth(), 0);
            return { start, end: endOfDay(end) };
        }
        case "thisYear": {
            const start = new Date(today.getFullYear(), 0, 1);
            return { start, end: endOfDay(now) };
        }
        case "lastYear": {
            const start = new Date(today.getFullYear() - 1, 0, 1);
            const end = new Date(today.getFullYear() - 1, 11, 31);
            return { start, end: endOfDay(end) };
        }
        case "custom": {
            const start = customStart ? startOfDay(new Date(customStart + "T00:00:00")) : null;
            const end = customEnd ? endOfDay(new Date(customEnd + "T00:00:00")) : null;
            return { start, end };
        }
        default:
            return { start: null, end: null };
    }
}

/* ---------- Room Details parsing (e.g. "Double - Classic Villa" -> Villa first, Occupancy second) ---------- */
function parseRoomDetails(room: string): { category: string; occupancy: string } {
    const parts = room.split(" - ");
    if (parts.length === 2) {
        return { occupancy: parts[0].trim(), category: parts[1].trim() };
    }
    return { occupancy: "", category: room };
}

/* ---------- Sticky column layout for main table (Timestamp / Booking ID / Client Details frozen) ---------- */
const STICKY_COLS = {
    timestamp: { left: 0, width: 120 },
    bookingId: { left: 120, width: 150 },
    client: { left: 270, width: 210 },
} as const;
const STICKY_EDGE_SHADOW = "4px 0 8px -4px rgba(15, 23, 42, 0.25)";

/* ---------- Detects narrow (mobile) viewports so the main table can drop
   extra frozen columns and free up scroll room, instead of eating ~480px
   of a ~375px screen with three stacked sticky columns. ---------- */
function useIsMobile(breakpoint = 640) {
    const [isMobile, setIsMobile] = useState(false);
    useEffect(() => {
        const check = () => setIsMobile(window.innerWidth < breakpoint);
        check();
        window.addEventListener("resize", check);
        return () => window.removeEventListener("resize", check);
    }, [breakpoint]);
    return isMobile;
}

/* ---------- Builds the style/className for a frozen (sticky) table cell.
   When `sticky` is false the cell just keeps its fixed width and scrolls
   normally with the rest of the row. ---------- */
function frozenCellClass(baseClass: string, sticky: boolean, extraZ = "z-10") {
    return sticky ? `sticky ${extraZ} ${baseClass}` : baseClass;
}
function frozenCellStyle(left: number, width: number, sticky: boolean, withEdgeShadow = false) {
    if (!sticky) {
        return { width, minWidth: width, maxWidth: width };
    }
    return {
        left,
        width,
        minWidth: width,
        maxWidth: width,
        transform: "translateZ(0)",
        WebkitTransform: "translateZ(0)",
        isolation: "isolate",
        ...(withEdgeShadow ? { boxShadow: STICKY_EDGE_SHADOW } : {}),
    };
}

/* ---------- Sorting: which columns are sortable, how to pull a comparable
   value off a Guest, and a comparator that handles numbers/currency/dates
   as well as plain text. ---------- */
const SORT_ACCESSORS: Record<string, (g: Guest) => unknown> = {
    "Booking ID": (g) => g.bookingId,
    "Client Details": (g) => g.name,
    "Days of Stay": (g) => g.days,
    "Country": (g) => g.country,
    "Gender": (g) => g.gender,
    "Room Details": (g) => g.room,
    "PI NO": (g) => g.bookingNo,
    "Booking Taken By": (g) => g.takenBy,
    "Invoice Amt": (g) => g.invoice,
    "PI Link": (g) => g.piLink,
    "UID": (g) => g.uid,
    "Booking Status": (g) => g.bookingStatus,
    "Current Stage": (g) => (g.allComplete ? 9 : g.currentStage),
};

function compareSortValues(a: unknown, b: unknown): number {
    if (a === null || a === undefined || a === "") {
        if (b === null || b === undefined || b === "") return 0;
        return -1;
    }
    if (b === null || b === undefined || b === "") return 1;

    const numA = typeof a === "number" ? a : parseFloat(String(a).replace(/[^0-9.-]/g, ""));
    const numB = typeof b === "number" ? b : parseFloat(String(b).replace(/[^0-9.-]/g, ""));
    const bothNumeric = !Number.isNaN(numA) && !Number.isNaN(numB) && String(a).trim() !== "" && String(b).trim() !== "";
    if (bothNumeric) return numA - numB;

    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

const SCROLLABLE_HEADERS = [
    "Check-In",
    "Check-Out",
    "Days of Stay",
    "Country",
    "Gender",
    "Programme / Package",
    "Room Details",
    "PI NO",
    "Booking Taken By",
    "Invoice Amt",
    "PI Link",
    //"MID",
    "UID",
    "Booking Status",
    "Current Stage",
    "Action",
];

/* =========================================================
   COMPONENT
========================================================= */
export default function CRRCallingProcessPage() {
    const { guests, setGuests, loading: guestsLoading, error: guestsError, refetch: refetchGuests } = useCrrBookings();

    // ---------- REAL ROLE (from auth) — no manual switching, ever ----------
    const { user } = useAuth();

    // Roles/permissions that get the full "Admin" FMS view.
    // Adjust this list if you add more admin-tier roles later.
    const ADMIN_TIER_ROLES: UserRole[] = ["super_admin", "admin"];

    const isAdminRole = !!user && (
        user.permissions.includes("all") ||
        user.permissions.includes("fms.admin") ||
        ADMIN_TIER_ROLES.includes(user.role)
    );

    const role: Role = isAdminRole ? "admin" : "user";

    /* ---------- PER-STAGE EDIT PERMISSIONS ----------
       Only super_admin (or an "all" permission) bypasses per-stage checks.
       Note: this is intentionally NOT isAdminRole — a role:"admin" user still
       gets the admin *view* (all rows/filters) but their stage editing is
       gated by explicit "crr_fms.stageN" permissions, e.g. a user with
       ["crr_fms.stage1", "crr_fms.stage5"] sees all 8 actions in the
       dropdown but only Stage 1 and Stage 5 are enabled. */
    const canEditStage = useMemo(() => {
        return (stageNo: number): boolean => {
            if (!user) return false;
            if (user.role === "super_admin" || user.permissions.includes("all")) return true;
            return user.permissions.includes(`crr_fms.stage${stageNo}`);
        };
    }, [user]);

    const [search, setSearch] = useState("");
    const [stageFilter, setStageFilter] = useState<string>("all");
    const [statusFilter, setStatusFilter] = useState<string>("pending");
    const [respFilter, setRespFilter] = useState<string>("all");

    useEffect(() => {
        if (user && !isAdminRole) {
            if (user.role === "doctor" || user.department === "Medical") {
                setRespFilter("Doctor");
            } else if (user.role === "front_office" || user.department === "Front Office") {
                setRespFilter("FO");
            } else if (
                user.role === "operation_staff" ||
                user.role === "operation_manager" ||
                user.department === "Operations"
            ) {
                setRespFilter("GRE");
            }
        }
    }, [user, isAdminRole]);
    const [dateRangeFilter, setDateRangeFilter] = useState<DateRangePreset>("thisWeek");

    // ---------- Sorting for the main data table ----------
    const [sortColumn, setSortColumn] = useState<string | null>(null);
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

    function handleSort(column: string) {
        if (!SORT_ACCESSORS[column]) return;
        if (sortColumn === column) {
            setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
        } else {
            setSortColumn(column);
            setSortDirection("asc");
        }
    }
    const [customStartDate, setCustomStartDate] = useState("");
    const [customEndDate, setCustomEndDate] = useState("");
    const [activeGuestId, setActiveGuestId] = useState<number | null>(null);

    // pagination
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(5);
    const [gotoPage, setGotoPage] = useState("");

    // modal edit fields
    const [modalDate, setModalDate] = useState("");
    const [modalRemark, setModalRemark] = useState("");
    const [modalStatus, setModalStatus] = useState<StageStatus>("Pending");
    const [modalSaved, setModalSaved] = useState(false);

    const activeGuest = guests.find((g) => g.id === activeGuestId) || null;
    // This modal is only ever opened from the "Stage 3: Next Visit Planning & Confirmation"
    // dropdown item, so it must always show Stage 3's own name/details — never the guest's
    // currentStage (which could be a different stage entirely and would show the wrong name).
    const activeStage = activeGuest ? STAGES.find((s) => s.no === 3) ?? null : null;

    // "Guest Request & Complaint Mgmt (QR Scan)" modal — Stage 2
    const [activeCallGuestId, setActiveCallGuestId] = useState<number | null>(null);
    const [showCallQrCode, setShowCallQrCode] = useState(false);
    const [qrCodeViewed, setQrCodeViewed] = useState(false);
    const [callFormError, setCallFormError] = useState("");
    const [callSaved, setCallSaved] = useState(false);

    const activeCallGuest = guests.find((g) => g.id === activeCallGuestId) || null;

    // "Arrival Welcome on Pickup" modal
    const [activeWelcomeGuestId, setActiveWelcomeGuestId] = useState<number | null>(null);
    const [welcomeOutcomeRemarks, setWelcomeOutcomeRemarks] = useState("");
    const [welcomeStatus, setWelcomeStatus] = useState<CallStatus | "">("");
    const [welcomeNotDoneRemarks, setWelcomeNotDoneRemarks] = useState("");
    const [welcomeFollowupDate, setWelcomeFollowupDate] = useState("");
    const [welcomeOutcomeAchieved, setWelcomeOutcomeAchieved] = useState<YesNo | "">("");
    const [welcomeFormError, setWelcomeFormError] = useState("");
    const [welcomeSaved, setWelcomeSaved] = useState(false);

    const activeWelcomeGuest = guests.find((g) => g.id === activeWelcomeGuestId) || null;

    // "Safe Return Confirmation" modal
    const [activeSafeReturnGuestId, setActiveSafeReturnGuestId] = useState<number | null>(null);
    const [safeReturnStayFeedback, setSafeReturnStayFeedback] = useState("");
    const [safeReturnOutcomeRemarks, setSafeReturnOutcomeRemarks] = useState("");
    const [safeReturnStatus, setSafeReturnStatus] = useState<CallStatus | "">("");
    const [safeReturnNotDoneRemarks, setSafeReturnNotDoneRemarks] = useState("");
    const [safeReturnFollowupDate, setSafeReturnFollowupDate] = useState("");
    const [safeReturnOutcomeAchieved, setSafeReturnOutcomeAchieved] = useState<YesNo | "">("");
    const [safeReturnFormError, setSafeReturnFormError] = useState("");
    const [safeReturnSaved, setSafeReturnSaved] = useState(false);

    const activeSafeReturnGuest = guests.find((g) => g.id === activeSafeReturnGuestId) || null;

    // "Guest Feedback & Outcome Confirmation" modal (Stage 4)
    const [activeFeedbackGuestId, setActiveFeedbackGuestId] = useState<number | null>(null);
    const [feedbackDoerRemarks, setFeedbackDoerRemarks] = useState("");
    const [feedbackFormError, setFeedbackFormError] = useState("");
    const [feedbackSaved, setFeedbackSaved] = useState(false);

    const activeFeedbackGuest = guests.find((g) => g.id === activeFeedbackGuestId) || null;

    // "Referral Collection & Lead Generation" modal (Stage 8)
    const [activeReferralGuestId, setActiveReferralGuestId] = useState<number | null>(null);
    const [referralTakenStatus, setReferralTakenStatus] = useState("");
    const [referralDoerRemarks, setReferralDoerRemarks] = useState("");
    const [referralFormError, setReferralFormError] = useState("");
    const [referralSaved, setReferralSaved] = useState(false);

    const activeReferralGuest = guests.find((g) => g.id === activeReferralGuestId) || null;

    // "Online Rating & Review Request" modal (Stage 5)
    const [activeRatingGuestId, setActiveRatingGuestId] = useState<number | null>(null);
    const [ratingStatus, setRatingStatus] = useState<RatingStatus | "">("");
    const [ratingNotGivenRemarks, setRatingNotGivenRemarks] = useState("");
    const [ratingProofFile, setRatingProofFile] = useState<File | null>(null);
    const [ratingExistingProofFileName, setRatingExistingProofFileName] = useState("");
    const [ratingOutcomeRemarks, setRatingOutcomeRemarks] = useState("");
    const [ratingCallStatus, setRatingCallStatus] = useState<CallStatus | "">("");
    const [ratingNotDoneRemarks, setRatingNotDoneRemarks] = useState("");
    const [ratingFollowupDate, setRatingFollowupDate] = useState("");
    const [ratingOutcomeAchieved, setRatingOutcomeAchieved] = useState<YesNo | "">("");
    const [ratingFormError, setRatingFormError] = useState("");
    const [ratingSaved, setRatingSaved] = useState(false);

    const activeRatingGuest = guests.find((g) => g.id === activeRatingGuestId) || null;

    // "Result Tracking & Health Progress Check" modal (Stage 7)
    const [activeResultProgressGuestId, setActiveResultProgressGuestId] = useState<number | null>(null);
    const [resultOutcomeRemarks, setResultOutcomeRemarks] = useState("");
    const [resultStatus, setResultStatus] = useState<CallStatus | "">("");
    const [resultNotDoneRemarks, setResultNotDoneRemarks] = useState("");
    const [resultFollowupDate, setResultFollowupDate] = useState("");
    const [resultOutcomeAchieved, setResultOutcomeAchieved] = useState<YesNo | "">("");
    const [resultFormError, setResultFormError] = useState("");
    const [resultSaved, setResultSaved] = useState(false);

    const activeResultProgressGuest = guests.find((g) => g.id === activeResultProgressGuestId) || null;

    // "Booking & Guest Details" shared popup — used by the 3 not-yet-built action buttons
    const [activeDetailsGuestId, setActiveDetailsGuestId] = useState<number | null>(null);
    const [activeDetailsAction, setActiveDetailsAction] = useState<string>("");

    const activeDetailsGuest = guests.find((g) => g.id === activeDetailsGuestId) || null;

    // On narrow screens only "Client Details" stays frozen; Timestamp and
    // Booking ID scroll away normally so the table isn't ~480px of dead,
    // frozen space before any real content is visible.
    const isMobile = useIsMobile();
    const clientStickyLeft = isMobile ? 0 : STICKY_COLS.client.left;
    const clientStickyWidth = isMobile ? 150 : STICKY_COLS.client.width;
    const frozenColsSticky = !isMobile;

    const effectiveStatusFilter = role === "user" ? "pending" : statusFilter;

    /* ---------- DATE RANGE BOUNDS ---------- */
    const { start: dateRangeStart, end: dateRangeEnd } = useMemo(
        () => getDateRangeBounds(dateRangeFilter, customStartDate, customEndDate),
        [dateRangeFilter, customStartDate, customEndDate]
    );

    /* ---------- FILTERED (& SORTED) ROWS ---------- */
    const rows = useMemo(() => {
        const s = search.toLowerCase();
        const filtered = guests.filter((g) => {
            if (s && !(String(g.name ?? "").toLowerCase().includes(s) || String(g.bookingId ?? "").toLowerCase().includes(s) || String(g.mobile ?? "").toLowerCase().includes(s))) return false;
            if (respFilter !== "all" && STAGES[g.currentStage - 1].resp !== respFilter && !g.allComplete) return false;
            if (stageFilter !== "all" && String(g.currentStage) !== stageFilter && !(g.allComplete && stageFilter === "8")) return false;
            if (effectiveStatusFilter === "pending" && g.allComplete) return false;
            if (effectiveStatusFilter === "complete" && !g.allComplete) return false;
            if (dateRangeStart || dateRangeEnd) {
                const gDate = parseDMY(g.timestamp);
                if (dateRangeStart && gDate < dateRangeStart) return false;
                if (dateRangeEnd && gDate > dateRangeEnd) return false;
            }
            return true;
        });

        if (sortColumn && SORT_ACCESSORS[sortColumn]) {
            const accessor = SORT_ACCESSORS[sortColumn];
            const sorted = [...filtered].sort((a, b) => {
                const result = compareSortValues(accessor(a), accessor(b));
                return sortDirection === "asc" ? result : -result;
            });
            return sorted;
        }

        return filtered;
    }, [guests, search, stageFilter, respFilter, effectiveStatusFilter, dateRangeStart, dateRangeEnd, sortColumn, sortDirection]);

    // Reset to page 1 whenever the filtered result set changes shape
    useEffect(() => {
        setCurrentPage(1);
    }, [search, stageFilter, respFilter, effectiveStatusFilter, dateRangeFilter, customStartDate, customEndDate, itemsPerPage]);

    // Safety net: Radix Dropdown -> Dialog transitions can occasionally leave
    // `pointer-events: none` stuck on <body>, freezing the whole page (clicks
    // and scroll stop working) until a manual refresh. Whenever no modal is
    // open, force-clear that style so the page never gets stuck.

    // Safety net: Radix Dropdown -> Dialog transitions can leave
    // `pointer-events: none` stuck on <body> on a delayed frame, AFTER
    // this effect's own cleanup already ran (a timing race). A one-shot
    // setTimeout isn't reliable, so watch <body> continuously instead.
    useEffect(() => {
        const anyModalOpen =
            activeGuestId !== null ||
            activeCallGuestId !== null ||
            activeDetailsGuestId !== null ||
            activeWelcomeGuestId !== null ||
            activeSafeReturnGuestId !== null ||
            activeFeedbackGuestId !== null ||
            activeReferralGuestId !== null ||
            activeRatingGuestId !== null ||
            activeResultProgressGuestId !== null;

        const clearIfStuck = () => {
            if (!anyModalOpen && document.body.style.pointerEvents === "none") {
                document.body.style.pointerEvents = "";
            }
        };

        // Catch it immediately...
        clearIfStuck();

        // ...and keep watching for a bit, since Radix can set it again
        // on a later frame after unmount/cleanup.
        const observer = new MutationObserver(clearIfStuck);
        observer.observe(document.body, { attributes: true, attributeFilter: ["style"] });

        return () => observer.disconnect();
    }, [
        activeGuestId,
        activeCallGuestId,
        activeDetailsGuestId,
        activeWelcomeGuestId,
        activeSafeReturnGuestId,
        activeFeedbackGuestId,
        activeReferralGuestId,
        activeRatingGuestId,
        activeResultProgressGuestId,
    ]);
    // useEffect(() => {
    //     const anyModalOpen = activeGuestId !== null || activeCallGuestId !== null || activeDetailsGuestId !== null || activeWelcomeGuestId !== null || activeSafeReturnGuestId !== null || activeFeedbackGuestId !== null || activeReferralGuestId !== null || activeRatingGuestId !== null || activeResultProgressGuestId !== null;
    //     if (!anyModalOpen) {
    //         const t = setTimeout(() => {
    //             if (document.body.style.pointerEvents === "none") {
    //                 document.body.style.pointerEvents = "";
    //             }
    //         }, 0);
    //         return () => clearTimeout(t);
    //     }
    // }, [activeGuestId, activeCallGuestId, activeDetailsGuestId, activeWelcomeGuestId, activeSafeReturnGuestId, activeFeedbackGuestId, activeReferralGuestId, activeRatingGuestId, activeResultProgressGuestId]);

    // Pagination derived
    const totalPages = Math.max(1, Math.ceil(rows.length / itemsPerPage));
    const tableStartIndex = (currentPage - 1) * itemsPerPage;
    const tableEndIndex = Math.min(tableStartIndex + itemsPerPage, rows.length);
    const pagedRows = rows.slice(tableStartIndex, tableEndIndex);

    function handleGotoPage() {
        const p = parseInt(gotoPage, 10);
        if (!isNaN(p) && p >= 1 && p <= totalPages) {
            setCurrentPage(p);
        }
        setGotoPage("");
    }

    // KPIs are derived from the filtered/searched row set (`rows`), not the
    // raw unfiltered `guests` list, so the numbers on screen always reflect
    // whatever Search/Stage/Status/Responsible Person/Date filters are active.
    const pendingCount = rows.filter((g) => !g.allComplete).length;
    const completeCount = rows.filter((g) => g.allComplete).length;
    const referralsGeneratedCount = rows.filter(
        (g) => g.referralCollection?.referralTakenStatus === "Yes"
    ).length;

    /* ---------- PENDING REPORT (employee x stage) ---------- */
    // Also scoped to the current filtered `rows`, so the stage-wise pending
    // breakdown table updates alongside the KPI cards when filters change.
    const pendingReport = useMemo(() => {
        const totals = new Array(STAGES.length).fill(0);
        const table = TAKEN_BY.map((emp) => {
            const counts = STAGES.map((s, idx) => {
                const count = rows.filter((g) => g.takenBy === emp && g.stageStatus[idx] === "Pending").length;
                totals[idx] += count;
                return count;
            });
            return { emp, counts };
        });
        return { table, totals };
    }, [rows]);

    /* ---------- SCROLL TO TABLE ON SEARCH MATCH ---------- */
    // Ref attached to the "Guest Follow-up Records" table card below.
    const tableSectionRef = useRef<HTMLDivElement | null>(null);
    const lastAutoScrolledSearch = useRef("");
    useEffect(() => {
        const trimmed = search.trim();
        if (!trimmed) {
            lastAutoScrolledSearch.current = "";
            return;
        }
        if (trimmed === lastAutoScrolledSearch.current) return;
        if (rows.length === 0) return;
        // Debounce so the page doesn't jump on every keystroke — only scrolls
        // once the user pauses typing and a match currently exists.
        const timer = setTimeout(() => {
            lastAutoScrolledSearch.current = trimmed;
            tableSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 350);
        return () => clearTimeout(timer);
    }, [search, rows.length]);

    /* ---------- HANDLERS ---------- */
    function clearFilters() {
        setSearch("");
        setStageFilter("all");
        setRespFilter("all");
        setDateRangeFilter("all");
        setCustomStartDate("");
        setCustomEndDate("");
        if (role === "admin") setStatusFilter("all");
        setCurrentPage(1);
    }

    function openModal(id: number) {
        if (!canEditStage(3)) return; // permission gate — Stage 3
        const g = guests.find((x) => x.id === id);
        if (!g) return;
        setActiveGuestId(id);
        setModalDate("");
        setModalRemark("");
        setModalStatus(g.allComplete ? "Complete" : "Pending");
        setModalSaved(false);
    }

    function closeModal() {
        setActiveGuestId(null);
        setModalSaved(false);
    }

    function isModalFormComplete() {
        return modalDate.trim() !== "" && modalRemark.trim() !== "";
    }

    async function saveModal() {
        if (!canEditStage(3)) return; // permission gate — Stage 3
        if (!activeGuest) return closeModal();
        if (isStageLocked(activeGuest, 3)) return;
        if (!isModalFormComplete() || modalSaved) return;
        setModalSaved(true);
        try {
            await saveStage(activeGuest.uid || activeGuest.bookingId, 3, {
                nextVisitDate: modalDate,
                remarks: modalRemark,
            });
            await refetchGuests();
        } catch (err) {
            setModalSaved(false);
            console.error("Failed to save stage 3:", err);
            return;
        }
        closeModal();
    }

    function openCallModal(id: number) {
        if (!canEditStage(2)) return; // permission gate — Stage 2
        const g = guests.find((x) => x.id === id);
        if (!g) return;
        setActiveCallGuestId(id);
        const existing = g.callAfterLanding;
        setQrCodeViewed(existing?.qrCodeViewed || false);
        setShowCallQrCode(false);
        setCallFormError("");
        setCallSaved(false);
    }

    function closeCallModal() {
        setActiveCallGuestId(null);
        setCallFormError("");
        setCallSaved(false);
    }

    function openWelcomeModal(id: number) {
        if (!canEditStage(1)) return; // permission gate — Stage 1
        const g = guests.find((x) => x.id === id);
        if (!g) return;
        setActiveWelcomeGuestId(id);
        const existing = g.arrivalWelcome;
        setWelcomeOutcomeRemarks(existing?.outcomeRemarks || "");
        setWelcomeStatus(existing?.status || "");
        setWelcomeNotDoneRemarks(existing?.notDoneRemarks || "");
        setWelcomeFollowupDate(existing?.followupDate || "");
        setWelcomeOutcomeAchieved(existing?.outcomeAchieved || "");
        setWelcomeFormError("");
        setWelcomeSaved(false);
    }

    function closeWelcomeModal() {
        setActiveWelcomeGuestId(null);
        setWelcomeFormError("");
        setWelcomeSaved(false);
    }

    function isWelcomeFormComplete() {
        if (welcomeOutcomeRemarks.trim() === "") return false;
        if (welcomeStatus === "") return false;
        if (welcomeStatus === "Not Done - Close" && welcomeNotDoneRemarks.trim() === "") return false;
        if (welcomeStatus === "Close Follow-up" && welcomeFollowupDate.trim() === "") return false;
        if (welcomeOutcomeAchieved === "") return false;
        return true;
    }

    async function saveWelcomeModal() {
        if (!canEditStage(1)) return; // permission gate — Stage 1
        if (!activeWelcomeGuest) return;
        if (isStageLocked(activeWelcomeGuest, 1)) {
            setWelcomeFormError("This stage is locked until its planned date.");
            return;
        }
        if (!isWelcomeFormComplete() || welcomeSaved) {
            if (!isWelcomeFormComplete()) {
                setWelcomeFormError("All required fields are compulsory. Please fill in every field before saving.");
            }
            return;
        }
        setWelcomeFormError("");
        setWelcomeSaved(true);
        try {
            await saveStage(activeWelcomeGuest.uid || activeWelcomeGuest.bookingId, 1, {
                outcomeRemarks: welcomeOutcomeRemarks,
                status: welcomeStatus,
                notDoneRemarks: welcomeStatus === "Not Done - Close" ? welcomeNotDoneRemarks : "",
                followupDate: welcomeStatus === "Close Follow-up" ? welcomeFollowupDate : "",
                outcomeAchieved: welcomeOutcomeAchieved,
            });
            await refetchGuests();
            closeWelcomeModal();
        } catch (err) {
            setWelcomeSaved(false);
            setWelcomeFormError(err instanceof Error ? err.message : "Save failed. Please try again.");
        }
    }

    function openSafeReturnModal(id: number) {
        if (!canEditStage(6)) return; // permission gate — Stage 6
        const g = guests.find((x) => x.id === id);
        if (!g) return;
        setActiveSafeReturnGuestId(id);
        const existing = g.safeReturn;
        setSafeReturnStayFeedback(existing?.stayFeedback || "");
        setSafeReturnOutcomeRemarks(existing?.outcomeRemarks || "");
        setSafeReturnStatus(existing?.status || "");
        setSafeReturnNotDoneRemarks(existing?.notDoneRemarks || "");
        setSafeReturnFollowupDate(existing?.followupDate || "");
        setSafeReturnOutcomeAchieved(existing?.outcomeAchieved || "");
        setSafeReturnFormError("");
        setSafeReturnSaved(false);
    }

    function closeSafeReturnModal() {
        setActiveSafeReturnGuestId(null);
        setSafeReturnFormError("");
        setSafeReturnSaved(false);
    }

    function isSafeReturnFormComplete() {
        if (safeReturnStayFeedback.trim() === "") return false;
        if (safeReturnOutcomeRemarks.trim() === "") return false;
        if (safeReturnStatus === "") return false;
        if (safeReturnStatus === "Not Done - Close" && safeReturnNotDoneRemarks.trim() === "") return false;
        if (safeReturnStatus === "Close Follow-up" && safeReturnFollowupDate.trim() === "") return false;
        if (safeReturnOutcomeAchieved === "") return false;
        return true;
    }

    async function saveSafeReturnModal() {
        if (!canEditStage(6)) return; // permission gate — Stage 6
        if (!activeSafeReturnGuest) return;
        if (isStageLocked(activeSafeReturnGuest, 6)) {
            setSafeReturnFormError("This stage is locked until its planned date.");
            return;
        }
        if (!isSafeReturnFormComplete() || safeReturnSaved) {
            if (!isSafeReturnFormComplete()) {
                setSafeReturnFormError("All required fields are compulsory. Please fill in every field before saving.");
            }
            return;
        }
        setSafeReturnFormError("");
        setSafeReturnSaved(true);
        try {
            await saveStage(activeSafeReturnGuest.uid || activeSafeReturnGuest.bookingId, 6, {
                stayFeedback: safeReturnStayFeedback,
                outcomeAchieved: safeReturnOutcomeAchieved,
                outcomeRemarks: safeReturnOutcomeRemarks,
                status: safeReturnStatus,
                notDoneRemarks: safeReturnStatus === "Not Done - Close" ? safeReturnNotDoneRemarks : "",
                // no followupDate column configured for stage 6 (confirmed intentional)
            });
            await refetchGuests();
            closeSafeReturnModal();
        } catch (err) {
            setSafeReturnSaved(false);
            setSafeReturnFormError(err instanceof Error ? err.message : "Save failed. Please try again.");
        }
    }

    function openResultProgressModal(id: number) {
        if (!canEditStage(7)) return; // permission gate — Stage 7
        const g = guests.find((x) => x.id === id);
        if (!g) return;
        setActiveResultProgressGuestId(id);
        const existing = g.resultProgress;
        setResultOutcomeRemarks(existing?.outcomeRemarks || "");
        setResultStatus(existing?.status || "");
        setResultNotDoneRemarks(existing?.notDoneRemarks || "");
        setResultFollowupDate(existing?.followupDate || "");
        setResultOutcomeAchieved(existing?.outcomeAchieved || "");
        setResultFormError("");
        setResultSaved(false);
    }

    function closeResultProgressModal() {
        setActiveResultProgressGuestId(null);
        setResultFormError("");
        setResultSaved(false);
    }

    function isResultProgressFormComplete() {
        if (resultOutcomeRemarks.trim() === "") return false;
        if (resultStatus === "") return false;
        if (resultStatus === "Not Done - Close" && resultNotDoneRemarks.trim() === "") return false;
        if (resultStatus === "Close Follow-up" && resultFollowupDate.trim() === "") return false;
        if (resultOutcomeAchieved === "") return false;
        return true;
    }

    async function saveResultProgressModal() {
        if (!canEditStage(7)) return; // permission gate — Stage 7
        if (!activeResultProgressGuest) return;
        if (isStageLocked(activeResultProgressGuest, 7)) {
            setResultFormError("This stage is locked until its planned date.");
            return;
        }
        if (!isResultProgressFormComplete() || resultSaved) {
            if (!isResultProgressFormComplete()) {
                setResultFormError("All required fields are compulsory. Please fill in every field before saving.");
            }
            return;
        }
        setResultFormError("");
        setResultSaved(true);
        try {
            await saveStage(activeResultProgressGuest.uid || activeResultProgressGuest.bookingId, 7, {
                outcomeAchieved: resultOutcomeAchieved,
                outcomeRemarks: resultOutcomeRemarks,
                status: resultStatus,
                notDoneRemarks: resultStatus === "Not Done - Close" ? resultNotDoneRemarks : "",
                followupDate: resultStatus === "Close Follow-up" ? resultFollowupDate : "",
            });
            await refetchGuests();
            closeResultProgressModal();
        } catch (err) {
            setResultSaved(false);
            setResultFormError(err instanceof Error ? err.message : "Save failed. Please try again.");
        }
    }

    function openFeedbackModal(id: number) {
        if (!canEditStage(4)) return; // permission gate — Stage 4
        const g = guests.find((x) => x.id === id);
        if (!g) return;
        setActiveFeedbackGuestId(id);
        setFeedbackDoerRemarks(g.guestFeedback?.doerRemarks || "");
        setFeedbackFormError("");
        setFeedbackSaved(false);
    }

    function closeFeedbackModal() {
        setActiveFeedbackGuestId(null);
        setFeedbackFormError("");
        setFeedbackSaved(false);
    }

    function isFeedbackFormComplete() {
        return feedbackDoerRemarks.trim() !== "";
    }

    function saveFeedbackModal() {
        if (!canEditStage(4)) return; // permission gate — Stage 4
        if (!activeFeedbackGuest) return;
        if (!isFeedbackFormComplete() || feedbackSaved) {
            if (!isFeedbackFormComplete()) {
                setFeedbackFormError("Doer Remarks is compulsory. Please fill it in before saving.");
            }
            return;
        }
        setFeedbackFormError("");
        setFeedbackSaved(true);
        setGuests((prev) =>
            prev.map((g) => {
                if (g.id !== activeFeedbackGuest.id) return g;
                return {
                    ...g,
                    guestFeedback: {
                        doerRemarks: feedbackDoerRemarks,
                    },
                };
            })
        );
    }

    function openReferralModal(id: number) {
        if (!canEditStage(8)) return; // permission gate — Stage 8
        const g = guests.find((x) => x.id === id);
        if (!g) return;
        setActiveReferralGuestId(id);
        setReferralTakenStatus(g.referralCollection?.referralTakenStatus || "");
        setReferralDoerRemarks(g.referralCollection?.doerRemarks || "");
        setReferralFormError("");
        setReferralSaved(false);
    }

    function closeReferralModal() {
        setActiveReferralGuestId(null);
        setReferralFormError("");
        setReferralSaved(false);
    }

    function isReferralFormComplete() {
        return referralTakenStatus.trim() !== "" && referralDoerRemarks.trim() !== "";
    }

    function saveReferralModal() {
        if (!canEditStage(8)) return; // permission gate — Stage 8
        if (!activeReferralGuest) return;
        if (!isReferralFormComplete() || referralSaved) {
            if (!isReferralFormComplete()) {
                setReferralFormError("Referral Taken Status and Doer Remarks are compulsory. Please fill them in before saving.");
            }
            return;
        }
        setReferralFormError("");
        setReferralSaved(true);
        setGuests((prev) =>
            prev.map((g) => {
                if (g.id !== activeReferralGuest.id) return g;
                return {
                    ...g,
                    referralCollection: {
                        referralTakenStatus: referralTakenStatus,
                        doerRemarks: referralDoerRemarks,
                    },
                };
            })
        );
    }

    function openRatingModal(id: number) {
        if (!canEditStage(5)) return; // permission gate — Stage 5
        const g = guests.find((x) => x.id === id);
        if (!g) return;
        setActiveRatingGuestId(id);
        const existing = g.ratingRequest;
        setRatingStatus(existing?.ratingStatus || "");
        setRatingNotGivenRemarks(existing?.notGivenRemarks || "");
        setRatingProofFile(null);
        setRatingExistingProofFileName(existing?.proofFileName || "");
        setRatingOutcomeRemarks(existing?.outcomeRemarks || "");
        setRatingCallStatus(existing?.status || "");
        setRatingNotDoneRemarks(existing?.notDoneRemarks || "");
        setRatingFollowupDate(existing?.followupDate || "");
        setRatingOutcomeAchieved(existing?.outcomeAchieved || "");
        setRatingFormError("");
        setRatingSaved(false);
    }

    function closeRatingModal() {
        setActiveRatingGuestId(null);
        setRatingFormError("");
        setRatingSaved(false);
    }

    function isRatingFormComplete() {
        if (ratingStatus === "") return false;
        if (ratingStatus !== "Given" && ratingNotGivenRemarks.trim() === "") return false;
        if (ratingStatus === "Given" && !ratingProofFile && !ratingExistingProofFileName) return false;
        if (ratingOutcomeRemarks.trim() === "") return false;
        if (ratingCallStatus === "") return false;
        if (ratingCallStatus === "Not Done - Close" && ratingNotDoneRemarks.trim() === "") return false;
        if (ratingCallStatus === "Close Follow-up" && ratingFollowupDate.trim() === "") return false;
        if (ratingOutcomeAchieved === "") return false;
        return true;
    }

    async function saveRatingModal() {
        if (!canEditStage(5)) return; // permission gate — Stage 5
        if (!activeRatingGuest) return;
        if (isStageLocked(activeRatingGuest, 5)) {
            setRatingFormError("This stage is locked until its planned date.");
            return;
        }
        if (!isRatingFormComplete() || ratingSaved) {
            if (!isRatingFormComplete()) {
                setRatingFormError("All required fields are compulsory. Please fill in every field before saving.");
            }
            return;
        }
        setRatingFormError("");
        setRatingSaved(true);
        const proofFileName = ratingProofFile ? ratingProofFile.name : ratingExistingProofFileName;
        try {
            // NOTE: GAS STAGE_BLOCKS[5].saveCols currently only has field1/field2/field3 + followupDate
            // (placeholder names — BF/BG/BH columns). Mapped the first 3 rating-specific fields below;
            // outcomeRemarks/status/notDoneRemarks/outcomeAchieved have NO save column yet — add them to
            // STAGE_BLOCKS[5] in GAS once you confirm the column letters, then extend this call.
            await saveStage(activeRatingGuest.uid || activeRatingGuest.bookingId, 5, {
                field1: ratingStatus,
                field2: ratingStatus !== "Given" ? ratingNotGivenRemarks : "",
                field3: proofFileName,
                followupDate: ratingCallStatus === "Close Follow-up" ? ratingFollowupDate : "",
            });
            await refetchGuests();
            closeRatingModal();
        } catch (err) {
            setRatingSaved(false);
            setRatingFormError(err instanceof Error ? err.message : "Save failed. Please try again.");
        }
    }

    function openDetailsModal(id: number, action: string) {
        setActiveDetailsGuestId(id);
        setActiveDetailsAction(action);
    }

    function closeDetailsModal() {
        setActiveDetailsGuestId(null);
        setActiveDetailsAction("");
    }

    function isCallFormComplete() {
        return qrCodeViewed;
    }

    function saveCallModal() {
        if (!canEditStage(2)) return; // permission gate — Stage 2
        if (!activeCallGuest) return;
        if (!isCallFormComplete() || callSaved) {
            if (!isCallFormComplete()) {
                setCallFormError("Please view the QR code before saving.");
            }
            return;
        }
        setCallFormError("");
        setCallSaved(true);
        setGuests((prev) =>
            prev.map((g) => {
                if (g.id !== activeCallGuest.id) return g;
                return {
                    ...g,
                    callAfterLanding: {
                        qrCodeViewed: true,
                    },
                };
            })
        );
    }

    const readonlyFields: [string, string | number][] = activeGuest
        ? [
            ["Booking ID", activeGuest.bookingId],
            ["Name of Client", activeGuest.name],
            ["Mobile", activeGuest.mobile],
            ["PI Link", activeGuest.piLink],
            ["Programme / Package", activeGuest.programme],
        ]
        : [];

    // Full guest & booking detail set for the shared "Booking & Guest Details" popup
    const fullDetailsFields: [string, string | number][] = activeDetailsGuest
        ? [
            ["Booking ID", activeDetailsGuest.bookingId],
            ["Name of Client", activeDetailsGuest.name],
            ["Mobile", activeDetailsGuest.mobile],
            ["Email", activeDetailsGuest.email],
            ["Gender", activeDetailsGuest.gender],
            ["Country", activeDetailsGuest.country],
            ["Check-In", activeDetailsGuest.checkin],
            ["Check-Out", activeDetailsGuest.checkout],
            ["Days of Stay", activeDetailsGuest.days],
            ["Programme / Package", activeDetailsGuest.programme],
            ["Room Details", activeDetailsGuest.room],
            ["PI NO", activeDetailsGuest.bookingNo],
            ["Booking Taken By", activeDetailsGuest.takenBy],
            ["Invoice Amt", activeDetailsGuest.invoice],
            ["PI Link", activeDetailsGuest.piLink],
            ["MID", activeDetailsGuest.mid],
            ["UID", activeDetailsGuest.uid],
            ["Booking Status", activeDetailsGuest.bookingStatus],
        ]
        : [];

    /* =========================================================
       RENDER
    ========================================================= */
    return (
        <DashboardLayout>
            {guestsLoading ? (
                <div className="flex flex-col items-center justify-center gap-4 min-h-[70vh] px-6">
                    <img src="/grouploader.gif" alt="Loading" className="h-65 w-65 object-contain" />
                    <p className="text-sm font-semibold text-emerald-600">Fetching latest bookings…</p>
                </div>
            ) : (
                <div className="space-y-6 w-full pb-10 px-2 sm:px-3 lg:px-4">
                    {/* Hero Header Section with Back Button */}
                    <div className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 border-b border-blue-500 shadow-[0_8px_30px_rgba(59,130,246,0.35)] rounded-xl overflow-hidden">
                        <div className="w-full px-4 sm:px-6 lg:px-8 py-8">
                            {/* Back Button */}
                            <button
                                onClick={() => window.history.back()}
                                className="mb-4 flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur-sm border border-white/20 hover:bg-white/20 transition-colors"
                            >
                                ← Back
                            </button>

                            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
                                {/* Left Section - Title */}
                                <div className="space-y-3 w-full">
                                    <div className="flex items-start sm:items-center gap-4">
                                        {/* Icon Container */}
                                        <div className="h-12 w-12 sm:h-14 sm:w-14 lg:h-16 lg:w-16 bg-white/20 backdrop-blur-sm rounded-xl sm:rounded-2xl flex items-center justify-center shadow-lg border border-white/30 flex-shrink-0">
                                            <PhoneCall className="h-6 w-6 sm:h-7 sm:w-7 lg:h-9 lg:w-9 text-white" />
                                        </div>

                                        {/* Title & Subtitle */}
                                        <div className="min-w-0 flex-1">
                                            <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-white tracking-tight leading-tight break-words">
                                                CRR Calling Process FMS
                                            </h1>
                                            <p className="text-sm sm:text-base lg:text-lg text-white/90 mt-1 sm:mt-2 font-medium">
                                                Guest Relations & Retention • Post-Checkout Follow-up Tracking
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* Right Section - KPI Card */}
                                <div className="flex w-full lg:w-auto justify-start lg:justify-end">
                                    <div className="w-full sm:w-auto text-left sm:text-right bg-white/10 backdrop-blur-sm rounded-lg p-3 sm:p-4 border border-white/20">
                                        <p className="text-xs uppercase tracking-wide text-white/70 font-semibold mb-1">
                                            Total Guests
                                        </p>
                                        <p className="text-3xl sm:text-4xl font-bold text-white tabular-nums">
                                            {guests.length}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Current View — derived purely from real auth role, no manual switching */}
                    {/* <div className="flex items-center gap-2 bg-slate-100/80 border border-slate-200 rounded-xl p-3 text-slate-600 text-xs font-medium">
                    <span>👁️ {role === "admin" ? "Admin view" : "Stage User view"}</span>
                    <span className="text-slate-400">
                        {role === "admin"
                            ? "— filter freely between Pending / Complete / All."
                            : "— showing only your pending stage actions."}
                    </span>
                </div> */}

                    {/* FILTERS */}
                    <div className="rounded-xl border border-slate-200 bg-white shadow-md">
                        {/* Header */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 sm:px-5 py-4 bg-gradient-to-r from-blue-100 via-white to-indigo-100 border-b border-slate-200 rounded-t-xl">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 flex items-center justify-center shadow-md border border-blue-700/30">
                                    <Search className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                                </div>
                                <div>
                                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-tight">
                                        Filters & Search
                                    </h3>
                                    <p className="text-xs text-slate-500">
                                        Refine and locate guest records efficiently
                                    </p>
                                </div>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={clearFilters}
                                className="w-full sm:w-auto bg-white border-slate-300 text-slate-700 font-medium hover:bg-blue-100 shadow-sm"
                            >
                                Clear Filters
                            </Button>
                        </div>
                        {/* Content */}
                        <div className="px-4 sm:px-5 py-4 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                                {/* Search */}
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search</label>
                                    <div className="relative">
                                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                                        <Input
                                            value={search}
                                            onChange={(e) => setSearch(e.target.value)}
                                            placeholder="Guest name, Booking ID, Mobile..."
                                            className="h-10 pl-10 w-full"
                                        />
                                    </div>
                                </div>

                                {/* Stage */}
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Stage</label>
                                    <Select value={stageFilter} onValueChange={setStageFilter}>
                                        <SelectTrigger className="h-10 bg-white border-slate-200 w-full">
                                            <SelectValue placeholder="All Stages" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All Stages</SelectItem>
                                            {STAGES.map((s) => (
                                                <SelectItem key={s.no} value={String(s.no)}>
                                                    Stage {s.no} — {s.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                {/* Status */}
                                <div className="flex flex-col gap-1.5" style={{ opacity: role === "user" ? 0.5 : 1 }}>
                                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</label>
                                    <Select
                                        value={role === "user" ? "pending" : statusFilter}
                                        disabled={role === "user"}
                                        onValueChange={setStatusFilter}
                                    >
                                        <SelectTrigger className="h-10 bg-white border-slate-200 w-full">
                                            <SelectValue placeholder="Select Status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All</SelectItem>
                                            <SelectItem value="complete">Complete</SelectItem>
                                            <SelectItem value="pending">Pending</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {/* Responsible Person */}
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Responsible Person</label>
                                    <Select value={respFilter} onValueChange={setRespFilter}>
                                        <SelectTrigger className="h-10 bg-white border-slate-200 w-full">
                                            <SelectValue placeholder="All" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All</SelectItem>
                                            <SelectItem value="GRE">GRE</SelectItem>
                                            <SelectItem value="Doctor">Doctor</SelectItem>
                                            <SelectItem value="FO">FO</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {/* Date Range */}
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Date Range</label>
                                    <Select
                                        value={dateRangeFilter}
                                        onValueChange={(val) => setDateRangeFilter(val as DateRangePreset)}
                                    >
                                        <SelectTrigger className="h-10 bg-white border-slate-200 w-full">
                                            <SelectValue placeholder="All Time" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All Time</SelectItem>
                                            <SelectItem value="today">Today</SelectItem>
                                            <SelectItem value="yesterday">Yesterday</SelectItem>
                                            <SelectItem value="thisWeek">This Week</SelectItem>
                                            <SelectItem value="lastWeek">Last Week</SelectItem>
                                            <SelectItem value="thisMonth">This Month</SelectItem>
                                            <SelectItem value="lastMonth">Last Month</SelectItem>
                                            <SelectItem value="thisYear">This Year</SelectItem>
                                            <SelectItem value="lastYear">Last Year</SelectItem>
                                            <SelectItem value="custom">Custom</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {/* Custom Date Range inputs — shown only when "Custom" is selected */}
                            {dateRangeFilter === "custom" && (
                                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Start Date</label>
                                            <input
                                                type="date"
                                                value={customStartDate}
                                                onChange={(e) => setCustomStartDate(e.target.value)}
                                                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        </div>
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">End Date</label>
                                            <input
                                                type="date"
                                                value={customEndDate}
                                                min={customStartDate || undefined}
                                                onChange={(e) => setCustomEndDate(e.target.value)}
                                                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* KPIs */}
                    <div className="bg-white border-2 border-slate-200 rounded-xl shadow-xl">
                        {/* Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 sm:px-5 py-3 bg-gradient-to-r from-slate-100 via-white to-blue-100 border-b border-slate-200 rounded-t-xl">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-700 flex items-center justify-center shadow-md border border-blue-500/40">
                                    <BarChart3 className="h-4 w-4 sm:h-5 sm:w-5 text-white" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-tight break-words">
                                        Key Performance Indicators
                                    </h3>
                                    <p className="text-[11px] text-slate-500">
                                        Overview of post-checkout follow-up status
                                    </p>
                                </div>
                            </div>
                        </div>
                        {/* Content */}
                        <div className="p-5 space-y-5">
                            <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-4 space-y-4 relative">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-sm font-bold text-slate-700 uppercase tracking-wide">
                                        Follow-up Distribution
                                    </h4>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                    {/* Total Guests */}
                                    <div className="bg-blue-50/70 border-2 border-blue-300 rounded-lg p-3 shadow-sm hover:shadow-md transition">
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-blue-700 leading-tight mb-2">
                                            Total Guests
                                        </p>
                                        <p className="text-3xl font-extrabold text-slate-900 leading-none mb-2">
                                            {rows.length}
                                        </p>
                                        <p className="text-[10px] text-blue-600 font-semibold mt-1">
                                            {rows.length === guests.length ? "▲ In active pipeline" : `Filtered from ${guests.length}`}
                                        </p>
                                    </div>

                                    {/* Pending Actions */}
                                    <div className="bg-amber-50/70 border-2 border-amber-300 rounded-lg p-3 shadow-sm hover:shadow-md transition">
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 leading-tight mb-2">
                                            Pending Actions
                                        </p>
                                        <p className="text-3xl font-extrabold text-slate-900 leading-none mb-2">
                                            {pendingCount}
                                        </p>
                                        <p className="text-[10px] text-amber-600 font-semibold mt-1">
                                            Across all 8 stages
                                        </p>
                                    </div>

                                    {/* Completed */}
                                    <div className="bg-green-50/70 border-2 border-green-300 rounded-lg p-3 shadow-sm hover:shadow-md transition">
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-green-700 leading-tight mb-2">
                                            Completed
                                        </p>
                                        <p className="text-3xl font-extrabold text-slate-900 leading-none mb-2">
                                            {completeCount}
                                        </p>
                                        <p className="text-[10px] text-green-600 font-semibold mt-1">
                                            Fully closed journeys
                                        </p>
                                    </div>

                                    {/* Referrals Generated */}
                                    <div className="bg-purple-50/70 border-2 border-purple-300 rounded-lg p-3 shadow-sm hover:shadow-md transition">
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-purple-700 leading-tight mb-2">
                                            Referrals Generated
                                        </p>
                                        <p className="text-3xl font-extrabold text-slate-900 leading-none mb-2">
                                            {referralsGeneratedCount}
                                        </p>
                                        <p className="text-[10px] text-purple-600 font-semibold mt-1">
                                            Stage 8 leads captured
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* STAGE WISE PENDING REPORT */}
                    <div className="rounded-xl border border-slate-200 bg-white shadow-md mt-6">
                        {/* Header */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 sm:px-5 py-4 bg-gradient-to-r from-blue-100 via-white to-indigo-100 border-b border-slate-200 rounded-t-xl">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 flex items-center justify-center shadow-md border border-blue-700/30">
                                    <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                                </div>
                                <div>
                                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-tight">Stage Wise Pendings Report</h3>
                                    <p className="text-xs text-slate-500 mt-0.5">Responsible-person-wise pending count, per stage</p>
                                </div>
                            </div>
                        </div>
                        {/* Content */}
                        <div className="overflow-x-auto w-full">
                            <table className="min-w-full divide-y divide-slate-200 text-xs">
                                <thead className="sticky top-0 z-10 border-b-2 border-slate-400 shadow" style={{ backgroundColor: "#1e3a5f" }}>
                                    <tr className="border-b-2 border-slate-400">
                                        <th className="px-4 py-3.5 text-left text-[11px] font-bold text-white uppercase tracking-wider border-r border-slate-400 whitespace-nowrap" style={{ backgroundColor: "#1e3a5f" }}>
                                            Employee Name
                                        </th>
                                        {STAGES.map((s) => (
                                            <th key={s.no} className="px-3 py-3.5 text-center text-[11px] font-bold text-white uppercase tracking-wider border-r border-slate-400 align-top" style={{ backgroundColor: "#1e3a5f" }}>
                                                <span className="block">Stage {s.no}</span>
                                                <span className="block font-semibold normal-case text-white text-[10px] tracking-normal mt-0.5 whitespace-normal max-w-[140px] mx-auto leading-tight">{s.name}</span>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {pendingReport.table.map((row) => (
                                        <tr key={row.emp} className="border-b border-slate-200 hover:bg-slate-50/80 transition-colors">
                                            <td className="px-4 py-3 text-left font-bold text-slate-800 border-r border-slate-200 text-xs">{row.emp}</td>
                                            {row.counts.map((c, idx) => (
                                                <td
                                                    key={idx}
                                                    className={`px-4 py-3 text-center border-r border-slate-200 last:border-r-0 text-xs font-extrabold ${c > 0 ? "text-red-600 bg-red-50/20" : "text-slate-400 font-medium"}`}
                                                >
                                                    {c}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="font-bold text-xs" style={{ backgroundColor: "#1e3a5f" }}>
                                    <tr className="text-white">
                                        <td className="py-3.5 px-4 font-bold border-r border-slate-600 text-left">Grand Total</td>
                                        {pendingReport.totals.map((t, idx) => (
                                            <td key={idx} className="text-center py-3.5 border-r border-slate-600 last:border-r-0 font-extrabold">{t}</td>
                                        ))}
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>

                    {/* MAIN DATA TABLE */}
                    <div ref={tableSectionRef} className="rounded-xl border border-slate-200 bg-white shadow-md mt-6">
                        {/* Header */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 sm:px-5 py-4 bg-gradient-to-r from-blue-100 via-white to-indigo-100 border-b border-slate-200 rounded-t-xl">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 flex items-center justify-center shadow-md border border-blue-700/30">
                                    <Users className="h-4 w-4 text-white" />
                                </div>
                                <div>
                                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-tight">Guest Follow-up Records</h3>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        {role === "user" ? "Showing only your pending stage actions — completed rows are hidden" : "Click Open to view the stage action form"}
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                                <Button variant="secondary" size="sm" className="w-full sm:w-auto font-semibold shadow-sm">Table View</Button>
                                <Button variant="outline" size="sm" className="w-full sm:w-auto border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold shadow-sm">Chart View</Button>
                            </div>
                        </div>
                        {/* Mobile-only swipe hint — table keeps its columns but scrolls horizontally on small screens */}
                        <div className="sm:hidden flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <ChevronRight className="h-3 w-3 rotate-180" />
                            Swipe to see more
                            <ChevronRight className="h-3 w-3" />
                        </div>
                        {/* Error state for the live GAS-backed data */}
                        {guestsError && (
                            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 text-xs font-semibold text-red-600 bg-red-50 border-b border-red-200">
                                <span className="flex items-center gap-2">
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                    {guestsError}
                                </span>
                                <Button variant="outline" size="sm" onClick={refetchGuests} className="h-7 px-3 bg-white border-red-300 text-red-700 hover:bg-red-50">
                                    Retry
                                </Button>
                            </div>
                        )}
                        {/* Content */}
                        <div className="relative rounded-b-xl">
                            <div
                                className="overflow-x-auto overflow-y-visible w-full rounded-b-xl [scrollbar-width:thin]"
                                style={{ WebkitOverflowScrolling: "touch", overscrollBehaviorX: "contain" }}
                            >
                                <table className="min-w-full divide-y divide-slate-200 text-xs" style={{ tableLayout: "fixed" }}>
                                    <thead className="sticky top-0 z-20 border-b-2 border-slate-400 shadow" style={{ backgroundColor: "#1e3a5f" }}>
                                        <tr className="border-b-2 border-slate-400">
                                            {/* Frozen headers: Timestamp / Booking ID scroll away on mobile; only Client Details stays pinned */}
                                            <th
                                                className={frozenCellClass("px-4 py-3.5 text-center text-[11px] font-bold text-white uppercase tracking-wider whitespace-nowrap", frozenColsSticky, "z-30")}
                                                style={{
                                                    backgroundColor: "#1e3a5f",
                                                    ...frozenCellStyle(STICKY_COLS.timestamp.left, STICKY_COLS.timestamp.width, frozenColsSticky),
                                                }}
                                            >
                                                Timestamp
                                            </th>
                                            <th
                                                className={frozenCellClass("px-4 py-3.5 text-center text-[11px] font-bold text-white uppercase tracking-wider whitespace-nowrap cursor-pointer select-none hover:bg-slate-700/40 transition-colors", frozenColsSticky, "z-30")}
                                                style={{
                                                    backgroundColor: "#1e3a5f",
                                                    ...frozenCellStyle(STICKY_COLS.bookingId.left, STICKY_COLS.bookingId.width, frozenColsSticky),
                                                }}
                                                onClick={() => handleSort("Booking ID")}
                                            >
                                                <span className="inline-flex items-center gap-1">
                                                    Booking ID
                                                    {sortColumn === "Booking ID" ? (
                                                        sortDirection === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
                                                    ) : (
                                                        <ArrowUpDown className="h-3 w-3 opacity-50" />
                                                    )}
                                                </span>
                                            </th>
                                            <th
                                                className="sticky z-30 px-4 py-3.5 text-center text-[11px] font-bold text-white uppercase tracking-wider whitespace-nowrap cursor-pointer select-none hover:bg-slate-700/40 transition-colors"
                                                style={{
                                                    backgroundColor: "#1e3a5f",
                                                    ...frozenCellStyle(clientStickyLeft, clientStickyWidth, true, true),
                                                }}
                                                onClick={() => handleSort("Client Details")}
                                            >
                                                <span className="inline-flex items-center gap-1">
                                                    Client Details
                                                    {sortColumn === "Client Details" ? (
                                                        sortDirection === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
                                                    ) : (
                                                        <ArrowUpDown className="h-3 w-3 opacity-50" />
                                                    )}
                                                </span>
                                            </th>
                                            {/* Scrollable headers */}
                                            {SCROLLABLE_HEADERS.map((h) => {
                                                const sortable = !!SORT_ACCESSORS[h];
                                                return (
                                                    <th
                                                        key={h}
                                                        className={`px-4 py-3.5 text-center text-[11px] font-bold text-white uppercase tracking-wider whitespace-nowrap ${sortable ? "cursor-pointer select-none hover:bg-slate-700/40 transition-colors" : ""}`}
                                                        style={{ backgroundColor: "#1e3a5f" }}
                                                        onClick={sortable ? () => handleSort(h) : undefined}
                                                    >
                                                        {sortable ? (
                                                            <span className="inline-flex items-center gap-1">
                                                                {h}
                                                                {sortColumn === h ? (
                                                                    sortDirection === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
                                                                ) : (
                                                                    <ArrowUpDown className="h-3 w-3 opacity-50" />
                                                                )}
                                                            </span>
                                                        ) : (
                                                            h
                                                        )}
                                                    </th>
                                                );
                                            })}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.length === 0 && (
                                            <tr className="border-b border-slate-200">
                                                <td colSpan={19} className="text-center py-8 text-slate-400 font-semibold text-sm">
                                                    No records match the current filters.
                                                </td>
                                            </tr>
                                        )}
                                        {pagedRows.map((g) => {
                                            const stageObj = STAGES[Math.min(g.currentStage, 8) - 1];
                                            return (
                                                <tr key={g.id} className="group border-b border-slate-200 hover:bg-slate-50/80 transition-colors">
                                                    {/* Timestamp — sticky on desktop, scrolls with the row on mobile */}
                                                    <td
                                                        className={frozenCellClass("bg-white group-hover:bg-slate-50 px-4 py-3.5 text-center text-slate-700 whitespace-nowrap transition-colors", frozenColsSticky)}
                                                        style={frozenCellStyle(STICKY_COLS.timestamp.left, STICKY_COLS.timestamp.width, frozenColsSticky)}
                                                    >
                                                        {g.timestamp}
                                                    </td>
                                                    {/* Booking ID — sticky on desktop, scrolls with the row on mobile */}
                                                    <td
                                                        className={frozenCellClass("bg-white group-hover:bg-slate-50 px-4 py-3.5 text-center font-bold text-slate-900 whitespace-nowrap transition-colors", frozenColsSticky)}
                                                        style={frozenCellStyle(STICKY_COLS.bookingId.left, STICKY_COLS.bookingId.width, frozenColsSticky)}
                                                    >
                                                        {g.bookingId}
                                                    </td>
                                                    {/* Client Details — always frozen (narrower on mobile to leave room to scroll) */}
                                                    <td
                                                        className="sticky z-10 bg-white group-hover:bg-slate-50 px-4 py-3.5 text-left transition-colors overflow-hidden"
                                                        style={frozenCellStyle(clientStickyLeft, clientStickyWidth, true, true)}
                                                    >
                                                        <div className="font-bold text-slate-900 whitespace-nowrap">{g.name}</div>
                                                        <div className="text-[10px] text-slate-500 whitespace-nowrap mt-0.5">{g.mobile}</div>
                                                        <div className="text-[10px] text-blue-500 whitespace-nowrap hidden sm:block">{g.email}</div>
                                                    </td>
                                                    {/* Check-In */}
                                                    <td className="px-4 py-3.5 text-center text-slate-700 whitespace-nowrap">{g.checkin}</td>
                                                    {/* Check-Out */}
                                                    <td className="px-4 py-3.5 text-center text-slate-700 whitespace-nowrap">{g.checkout}</td>
                                                    {/* Days of Stay */}
                                                    <td className="px-4 py-3.5 text-center font-bold text-slate-900">{g.days}</td>
                                                    {/* Country */}
                                                    <td className="px-4 py-3.5 text-center text-slate-700 whitespace-nowrap">{g.country}</td>
                                                    {/* Gender */}
                                                    <td className="px-4 py-3.5 text-center text-slate-700 whitespace-nowrap">{g.gender}</td>
                                                    {/* Programme / Package */}
                                                    <td className="px-4 py-3.5 text-left align-top leading-snug text-slate-700 whitespace-normal break-words min-w-[220px] max-w-[280px]">{g.programme}</td>
                                                    {/* Room Details */}
                                                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                                                        {(() => {
                                                            const { category, occupancy } = parseRoomDetails(g.room);
                                                            return (
                                                                <div className="leading-tight">
                                                                    <div className="font-semibold text-slate-900">{category}</div>
                                                                    {occupancy && (
                                                                        <div className="text-[10px] text-slate-500 mt-0.5">{occupancy}</div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}
                                                    </td>
                                                    {/* PI NO */}
                                                    <td className="px-4 py-3.5 text-center text-slate-700 whitespace-nowrap">{g.bookingNo}</td>
                                                    {/* Booking Taken By */}
                                                    <td className="px-4 py-3.5 text-center text-slate-700 whitespace-nowrap">{g.takenBy}</td>
                                                    {/* Invoice Amt */}
                                                    <td className="px-4 py-3.5 text-center font-bold text-slate-900 whitespace-nowrap">{g.invoice}</td>
                                                    {/* PI Link */}
                                                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                                                        <a
                                                            href={g.piLink}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2 text-xs"
                                                        >
                                                            View PI
                                                        </a>
                                                    </td>
                                                    {/* MID */}
                                                    {/* <td className="px-4 py-3.5 text-center text-slate-700 whitespace-nowrap">{g.mid}</td> */}
                                                    {/* UID */}
                                                    <td className="px-4 py-3.5 text-center text-slate-700 whitespace-nowrap">{g.uid}</td>
                                                    {/* Booking Status */}
                                                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                                                        {(() => {
                                                            const styles: Record<string, string> = {
                                                                "Confirmed": "text-emerald-700 bg-emerald-50 border-emerald-200",
                                                                "Checked Out": "text-slate-700 bg-slate-100 border-slate-300",
                                                                "Cancelled": "text-red-700 bg-red-50 border-red-200",
                                                            };
                                                            const cls = styles[g.bookingStatus] || "text-slate-700 bg-slate-100 border-slate-300";
                                                            return (
                                                                <span className={`inline-flex items-center text-[10px] font-bold border px-2.5 py-0.5 rounded-md shadow-sm ${cls}`}>
                                                                    {g.bookingStatus}
                                                                </span>
                                                            );
                                                        })()}
                                                    </td>

                                                    {/* Current Stage */}
                                                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                                                        {g.allComplete ? (
                                                            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md shadow-sm">
                                                                <span className="w-1.5 h-1.5 bg-emerald-600 rounded-full" />
                                                                All Complete
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-md shadow-sm">
                                                                <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />
                                                                {stageObj.no}: {stageObj.name}
                                                            </span>
                                                        )}
                                                        <div className="flex gap-0.5 mt-1.5 justify-center">
                                                            {STAGES.map((s, idx) => {
                                                                let cls = "w-3.5 h-1 rounded-sm transition-colors";
                                                                if (idx < g.currentStage - 1 || g.allComplete) {
                                                                    cls += " bg-emerald-500";
                                                                } else if (idx === g.currentStage - 1 && !g.allComplete) {
                                                                    cls += " bg-amber-500";
                                                                } else {
                                                                    cls += " bg-slate-200";
                                                                }
                                                                return <span key={s.no} className={cls} />;
                                                            })}
                                                        </div>
                                                    </td>
                                                    {/* Action */}
                                                    <td className="px-4 py-3.5 text-center">
                                                        <DropdownMenu>
                                                            <DropdownMenuTrigger asChild>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="h-8 w-8 p-0 mx-auto text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                                                                >
                                                                    <MoreVertical className="h-4 w-4" />
                                                                </Button>
                                                            </DropdownMenuTrigger>
                                                            <DropdownMenuContent align="end" className="w-56">
                                                                {/* Stage 1: Arrival Welcome on Pickup */}
                                                                <DropdownMenuItem
                                                                    disabled={!canEditStage(1)}
                                                                    onSelect={(e) => {
                                                                        e.preventDefault();
                                                                        setTimeout(() => openWelcomeModal(g.id), 0);
                                                                    }}
                                                                    className="gap-2.5 text-sky-600 focus:text-sky-700 cursor-pointer disabled:opacity-40"
                                                                >
                                                                    <Home className="h-4 w-4" />
                                                                    Arrival Welcome on Pickup
                                                                </DropdownMenuItem>
                                                                {/* Stage 2: Guest Request & Complaint Mgmt */}
                                                                <DropdownMenuItem
                                                                    disabled={!canEditStage(2)}
                                                                    onSelect={(e) => {
                                                                        e.preventDefault();
                                                                        setTimeout(() => openCallModal(g.id), 0);
                                                                    }}
                                                                    className="gap-2.5 text-indigo-600 focus:text-indigo-700 cursor-pointer disabled:opacity-40"
                                                                >
                                                                    <PhoneCall className="h-4 w-4" />
                                                                    Guest Request &amp; Complaint Management
                                                                </DropdownMenuItem>

                                                                <DropdownMenuSeparator />

                                                                {/* Stage 3: Next Visit Planning & Confirmation */}
                                                                <DropdownMenuItem
                                                                    disabled={!canEditStage(3)}
                                                                    onSelect={(e) => {
                                                                        e.preventDefault();
                                                                        setTimeout(() => openModal(g.id), 0);
                                                                    }}
                                                                    className="gap-2.5 text-blue-600 focus:text-blue-700 cursor-pointer disabled:opacity-40"
                                                                >
                                                                    <Calendar className="h-4 w-4" />
                                                                    Next Visit Planning &amp; Confirmation
                                                                </DropdownMenuItem>
                                                                {/* Stage 4: Guest Feedback & Outcome Confirmation */}
                                                                <DropdownMenuItem
                                                                    disabled={!canEditStage(4)}
                                                                    onSelect={(e) => {
                                                                        e.preventDefault();
                                                                        setTimeout(() => openFeedbackModal(g.id), 0);
                                                                    }}
                                                                    className="gap-2.5 text-amber-600 focus:text-amber-700 cursor-pointer disabled:opacity-40"
                                                                >
                                                                    <Star className="h-4 w-4" />
                                                                    Guest Feedback &amp; Outcome Confirmation
                                                                </DropdownMenuItem>
                                                                {/* Stage 5: Online Rating & Review Request */}
                                                                <DropdownMenuItem
                                                                    disabled={!canEditStage(5)}
                                                                    onSelect={(e) => {
                                                                        e.preventDefault();
                                                                        setTimeout(() => openRatingModal(g.id), 0);
                                                                    }}
                                                                    className="gap-2.5 text-orange-600 focus:text-orange-700 cursor-pointer disabled:opacity-40"
                                                                >
                                                                    <Send className="h-4 w-4" />
                                                                    Online Rating &amp; Review Request
                                                                </DropdownMenuItem>

                                                                <DropdownMenuSeparator />

                                                                {/* Stage 6: Safe Return Confirmation */}
                                                                <DropdownMenuItem
                                                                    disabled={!canEditStage(6)}
                                                                    onSelect={(e) => {
                                                                        e.preventDefault();
                                                                        setTimeout(() => openSafeReturnModal(g.id), 0);
                                                                    }}
                                                                    className="gap-2.5 text-emerald-600 focus:text-emerald-700 cursor-pointer disabled:opacity-40"
                                                                >
                                                                    <RotateCcw className="h-4 w-4" />
                                                                    Safe Return Confirmation
                                                                </DropdownMenuItem>
                                                                {/* Stage 7: Result Tracking & Health Progress Check */}
                                                                <DropdownMenuItem
                                                                    disabled={!canEditStage(7)}
                                                                    onSelect={(e) => {
                                                                        e.preventDefault();
                                                                        setTimeout(() => openResultProgressModal(g.id), 0);
                                                                    }}
                                                                    className="gap-2.5 text-purple-600 focus:text-purple-700 cursor-pointer disabled:opacity-40"
                                                                >
                                                                    <TrendingUp className="h-4 w-4" />
                                                                    Result Tracking &amp; Health Progress Check
                                                                </DropdownMenuItem>
                                                                {/* Stage 8: Referral Collection & Lead Generation */}
                                                                <DropdownMenuItem
                                                                    disabled={!canEditStage(8)}
                                                                    onSelect={(e) => {
                                                                        e.preventDefault();
                                                                        setTimeout(() => openReferralModal(g.id), 0);
                                                                    }}
                                                                    className="gap-2.5 text-green-600 focus:text-green-700 cursor-pointer disabled:opacity-40"
                                                                >
                                                                    <Users className="h-4 w-4" />
                                                                    Referral Collection &amp; Lead Generation
                                                                </DropdownMenuItem>
                                                            </DropdownMenuContent>
                                                        </DropdownMenu>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {/* Right-edge fade — hints there's more content to scroll to on mobile */}
                            <div className="sm:hidden pointer-events-none absolute top-0 right-0 h-full w-8 bg-gradient-to-l from-white/90 to-transparent" />
                        </div>

                        {/* Pagination Footer */}
                        {rows.length > 0 && (
                            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 px-4 sm:px-6 py-4 border-t bg-gradient-to-r from-slate-50 to-blue-50">
                                {/* Left - Info */}
                                <div className="flex items-center justify-center lg:justify-start gap-2 text-sm text-slate-600">
                                    <span>Showing</span>
                                    <span className="font-bold text-slate-800 bg-white border border-slate-200 px-2 py-0.5 rounded">
                                        {tableStartIndex + 1}–{tableEndIndex}
                                    </span>
                                    <span>of</span>
                                    <span className="font-bold text-blue-700">{rows.length}</span>
                                    <span>records</span>
                                </div>

                                {/* Center - Page Numbers */}
                                <div className="flex flex-wrap items-center justify-center gap-1.5">
                                    {/* First page — hidden on the smallest screens to avoid crowding */}
                                    <Button
                                        size="sm" variant="outline"
                                        disabled={currentPage === 1}
                                        onClick={() => setCurrentPage(1)}
                                        className="hidden sm:inline-flex h-9 w-9 sm:h-8 sm:w-8 p-0 text-xs"
                                    >«</Button>

                                    {/* Prev */}
                                    <Button
                                        size="sm" variant="outline"
                                        disabled={currentPage === 1}
                                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                        className="h-9 sm:h-8 px-3 text-xs"
                                    >‹ Prev</Button>

                                    {/* Page numbers */}
                                    {(() => {
                                        const pages = []
                                        const total = totalPages
                                        const cur = currentPage
                                        let start = Math.max(1, cur - 2)
                                        let end = Math.min(total, cur + 2)
                                        if (cur <= 3) end = Math.min(5, total)
                                        if (cur >= total - 2) start = Math.max(1, total - 4)

                                        if (start > 1) pages.push(<span key="s-ellipsis" className="px-1 text-slate-400">…</span>)
                                        for (let i = start; i <= end; i++) {
                                            pages.push(
                                                <button
                                                    key={i}
                                                    onClick={() => setCurrentPage(i)}
                                                    className={`h-9 w-9 sm:h-8 sm:w-8 rounded-md text-xs font-semibold transition-all ${i === cur
                                                        ? 'bg-blue-600 text-white shadow-md border border-blue-700'
                                                        : 'bg-white text-slate-700 border border-slate-300 hover:bg-blue-50 hover:border-blue-300'
                                                        }`}
                                                >{i}</button>
                                            )
                                        }
                                        if (end < total) pages.push(<span key="e-ellipsis" className="px-1 text-slate-400">…</span>)
                                        return pages
                                    })()}

                                    {/* Next */}
                                    <Button
                                        size="sm" variant="outline"
                                        disabled={currentPage === totalPages}
                                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                        className="h-9 sm:h-8 px-3 text-xs"
                                    >Next ›</Button>

                                    {/* Last page — hidden on the smallest screens to avoid crowding */}
                                    <Button
                                        size="sm" variant="outline"
                                        disabled={currentPage === totalPages}
                                        onClick={() => setCurrentPage(totalPages)}
                                        className="hidden sm:inline-flex h-9 w-9 sm:h-8 sm:w-8 p-0 text-xs"
                                    >»</Button>
                                </div>

                                {/* Right - Rows per page & Go to page */}
                                <div className="flex flex-wrap items-center justify-center lg:justify-end gap-4">
                                    {/* Rows per page */}
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm text-slate-500">Rows/page</span>
                                        <select
                                            value={itemsPerPage}
                                            onChange={(e) => {
                                                setItemsPerPage(Number(e.target.value));
                                                setCurrentPage(1);
                                            }}
                                            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                                        >
                                            {[5, 10, 15, 25, 50, 100].map((size) => (
                                                <option key={size} value={size}>{size}</option>
                                            ))}
                                        </select>
                                    </div>

                                    {/* Go to page */}
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm text-slate-500">Go to</span>
                                        <input
                                            type="number"
                                            min={1}
                                            max={totalPages}
                                            value={gotoPage}
                                            onChange={(e) => setGotoPage(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && handleGotoPage()}
                                            className="h-8 w-16 rounded-md border border-slate-300 px-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            placeholder="#"
                                        />
                                        <Button
                                            size="sm"
                                            className="h-8 bg-blue-600 hover:bg-blue-700 text-xs px-3"
                                            onClick={handleGotoPage}
                                        >Go</Button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ACTION DIALOG */}
            <Dialog open={activeGuest !== null && activeStage !== null} onOpenChange={(open) => !open && closeModal()}>
                {activeGuest && activeStage && (
                    <DialogContent style={{ width: "min(98vw, 1400px)", maxWidth: "min(98vw, 1400px)" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
                        <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white">
                            <DialogTitle className="text-lg font-bold text-white leading-tight">
                                {activeGuest.allComplete ? `All Stages Complete — ${activeGuest.name}` : `Stage ${activeStage.no}: ${activeStage.name}`}
                            </DialogTitle>
                            <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                {activeStage.no === 3
                                    ? "The doctor consults with the guest, confirms the recommended next visit date and treatment plan, and updates the next visit details in the CRM."
                                    : <>Responsible: {activeStage.resp} &nbsp;·&nbsp; Trigger: {activeStage.trigger}</>}
                            </DialogDescription>
                        </DialogHeader>

                        <div className="p-6 space-y-4">
                            {/* Progress tracker inside modal */}
                            {/* <div className="space-y-2">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Journey Progress</p>
                                <div className="flex gap-1">
                                    {STAGES.map((s, idx) => {
                                        let cls = "flex-1 h-1.5 rounded-sm transition-colors";
                                        if (idx < activeGuest.currentStage - 1 || activeGuest.allComplete) {
                                            cls += " bg-emerald-500";
                                        } else if (idx === activeGuest.currentStage - 1 && !activeGuest.allComplete) {
                                            cls += " bg-amber-500 animate-pulse";
                                        } else {
                                            cls += " bg-slate-200";
                                        }
                                        return <div key={s.no} className={cls} title={`Stage ${s.no}`} />;
                                    })}
                                </div>
                            </div> */}

                            {/* Guest and Booking details section — plain/muted, read only */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <FileText className="h-4 w-4 text-slate-400" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Booking &amp; Guest Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                </div>
                                {/* Proportional cols: ID narrow | Name medium | Mobile narrow | Package fills remaining */}
                                <div className="grid gap-3" style={{ gridTemplateColumns: "160px 200px 150px 220px 1fr" }}>
                                    {readonlyFields.map(([label, val]) => (
                                        <div className="space-y-1 min-w-0" key={label}>
                                            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                {label === "PI Link" && val ? (
                                                    <a
                                                        href={String(val)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                    >
                                                        View PI
                                                    </a>
                                                ) : (
                                                    val || "—"
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Stage Action Forms — highlighted card */}
                            <div className="rounded-xl border-2 border-blue-300 bg-blue-50/60 p-5 space-y-4 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-blue-200">
                                    <SlidersHorizontal className="h-4 w-4 text-blue-500" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-blue-600">Stage Action</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-blue-400 bg-blue-100 px-2 py-0.5 rounded-full">Fill in below</span>
                                </div>
                                {activeGuest && isStageLocked(activeGuest, 3) && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                                        <Clock className="h-4 w-4 shrink-0" />
                                        This stage unlocks on {getStagePlannedDate(activeGuest, 3) ?? "an unset date"}. Fields are read-only until then.
                                    </div>
                                )}
                                <div className="flex gap-4 items-start">
                                    {/* Date — fixed narrow width so it doesn't stretch */}
                                    <div className="space-y-2 w-48 shrink-0">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            {activeStage.dateLabel} <span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            type="date"
                                            value={modalDate}
                                            disabled={activeGuest.allComplete || isStageLocked(activeGuest, 3)}
                                            onChange={(e) => { setModalDate(e.target.value); setModalSaved(false); }}
                                            className="h-10 border-blue-200 focus:border-blue-500 bg-white w-full"
                                        />
                                    </div>
                                    {/* Stage Status dropdown hidden from UI per request — logic/state (modalStatus) retained in code
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700">Stage Status</Label>
                                        <Select
                                            value={modalStatus}
                                            disabled={activeGuest.allComplete}
                                            onValueChange={(val) => setModalStatus(val as StageStatus)}
                                        >
                                            <SelectTrigger className="h-10 border-indigo-200 focus:border-indigo-500 bg-white text-slate-800">
                                                <SelectValue placeholder="Select Status" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Pending">Pending</SelectItem>
                                                <SelectItem value="Complete">Complete</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    */}
                                    {/* Remarks — takes remaining width */}
                                    <div className="space-y-2 flex-1">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            {activeStage.remarkLabel} <span className="text-red-500">*</span>
                                        </Label>
                                        <Textarea
                                            value={modalRemark}
                                            disabled={activeGuest.allComplete || isStageLocked(activeGuest, 3)}
                                            onChange={(e) => { setModalRemark(e.target.value); setModalSaved(false); }}
                                            placeholder="Add remarks for this stage..."
                                            className="min-h-[80px] border-blue-200 focus:border-blue-500 bg-white"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0">
                            <Button variant="outline" size="sm" onClick={closeModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                Cancel
                            </Button>
                            <Button
                                size="sm"
                                onClick={saveModal}
                                disabled={activeGuest.allComplete || isStageLocked(activeGuest, 3) || !isModalFormComplete() || modalSaved}
                                className="w-28 bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Save
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>

            {/* CALL AFTER LANDING DIALOG */}
            <Dialog open={activeSafeReturnGuestId !== null} onOpenChange={(open) => !open && closeSafeReturnModal()}>
                {activeSafeReturnGuest && (
                    <DialogContent style={{ width: "min(98vw, 1100px)", maxWidth: "min(98vw, 1100px)", maxHeight: "90vh" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl flex flex-col">
                        <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white shrink-0">
                            <DialogTitle className="text-lg font-bold text-white leading-tight">
                                Safe Return Confirmation
                            </DialogTitle>
                            <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                GRE contacts the guest after departure to ensure they had a safe and comfortable journey back home and address any immediate concerns.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                            {/* Prefilled / read-only details — plain, muted, no emphasis */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <FileText className="h-4 w-4 text-slate-400" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Guest &amp; Booking Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                </div>
                                {/* Proportional cols: ID narrow | Name medium | Mobile narrow | Package fills remaining */}
                                <div className="grid gap-3" style={{ gridTemplateColumns: "160px 200px 150px 220px 1fr" }}>
                                    {[
                                        ["Booking ID", activeSafeReturnGuest.bookingId],
                                        ["Name of Client", activeSafeReturnGuest.name],
                                        ["Mobile", activeSafeReturnGuest.mobile],
                                        ["PI Link", activeSafeReturnGuest.piLink],
                                        ["Programme / Package", activeSafeReturnGuest.programme],
                                    ].map(([label, val]) => (
                                        <div className="space-y-1 min-w-0" key={label}>
                                            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                {label === "PI Link" && val ? (
                                                    <a
                                                        href={String(val)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                    >
                                                        View PI
                                                    </a>
                                                ) : (
                                                    val || "—"
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Editable safe-return details — highlighted card, emerald border, light bg */}
                            <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/60 p-5 space-y-4 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-emerald-200">
                                    <RotateCcw className="h-4 w-4 text-emerald-500" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600">Safe Return Call Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-emerald-400 bg-emerald-100 px-2 py-0.5 rounded-full">Fill in below</span>
                                </div>
                                {activeSafeReturnGuest && isStageLocked(activeSafeReturnGuest, 6) && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                                        <Clock className="h-4 w-4 shrink-0" />
                                        This stage unlocks on {getStagePlannedDate(activeSafeReturnGuest, 6) ?? "an unset date"}. Fields are read-only until then.
                                    </div>
                                )}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    {/* Row 1: How was your stay (full width) */}
                                    <div className="space-y-2 md:col-span-3">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            How was your stay? Any feedback or suggestions to improve your experience? <span className="text-red-500">*</span>
                                        </Label>
                                        <Textarea
                                            disabled={!activeSafeReturnGuest || isStageLocked(activeSafeReturnGuest, 6)}
                                            value={safeReturnStayFeedback}
                                            onChange={(e) => { setSafeReturnStayFeedback(e.target.value); setSafeReturnSaved(false); }}
                                            placeholder="Guest's feedback / suggestions..."
                                            className="min-h-[70px] border-emerald-200 focus:border-emerald-500 bg-white"
                                        />
                                    </div>

                                    {/* Row 2: Outcome Remarks (full width) */}
                                    <div className="space-y-2 md:col-span-3">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Outcome Remarks <span className="text-red-500">*</span>
                                        </Label>
                                        <Textarea
                                            disabled={!activeSafeReturnGuest || isStageLocked(activeSafeReturnGuest, 6)}
                                            value={safeReturnOutcomeRemarks}
                                            onChange={(e) => { setSafeReturnOutcomeRemarks(e.target.value); setSafeReturnSaved(false); }}
                                            placeholder="Remarks on the safe return call outcome..."
                                            className="min-h-[70px] border-emerald-200 focus:border-emerald-500 bg-white"
                                        />
                                    </div>

                                    {/* Row 3: Status | (conditional) Remarks Why Not Done or Close | (conditional) Follow-up Date */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Status <span className="text-red-500">*</span>
                                        </Label>
                                        <Select
                                            disabled={!activeSafeReturnGuest || isStageLocked(activeSafeReturnGuest, 6)}
                                            value={safeReturnStatus}
                                            onValueChange={(val) => {
                                                setSafeReturnStatus(val as CallStatus);
                                                setSafeReturnSaved(false);
                                            }}
                                        >
                                            <SelectTrigger className="h-10 border-emerald-200 focus:border-emerald-500 bg-white text-slate-800">
                                                <SelectValue placeholder="Select Status" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Done">Done</SelectItem>
                                                <SelectItem value="Not Done - Close">Not Done - Close</SelectItem>
                                                <SelectItem value="Close Follow-up">Close Follow-up</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    {safeReturnStatus === "Not Done - Close" && (
                                        <div className="space-y-2 md:col-span-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Remarks Why Not Done or Close <span className="text-red-500">*</span>
                                            </Label>
                                            <Textarea
                                                disabled={!activeSafeReturnGuest || isStageLocked(activeSafeReturnGuest, 6)}
                                                value={safeReturnNotDoneRemarks}
                                                onChange={(e) => { setSafeReturnNotDoneRemarks(e.target.value); setSafeReturnSaved(false); }}
                                                placeholder="Reason the safe return call wasn't done / was closed..."
                                                className="min-h-[42px] border-emerald-200 focus:border-emerald-500 bg-white"
                                            />
                                        </div>
                                    )}

                                    {safeReturnStatus === "Close Follow-up" && (
                                        <div className="space-y-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Followup Date for the Safe Return Call <span className="text-red-500">*</span>
                                            </Label>
                                            <Input
                                                type="date"
                                                disabled={!activeSafeReturnGuest || isStageLocked(activeSafeReturnGuest, 6)}
                                                value={safeReturnFollowupDate}
                                                onChange={(e) => { setSafeReturnFollowupDate(e.target.value); setSafeReturnSaved(false); }}
                                                className="h-10 border-emerald-200 focus:border-emerald-500 bg-white"
                                            />
                                        </div>
                                    )}

                                    {/* Row 4: Did they achieve the outcomes planned for */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Did they achieve the outcomes planned for? <span className="text-red-500">*</span>
                                        </Label>
                                        <Select
                                            disabled={!activeSafeReturnGuest || isStageLocked(activeSafeReturnGuest, 6)}
                                            value={safeReturnOutcomeAchieved}
                                            onValueChange={(val) => {
                                                setSafeReturnOutcomeAchieved(val as YesNo);
                                                setSafeReturnSaved(false);
                                            }}
                                        >
                                            <SelectTrigger className="h-10 border-emerald-200 focus:border-emerald-500 bg-white text-slate-800">
                                                <SelectValue placeholder="Yes / No" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Yes">Yes</SelectItem>
                                                <SelectItem value="No">No</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                {safeReturnFormError && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                                        <AlertTriangle className="h-4 w-4 shrink-0" />
                                        {safeReturnFormError}
                                    </div>
                                )}
                            </div>
                        </div>

                        <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0 z-10">
                            <Button variant="outline" size="sm" onClick={closeSafeReturnModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                Close
                            </Button>
                            <Button
                                size="sm"
                                onClick={saveSafeReturnModal}
                                disabled={!activeSafeReturnGuest || isStageLocked(activeSafeReturnGuest, 6) || !isSafeReturnFormComplete() || safeReturnSaved}
                                className="w-28 bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Save
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>

            {/* ONLINE RATING & REVIEW REQUEST DIALOG (Stage 5) */}
            <Dialog open={activeRatingGuestId !== null} onOpenChange={(open) => !open && closeRatingModal()}>
                {activeRatingGuest && (
                    <DialogContent style={{ width: "min(98vw, 1100px)", maxWidth: "min(98vw, 1100px)", maxHeight: "90vh" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl flex flex-col">
                        <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white shrink-0">
                            <DialogTitle className="text-lg font-bold text-white leading-tight">
                                Online Rating &amp; Review Request
                            </DialogTitle>
                            <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                Assist guests in submitting ratings and reviews on TripAdvisor, Google, and Booking.com using the reception hotspot.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                            {/* Prefilled / read-only details — plain, muted, no emphasis */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <FileText className="h-4 w-4 text-slate-400" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Guest &amp; Booking Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                </div>
                                {/* Proportional cols: ID narrow | Name medium | Mobile narrow | Package fills remaining */}
                                <div className="grid gap-3" style={{ gridTemplateColumns: "160px 200px 150px 220px 1fr" }}>
                                    {[
                                        ["Booking ID", activeRatingGuest.bookingId],
                                        ["Name of Client", activeRatingGuest.name],
                                        ["Mobile", activeRatingGuest.mobile],
                                        ["PI Link", activeRatingGuest.piLink],
                                        ["Programme / Package", activeRatingGuest.programme],
                                    ].map(([label, val]) => (
                                        <div className="space-y-1 min-w-0" key={label}>
                                            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                {label === "PI Link" && val ? (
                                                    <a
                                                        href={String(val)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                    >
                                                        View PI
                                                    </a>
                                                ) : (
                                                    val || "—"
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Editable rating-request details — highlighted card, orange border, light bg */}
                            <div className="rounded-xl border-2 border-orange-300 bg-orange-50/60 p-5 space-y-4 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-orange-200">
                                    <Send className="h-4 w-4 text-orange-500" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-orange-600">Rating &amp; Review Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-orange-400 bg-orange-100 px-2 py-0.5 rounded-full">Fill in below</span>
                                </div>
                                {activeRatingGuest && isStageLocked(activeRatingGuest, 5) && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                                        <Clock className="h-4 w-4 shrink-0" />
                                        This stage unlocks on {getStagePlannedDate(activeRatingGuest, 5) ?? "an unset date"}. Fields are read-only until then.
                                    </div>
                                )}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    {/* Row 1: Rating Status | (conditional) Remarks Why Not Given | Proof of Ratings */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Rating Status <span className="text-red-500">*</span>
                                        </Label>
                                        <Select
                                            disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5)}
                                            value={ratingStatus}
                                            onValueChange={(val) => {
                                                setRatingStatus(val as RatingStatus);
                                                setRatingSaved(false);
                                            }}
                                        >
                                            <SelectTrigger className="h-10 border-orange-200 focus:border-orange-500 bg-white text-slate-800">
                                                <SelectValue placeholder="Select Status" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Given">Given</SelectItem>
                                                <SelectItem value="Not Given">Not Given</SelectItem>
                                                <SelectItem value="Requested">Requested</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    {ratingStatus !== "" && ratingStatus !== "Given" && (
                                        <div className="space-y-2 md:col-span-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Remarks Why Not Given Ratings <span className="text-red-500">*</span>
                                            </Label>
                                            <Textarea
                                                disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5)}
                                                value={ratingNotGivenRemarks}
                                                onChange={(e) => { setRatingNotGivenRemarks(e.target.value); setRatingSaved(false); }}
                                                placeholder="Reason the guest hasn't given a rating yet..."
                                                className="min-h-[42px] border-orange-200 focus:border-orange-500 bg-white"
                                            />
                                        </div>
                                    )}

                                    {ratingStatus === "Given" && (
                                        <div className="space-y-2 md:col-span-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Proof Of Ratings <span className="text-red-500">*</span>
                                            </Label>
                                            <Input
                                                type="file"
                                                accept="image/*,.pdf"
                                                disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5)}
                                                onChange={(e) => {
                                                    setRatingProofFile(e.target.files?.[0] || null);
                                                    setRatingSaved(false);
                                                }}
                                                className="h-10 border-orange-200 focus:border-orange-500 bg-white file:text-orange-700 file:font-semibold"
                                            />
                                            {(ratingProofFile || ratingExistingProofFileName) && (
                                                <p className="text-[11px] font-medium text-slate-500 truncate">
                                                    Selected: {ratingProofFile ? ratingProofFile.name : ratingExistingProofFileName}
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {/* Row 2: Outcome Remarks (full width) */}
                                    <div className="space-y-2 md:col-span-3">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Outcome Remarks <span className="text-red-500">*</span>
                                        </Label>
                                        <Textarea
                                            disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5)}
                                            value={ratingOutcomeRemarks}
                                            onChange={(e) => { setRatingOutcomeRemarks(e.target.value); setRatingSaved(false); }}
                                            placeholder="Remarks on the rating request outcome..."
                                            className="min-h-[70px] border-orange-200 focus:border-orange-500 bg-white"
                                        />
                                    </div>

                                    {/* Row 3: Status | (conditional) Remarks Why Not Done or Close | (conditional) Follow-up Date */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Status <span className="text-red-500">*</span>
                                        </Label>
                                        <Select
                                            disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5)}
                                            value={ratingCallStatus}
                                            onValueChange={(val) => {
                                                setRatingCallStatus(val as CallStatus);
                                                setRatingSaved(false);
                                            }}
                                        >
                                            <SelectTrigger className="h-10 border-orange-200 focus:border-orange-500 bg-white text-slate-800">
                                                <SelectValue placeholder="Select Status" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Done">Done</SelectItem>
                                                <SelectItem value="Not Done - Close">Not Done - Close</SelectItem>
                                                <SelectItem value="Close Follow-up">Close Follow-up</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    {ratingCallStatus === "Not Done - Close" && (
                                        <div className="space-y-2 md:col-span-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Remarks Why Not Done or Close <span className="text-red-500">*</span>
                                            </Label>
                                            <Textarea
                                                disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5)}
                                                value={ratingNotDoneRemarks}
                                                onChange={(e) => { setRatingNotDoneRemarks(e.target.value); setRatingSaved(false); }}
                                                placeholder="Reason the rating request wasn't done / was closed..."
                                                className="min-h-[42px] border-orange-200 focus:border-orange-500 bg-white"
                                            />
                                        </div>
                                    )}

                                    {ratingCallStatus === "Close Follow-up" && (
                                        <div className="space-y-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Followup Date for the Rating <span className="text-red-500">*</span>
                                            </Label>
                                            <Input
                                                type="date"
                                                disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5)}
                                                value={ratingFollowupDate}
                                                onChange={(e) => { setRatingFollowupDate(e.target.value); setRatingSaved(false); }}
                                                className="h-10 border-orange-200 focus:border-orange-500 bg-white"
                                            />
                                        </div>
                                    )}

                                    {/* Row 4: Did they achieve the outcomes planned for */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Did they achieve the outcomes planned for? <span className="text-red-500">*</span>
                                        </Label>
                                        <Select
                                            disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5)}
                                            value={ratingOutcomeAchieved}
                                            onValueChange={(val) => {
                                                setRatingOutcomeAchieved(val as YesNo);
                                                setRatingSaved(false);
                                            }}
                                        >
                                            <SelectTrigger className="h-10 border-orange-200 focus:border-orange-500 bg-white text-slate-800">
                                                <SelectValue placeholder="Yes / No" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Yes">Yes</SelectItem>
                                                <SelectItem value="No">No</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                {ratingFormError && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                                        <AlertTriangle className="h-4 w-4 shrink-0" />
                                        {ratingFormError}
                                    </div>
                                )}
                            </div>
                        </div>

                        <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0 z-10">
                            <Button variant="outline" size="sm" onClick={closeRatingModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                Close
                            </Button>
                            <Button
                                size="sm"
                                onClick={saveRatingModal}
                                disabled={!activeRatingGuest || isStageLocked(activeRatingGuest, 5) || !isRatingFormComplete() || ratingSaved}
                                className="w-28 bg-orange-600 hover:bg-orange-700 text-white font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Save
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>

            {/* GUEST FEEDBACK & OUTCOME CONFIRMATION DIALOG (Stage 4) */}
            <Dialog open={activeFeedbackGuestId !== null} onOpenChange={(open) => !open && closeFeedbackModal()}>
                {activeFeedbackGuest && (
                    <DialogContent style={{ width: "min(98vw, 1100px)", maxWidth: "min(98vw, 1100px)", maxHeight: "90vh" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl flex flex-col">
                        <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white shrink-0">
                            <DialogTitle className="text-lg font-bold text-white leading-tight">
                                Guest Feedback &amp; Outcome Confirmation
                            </DialogTitle>
                            <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                GRE collects video, audio, and text feedback from every guest, uploads it in the HTML form, collects feedback and suggestions, and confirms whether the desired treatment outcome was achieved.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                            {/* Prefilled / read-only details — plain, muted, no emphasis */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <FileText className="h-4 w-4 text-slate-400" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Booking &amp; Guest Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                </div>
                                {/* Proportional cols: ID narrow | Name medium | Mobile narrow | Package fills remaining */}
                                <div className="grid gap-3" style={{ gridTemplateColumns: "160px 200px 150px 220px 1fr" }}>
                                    {[
                                        ["Booking ID", activeFeedbackGuest.bookingId],
                                        ["Name of Client", activeFeedbackGuest.name],
                                        ["Mobile", activeFeedbackGuest.mobile],
                                        ["PI Link", activeFeedbackGuest.piLink],
                                        ["Programme / Package", activeFeedbackGuest.programme],
                                    ].map(([label, val]) => (
                                        <div className="space-y-1 min-w-0" key={label}>
                                            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                {label === "PI Link" && val ? (
                                                    <a
                                                        href={String(val)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                    >
                                                        View PI
                                                    </a>
                                                ) : (
                                                    val || "—"
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Editable feedback details — highlighted card, amber border, light bg */}
                            <div className="rounded-xl border-2 border-amber-300 bg-amber-50/60 p-5 space-y-4 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-amber-200">
                                    <Star className="h-4 w-4 text-amber-500" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600">Feedback &amp; Outcome Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-amber-500 bg-amber-100 px-2 py-0.5 rounded-full">Fill in below</span>
                                </div>
                                <div className="grid grid-cols-1 gap-4">
                                    {/* Row 1: Feedback Taking URL (opens the guest feedback form, scoped to this booking) */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Feedback Taking URL
                                        </Label>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <a
                                                href={buildFeedbackFormUrl(activeFeedbackGuest.bookingId)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md px-3 py-2 shadow-sm transition-colors"
                                            >
                                                <Send className="h-3.5 w-3.5" />
                                                Open Feedback Form for {activeFeedbackGuest.bookingId}
                                            </a>
                                        </div>
                                        <p className="text-[11px] text-slate-500 break-all">
                                            {buildFeedbackFormUrl(activeFeedbackGuest.bookingId)}
                                        </p>
                                    </div>

                                    {/* Row 2: Doer Remarks */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Doer Remarks <span className="text-red-500">*</span>
                                        </Label>
                                        <Textarea
                                            value={feedbackDoerRemarks}
                                            onChange={(e) => { setFeedbackDoerRemarks(e.target.value); setFeedbackSaved(false); }}
                                            placeholder="Remarks from the doer regarding the feedback / outcome..."
                                            className="min-h-[90px] border-amber-200 focus:border-amber-500 bg-white"
                                        />
                                    </div>
                                </div>
                                {feedbackFormError && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                                        <AlertTriangle className="h-4 w-4 shrink-0" />
                                        {feedbackFormError}
                                    </div>
                                )}
                            </div>
                        </div>

                        <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0 z-10">
                            <Button variant="outline" size="sm" onClick={closeFeedbackModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                Close
                            </Button>
                            <Button
                                size="sm"
                                onClick={saveFeedbackModal}
                                disabled={!isFeedbackFormComplete() || feedbackSaved}
                                className="w-28 bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Save
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>

            {/* REFERRAL COLLECTION & LEAD GENERATION DIALOG (Stage 8) */}
            <Dialog open={activeReferralGuestId !== null} onOpenChange={(open) => !open && closeReferralModal()}>
                {activeReferralGuest && (
                    <DialogContent style={{ width: "min(98vw, 1100px)", maxWidth: "min(98vw, 1100px)", maxHeight: "90vh" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl flex flex-col">
                        <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white shrink-0">
                            <DialogTitle className="text-lg font-bold text-white leading-tight">
                                Referral Collection &amp; Lead Generation
                            </DialogTitle>
                            <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                GRE contacts the guest and requests referral details, collects the referred person's information, and uploads the details into the CRM for future follow-up and lead generation.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                            {/* Prefilled / read-only details — plain, muted, no emphasis */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <FileText className="h-4 w-4 text-slate-400" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Guest &amp; Booking Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                </div>
                                {/* Proportional cols: ID narrow | Name medium | Mobile narrow | Package fills remaining */}
                                <div className="grid gap-3" style={{ gridTemplateColumns: "160px 200px 150px 220px 1fr" }}>
                                    {[
                                        ["Booking ID", activeReferralGuest.bookingId],
                                        ["Name of Client", activeReferralGuest.name],
                                        ["Mobile", activeReferralGuest.mobile],
                                        ["PI Link", activeReferralGuest.piLink],
                                        ["Programme / Package", activeReferralGuest.programme],
                                    ].map(([label, val]) => (
                                        <div className="space-y-1 min-w-0" key={label}>
                                            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                {label === "PI Link" && val ? (
                                                    <a
                                                        href={String(val)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                    >
                                                        View PI
                                                    </a>
                                                ) : (
                                                    val || "—"
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Editable referral details — highlighted card, green border, light bg */}
                            <div className="rounded-xl border-2 border-green-300 bg-green-50/60 p-5 space-y-4 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-green-200">
                                    <Users className="h-4 w-4 text-green-500" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-green-600">Referral Collection Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-green-500 bg-green-100 px-2 py-0.5 rounded-full">Fill in below</span>
                                </div>
                                <div className="grid grid-cols-1 gap-4">
                                    {/* Row 1: Referral Taking URL (opens the referral form, scoped to this booking) */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Referral Taking URL
                                        </Label>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <a
                                                href={buildReferralFormUrl(activeReferralGuest.bookingId)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-green-600 hover:bg-green-700 rounded-md px-3 py-2 shadow-sm transition-colors"
                                            >
                                                <Send className="h-3.5 w-3.5" />
                                                Open Referral Form for {activeReferralGuest.bookingId}
                                            </a>
                                        </div>
                                        <p className="text-[11px] text-slate-500 break-all">
                                            {buildReferralFormUrl(activeReferralGuest.bookingId)}
                                        </p>
                                    </div>

                                    {/* Row 2: Referral Taken Status */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Referral Taken Status <span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            value={referralTakenStatus}
                                            onChange={(e) => { setReferralTakenStatus(e.target.value); setReferralSaved(false); }}
                                            placeholder="e.g. Referral given, Follow-up needed, Declined..."
                                            className="h-10 border-green-200 focus:border-green-500 bg-white"
                                        />
                                    </div>

                                    {/* Row 3: Doer Remarks */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Doer Remarks <span className="text-red-500">*</span>
                                        </Label>
                                        <Textarea
                                            value={referralDoerRemarks}
                                            onChange={(e) => { setReferralDoerRemarks(e.target.value); setReferralSaved(false); }}
                                            placeholder="Remarks from the doer regarding the referral collection..."
                                            className="min-h-[90px] border-green-200 focus:border-green-500 bg-white"
                                        />
                                    </div>
                                </div>
                                {referralFormError && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                                        <AlertTriangle className="h-4 w-4 shrink-0" />
                                        {referralFormError}
                                    </div>
                                )}
                            </div>
                        </div>

                        <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0 z-10">
                            <Button variant="outline" size="sm" onClick={closeReferralModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                Close
                            </Button>
                            <Button
                                size="sm"
                                onClick={saveReferralModal}
                                disabled={!isReferralFormComplete() || referralSaved}
                                className="w-28 bg-green-600 hover:bg-green-700 text-white font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Save
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>

            <Dialog open={activeWelcomeGuestId !== null} onOpenChange={(open) => !open && closeWelcomeModal()}>
                {activeWelcomeGuest && (() => {
                    const isStage2Pending = activeWelcomeGuest.stageStatus?.[1] === "Pending" || activeWelcomeGuest.currentStage === 2;
                    const isWelcomeDisabled = isStageLocked(activeWelcomeGuest, 1) || isStage2Pending;
                    return (
                        <DialogContent style={{ width: "min(98vw, 1100px)", maxWidth: "min(98vw, 1100px)", maxHeight: "90vh" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl flex flex-col">
                            <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white shrink-0">
                                <DialogTitle className="text-lg font-bold text-white leading-tight">
                                    Arrival Welcome on Pickup
                                </DialogTitle>
                                <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                    GRE coordinates with the driver and connects with the guest via video or audio call during pickup to confirm a smooth pickup experience, check on the journey, and provide a personalized welcome.
                                </DialogDescription>
                            </DialogHeader>

                            <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                                {/* Prefilled / read-only details — plain, muted, no emphasis */}
                                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                    <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                        <FileText className="h-4 w-4 text-slate-400" />
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Guest &amp; Booking Details</h4>
                                        <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                    </div>
                                    {/* Proportional cols: ID narrow | Name medium | Mobile narrow | Package fills remaining */}
                                    <div className="grid gap-3" style={{ gridTemplateColumns: "160px 200px 150px 220px 1fr" }}>
                                        {[
                                            ["Booking ID", activeWelcomeGuest.bookingId],
                                            ["Name of Client", activeWelcomeGuest.name],
                                            ["Mobile", activeWelcomeGuest.mobile],
                                            ["PI Link", activeWelcomeGuest.piLink],
                                            ["Programme / Package", activeWelcomeGuest.programme],
                                        ].map(([label, val]) => (
                                            <div className="space-y-1 min-w-0" key={label}>
                                                <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                                <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                    {label === "PI Link" && val ? (
                                                        <a
                                                            href={String(val)}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                        >
                                                            View PI
                                                        </a>
                                                    ) : (
                                                        val || "—"
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Editable welcome-call details — highlighted card, sky border, light bg */}
                                <div className="rounded-xl border-2 border-sky-300 bg-sky-50/60 p-5 space-y-4 shadow-sm">
                                    <div className="flex items-center gap-2 pb-2 border-b border-sky-200">
                                        <Home className="h-4 w-4 text-sky-500" />
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-sky-600">Welcome Call Details</h4>
                                        <span className={`ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full ${isStage2Pending ? 'text-slate-500 bg-slate-100' : 'text-sky-400 bg-sky-100'}`}>
                                            {isStage2Pending ? "Read Only" : "Fill in below"}
                                        </span>
                                    </div>
                                    {activeWelcomeGuest && isStageLocked(activeWelcomeGuest, 1) && (
                                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                                            <Clock className="h-4 w-4 shrink-0" />
                                            This stage unlocks on {getStagePlannedDate(activeWelcomeGuest, 1) ?? "an unset date"}. Fields are read-only until then.
                                        </div>
                                    )}
                                    {isStage2Pending && (
                                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-md px-3 py-2">
                                            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                                            Stage 1 is complete. Showing prefilled data in read-only mode since Stage 2 is pending.
                                        </div>
                                    )}
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {/* Row 1: Outcome Remarks (full width) */}
                                        <div className="space-y-2 md:col-span-3">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Outcome Remarks <span className="text-red-500">*</span>
                                            </Label>
                                            <Textarea
                                                disabled={!activeWelcomeGuest || isWelcomeDisabled}
                                                value={welcomeOutcomeRemarks}
                                                onChange={(e) => { setWelcomeOutcomeRemarks(e.target.value); setWelcomeSaved(false); }}
                                                placeholder="Remarks on the pickup / welcome call outcome..."
                                                className="min-h-[70px] border-sky-200 focus:border-sky-500 bg-white"
                                            />
                                        </div>

                                        {/* Row 2: Status | (conditional) Remarks Why Not Done or Close | (conditional) Follow-up Date */}
                                        <div className="space-y-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Status <span className="text-red-500">*</span>
                                            </Label>
                                            <Select
                                                disabled={!activeWelcomeGuest || isWelcomeDisabled}
                                                value={welcomeStatus}
                                                onValueChange={(val) => {
                                                    setWelcomeStatus(val as CallStatus);
                                                    setWelcomeSaved(false);
                                                }}
                                            >
                                                <SelectTrigger className="h-10 border-sky-200 focus:border-sky-500 bg-white text-slate-800">
                                                    <SelectValue placeholder="Select Status" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Done">Done</SelectItem>
                                                    <SelectItem value="Not Done - Close">Not Done - Close</SelectItem>
                                                    <SelectItem value="Close Follow-up">Close Follow-up</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        {welcomeStatus === "Not Done - Close" && (
                                            <div className="space-y-2 md:col-span-2">
                                                <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                    Remarks Why Not Done or Close <span className="text-red-500">*</span>
                                                </Label>
                                                <Textarea
                                                    disabled={!activeWelcomeGuest || isWelcomeDisabled}
                                                    value={welcomeNotDoneRemarks}
                                                    onChange={(e) => { setWelcomeNotDoneRemarks(e.target.value); setWelcomeSaved(false); }}
                                                    placeholder="Reason the welcome call wasn't done / was closed..."
                                                    className="min-h-[42px] border-sky-200 focus:border-sky-500 bg-white"
                                                />
                                            </div>
                                        )}

                                        {welcomeStatus === "Close Follow-up" && (
                                            <div className="space-y-2">
                                                <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                    Followup Date for the Welcome Call <span className="text-red-500">*</span>
                                                </Label>
                                                <Input
                                                    type="date"
                                                    disabled={!activeWelcomeGuest || isWelcomeDisabled}
                                                    value={welcomeFollowupDate}
                                                    onChange={(e) => { setWelcomeFollowupDate(e.target.value); setWelcomeSaved(false); }}
                                                    className="h-10 border-sky-200 focus:border-sky-500 bg-white"
                                                />
                                            </div>
                                        )}

                                        {/* Row 3: Did they achieve the outcomes planned for */}
                                        <div className="space-y-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Did they achieve the outcomes planned for? <span className="text-red-500">*</span>
                                            </Label>
                                            <Select
                                                disabled={!activeWelcomeGuest || isWelcomeDisabled}
                                                value={welcomeOutcomeAchieved}
                                                onValueChange={(val) => {
                                                    setWelcomeOutcomeAchieved(val as YesNo);
                                                    setWelcomeSaved(false);
                                                }}
                                            >
                                                <SelectTrigger className="h-10 border-sky-200 focus:border-sky-500 bg-white text-slate-800">
                                                    <SelectValue placeholder="Yes / No" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Yes">Yes</SelectItem>
                                                    <SelectItem value="No">No</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                    {welcomeFormError && (
                                        <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                                            <AlertTriangle className="h-4 w-4 shrink-0" />
                                            {welcomeFormError}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0 z-10">
                                <Button variant="outline" size="sm" onClick={closeWelcomeModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                    Close
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={saveWelcomeModal}
                                    disabled={!activeWelcomeGuest || isWelcomeDisabled || !isWelcomeFormComplete() || welcomeSaved}
                                    className="w-28 bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Save
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    );
                })()}
            </Dialog>

            <Dialog open={activeResultProgressGuestId !== null} onOpenChange={(open) => !open && closeResultProgressModal()}>
                {activeResultProgressGuest && (
                    <DialogContent style={{ width: "min(98vw, 1100px)", maxWidth: "min(98vw, 1100px)", maxHeight: "90vh" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl flex flex-col">
                        <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white shrink-0">
                            <DialogTitle className="text-lg font-bold text-white leading-tight">
                                Result Tracking &amp; Health Progress Check
                            </DialogTitle>
                            <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                The doctor contacts the guest to review their health condition, treatment progress, and overall well-being after returning home and records the outcome and recommendations in the CRM.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                            {/* Prefilled / read-only details — plain, muted, no emphasis */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <FileText className="h-4 w-4 text-slate-400" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Guest &amp; Booking Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                </div>
                                <div className="grid gap-3" style={{ gridTemplateColumns: "160px 200px 150px 220px 1fr" }}>
                                    {[
                                        ["Booking ID", activeResultProgressGuest.bookingId],
                                        ["Name of Client", activeResultProgressGuest.name],
                                        ["Mobile", activeResultProgressGuest.mobile],
                                        ["PI Link", activeResultProgressGuest.piLink],
                                        ["Programme / Package", activeResultProgressGuest.programme],
                                    ].map(([label, val]) => (
                                        <div className="space-y-1 min-w-0" key={label}>
                                            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                {label === "PI Link" && val ? (
                                                    <a
                                                        href={String(val)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                    >
                                                        View PI
                                                    </a>
                                                ) : (
                                                    val || "—"
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Editable result / progress details — highlighted card, purple border, light bg */}
                            <div className="rounded-xl border-2 border-purple-300 bg-purple-50/60 p-5 space-y-4 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-purple-200">
                                    <TrendingUp className="h-4 w-4 text-purple-500" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-purple-600">Result &amp; Health Progress Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-purple-400 bg-purple-100 px-2 py-0.5 rounded-full">Fill in below</span>
                                </div>
                                {activeResultProgressGuest && isStageLocked(activeResultProgressGuest, 7) && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                                        <Clock className="h-4 w-4 shrink-0" />
                                        This stage unlocks on {getStagePlannedDate(activeResultProgressGuest, 7) ?? "an unset date"}. Fields are read-only until then.
                                    </div>
                                )}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    {/* Row 1: Outcome Remarks (full width) */}
                                    <div className="space-y-2 md:col-span-3">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Outcome Remarks <span className="text-red-500">*</span>
                                        </Label>
                                        <Textarea
                                            disabled={!activeResultProgressGuest || isStageLocked(activeResultProgressGuest, 7)}
                                            value={resultOutcomeRemarks}
                                            onChange={(e) => { setResultOutcomeRemarks(e.target.value); setResultSaved(false); }}
                                            placeholder="Remarks on the result / health progress outcome..."
                                            className="min-h-[70px] border-purple-200 focus:border-purple-500 bg-white"
                                        />
                                    </div>

                                    {/* Row 2: Status | (conditional) Remarks Why Not Done or Close | (conditional) Follow-up Date */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Status <span className="text-red-500">*</span>
                                        </Label>
                                        <Select
                                            disabled={!activeResultProgressGuest || isStageLocked(activeResultProgressGuest, 7)}
                                            value={resultStatus}
                                            onValueChange={(val) => {
                                                setResultStatus(val as CallStatus);
                                                setResultSaved(false);
                                            }}
                                        >
                                            <SelectTrigger className="h-10 border-purple-200 focus:border-purple-500 bg-white text-slate-800">
                                                <SelectValue placeholder="Select Status" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Done">Done</SelectItem>
                                                <SelectItem value="Not Done - Close">Not Done - Close</SelectItem>
                                                <SelectItem value="Close Follow-up">Close Follow-up</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    {resultStatus === "Not Done - Close" && (
                                        <div className="space-y-2 md:col-span-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Remarks Why Not Done or Close <span className="text-red-500">*</span>
                                            </Label>
                                            <Textarea
                                                disabled={!activeResultProgressGuest || isStageLocked(activeResultProgressGuest, 7)}
                                                value={resultNotDoneRemarks}
                                                onChange={(e) => { setResultNotDoneRemarks(e.target.value); setResultSaved(false); }}
                                                placeholder="Reason the result / progress check wasn't done / was closed..."
                                                className="min-h-[42px] border-purple-200 focus:border-purple-500 bg-white"
                                            />
                                        </div>
                                    )}

                                    {resultStatus === "Close Follow-up" && (
                                        <div className="space-y-2">
                                            <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                                Followup Date for Result Tracking &amp; Health Progress <span className="text-red-500">*</span>
                                            </Label>
                                            <Input
                                                type="date"
                                                disabled={!activeResultProgressGuest || isStageLocked(activeResultProgressGuest, 7)}
                                                value={resultFollowupDate}
                                                onChange={(e) => { setResultFollowupDate(e.target.value); setResultSaved(false); }}
                                                className="h-10 border-purple-200 focus:border-purple-500 bg-white"
                                            />
                                        </div>
                                    )}

                                    {/* Row 3: Did they achieve the outcomes planned for */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                                            Did they achieve the outcomes planned for? <span className="text-red-500">*</span>
                                        </Label>
                                        <Select
                                            disabled={!activeResultProgressGuest || isStageLocked(activeResultProgressGuest, 7)}
                                            value={resultOutcomeAchieved}
                                            onValueChange={(val) => {
                                                setResultOutcomeAchieved(val as YesNo);
                                                setResultSaved(false);
                                            }}
                                        >
                                            <SelectTrigger className="h-10 border-purple-200 focus:border-purple-500 bg-white text-slate-800">
                                                <SelectValue placeholder="Yes / No" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Yes">Yes</SelectItem>
                                                <SelectItem value="No">No</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                {resultFormError && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                                        <AlertTriangle className="h-4 w-4 shrink-0" />
                                        {resultFormError}
                                    </div>
                                )}
                            </div>
                        </div>

                        <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0 z-10">
                            <Button variant="outline" size="sm" onClick={closeResultProgressModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                Close
                            </Button>
                            <Button
                                size="sm"
                                onClick={saveResultProgressModal}
                                disabled={!activeResultProgressGuest || isStageLocked(activeResultProgressGuest, 7) || !isResultProgressFormComplete() || resultSaved}
                                className="w-28 bg-purple-600 hover:bg-purple-700 text-white font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Save
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>

            <Dialog open={activeCallGuestId !== null} onOpenChange={(open) => !open && closeCallModal()}>
                {activeCallGuest && (
                    <DialogContent style={{ width: "min(98vw, 1400px)", maxWidth: "min(98vw, 1400px)", maxHeight: "90vh" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl flex flex-col">
                        <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white shrink-0">
                            <DialogTitle className="text-lg font-bold text-white leading-tight">
                                Guest Request &amp; Complaint Management (QR Scan)
                            </DialogTitle>
                            <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                GRE requests the guest to scan the QR code to submit requests or complaints. If the guest is unable to do so, GRE can upload the request or complaint on the guest's behalf.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                            {/* Prefilled / read-only details — plain, muted, no emphasis */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <FileText className="h-4 w-4 text-slate-400" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Guest &amp; Booking Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                </div>
                                {/* Proportional cols: ID narrow | Name medium | Mobile narrow | Package fills remaining */}
                                <div className="grid gap-3" style={{ gridTemplateColumns: "160px 200px 150px 220px 1fr" }}>
                                    {[
                                        ["Booking ID", activeCallGuest.bookingId],
                                        ["Name of Client", activeCallGuest.name],
                                        ["Mobile", activeCallGuest.mobile],
                                        ["PI Link", activeCallGuest.piLink],
                                        ["Programme / Package", activeCallGuest.programme],
                                    ].map(([label, val]) => (
                                        <div className="space-y-1 min-w-0" key={label}>
                                            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                {label === "PI Link" && val ? (
                                                    <a
                                                        href={String(val)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                    >
                                                        View PI
                                                    </a>
                                                ) : (
                                                    val || "—"
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Editable section — highlighted card, indigo border, light bg */}
                            <div className="rounded-xl border-2 border-indigo-300 bg-indigo-50/60 p-4 shadow-sm">
                                <div className="flex items-center gap-3 flex-wrap">
                                    <div className="flex items-center gap-2 shrink-0">
                                        <PhoneCall className="h-4 w-4 text-indigo-500" />
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600">QR Code</h4>
                                    </div>

                                    <div className="h-4 w-px bg-indigo-200 shrink-0" />

                                    {qrCodeViewed ? (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-1 rounded-full shrink-0">
                                            <CheckCircle2 className="h-3 w-3" /> Viewed by guest
                                        </span>
                                    ) : (
                                        <span className="text-[11px] font-medium text-indigo-400 shrink-0">Not yet viewed</span>
                                    )}

                                    <Button
                                        size="sm"
                                        onClick={() => { setShowCallQrCode((v) => !v); setQrCodeViewed(true); setCallSaved(false); }}
                                        className="ml-auto bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-sm h-8 px-3 text-xs shrink-0"
                                    >
                                        {showCallQrCode ? "Hide QR Code" : "View QR Code"}
                                    </Button>
                                </div>

                                {showCallQrCode && (
                                    <div className="flex items-center gap-4 mt-3 pt-3 border-t border-indigo-200 rounded-lg bg-white p-3">
                                        <img
                                            src="/Common_QR.png"
                                            alt="QR Code"
                                            className="h-20 w-20 object-contain shrink-0"
                                        />
                                        <p className="text-xs font-medium text-slate-600 leading-snug">
                                            Scan the QR to connect with our AI powered patient assistance
                                        </p>
                                    </div>
                                )}

                                {callFormError && (
                                    <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2 mt-3">
                                        <AlertTriangle className="h-4 w-4 shrink-0" />
                                        {callFormError}
                                    </div>
                                )}
                            </div>
                        </div>

                        <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0 z-10">
                            <Button variant="outline" size="sm" onClick={closeCallModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                Close
                            </Button>
                            <Button
                                size="sm"
                                onClick={saveCallModal}
                                disabled={!isCallFormComplete() || callSaved}
                                className="w-28 bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Save
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>

            {/* BOOKING & GUEST DETAILS DIALOG — shared by Welcome Call, Return Date & Referral, Result & Progress */}
            <Dialog open={activeDetailsGuestId !== null} onOpenChange={(open) => !open && closeDetailsModal()}>
                {activeDetailsGuest && (
                    <DialogContent style={{ width: "min(98vw, 1100px)", maxWidth: "min(98vw, 1100px)", maxHeight: "90vh" }} className="p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl flex flex-col">
                        <DialogHeader className="bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white shrink-0">
                            <DialogTitle className="text-lg font-bold text-white leading-tight">
                                {activeDetailsAction} — {activeDetailsGuest.name}
                            </DialogTitle>
                            <DialogDescription className="text-xs text-white/90 mt-1.5 font-medium">
                                Booking ID: {activeDetailsGuest.bookingId}
                            </DialogDescription>
                        </DialogHeader>

                        <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
                            {/* Read-only Booking & Guest Details */}
                            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <FileText className="h-4 w-4 text-slate-400" />
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Booking &amp; Guest Details</h4>
                                    <span className="ml-auto text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Read Only</span>
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                    {fullDetailsFields.map(([label, val]) => (
                                        <div className="space-y-1 min-w-0" key={label}>
                                            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</Label>
                                            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-medium text-slate-500 break-words" title={String(val)}>
                                                {label === "PI Link" && val ? (
                                                    <a
                                                        href={String(val)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2"
                                                    >
                                                        View PI
                                                    </a>
                                                ) : (
                                                    val || "—"
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Placeholder for the action-specific form — to be built out next */}
                            <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-6 text-center space-y-1.5">
                                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{activeDetailsAction}</p>
                                <p className="text-xs text-slate-400">This action's form will be added here next.</p>
                            </div>
                        </div>

                        <DialogFooter className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-2 sticky bottom-0">
                            <Button variant="outline" size="sm" onClick={closeDetailsModal} className="w-28 bg-white border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
                                Close
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>
        </DashboardLayout>
    );
}