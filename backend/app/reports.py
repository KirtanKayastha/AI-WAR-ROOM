import json
from datetime import datetime
from html import escape
from io import BytesIO

from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from .database import public
from .scenarios import NAMES


def build_report(incident, events):
    i = public(incident)
    i.pop("report")
    i["downtime_seconds"] = round(
        (
            datetime.fromisoformat(i["resolved"]) - datetime.fromisoformat(i["created"])
        ).total_seconds(),
        2,
    )
    i["timeline"] = [public(e) for e in events]
    i["findings"] = [e.data for e in events if e.kind == "finding"]
    i["recovery"] = [
        public(e) for e in events if e.kind in ("approval", "execution", "verification")
    ]
    return i


def export(report, fmt):
    if fmt == "json":
        return json.dumps(report, indent=2).encode(), "application/json"
    d = report["diagnosis"]
    rows = [
        (1, f"INC-{report['id']:04} · {report['title']}"),
        (0, report["severity"] + " / " + report["difficulty"]),
        (
            0,
            f"{report['created']} to {report['resolved']} · {report['downtime_seconds']} seconds",
        ),
        (0, ", ".join(NAMES[s] for s in report["affected"])),
        (2, "Root cause"),
        (0, d["summary"]),
        (
            0,
            f"Confidence {d['confidence']}% · Log #{d['evidence']['log_id']}: {d['evidence']['message']}",
        ),
        (2, "Prevention"),
        (0, d["prevention"]),
        (2, "Investigation and recovery"),
    ]
    for e in report["timeline"]:
        if e["kind"] != "tool":
            rows.append((0, f"{e['timestamp']} · {e['actor']} · {e['message']}"))
    if fmt == "md":
        return "\n\n".join(
            ("#" * level + " " if level else "") + line for level, line in rows
        ).encode(), "text/markdown"
    buf = BytesIO()
    styles = getSampleStyleSheet()
    story = []
    for level, line in rows:
        story.extend(
            [
                Paragraph(
                    escape(line),
                    styles["Heading" + str(level) if level else "BodyText"],
                ),
                Spacer(1, 6),
            ]
        )
    SimpleDocTemplate(buf, title=report["title"]).build(story)
    return buf.getvalue(), "application/pdf"
