#!/usr/bin/env python3
import argparse
import asyncio
import json
import os
from pathlib import Path
from typing import Any

from playwright.async_api import async_playwright
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas


async def capture(request: dict[str, Any]) -> dict[str, Any]:
    url = request["url"]
    output_png = Path(request["output_png"])
    output_png.parent.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={"width": 1440, "height": 960}, device_scale_factor=1)
        await page.goto(url, wait_until="networkidle", timeout=60_000)
        await page.screenshot(path=str(output_png), full_page=True)
        await browser.close()
    return {"screenshot_png": str(output_png)}


def pdf_report(request: dict[str, Any]) -> dict[str, Any]:
    output_pdf = Path(request["output_pdf"])
    output_pdf.parent.mkdir(parents=True, exist_ok=True)
    report = request.get("report") or {}
    c = canvas.Canvas(str(output_pdf), pagesize=letter)
    width, height = letter
    c.setFont("Helvetica-Bold", 18)
    c.drawString(72, height - 72, "INDRAJALA Completion Report")
    c.setFont("Helvetica", 10)
    y = height - 110
    for key, value in report.items():
        c.drawString(72, y, f"{key}: {str(value)[:120]}")
        y -= 18
        if y < 72:
            c.showPage()
            y = height - 72
    c.save()
    return {"pdf_report": str(output_pdf)}


def validate_report(request: dict[str, Any]) -> dict[str, Any]:
    required = ["execution_id", "url", "output_png", "output_pdf"]
    missing = [key for key in required if not request.get(key)]
    return {"valid": not missing, "missing": missing}


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--request", default=os.getenv("EVIDENCE_REQUEST", "request.json"))
    parser.add_argument("--validate-report", action="store_true")
    args = parser.parse_args()
    request = json.loads(Path(args.request).read_text(encoding="utf-8"))
    if args.validate_report:
        print(json.dumps(validate_report(request)))
        return
    result = {}
    result.update(await capture(request))
    result.update(pdf_report(request))
    print(json.dumps({"ok": True, **result}))


if __name__ == "__main__":
    asyncio.run(main())
