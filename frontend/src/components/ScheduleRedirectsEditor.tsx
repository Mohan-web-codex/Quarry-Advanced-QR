import { useMemo } from "react";
import type { RoutingRules, ScheduleRule } from "../api";

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function detectLocalTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function ScheduleRedirectsEditor({
  value,
  onChange,
  defaultUrl,
  onSave,
  saving = false,
  saveLabel = "Save schedule",
  compact = false,
}: {
  value: RoutingRules | null;
  onChange: (next: RoutingRules | null) => void;
  defaultUrl?: string | null;
  onSave?: () => void;
  saving?: boolean;
  saveLabel?: string;
  compact?: boolean;
}) {
  const localTz = useMemo(() => detectLocalTimezone(), []);
  const timezoneOptions = useMemo(() => {
    const set = new Set([localTz, ...COMMON_TIMEZONES]);
    return Array.from(set);
  }, [localTz]);

  const rules = value?.rules ?? [];
  const timezone = value?.timezone ?? localTz;

  function addRule() {
    const nextRule: ScheduleRule = {
      id: `rule-${Date.now().toString(36)}`,
      startTime: "09:00",
      endTime: "17:00",
      days: [1, 2, 3, 4, 5],
      targetUrl: defaultUrl && /^https?:\/\//i.test(defaultUrl) ? defaultUrl : "",
    };
    onChange({
      timezone,
      rules: [...rules, nextRule],
    });
  }

  function updateTimezone(nextTimezone: string) {
    onChange({
      timezone: nextTimezone,
      rules,
    });
  }

  function updateRule(ruleId: string, patch: Partial<ScheduleRule>) {
    onChange({
      timezone,
      rules: rules.map((rule) =>
        rule.id === ruleId ? { ...rule, ...patch } : rule,
      ),
    });
  }

  function toggleDay(ruleId: string, day: number) {
    const target = rules.find((rule) => rule.id === ruleId);
    if (!target) return;
    const hasDay = target.days.includes(day);
    if (hasDay && target.days.length === 1) return;
    const nextDays = hasDay
      ? target.days.filter((item) => item !== day)
      : [...target.days, day].sort((a, b) => a - b);
    updateRule(ruleId, { days: nextDays });
  }

  function removeRule(ruleId: string) {
    const nextRules = rules.filter((rule) => rule.id !== ruleId);
    onChange(nextRules.length > 0 ? { timezone, rules: nextRules } : null);
  }

  return (
    <div className={`schedule-editor ${compact ? "schedule-editor-compact" : ""}`}>
      <div className="schedule-header">
        <div>
          <strong>Schedule Redirects</strong>
          <small>
            Route scans to time-specific URLs first, then fall back to the
            default destination.
          </small>
        </div>
        <button
          className="button button-secondary compact-button"
          type="button"
          onClick={addRule}
        >
          + Add window
        </button>
      </div>

      {rules.length > 0 && (
        <>
          <label className="field schedule-tz-field">
            <span>Timezone</span>
            <select
              value={timezone}
              onChange={(event) => updateTimezone(event.target.value)}
              aria-label="Schedule timezone"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </label>

          <div className="schedule-rule-list">
            {rules.map((rule, index) => (
              <div className="schedule-rule-card" key={rule.id}>
                <div className="schedule-rule-top">
                  <span className="schedule-rule-label">
                    Window {index + 1}
                  </span>
                  <button
                    type="button"
                    className="text-danger-btn"
                    onClick={() => removeRule(rule.id)}
                    aria-label={`Remove window ${index + 1}`}
                  >
                    Remove
                  </button>
                </div>

                <div className="schedule-time-grid">
                  <label className="field">
                    <span>Start time</span>
                    <input
                      type="time"
                      value={rule.startTime}
                      onChange={(event) =>
                        updateRule(rule.id, { startTime: event.target.value })
                      }
                      aria-label={`Window ${index + 1} start time`}
                    />
                  </label>
                  <label className="field">
                    <span>End time</span>
                    <input
                      type="time"
                      value={rule.endTime}
                      onChange={(event) =>
                        updateRule(rule.id, { endTime: event.target.value })
                      }
                      aria-label={`Window ${index + 1} end time`}
                    />
                  </label>
                </div>

                <div className="schedule-days-wrap">
                  <span>Active days</span>
                  <div className="schedule-days-pills">
                    {DAY_LABELS.map((label, dayIndex) => {
                      const active = rule.days.includes(dayIndex);
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`day-pill ${active ? "active" : ""}`}
                          onClick={() => toggleDay(rule.id, dayIndex)}
                          aria-pressed={active}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="field">
                  <span>Target URL</span>
                  <input
                    type="url"
                    value={rule.targetUrl}
                    onChange={(event) =>
                      updateRule(rule.id, { targetUrl: event.target.value })
                    }
                    placeholder="https://example.com/morning-menu"
                    aria-label={`Window ${index + 1} target URL`}
                  />
                </label>
              </div>
            ))}
          </div>
        </>
      )}

      {rules.length === 0 && (
        <p className="schedule-empty-note">
          No active time windows. Scans always open{" "}
          {defaultUrl ? <code>{defaultUrl}</code> : "the default destination"}.
        </p>
      )}

      {onSave && (
        <div className="schedule-actions">
          <button
            type="button"
            className="button button-primary compact-button"
            onClick={onSave}
            disabled={saving}
          >
            {saving ? "Saving…" : saveLabel}
          </button>
        </div>
      )}
    </div>
  );
}
