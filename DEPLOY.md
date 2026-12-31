# Running & Deploying Rathor Dental Hospital Website

This project includes a complete 12-page website for **Rathor Dental Hospital (राठौर डेंटल अस्पताल)**, Raipur, plus a Python SQLite backend (`server.py`) powering live appointment token booking, the real-time OPD dashboard (`live-status.html`), and the staff admin panel (`admin.html`).

## Run Locally (Full SQLite Booking + Live Queue + Admin)
```powershell
cd C:\Users\NSPCL\.gemini\antigravity\scratch\rathor-dental-hospital
python server.py
```
Then open:
- **Website:** `http://localhost:8095/index.html`
- **Book Appointment:** `http://localhost:8095/contact.html`
- **Live OPD Dashboard:** `http://localhost:8095/live-status.html`
- **Staff Admin Panel:** `http://localhost:8095/admin.html` (Default Demo PIN: `1234`)
- **Export Appointments CSV:** `http://localhost:8095/api/export-csv`

The SQLite database file (`clinic_data.db`) is automatically created and seeded on first startup.

## Static Hosting Note (Netlify / GitHub Pages / Vercel)
All 12 HTML pages, CSS, JS, and images also work as a static site (with browser `localStorage` fallback for queue/booking previews). For persistent multi-device appointment tokens and CSV exports, deploy `server.py` on a Python host (e.g., Render, Railway, or a VPS).
