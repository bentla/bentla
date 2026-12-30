import { APPOINTMENT_LABELS, MESSAGE_LABELS, QUOTE_LABELS, RUN_LABELS, STATUS_LABELS } from "@/core/labels";
import type { QuoteStatus, RequestStatus } from "@/core/types";
import { Badge, type Tone } from "./ui";

export const REQUEST_TONES: Record<RequestStatus, Tone> = { new: "blue", missing_info: "amber", qualified: "blue", visit_to_schedule: "violet", quote_to_prepare: "violet", quote_sent: "neutral", awaiting_reply: "amber", accepted: "green", refused: "red" };
const QUOTE_TONES: Record<QuoteStatus, Tone> = { draft: "neutral", approved: "violet", sent: "blue", accepted: "green", refused: "red", expired: "amber" };
const OTHER: Record<string, Tone> = { proposed: "amber", confirmed: "blue", done: "green", cancelled: "neutral", scheduled: "blue", awaiting_approval: "amber", processing: "blue", sent: "green", simulated: "violet", failed: "red", delivered: "green", bounced: "red", received: "neutral", sending: "blue" };

export const RequestBadge = ({ status }: { status: string }) => <Badge tone={REQUEST_TONES[status as RequestStatus]}>{STATUS_LABELS[status as RequestStatus]}</Badge>;
export const QuoteBadge = ({ status }: { status: string }) => <Badge tone={QUOTE_TONES[status as QuoteStatus]}>{QUOTE_LABELS[status as QuoteStatus]}</Badge>;
export const AppointmentBadge = ({ status }: { status: string }) => <Badge tone={OTHER[status]}>{APPOINTMENT_LABELS[status]}</Badge>;
export const RunBadge = ({ status }: { status: string }) => <Badge tone={OTHER[status]}>{RUN_LABELS[status]}</Badge>;
export const MessageBadge = ({ status }: { status: string }) => <Badge tone={OTHER[status]}>{MESSAGE_LABELS[status]}</Badge>;
