import csv
import io
import json
import os
import sqlite3
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "clinic_data.db")
ADMIN_PIN = "1234"
PORT = 8095


def now_str():
    return datetime.now().strftime("%Y-%m-%d %I:%M %p")


def short_time():
    return datetime.now().strftime("%I:%M %p")


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(force_reset=False):
    conn = get_conn()
    cur = conn.cursor()
    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS doctors (
            branch_key TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            doctor TEXT NOT NULL,
            status TEXT NOT NULL,
            status_text TEXT NOT NULL,
            arrives_at TEXT NOT NULL,
            leaves_at TEXT NOT NULL,
            max_appointments INTEGER NOT NULL,
            current_token INTEGER NOT NULL,
            last_issued_token INTEGER NOT NULL,
            wait_mins INTEGER NOT NULL,
            notice TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS appointments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            token INTEGER NOT NULL,
            branch_key TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            visit_type TEXT NOT NULL,
            treatment TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            scheduled_time TEXT NOT NULL,
            state TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS activity_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor TEXT NOT NULL,
            action TEXT NOT NULL,
            details TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """
    )

    if force_reset:
        cur.execute("DELETE FROM doctors")
        cur.execute("DELETE FROM appointments")
        cur.execute("DELETE FROM activity_logs")

    count = cur.execute("SELECT COUNT(*) FROM doctors").fetchone()[0]
    if count == 0:
        ts = short_time()
        cur.executemany(
            """
            INSERT INTO doctors (
                branch_key, name, doctor, status, status_text,
                arrives_at, leaves_at, max_appointments,
                current_token, last_issued_token, wait_mins, notice, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    "opd1",
                    "General & Endodontic OPD (Chair 1)",
                    "Dr. Nishant Rathor (BDS)",
                    "open",
                    "Doctor Reached — In Clinic",
                    "10:00 AM",
                    "4:00 PM",
                    16,
                    4,
                    6,
                    15,
                    "Morning & afternoon OPD running on schedule. Please bring previous dental X-rays or prescriptions.",
                    ts,
                ),
                (
                    "opd2",
                    "Implants, Braces & Cosmetic Suite (Chair 2)",
                    "Dental Specialist Desk (Implants & Orthodontics)",
                    "open",
                    "Doctor Reached — In Clinic",
                    "10:30 AM",
                    "4:00 PM",
                    10,
                    2,
                    4,
                    15,
                    "Implant consultations, clear aligners & smile design sessions active until 4:00 PM.",
                    ts,
                ),
            ],
        )

        created = now_str()
        cur.executemany(
            """
            INSERT INTO appointments (
                token, branch_key, patient_name, phone, visit_type,
                treatment, notes, scheduled_time, state, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (3, "opd1", "Rajesh Dewangan", "9827101010", "Clinic Consultation", "Scaling & Polishing", "", "10:45 AM", "done", created),
                (4, "opd1", "Priya Sahu", "9827101011", "Clinic Consultation", "Root Canal Treatment", "Mild sensitivity in lower molar", "11:15 AM", "ongoing", created),
                (5, "opd1", "Amit Tiwari", "9827101012", "Dental Emergency", "Wisdom Tooth Extraction", "", "11:45 AM", "next", created),
                (6, "opd1", "Sunita Verma", "9827101013", "Follow-Up Visit", "Crowns & Bridges", "", "12:15 PM", "next", created),
                (1, "opd2", "Manish Agrawal", "9827102010", "Clinic Consultation", "Dental Implants", "", "11:00 AM", "done", created),
                (2, "opd2", "Neha Sharma", "9827102011", "Follow-Up Visit", "Braces & Clear Aligners", "", "11:30 AM", "ongoing", created),
                (3, "opd2", "Vivek Pandey", "9827102012", "Clinic Consultation", "Teeth Whitening & Scaling", "", "12:00 PM", "next", created),
                (4, "opd2", "Anjali Gupta", "9827102013", "Clinic Consultation", "Braces & Clear Aligners", "", "12:45 PM", "next", created),
            ],
        )

        cur.execute(
            "INSERT INTO activity_logs (actor, action, details, created_at) VALUES (?, ?, ?, ?)",
            ("System", "Database Initialized", "SQLite dental database seeded with 2 OPD chairs and 8 sample appointments.", created),
        )

    conn.commit()
    conn.close()


def log_event(conn, actor, action, details):
    conn.execute(
        "INSERT INTO activity_logs (actor, action, details, created_at) VALUES (?, ?, ?, ?)",
        (actor, action, details, now_str()),
    )


def fetch_full_state():
    conn = get_conn()
    docs = conn.execute("SELECT * FROM doctors").fetchall()
    appts = conn.execute("SELECT * FROM appointments ORDER BY branch_key, token, id").fetchall()
    logs = conn.execute("SELECT * FROM activity_logs ORDER BY id DESC LIMIT 30").fetchall()
    conn.close()

    state = {"bookings": [], "logs": []}
    for d in docs:
        state[d["branch_key"]] = {
            "name": d["name"],
            "doctor": d["doctor"],
            "status": d["status"],
            "statusText": d["status_text"],
            "arrivesAt": d["arrives_at"],
            "leavesAt": d["leaves_at"],
            "maxAppointments": d["max_appointments"],
            "currentToken": d["current_token"],
            "lastIssuedToken": d["last_issued_token"],
            "waitMins": d["wait_mins"],
            "notice": d["notice"],
            "updatedAt": d["updated_at"],
        }
    for a in appts:
        state["bookings"].append(
            {
                "id": a["id"],
                "token": a["token"],
                "branch": a["branch_key"],
                "name": a["patient_name"],
                "phone": a["phone"],
                "type": a["visit_type"],
                "treatment": a["treatment"],
                "notes": a["notes"],
                "time": a["scheduled_time"],
                "state": a["state"],
                "createdAt": a["created_at"],
            }
        )
    for lg in logs:
        state["logs"].append(
            {
                "id": lg["id"],
                "actor": lg["actor"],
                "action": lg["action"],
                "details": lg["details"],
                "createdAt": lg["created_at"],
            }
        )
    return state


class DentalClinicHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/state":
            self.send_json(200, fetch_full_state())
            return

        if parsed.path == "/api/export-csv":
            conn = get_conn()
            rows = conn.execute(
                """
                SELECT a.id, a.token, d.doctor, d.name AS opd_suite, a.patient_name,
                       a.phone, a.visit_type, a.treatment, a.notes, a.scheduled_time, a.state, a.created_at
                FROM appointments a
                LEFT JOIN doctors d ON a.branch_key = d.branch_key
                ORDER BY a.id DESC
                """
            ).fetchall()
            conn.close()

            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow([
                "ID", "Token", "Doctor / Desk", "OPD Suite", "Patient Name",
                "Phone", "Visit Type", "Treatment", "Notes", "Scheduled Time", "Status", "Created At"
            ])
            for r in rows:
                writer.writerow([
                    r["id"], r["token"], r["doctor"], r["opd_suite"], r["patient_name"],
                    r["phone"], r["visit_type"], r["treatment"], r["notes"],
                    r["scheduled_time"], r["state"], r["created_at"]
                ])
            data = buf.getvalue().encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/csv; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="rathor_dental_appointments_record.csv"')
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        try:
            body = self.read_json()
        except Exception:
            self.send_json(400, {"error": "Invalid JSON"})
            return

        if parsed.path == "/api/admin/unlock":
            if str(body.get("pin", "")).strip() == ADMIN_PIN:
                self.send_json(200, {"ok": True})
            else:
                self.send_json(403, {"ok": False, "error": "Invalid PIN"})
            return

        if parsed.path == "/api/admin/doctor-status":
            branch = body.get("branch")
            status = body.get("status")
            status_text = body.get("statusText")
            wait_mins = body.get("waitMins")
            conn = get_conn()
            doc = conn.execute("SELECT * FROM doctors WHERE branch_key = ?", (branch,)).fetchone()
            if not doc:
                conn.close()
                self.send_json(404, {"error": "OPD not found"})
                return
            wm = int(wait_mins) if wait_mins is not None else doc["wait_mins"]
            conn.execute(
                "UPDATE doctors SET status = ?, status_text = ?, wait_mins = ?, updated_at = ? WHERE branch_key = ?",
                (status, status_text, wm, short_time(), branch),
            )
            log_event(conn, "Admin", "OPD Status Updated", f"{doc['doctor']}: {status_text}")
            conn.commit()
            conn.close()
            self.send_json(200, fetch_full_state())
            return

        if parsed.path == "/api/admin/doctor-schedule":
            branch = body.get("branch")
            arrives = str(body.get("arrivesAt", "")).strip()
            leaves = str(body.get("leavesAt", "")).strip()
            max_appts = body.get("maxAppointments")
            conn = get_conn()
            doc = conn.execute("SELECT * FROM doctors WHERE branch_key = ?", (branch,)).fetchone()
            if not doc:
                conn.close()
                self.send_json(404, {"error": "OPD not found"})
                return
            new_arr = arrives or doc["arrives_at"]
            new_dep = leaves or doc["leaves_at"]
            new_max = int(max_appts) if max_appts and int(max_appts) > 0 else doc["max_appointments"]
            conn.execute(
                "UPDATE doctors SET arrives_at = ?, leaves_at = ?, max_appointments = ?, updated_at = ? WHERE branch_key = ?",
                (new_arr, new_dep, new_max, short_time(), branch),
            )
            log_event(conn, "Admin", "Schedule & Limit Saved", f"{doc['name']}: {new_arr} - {new_dep}, Max {new_max}")
            conn.commit()
            conn.close()
            self.send_json(200, fetch_full_state())
            return

        if parsed.path == "/api/admin/notice":
            branch = body.get("branch")
            notice = str(body.get("notice", "")).strip()
            if not notice:
                self.send_json(400, {"error": "Notice required"})
                return
            conn = get_conn()
            doc = conn.execute("SELECT * FROM doctors WHERE branch_key = ?", (branch,)).fetchone()
            if not doc:
                conn.close()
                self.send_json(404, {"error": "OPD not found"})
                return
            conn.execute(
                "UPDATE doctors SET notice = ?, updated_at = ? WHERE branch_key = ?",
                (notice, short_time(), branch),
            )
            log_event(conn, "Admin", "Notice Broadcast", f"{doc['name']}: {notice}")
            conn.commit()
            conn.close()
            self.send_json(200, fetch_full_state())
            return

        if parsed.path == "/api/admin/advance-token":
            branch = body.get("branch")
            conn = get_conn()
            doc = conn.execute("SELECT * FROM doctors WHERE branch_key = ?", (branch,)).fetchone()
            if not doc:
                conn.close()
                self.send_json(404, {"error": "OPD not found"})
                return
            ongoing = conn.execute(
                "SELECT * FROM appointments WHERE branch_key = ? AND state = 'ongoing' ORDER BY token LIMIT 1",
                (branch,),
            ).fetchone()
            if ongoing:
                conn.execute("UPDATE appointments SET state = 'done' WHERE id = ?", (ongoing["id"],))
            nxt = conn.execute(
                "SELECT * FROM appointments WHERE branch_key = ? AND state = 'next' ORDER BY token LIMIT 1",
                (branch,),
            ).fetchone()
            if nxt:
                conn.execute("UPDATE appointments SET state = 'ongoing' WHERE id = ?", (nxt["id"],))
                conn.execute(
                    "UPDATE doctors SET current_token = ?, updated_at = ? WHERE branch_key = ?",
                    (nxt["token"], short_time(), branch),
                )
                log_event(conn, "Admin", "Queue Advanced", f"{doc['name']}: Token #{nxt['token']} ({nxt['patient_name']}) is now Ongoing")
            else:
                conn.execute("UPDATE doctors SET updated_at = ? WHERE branch_key = ?", (short_time(), branch))
                log_event(conn, "Admin", "Queue Completed", f"{doc['name']}: Current patient marked Done")
            conn.commit()
            conn.close()
            self.send_json(200, fetch_full_state())
            return

        if parsed.path == "/api/bookings":
            branch = body.get("branch")
            name = str(body.get("name", "")).strip()
            phone = str(body.get("phone", "")).strip()
            visit_type = str(body.get("type", "Clinic Consultation")).strip()
            treatment = str(body.get("treatment", "")).strip()
            notes = str(body.get("notes", "")).strip()
            sched_time = str(body.get("time", "Upcoming")).strip() or "Upcoming"
            is_admin = bool(body.get("adminOverride", False))

            if not name or not phone:
                self.send_json(400, {"error": "Name and phone are required"})
                return

            conn = get_conn()
            doc = conn.execute("SELECT * FROM doctors WHERE branch_key = ?", (branch,)).fetchone()
            if not doc:
                conn.close()
                self.send_json(404, {"error": "OPD not found"})
                return

            booked_count = conn.execute(
                "SELECT COUNT(*) FROM appointments WHERE branch_key = ?", (branch,)
            ).fetchone()[0]

            if not is_admin:
                if doc["status"] == "closed":
                    conn.close()
                    self.send_json(409, {"error": "DOCTOR_CLOSED", "state": fetch_full_state()})
                    return
                if booked_count >= doc["max_appointments"]:
                    conn.close()
                    self.send_json(409, {"error": "SESSION_FULL", "state": fetch_full_state()})
                    return

            new_token = doc["last_issued_token"] + 1
            conn.execute(
                "UPDATE doctors SET last_issued_token = ?, updated_at = ? WHERE branch_key = ?",
                (new_token, short_time(), branch),
            )
            conn.execute(
                """
                INSERT INTO appointments (
                    token, branch_key, patient_name, phone, visit_type,
                    treatment, notes, scheduled_time, state, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'next', ?)
                """,
                (new_token, branch, name, phone, visit_type, treatment, notes, sched_time, now_str()),
            )
            actor = "Admin" if is_admin else "Patient Web"
            log_event(conn, actor, "New Appointment", f"Token #{new_token} — {name} ({visit_type}) at {doc['name']}")
            conn.commit()
            conn.close()
            self.send_json(201, {"token": new_token, "state": fetch_full_state()})
            return

        if parsed.path == "/api/admin/reset":
            init_db(force_reset=True)
            self.send_json(200, fetch_full_state())
            return

        self.send_json(404, {"error": "Not found"})

    def do_PATCH(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/bookings/"):
            appt_id = parsed.path.split("/")[-1]
            try:
                body = self.read_json()
            except Exception:
                self.send_json(400, {"error": "Invalid JSON"})
                return
            new_state = body.get("state")
            if new_state not in ("ongoing", "next", "done"):
                self.send_json(400, {"error": "Invalid state"})
                return
            conn = get_conn()
            appt = conn.execute("SELECT * FROM appointments WHERE id = ?", (appt_id,)).fetchone()
            if not appt:
                conn.close()
                self.send_json(404, {"error": "Appointment not found"})
                return
            conn.execute("UPDATE appointments SET state = ? WHERE id = ?", (new_state, appt_id))
            if new_state == "ongoing":
                conn.execute(
                    "UPDATE doctors SET current_token = ?, updated_at = ? WHERE branch_key = ?",
                    (appt["token"], short_time(), appt["branch_key"]),
                )
            log_event(conn, "Admin", "Appointment Updated", f"Token #{appt['token']} ({appt['patient_name']}) -> {new_state}")
            conn.commit()
            conn.close()
            self.send_json(200, fetch_full_state())
            return
        self.send_json(404, {"error": "Not found"})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/bookings/"):
            appt_id = parsed.path.split("/")[-1]
            conn = get_conn()
            appt = conn.execute("SELECT * FROM appointments WHERE id = ?", (appt_id,)).fetchone()
            if appt:
                conn.execute("DELETE FROM appointments WHERE id = ?", (appt_id,))
                log_event(conn, "Admin", "Appointment Removed", f"Removed Token #{appt['token']} ({appt['patient_name']})")
                conn.commit()
            conn.close()
            self.send_json(200, fetch_full_state())
            return
        self.send_json(404, {"error": "Not found"})


if __name__ == "__main__":
    init_db(force_reset=False)
    print(f"Rathor Dental Hospital Backend + SQLite running at http://localhost:{PORT}")
    ThreadingHTTPServer(("0.0.0.0", PORT), DentalClinicHandler).serve_forever()
