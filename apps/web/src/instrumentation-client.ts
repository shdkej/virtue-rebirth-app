// PMF uses the explicit-consent tracker in public/first-visit.js.
// Leave SDK capture disabled so importing legacy capture calls cannot bypass consent.
import posthog from "posthog-js";

posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, {
  api_host: "/ingest",
  ui_host: "https://us.posthog.com",
  defaults: "2026-01-30",
  opt_out_capturing_by_default: true,
  persistence: "memory",
  autocapture: false,
  capture_pageview: false,
  capture_pageleave: false,
  capture_exceptions: false,
  disable_session_recording: true,
  advanced_disable_flags: true,
});
