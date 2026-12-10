import json
from pathlib import Path
from statistics import median, quantiles

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph, Table, TableStyle

root = Path(__file__).resolve().parents[1]
results = json.loads((root / "reports/mohab-metrics.json").read_text(encoding="utf-8"))
rows = results["rows"]
destination = root / "reports/CSEN503-project-report.pdf"
pdf = canvas.Canvas(str(destination), pagesize=A4)
pdf.setTitle("CSEN 503 - Messaging System Project Report")
width, height = A4
margin = 46
ink = colors.HexColor("#172840")
muted = colors.HexColor("#364C68")
body = ParagraphStyle("body", fontName="Helvetica", fontSize=11, leading=12, textColor=ink)


def page(n, title):
    global y
    pdf.setFillColor(ink)
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(margin, height - 44, "CSEN 503  |  REAL-TIME CLIENT-SERVER MESSAGING")
    pdf.setStrokeColor(colors.HexColor("#9AACC4"))
    pdf.line(margin, height - 53, width - margin, height - 53)
    pdf.drawString(margin, height - 78, title)
    pdf.setFillColor(muted)
    pdf.setFont("Helvetica", 11)
    pdf.drawString(margin, 35, f"Winter 2026  |  Integration baseline {results['baseline']}")
    pdf.drawRightString(width - margin, 35, f"{n} / 3")
    y = height - 101


def heading(title):
    global y
    y -= 12
    pdf.setFillColor(ink)
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(margin, y, title)
    y -= 9


def para(value, bullet=True):
    global y
    x = margin + (13 if bullet else 0)
    paragraph = Paragraph(value, body)
    _, size = paragraph.wrap(width - margin - x, 800)
    if bullet:
        pdf.setFillColor(ink)
        pdf.circle(margin + 3, y - 8, 1.5, fill=1, stroke=0)
    paragraph.drawOn(pdf, x, y - size)
    y -= size + 8


def finish():
    assert y > 55, f"Page overflow at {y}"
    pdf.showPage()


page(1, "1. Application protocols")
heading("Connection and identity")
para("Phones load the mobile web client from the laptop and exchange chat events through a central WebSocket server. Wi-Fi/Ethernet provides the local link, IP provides addressing, and WebSocket runs over TCP. The phone demo uses HTTPS/WSS.")
para("The first frame is JSON for both modes. It carries <b>type</b> (register/login), <b>username</b>, <b>password</b>, and <b>protocol</b> (json/compact). A successful server sends welcome in the negotiated codec. Wrong passwords produce an error.")
heading("Protocol A - JSON")
para("One text frame contains one JSON object. For example: <font name='Courier'>{&quot;type&quot;:&quot;message&quot;,&quot;id&quot;:&quot;m1&quot;,&quot;recipient&quot;:&quot;Yassin&quot;,&quot;text&quot;:&quot;Hi&quot;}</font>. JSON escapes quotes, backslashes, and line breaks, then restores the original string on decode.")
heading("Protocol B - Compact C2")
para("One text frame starts with <b>C2:</b> and uses URL-encoded fields. The same example begins <font name='Courier'>C2:s.type=message&amp;s.id=m1&amp;s.recipient=Yassin&amp;s.text=Hi</font>. <b>s.</b> is a string, <b>n.</b> is a finite number, <b>a.</b> repeats a string-array field, and <b>e.</b> represents an empty array.")
para("Both modes carry the same events. JSON uses object syntax. Compact uses typed fields and percent-escapes special characters and Unicode bytes as needed. Neither is universally smaller. The measured comparison is on page 3.")
heading("Fields and delivery rules")
para("<b>type</b> selects the event, <b>id</b> identifies a message across retries, <b>sender</b> is assigned by the server, <b>recipient</b> is a username or group key, <b>text</b> preserves typed content, and <b>timestamp</b> records send time.")
para("<b>ack</b> confirms server persistence. Optional <b>receipt</b> confirms recipient acceptance. History replays original IDs, and the frontend deduplicates them. The server enforces group membership and rejects conflicting ID reuse.")
para("<b>presence</b>, <b>groups</b>, and <b>metrics</b> update the UI. <b>ping/pong</b> check liveness, <b>group.create/group.created</b> manage creation, <b>history.complete</b> ends replay, and <b>error</b> reports a rejected request.")
finish()

page(2, "2. Additional features and verification")
heading("Feature 1 - Group chat")
para("A user selects at least two other known accounts. The server saves the group membership, authorizes senders, and delivers a group message to the other members. Each group is its own conversation in the UI.")
para("Design decision: use one stored message with a group destination and per-recipient delivery state. This preserves a common original ID and avoids mixing the group history into direct chats.")
para("Limits: group membership is fixed after creation in this build. An offline member gets authorized history on login/reconnect. Browser receipt opt-in and the physical-phone no-gaps/no-duplicates check still need verification.")
heading("Feature 2 - Registration and persistent storage")
para("Accounts use per-user random salts and scrypt password hashes. A wrong password is rejected. Sessions authenticate before receiving message history.")
para("Design decision: store accounts and chat data in local files, and restore the logged-in account's authorized direct and group history as regular message events. This gives a second device the same history and preserves accepted messages after a server restart.")
para("Limits: account access on the LAN requires a trusted HTTPS certificate. The data files are local to the laptop and chat text is stored in plaintext. This demo does not provide end-to-end encryption.")
heading("Verification evidence")
para("The adapted local test sent 13 numbered private messages across a close and login, preserved exact special-character text, confirmed every original ID appeared once, and checked that a third account received none. It used mixed codecs and a receipt-capable test client.")
para("Team-reported checks on the actual setup covered live sessions, private and group routing, wrong-password rejection, and second-device history. The active-connection display showed two remaining sessions in the supplied screenshot. No physical disconnect time was recorded for this report.")
para("Before presenting, run the four-phone demo and check automatic airplane-mode recovery without refresh. Check that there are no missing or repeated numbered messages and that remaining clients can continue chatting.")
finish()

page(3, "3. Performance results")
heading("Method and conditions")
para(f"{results['os']}, Node {results['node']}. {results['cpu']}. One laptop on localhost loopback (0 m), three authenticated clients, plain WebSocket, file-backed persistence, and no Wi-Fi or TLS in the timed path.")
para("Use the same three bodies in each condition: ASCII, Arabic and punctuation, and multiline with a literal backslash sequence. Body sizes are "
     + ", ".join(str(value) for value in sorted({row['textBytes'] for row in rows}))
     + " UTF-8 bytes. Three warmups were discarded, then 12 samples were retained for each protocol and destination type (48 total).")
para("Measure (1) application frame bytes excluding transport headers, (2) sender send-to-persistence ACK, (3) sender send-to-last-recipient message event. Process one sample at a time, with one direct recipient or two group recipients.")

table_rows = [["Protocol", "Target", "Bytes\nmedian", "ACK ms\nmedian / p95", "Delivery ms\nmedian / p95"]]
stats = {}
for protocol in ("json", "compact"):
    for target in ("direct", "group"):
        group = [row for row in rows if row["protocol"] == protocol and row["scenario"] == target]
        assert len(group) == 12
        sizes = median(row["frameBytes"] for row in group)
        ack = [row["ackMs"] for row in group]
        delivery = [row["deliveryMs"] for row in group]
        stats[protocol, target] = sizes, median(ack), median(delivery)
        def fmt(samples):
            return f"{median(samples):.2f} / {quantiles(samples, n=100, method='inclusive')[94]:.2f}"
        table_rows.append(["JSON" if protocol == "json" else "Compact", target.title(), f"{sizes:g}", fmt(ack), fmt(delivery)])

table = Table(table_rows, colWidths=[75, 66, 82, 132, width - 2 * margin - 355])
table.setStyle(TableStyle([
    ("FONT", (0, 0), (-1, -1), "Helvetica", 11, 12),
    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
    ("BACKGROUND", (0, 0), (-1, 0), ink),
    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#EAF0F8"), colors.white]),
    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
]))
_, table_height = table.wrap(width - 2 * margin, 700)
table.drawOn(pdf, margin, y - table_height)
y -= table_height + 26
heading("Interpretation")
json_direct, compact_direct = stats["json", "direct"], stats["compact", "direct"]
para(f"<b>Size:</b> direct medians were {json_direct[0]:g} B (JSON) and {compact_direct[0]:g} B (Compact). "
     "Compact's typed keys reduce some syntax, but URL escaping can add bytes for special characters. The result depends on body mix.")
para(f"<b>ACK:</b> direct medians were {json_direct[1]:.2f} ms (JSON) and {compact_direct[1]:.2f} ms (Compact). "
     "This includes server persistence and scheduling. It does not isolate encoding speed.")
para(f"<b>Fan-out:</b> direct to group median delivery changed from {json_direct[2]:.2f} to "
     f"{stats['json', 'group'][2]:.2f} ms in JSON and from {compact_direct[2]:.2f} to "
     f"{stats['compact', 'group'][2]:.2f} ms in Compact. Group timing stops at the slower of two recipients. "
     "With 12 local samples per condition, small differences should not be generalized to Wi-Fi.")
para("Raw samples and the rerunnable benchmark accompany this report. Re-run on the demo setup if recording real LAN performance.")
finish()
pdf.save()
print(destination)
