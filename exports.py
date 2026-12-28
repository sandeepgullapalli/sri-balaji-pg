import csv
import io
from datetime import datetime
from typing import Any
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from app.config import get_settings

settings = get_settings()


def _safe_currency(symbol: str) -> str:
    # ReportLab built-in Helvetica lacks the Unicode rupee glyph; use "Rs. " for PDF clarity
    if symbol == "₹":
        return "Rs. "
    return f"{symbol} "


def build_csv_bytes(headers: list[str], rows: list[list[Any]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for row in rows:
        writer.writerow(["" if v is None else v for v in row])
    return buf.getvalue().encode("utf-8-sig")


def build_excel_bytes(title: str, headers: list[str], rows: list[list[Any]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]

    # Title banner
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max(1, len(headers)))
    title_cell = ws.cell(row=1, column=1, value=f"{settings.PG_NAME} — {title}")
    title_cell.font = Font(size=14, bold=True, color="FFFFFF")
    title_cell.fill = PatternFill(start_color="4F46E5", end_color="4F46E5", fill_type="solid")
    title_cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[1].height = 28

    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max(1, len(headers)))
    meta_cell = ws.cell(row=2, column=1, value=f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}")
    meta_cell.font = Font(size=9, italic=True, color="475569")
    ws.row_dimensions[2].height = 18

    # Header row
    header_fill = PatternFill(start_color="EEF2FF", end_color="EEF2FF", fill_type="solid")
    header_font = Font(bold=True, color="1E293B", size=10)
    for col_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=4, column=col_idx, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[4].height = 22

    for row_idx, r in enumerate(rows, start=5):
        for col_idx, val in enumerate(r, start=1):
            ws.cell(row=row_idx, column=col_idx, value="" if val is None else val)

    # Auto width
    for col_idx, h in enumerate(headers, start=1):
        max_len = len(str(h))
        for r in rows[:200]:
            if col_idx - 1 < len(r) and r[col_idx - 1] is not None:
                max_len = max(max_len, len(str(r[col_idx - 1])))
        ws.column_dimensions[ws.cell(row=4, column=col_idx).column_letter].width = min(max_len + 4, 40)

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def build_report_pdf_bytes(title: str, headers: list[str], rows: list[list[Any]], summary: list[tuple[str, str]] | None = None) -> bytes:
    buf = io.BytesIO()
    page_size = landscape(A4) if len(headers) >= 7 else A4
    doc = SimpleDocTemplate(
        buf,
        pagesize=page_size,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Heading1"],
        fontSize=16,
        textColor=colors.HexColor("#1E1B4B"),
        spaceAfter=4,
    )
    sub_style = ParagraphStyle(
        "ReportSub",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#64748B"),
        spaceAfter=10,
    )
    cell_style = ParagraphStyle(
        "Cell",
        parent=styles["Normal"],
        fontSize=7.5,
        leading=9.5,
        textColor=colors.HexColor("#1E293B"),
    )
    header_style = ParagraphStyle(
        "HeaderCell",
        parent=styles["Normal"],
        fontSize=7.5,
        leading=9.5,
        textColor=colors.white,
        fontName="Helvetica-Bold",
    )

    story = [
        Paragraph(settings.PG_NAME, title_style),
        Paragraph(f"{title}  |  Generated {datetime.now().strftime('%d %b %Y, %H:%M')}", sub_style),
        HRFlowable(width="100%", thickness=1, color=colors.HexColor("#E2E8F0"), spaceAfter=8),
    ]

    if summary:
        sum_cells = [[f"{k}: {v}" for k, v in summary]]
        sum_table = Table(sum_cells)
        sum_table.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#EEF2FF")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#312E81")),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("PADDING", (0, 0), (-1, -1), 6),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#C7D2FE")),
            ])
        )
        story.append(sum_table)
        story.append(Spacer(1, 10))

    if not rows:
        story.append(Paragraph("No records found for the selected criteria.", styles["Normal"]))
    else:
        data = [[Paragraph(str(h), header_style) for h in headers]]
        for r in rows:
            data.append([Paragraph(str("" if v is None else v).replace("₹", "Rs. "), cell_style) for v in r])
        available_width = page_size[0] - 28 * mm
        col_width = available_width / max(1, len(headers))
        tbl = Table(data, colWidths=[col_width] * len(headers), repeatRows=1)
        tbl.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4F46E5")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ])
        )
        story.append(tbl)

    doc.build(story)
    return buf.getvalue()


def build_receipt_pdf_bytes(payment_data: dict[str, Any]) -> bytes:
    buf = io.BytesIO()
    cur = _safe_currency(settings.CURRENCY_SYMBOL)
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
    )
    styles = getSampleStyleSheet()
    brand = ParagraphStyle("Brand", fontSize=18, textColor=colors.HexColor("#4F46E5"), fontName="Helvetica-Bold", spaceAfter=3)
    muted = ParagraphStyle("Muted", fontSize=9, textColor=colors.HexColor("#64748B"), leading=13)
    heading = ParagraphStyle("H", fontSize=12, textColor=colors.HexColor("#0F172A"), fontName="Helvetica-Bold", spaceAfter=6)

    story = [
        Paragraph(settings.PG_NAME, brand),
        Paragraph(f"{settings.PG_ADDRESS}<br/>Phone: {settings.PG_PHONE}  |  Email: {settings.PG_EMAIL}", muted),
        Spacer(1, 10),
        HRFlowable(width="100%", thickness=1.2, color=colors.HexColor("#4F46E5"), spaceAfter=12),
        Paragraph("PAYMENT RECEIPT", heading),
    ]

    info_rows = [
        ["Receipt No:", payment_data.get("receipt_number") or "N/A", "Billing Month:", payment_data["billing_month"]],
        ["Customer:", payment_data["customer_name"], "Customer ID:", payment_data["customer_code"]],
        ["Mobile:", payment_data["customer_mobile"], "Room / Bed:", f"{payment_data.get('room_number') or '-'} / {payment_data.get('bed_number') or '-'}"],
        ["Payment Type:", payment_data["payment_type"].title(), "Status:", payment_data["status"].upper()],
        ["Due Date:", str(payment_data["due_date"]), "Last Payment:", str(payment_data.get("payment_date") or "-")],
    ]
    info_tbl = Table(info_rows, colWidths=[32 * mm, 55 * mm, 32 * mm, 55 * mm])
    info_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
            ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#CBD5E1")),
            ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#E2E8F0")),
            ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
            ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#1E293B")),
            ("PADDING", (0, 0), (-1, -1), 6),
        ])
    )
    story.append(info_tbl)
    story.append(Spacer(1, 14))

    amt_rows = [
        ["Description", "Amount"],
        [f"{payment_data['payment_type'].title()} Charges ({payment_data['billing_month']})", f"{cur}{payment_data['amount_due']:,.2f}"],
        ["Confirmed Amount Paid", f"{cur}{payment_data['amount_paid']:,.2f}"],
        ["Pending Balance", f"{cur}{payment_data['pending_balance']:,.2f}"],
    ]
    amt_tbl = Table(amt_rows, colWidths=[124 * mm, 50 * mm])
    amt_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4F46E5")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
            ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#EEF2FF")),
            ("ALIGN", (1, 0), (1, -1), "RIGHT"),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
            ("PADDING", (0, 0), (-1, -1), 8),
            ("FONTSIZE", (0, 0), (-1, -1), 9.5),
        ])
    )
    story.append(amt_tbl)

    txs = payment_data.get("transactions") or []
    if txs:
        story.append(Spacer(1, 14))
        story.append(Paragraph("Confirmed Payment History", heading))
        tx_rows = [["Receipt #", "Date", "Method", "Reference", "Amount"]]
        for tx in txs:
            tx_rows.append([
                tx["receipt_number"],
                str(tx["payment_date"]),
                tx["payment_method"],
                tx.get("transaction_reference") or "-",
                f"{cur}{tx['amount']:,.2f}",
            ])
        tx_tbl = Table(tx_rows, colWidths=[38 * mm, 26 * mm, 30 * mm, 46 * mm, 34 * mm])
        tx_tbl.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (4, 0), (4, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 6),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
            ])
        )
        story.append(tx_tbl)

    story.append(Spacer(1, 24))
    story.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#CBD5E1"), spaceAfter=8))
    story.append(Paragraph("This is a computer-generated receipt for confirmed payments recorded in Sri Balaji PG Management System.", muted))

    doc.build(story)
    return buf.getvalue()
