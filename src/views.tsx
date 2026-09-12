import type { FC, PropsWithChildren } from "hono/jsx";

export const Layout: FC<PropsWithChildren<{ title: string }>> = ({
    title,
    children,
}) => (
    <html lang="en">
        <head>
            <meta charset="UTF-8" />
            <meta
                name="viewport"
                content="width=device-width, initial-scale=1.0"
            />
            <meta name="color-scheme" content="light dark" />
            <meta
                name="theme-color"
                content="#fff8f7"
                media="(prefers-color-scheme: light)"
            />
            <meta
                name="theme-color"
                content="#1a1110"
                media="(prefers-color-scheme: dark)"
            />
            <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link
                rel="preconnect"
                href="https://fonts.gstatic.com"
                crossorigin="anonymous"
            />
            <link
                rel="stylesheet"
                href="https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wght,ROND@8..144,400..700,0..100&family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@24,400..600,0..1,0&display=swap"
            />
            <link rel="stylesheet" href="/styles.css" />
            <title>{title}</title>
        </head>
        <body>
            <main class="main-wrapper">
                {children}
                <footer class="app-footer">
                    <span>rad-ical</span>
                    <span>•</span>
                    <span>Radboud University Calendar Helper</span>
                </footer>
            </main>
        </body>
    </html>
);

export const ConfirmPrompt: FC<{
    isCancelled: boolean;
    rawTitle?: string;
    titleText: string;
    dateText?: string;
}> = ({ isCancelled, rawTitle, titleText, dateText }) => {
    const [courseTitle, ...locationParts] = titleText.split(" | ");
    const locationText = locationParts.join(" | ");

    return (
        <Layout title={`${isCancelled ? "Restore" : "Cancel"} Event`}>
            <div class="prompt-card" role="dialog" aria-modal="true">
                <div class="dialog-header">
                    <div
                        class={`hero-icon-container ${isCancelled ? "is-restore" : "is-cancel"}`}
                    >
                        <span class="material-symbols-rounded fill">
                            {isCancelled ? "restore" : "event_busy"}
                        </span>
                    </div>
                    <div class="dialog-title-group">
                        <h1 class="prompt-title">
                            {isCancelled ? "Restore" : "Cancel"} Event
                        </h1>
                        <p class="prompt-description event-description">
                            {isCancelled
                                ? "This event is currently removed from your calendar. Do you want to restore it?"
                                : "Are you sure you want to remove this event from your calendar?"}
                        </p>
                    </div>
                </div>

                {rawTitle && (
                    <div class="event-card">
                        <div class="event-title">{courseTitle}</div>
                        {locationText && (
                            <div class="event-meta-item">
                                <span class="material-symbols-rounded">
                                    location_on
                                </span>
                                <span>{locationText}</span>
                            </div>
                        )}
                        {dateText && (
                            <div class="event-meta-item">
                                <span class="material-symbols-rounded">
                                    schedule
                                </span>
                                <span>{dateText}</span>
                            </div>
                        )}
                    </div>
                )}

                <div class="dialog-actions">
                    <form method="post">
                        <input
                            type="hidden"
                            name="action"
                            value={isCancelled ? "restore" : "cancel"}
                        />
                        <button
                            type="submit"
                            class={`action-button md-btn md-btn-filled ${isCancelled ? "is-restore" : "is-destructive"}`}
                        >
                            <span class="material-symbols-rounded">
                                {isCancelled ? "restore" : "event_busy"}
                            </span>
                            <span class="btn-label">
                                {isCancelled
                                    ? "Confirm Restore"
                                    : "Confirm Cancellation"}
                            </span>
                        </button>
                    </form>
                </div>
            </div>
        </Layout>
    );
};

export const ActionResult: FC<{
    actionTaken: string;
    rawTitle?: string;
    titleText: string;
    dateText?: string;
}> = ({ actionTaken, rawTitle, titleText, dateText }) => {
    const isCancelled = actionTaken === "cancelled";
    const [courseTitle, ...locationParts] = titleText.split(" | ");
    const locationText = locationParts.join(" | ");

    return (
        <Layout title={`Event ${isCancelled ? "Cancelled" : "Restored"}`}>
            <div class="prompt-card" role="dialog" aria-modal="true">
                <div class="dialog-header">
                    <div class="hero-icon-container is-success">
                        <span class="material-symbols-rounded fill">
                            check_circle
                        </span>
                    </div>
                    <div class="dialog-title-group">
                        <h1 class="prompt-title is-success">
                            Event {isCancelled ? "Cancelled" : "Restored"}
                        </h1>
                        <p class="prompt-description result-description">
                            The event has been successfully{" "}
                            {isCancelled ? "removed" : "restored"}. It will{" "}
                            {isCancelled ? "disappear from" : "reappear in"}{" "}
                            your calendar after the next synchronisation.
                        </p>
                    </div>
                </div>

                {rawTitle && (
                    <div class="event-card">
                        <div class="event-title">{courseTitle}</div>
                        {locationText && (
                            <div class="event-meta-item">
                                <span class="material-symbols-rounded">
                                    location_on
                                </span>
                                <span>{locationText}</span>
                            </div>
                        )}
                        {dateText && (
                            <div class="event-meta-item">
                                <span class="material-symbols-rounded">
                                    schedule
                                </span>
                                <span>{dateText}</span>
                            </div>
                        )}
                    </div>
                )}

                <div class="dialog-actions">
                    <form method="post" class="undo-form">
                        <input
                            type="hidden"
                            name="action"
                            value={isCancelled ? "restore" : "cancel"}
                        />
                        <button
                            type="submit"
                            class="action-button is-undo md-btn md-btn-tonal"
                        >
                            <span class="material-symbols-rounded">undo</span>
                            <span class="btn-label">
                                Undo {isCancelled ? "Cancellation" : "Restore"}
                            </span>
                        </button>
                    </form>
                </div>
            </div>
        </Layout>
    );
};
