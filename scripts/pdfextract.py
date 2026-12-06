#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""PyMuPDF 文本抽取（06-开发计划 §3）。
输入：PDF 路径（argv[1]）
输出：单行 JSON {"text": str, "pages": int, "pageTexts": [{"page": int, "text": str}], "error": null|str}
说明：错误信息以中文返回，由 Node 侧转换为面向用户的人话提示。
"""
import json
import sys


def emit(payload, code=0):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False))
    sys.stdout.write("\n")
    sys.stdout.flush()
    return code


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    if len(sys.argv) < 2:
        return emit({"text": "", "pages": 0, "pageTexts": [], "error": "缺少 PDF 路径"}, 2)

    pdf_path = sys.argv[1]
    try:
        import pymupdf as fitz  # PyMuPDF 新包名
    except Exception:
        try:
            import fitz  # 旧包名兼容
        except Exception as exc:
            return emit(
                {"text": "", "pages": 0, "pageTexts": [],
                 "error": "PyMuPDF 不可用：" + str(exc)},
                3,
            )

    doc = None
    try:
        doc = fitz.open(pdf_path)
        if doc.needs_pass:
            return emit(
                {"text": "", "pages": 0, "pageTexts": [],
                 "error": "encrypted: PDF 已加密，需要密码才能打开"},
                4,
            )
        page_count = int(doc.page_count or 0)
        page_texts = []
        for index in range(page_count):
            try:
                page = doc.load_page(index)
                text = page.get_text("text") or ""
            except Exception:
                text = ""
            page_texts.append({"page": index + 1, "text": text})
        full_text = "\n\n".join(item["text"] for item in page_texts).strip()
        return emit(
            {"text": full_text, "pages": page_count, "pageTexts": page_texts, "error": None},
            0,
        )
    except Exception as exc:
        message = str(exc) or exc.__class__.__name__
        if "encrypt" in message.lower() or "password" in message.lower():
            message = "encrypted: " + message
        return emit(
            {"text": "", "pages": 0, "pageTexts": [], "error": message},
            5,
        )
    finally:
        try:
            if doc is not None:
                doc.close()
        except Exception:
            pass


if __name__ == "__main__":
    sys.exit(main())
