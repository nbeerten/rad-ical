import { Hono } from "hono/tiny";
import { convert, revert } from "./ical2json";
import type { JSONCalendar } from "./types";
import { buildings, colors } from "./constants";
import { ConfirmPrompt, ActionResult } from "./views";
import {
    baseURL,
    defaultEventColors,
    type EventColors,
    courseAbbreviations,
    eventTypeAbbreviations,
} from "./config";

type Bindings = {
    cancelledevents: KVNamespace;
};

type Variables = {
    eventId: string;
    user: string;
    rawTitle: string | undefined;
    titleText: string;
    dateText: string;
    cancelled: string[];
    isCancelled: boolean;
};

type AppContext = { Bindings: Bindings; Variables: Variables };

const app = new Hono<AppContext>();

app.use("/c/:eventId", async (c, next) => {
    const eventId = c.req.param("eventId");
    const user = c.req.query("u");
    const rawTitle = c.req.query("title");
    const rawDate = c.req.query("date");

    if (!eventId || !user) {
        return c.text("Missing the 'id' or 'u' parameters", 400);
    }

    const titleText = rawTitle ? rawTitle.replace(/\\/g, "") : "this event";
    const dateText = rawDate ? rawDate : "";

    const cancelled =
        (await c.env.cancelledevents.get<string[]>(user, "json")) || [];
    const isCancelled = cancelled.includes(eventId);

    c.set("eventId", eventId);
    c.set("user", user);
    c.set("rawTitle", rawTitle);
    c.set("titleText", titleText);
    c.set("dateText", dateText);
    c.set("cancelled", cancelled);
    c.set("isCancelled", isCancelled);

    await next();
});

app.get("/c/:eventId", async (c) => {
    const { isCancelled, rawTitle, titleText, dateText } = c.var;

    return c.html(
        <ConfirmPrompt
            isCancelled={isCancelled}
            rawTitle={rawTitle}
            titleText={titleText}
            dateText={dateText}
        />,
    );
});

app.post("/c/:eventId", async (c) => {
    const {
        eventId,
        user,
        cancelled,
        isCancelled,
        rawTitle,
        titleText,
        dateText,
    } = c.var;

    const formData = await c.req.parseBody();
    const action = formData.action || (isCancelled ? "restore" : "cancel");

    let actionTaken = "";

    if (action === "cancel" && !isCancelled) {
        cancelled.push(eventId);
        await c.env.cancelledevents.put(user, JSON.stringify(cancelled));
        actionTaken = "cancelled";
    } else if (action === "restore" && isCancelled) {
        const newCancelled = cancelled.filter((id) => id !== eventId);
        await c.env.cancelledevents.put(user, JSON.stringify(newCancelled));
        actionTaken = "restored";
    } else {
        actionTaken = isCancelled ? "cancelled" : "restored";
    }

    return c.html(
        <ActionResult
            actionTaken={actionTaken}
            rawTitle={rawTitle}
            titleText={titleText}
            dateText={dateText}
        />,
    );
});

app.on("GET", ["/", "/json", "/text", "/ical"], async (c) => {
    const path = c.req.path;

    let expects: "text/calendar" | "application/json" | "text/plain" =
        "text/calendar";
    if (path === "/") expects = "text/calendar";
    else if (path === "/json") expects = "application/json";
    else if (path === "/text") expects = "text/plain";
    else if (path === "/ical") expects = "text/calendar";

    const euQuery = c.req.query("eu");
    const hQuery = c.req.query("h");

    if (!euQuery || !hQuery) {
        return c.text("Missing the 'eu' and/or 'h' query parameters", 400);
    }

    const eventColors: EventColors = { ...defaultEventColors };

    const hccolor = c.req.query("hccolor");
    const wgcolor = c.req.query("wgcolor");
    const ttcolor = c.req.query("ttcolor");
    const wccolor = c.req.query("wccolor");
    const prcolor = c.req.query("prcolor");

    if (hccolor || wgcolor || ttcolor || wccolor || prcolor) {
        const searchParamColors = [hccolor, wgcolor, ttcolor, wccolor, prcolor];

        for (const color of searchParamColors) {
            if (color && !colors.includes(color)) {
                return c.text(
                    "One or more color(s) specified in the xxcolor query parameter is/are invalid. Must be one of the CSS Named Colors.",
                    400,
                );
            }
        }

        eventColors.HC = hccolor ?? eventColors.HC;
        eventColors.WG = wgcolor ?? eventColors.WG;
        eventColors.TT = ttcolor ?? eventColors.TT;
        eventColors.WC = wccolor ?? eventColors.WC;
        eventColors.PR = prcolor ?? eventColors.PR;
    }

    const timetableUrl = new URL(baseURL);
    timetableUrl.searchParams.set("eu", euQuery);
    timetableUrl.searchParams.set("h", hQuery);

    const ics = await fetch(timetableUrl);
    const icsText = await ics.text();
    const jsonCal = convert(icsText) as JSONCalendar;

    const cancelledIds =
        (await c.env.cancelledevents.get<string[]>(euQuery, "json")) || [];

    const requestOrigin = new URL(c.req.url).origin;

    const transformedCal = transformCalendar(
        jsonCal,
        eventColors,
        cancelledIds,
        euQuery,
        requestOrigin,
    );

    const headers = new Headers(ics.headers);

    if (expects === "application/json") {
        headers.set("Content-Type", "application/json");
        return new Response(JSON.stringify(transformedCal, null, 2), {
            headers,
        });
    }

    const reverted = revert(transformedCal);

    if (expects === "text/calendar" || expects === "text/plain") {
        if (expects === "text/plain")
            headers.set("Content-Type", "text/plain; charset=utf-8");
        else headers.set("Content-Type", "text/calendar; charset=utf-8");
        return new Response(reverted, { headers });
    }

    return new Response(null, { status: 500 });
});

export function transformCalendar(
    calendar: JSONCalendar,
    eventColors: EventColors,
    keyList: string[],
    userToken: string,
    requestOrigin: string,
) {
    const clone = structuredClone(calendar);

    const calName = clone.VCALENDAR[0]["X-WR-CALNAME"];
    const sNumber = calName.split(" ").at(-1);

    clone.VCALENDAR[0]["X-WR-CALNAME"] = sNumber
        ? `RU Rooster van ${sNumber}`
        : calName;
    clone.VCALENDAR[0]["X-WR-CALDESC"] =
        `${clone.VCALENDAR[0]["X-WR-CALDESC"]} | Getransformeerd met rad-ical.nilsbeerten.nl`;
    clone.VCALENDAR[0]["REFRESH-INTERVAL"] = "PT5M";

    const events = clone.VCALENDAR[0].VEVENT;

    for (const event of events) {
        const longEventType = event.DESCRIPTION.split("\\n")[0]
            .replace("Type: ", "")
            .trim();
        const eventType =
            eventTypeAbbreviations[
                longEventType as keyof typeof eventTypeAbbreviations
            ] ?? longEventType;
        const courseName = event.SUMMARY.split(" - ")
            .slice(1)
            .join(" - ")
            .replace("\\", "");
        const eventLocation = event.LOCATION;
        const isRecorded = event.DESCRIPTION.includes(
            "Deze activiteit zal worden opgenomen.",
        );

        const wgMatch = event.DESCRIPTION.match(
            /(?:^|\\n)WG\s*([0-9]+)(?:\\n|$)/,
        );
        const wgNumber = wgMatch ? wgMatch[1] : null;
        const eventTypeDisplay = wgNumber
            ? `${eventType}(${wgNumber})`
            : eventType;

        event.SUMMARY = `${eventTypeDisplay} ${courseName} | ${eventLocation}${isRecorded ? " 🔴" : "⭕"}`;
        event.SUMMARY = event.SUMMARY.replaceAll(" (PC-zaal)", "");

        for (const [original, abbreviations] of Object.entries(
            courseAbbreviations,
        )) {
            event.SUMMARY = event.SUMMARY.replace(original, abbreviations);
        }

        if (eventType === eventTypeAbbreviations.Werkgroep)
            event.COLOR = eventColors.WG;
        if (eventType === eventTypeAbbreviations.Hoorcollege)
            event.COLOR = eventColors.HC;
        if (eventType === eventTypeAbbreviations.Werkcollege)
            event.COLOR = eventColors.WC;
        if (eventType === eventTypeAbbreviations.Practicum)
            event.COLOR = eventColors.WC;
        if (event.SUMMARY.toLowerCase().includes("tentamen"))
            event.COLOR = eventColors.TT;

        const buildingShortName = event.LOCATION.split(" ")[0];
        if (buildingShortName in buildings) {
            event.LOCATION = `${event.LOCATION}, ${buildings[buildingShortName].join(", ")}`;
        }

        event.DESCRIPTION = formatDescription(event.DESCRIPTION);

        const atIndex = event.UID.indexOf("@schedule.ru.nl");
        const eventId = atIndex !== -1 ? event.UID.substring(0, atIndex) : "";

        const timeZone =
            clone.VCALENDAR[0]["X-WR-TIMEZONE"] || "Europe/Amsterdam";
        const dateStr = parseEventDate(event, timeZone);

        const encodedTitle = encodeURIComponent(event.SUMMARY);
        const encodedDate = encodeURIComponent(dateStr);

        const cancelUrl = `${requestOrigin}/c/${eventId}?u=${userToken}&title=${encodedTitle}&date=${encodedDate}`;
        const buttonStyle =
            "display: inline-block; padding: 6px 12px; background-color: #dc2626; color: white; text-decoration: none; font-weight: bold; border-radius: 4px;";
        event.DESCRIPTION += `<br><br><a href="${cancelUrl}" style="${buttonStyle}">❌ Cancel this event</a>`;

        const isCancelled = keyList.includes(eventId);

        if (isCancelled) {
            event.STATUS = "CANCELLED";
            event.COLOR = "lightgray";
        }
    }

    return clone;
}

function parseICalDateTime(
    key: string,
    value: string,
    timeZone: string,
): { date: string; time?: string } | null {
    if (value.length < 8) return null;

    const year = value.substring(0, 4);
    const month = value.substring(4, 6);
    const day = value.substring(6, 8);
    const timeMatch = value.match(/T(\d{2})(\d{2})(\d{2})?/);

    const isUtc =
        value.endsWith("Z") || /TZID=(?:Etc\/)?(?:UTC|GMT)(?:$|;)/i.test(key);

    if (isUtc && timeMatch) {
        const utcDate = new Date(
            Date.UTC(
                Number(year),
                Number(month) - 1,
                Number(day),
                Number(timeMatch[1]),
                Number(timeMatch[2]),
                Number(timeMatch[3] ?? "0"),
            ),
        );

        const parts = new Intl.DateTimeFormat("en-GB", {
            timeZone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
        }).formatToParts(utcDate);

        const getPart = (type: Intl.DateTimeFormatPartTypes) =>
            parts.find((p) => p.type === type)?.value ?? "";

        return {
            date: `${getPart("day")}-${getPart("month")}-${getPart("year")}`,
            time: `${getPart("hour")}:${getPart("minute")}`,
        };
    }

    return {
        date: `${day}-${month}-${year}`,
        time: timeMatch ? `${timeMatch[1]}:${timeMatch[2]}` : undefined,
    };
}

export function parseEventDate(
    event: Record<string, unknown>,
    timeZone = "Europe/Amsterdam",
): string {
    const dtStartKey = Object.keys(event).find((k) => k.startsWith("DTSTART"));
    const dtEndKey = Object.keys(event).find((k) => k.startsWith("DTEND"));

    if (!dtStartKey) return "";

    const startVal = Array.isArray(event[dtStartKey])
        ? event[dtStartKey][0]
        : event[dtStartKey];
    const endVal = dtEndKey
        ? Array.isArray(event[dtEndKey])
            ? event[dtEndKey][0]
            : event[dtEndKey]
        : "";

    if (typeof startVal !== "string") return "";

    const start = parseICalDateTime(dtStartKey, startVal, timeZone);
    if (!start) return "";

    let dateStr = start.date;
    if (start.time) {
        dateStr += ` ${start.time}`;

        if (dtEndKey && typeof endVal === "string") {
            const end = parseICalDateTime(dtEndKey, endVal, timeZone);
            if (end?.time) {
                dateStr += ` - ${end.time}`;
            }
        }
    }

    return dateStr;
}

export function formatDescription(description: string): string {
    const lines = description.split("\\n");
    const formattedLines: string[] = [];

    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (!trimmed) continue;

        if (trimmed.startsWith("Type:")) {
            formattedLines.push(
                `🎓 <b>Type:</b> ${trimmed.substring(5).trim()}`,
            );
        } else if (trimmed.startsWith("Vakcode:")) {
            formattedLines.push(
                `🏷️ <b>Vakcode:</b> <code>${trimmed.substring(8).trim()}</code>`,
            );
        } else if (trimmed === "Locatie(s):" && i + 1 < lines.length) {
            const nextLine = lines[i + 1].trim();
            formattedLines.push(`📍 <b>Locatie(s):</b> ${nextLine}`);
            i++; // Skip the next line since we merged it here
        } else if (trimmed.startsWith("Locatie(s):")) {
            formattedLines.push(
                `📍 <b>Locatie(s):</b> ${trimmed.substring(11).trim()}`,
            );
        } else if (trimmed.startsWith("Docent(en):")) {
            formattedLines.push(
                `👤 <b>Docent(en):</b> ${trimmed.substring(11).trim()}`,
            );
        } else if (trimmed.startsWith("Groep(en):")) {
            formattedLines.push(
                `👥 <b>Groep(en):</b> ${trimmed.substring(10).trim()}`,
            );
        } else if (trimmed.match(/^WG\s*[0-9]+$/)) {
            // Intentionally skip standalone working group numbers
        } else if (trimmed.startsWith("Studiegids:")) {
            const url = trimmed.substring(11).trim();
            formattedLines.push(
                `📖 <b>Studiegids:</b> <a href="${url}">${url}</a>`,
            );
        } else if (trimmed === "Deze activiteit zal worden opgenomen.") {
            formattedLines.push(`🎥 <i>${trimmed}</i>`);
        } else if (trimmed.startsWith("Deze afspraak wordt beheerd")) {
            formattedLines.push(`<hr>⚙️ <i><small>${trimmed}</small></i>`);
        } else if (trimmed.startsWith("Laatst gesynchroniseerd")) {
            formattedLines.push(`🔄 <i><small>${trimmed}</small></i>`);
        } else {
            formattedLines.push(trimmed);
        }
    }

    return formattedLines.join("<br>");
}

export default app;
