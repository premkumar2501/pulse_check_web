# PulseCheck 5-minute demo

Use a development stack with Mailpit so the email demonstration does not deliver real mail. Capture the screens listed in the main README if you want static portfolio images.

## Demo sequence

| Time | Screen | What to show and say |
| --- | --- | --- |
| 0:00–0:45 | Dashboard | Show monitor summary, URL filters, last-check details, and response-time sparklines. Explain that the browser requests one sparkline batch per visible monitor page. |
| 0:45–1:30 | Monitor detail | Open a monitor and show check history, response time, uptime, and the manual check action. Explain that the API stores check results and the worker performs scheduled HTTP requests. |
| 1:30–2:15 | Alert channels and Mailpit | Test an email channel and show the captured message in Mailpit. Point out that the API/worker do not need a real mailbox for this demo. |
| 2:15–3:00 | Incident detail | Use an endpoint configured to return HTTP 500. Show the incident after the monitor's failure threshold and explain recovery thresholds. |
| 3:00–3:45 | Maintenance | Open a scheduled window and show the affected monitor. Explain that the worker skips checks while the window is active. |
| 3:45–4:30 | Status page | Publish a page and open `/status/<slug>` in a signed-out browser. Explain that the public API returns a limited, allow-listed payload. |
| 4:30–5:00 | Architecture | Show the diagram in the README. Summarize API, MongoDB, Redis/BullMQ, and separate worker responsibilities. |

## Likely interview questions

1. **Why BullMQ instead of an in-process cron timer?** Scheduled work needs to survive API restarts, use Redis-backed queues, and be consumed by separate processes. BullMQ schedulers enqueue work while worker processes perform it.
2. **How do you prevent duplicate schedules and work?** Scheduler entries use deterministic IDs and are upserted. BullMQ locks jobs to one active worker; alert logs use channel/event dedupe keys and incidents have a partial unique index for one active incident per monitor.
3. **Why is the worker a separate process?** HTTP API traffic and external endpoint checks have different resource and failure patterns. A worker can restart or scale without tying a long-running check to an API request.
4. **How are duplicate alerts handled?** Alert log records and queue job IDs reduce repeated delivery. If a provider accepts an alert and the worker loses its connection before acknowledging the job, a retry can still send it again; external delivery is not transactional.
5. **How does SSRF protection work?** The API validates user-provided URLs when creating/updating monitors, then workers resolve and validate again at request time so DNS or target changes are checked before a network request.
