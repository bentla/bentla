import "server-only";
import { signToken } from "./crypto";
import { env } from "./env";

const DAY = 86400;
const url = (path: string) => `${env().APP_URL}${path}`;
export const quoteLink = (quoteId: string, version: number) => url(`/devis/${signToken("quote", `${quoteId}:${version}`, 180 * DAY)}`);
export const visitLink = (appointmentId: string) => url(`/rdv/${signToken("visit", appointmentId, 60 * DAY)}`);
export const completeLink = (requestId: string) => url(`/completer/${signToken("complete", requestId, 30 * DAY)}`);
export const unsubscribeLink = (contactId: string) => url(`/desinscription/${signToken("unsubscribe", contactId, 730 * DAY)}`);
export const appLink = (slug: string, path: string) => url(`/app/${slug}${path}`);
