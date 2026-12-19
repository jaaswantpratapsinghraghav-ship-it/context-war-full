import httpx, json

# Test 1: policy phrasing like the user's earlier report
r = httpx.post("http://127.0.0.1:8000/api/extract", data={"policy": "minimum 75% in 12th\nAnnual family income must not exceed Rs. 8,00,000"})
d = r.json()
print("=== POLICY PARSE ===")
for req in d.get("parsed_requirements", []):
    print(json.dumps({"id": req["id"], "text": req["text"], "field": req.get("field"), "ambiguous": req.get("ambiguous"), "reason": req.get("reason")}))

# Test 2: OCR-style document text WITHOUT colons (typical of a photographed marksheet)
ocr_like = "Aggregate Percentage 82.5%\nAnnual Family Income Rs. 6,50,000\nDate of Birth 2005-03-10\nAttendance 88%"
files = {"files": ("ocr_doc.txt", ocr_like, "text/plain")}
r2 = httpx.post("http://127.0.0.1:8000/api/extract", files=files)
d2 = r2.json()
print("=== EXTRACTION (no-colon OCR text) ===")
for doc in d2.get("documents", []):
    print(json.dumps({"name": doc["name"], "readable": doc.get("readable"), "facts": doc.get("facts")}, indent=1))

# Test 3: same content WITH colons (control)
colon = "Aggregate Percentage: 82.5%\nAnnual Family Income: Rs. 6,50,000\nDate of Birth: 2005-03-10\nAttendance: 88%"
files = {"files": ("colon_doc.txt", colon, "text/plain")}
r3 = httpx.post("http://127.0.0.1:8000/api/extract", files=files)
d3 = r3.json()
print("=== EXTRACTION (colon text, control) ===")
for doc in d3.get("documents", []):
    print(json.dumps({"name": doc["name"], "readable": doc.get("readable"), "facts": [f["field"] for f in doc.get("facts", [])]}))
