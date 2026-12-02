# Scanly — Attendance & QR System
## PowerPoint Slide Deck Content

**Theme:** Blue & White  
**Audience:** End-users (students, organizers) & Admins (superadmin, admin)  
**Style:** Simple, clean, catchy — minimal text, bold icons, generous spacing  

---

## COLOR PALETTE
| Role | Color | Use |
|------|-------|-----|
| Primary Blue | `#0066CC` | Backgrounds, headers, main CTAs |
| Light Blue | `#E3F2FD` | Card backgrounds, section panels |
| White | `#FFFFFF` | Text on blue, base slide bg |
| Dark Text | `#1A1A2E` | Body text on white |
| Accent Blue | `#3B82F6` | Buttons, links, highlights |
| Muted Gray | `#64748B` | Subtext, captions |

**Font:** Inter or Segoe UI (clean sans-serif)  
**Headings:** 36–44 pt, bold, white (on blue) or dark blue (on white)  
**Body:** 22–26 pt, regular  

---

## PART A — QUICK OVERVIEW (6 slides)

### Slide 1 — Title
**Headline (Big, white on blue):**  
**Scanly**  
Attendance & QR System

**Subtitle:**  
Fast, reliable check-in for students & organizers  
Secure admin dashboard for superadmins & admins

**Footer:**  
Built with Node, React, Expo · Powered by Supabase & QR rotation

**Visual:** Large blue background, simple QR-code icon top-right, scan-wave animation line at bottom.

---

### Slide 2 — What is it for?
**Headline:** What is it for?

**Bullets:**
- Scan QR codes to mark attendance in seconds
- Real-time check-in data for events
- Admin approval workflow for new staff accounts
- Dashboard for event history, reports, and approvals

**Visual:** Four simple icons in a row: QR code · Stopwatch · Approval stamp · Dashboard screen

---

### Slide 3 — Who will use it?
**Headline:** Who will use it?

**Three cards side-by-side:**

**Card 1 — Students & Organizers (Mobile App)**  
Scan event QR codes · Check-in records · Personal dashboard

**Card 2 — Superadmins & Admins (Web Dashboard)**  
Approve accounts · Manage events · View reports · Archive events

**Card 3 — Developers**  
Maintain API · Add features · Deploy updates

**Visual:** Three light-blue cards with person-icons above each title.

---

### Slide 4 — Why we built this
**Headline:** Why we built this

**Bullets:**
- Eliminate paper sign-in sheets
- Get attendance data instantly
- Keep accounts secure with pending approvals
- Rotating QR tokens (30-second life) prevent fraud

**Visual:** Light-bulb icon center, four small icons below: Trash-can (paper), Clock (instant), Shield (secure), Circular-arrow (rotating)

---

### Slide 5 — Core Features (Quick)
**Headline:** Core Features

**Two-column list:**

**Auth & Access**  
- Google sign-up → pending admin  
- Superadmin approval gate

**QR Attendance**  
- Server-generated rotating tokens  
- 30-second TTL, consume-once validation

**Dashboard**  
- Event history & search  
- Approval queue  
- Reports & archive

**Mobile**  
- Scan event QR codes  
- Check-in confirmation

**Visual:** Two blue-highlighted columns, simple feature icons left of each line.

---

### Slide 6 — User Flow (4 steps)
**Headline:** How it works — Register as Admin

**Four-step horizontal flow:**

1. **Dashboard** — Click *Register as Admin*
2. **Google** — Continue with Google → OAuth redirect
3. **Return** — Dashboard detects session → pending admin created
4. **Approvals** — Superadmin approves → account active

**Visual:** Blue arrow path connecting four numbered circles (1–4), each with a small icon.

---

## PART B — DETAILED DECK (~14 slides)

### Slide 1 — Title (same as quick overview)

### Slide 2 — What is Scanly?
**Headline:** What is Scanly?

**Content:**
Scanly is a dynamic QR-based attendance system built for LCCB.  
It lets students and organizers check into events by scanning a rotating QR code, while staff manage everything from a web dashboard.

**Key stats at a glance:**
- 3 apps in one repo: Backend API · Web Dashboard · Mobile App
- Node 20+ · Express 5 · React 19 · Expo SDK 58
- Supabase backend with Postgres & RLS

**Visual:** Split screen — left half mobile phone showing QR scan, right half laptop showing dashboard.

---

### Slide 3 — Who uses Scanly?
**Headline:** Users & Roles

**Table or card grid:**

| Role | App | What they do |
|------|-----|--------------|
| Student | Mobile | Scan QR, view own check-ins |
| Organizer | Mobile | Scan QR, run scanner for one event |
| Admin | Web Dashboard | Approve staff accounts, manage events |
| Superadmin | Web Dashboard | Full access: archive, restore, settings |
| Developer | Codebase | Maintain API, deploy updates |

**Visual:** Role icons arranged around a central "Scanly" badge.

---

### Slide 4 — Why we made it
**Headline:** Why we built Scanly

**Pain points → Solution pairs:**

| Problem | Solution |
|---------|----------|
| Paper sign-in sheets are slow | QR scan = instant check-in |
| Staff accounts created without review | Pending approval workflow |
| QR codes can be reused/stolen | Rotating tokens, 30-second TTL |
| No real-time attendance view | Live dashboard & reports |

**Visual:** Four horizontal problem→solution bars with arrows.

---

### Slide 5 — System Architecture (simple)
**Headline:** How the system fits together

**Three boxes:**

**[Backend API]** Node + Express · REST endpoints · Supabase client  
**[Web Dashboard]** React 19 + Vite · Admin panels · Approvals · Reports  
**[Mobile App]** Expo + React Native · QR scanner · Student/organizer screens

**Arrows:** Mobile ↔ Backend · Web ↔ Backend · Backend ↔ Supabase DB

**Visual:** Three light-blue boxes with connecting arrows, centered on slide.

---

### Slide 6 — Core Feature: QR Attendance
**Headline:** QR Attendance

**How it works (4 steps):**
1. Server generates a rotating QR token
2. Token lives only 30 seconds
3. Student/organizer scans the code
4. Backend validates + consumes the token → check-in recorded

**Why it matters:**  
Prevents code sharing, expired codes, and fake check-ins.

**Visual:** Large QR-code graphic center, timer icon "30s" badge top-right.

---

### Slide 7 — Core Feature: Register as Admin
**Headline:** Register as Admin (New Staff Flow)

**Steps:**
1. Click *Register as Admin* on login page
2. Enter Full Name, Email, Password — OR — Continue with Google
3. Google OAuth handshake → dashboard returns
4. System creates a **pending admin** account (role: admin, inactive)
5. Superadmin reviews in **Approvals** page → approves → account active

**Visual:** Modal mock-up sketch: white card, two input columns, Google button with "or" divider, status pill "Pending".

---

### Slide 8 — Core Feature: Approvals Page
**Headline:** Approvals — Gatekeeper for New Staff

**Sections:**
- Waiting for Approval (count of students + organizers)
- Pending accounts — Correct role/department, then approve
- Organizer requests — One-event scanner access

**Visual:** Dashboard screenshot placeholder with three card sections.

---

### Slide 9 — Core Feature: Event History
**Headline:** Event History & Reports

**What you see:**
- List of past & completed events
- Attendance rates (present / late / absent)
- Detailed check-in records per student
- Search by name, venue, or date

**Visual:** Table mock-up with rows: Event name | Date | Venue | Rate % | Action button

---

### Slide 10 — Core Feature: Archive & Settings
**Headline:** Archive & Settings

**Archive:**  
Restore archived events · Keep attendance records · Superadmin only

**Settings:**  
Update profile · Manage organizer groups · Archive/restore groups

**Visual:** Two side cards: Archive (box icon), Settings (gear icon).

---

### Slide 11 — Security & Design
**Headline:** Security & Design Principles

**Security:**
- Rotating QR tokens (30-second TTL, consume once)
- Server is source of truth — never trust the client
- Service-role key stays on backend only
- Role-based access (superadmin > admin > student/organizer)

**Design:**
- Blue & white theme throughout
- Smooth borders, stacked headers, readable typography
- Modal cards with soft shadows and rounded corners

**Visual:** Shield icon left, palette swatches right.

---

### Slide 12 — Deployment & Dev Ops
**Headline:** How it gets deployed

**Steps:**
1. Push code to GitHub `main` branch
2. Vercel auto-rebuilds the web dashboard
3. Backend runs on Render (Supabase mode)
4. Health check: `GET /api/health`

**Env vars on Vercel:**
- `VITE_API_URL` — points to backend
- `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` — Google OAuth handshake

**Visual:** Simple pipeline: GitHub → Vercel (web) · Render (API) · Supabase (DB)

---

### Slide 13 — Summary
**Headline:** Key Takeaways

- Fast QR check-in for students & organizers
- Secure admin approval for staff accounts
- Real-time dashboard, reports, and archive
- Blue/white clean UI built for scale
- Auto-deploys on every push

**Call to action:**  
Try the dashboard → Scan an event → Approve a pending admin

**Visual:** Big check-mark icon center, three small takeaway chips below.

---

### Slide 14 — Thank You / Contact
**Headline:** Thank You!

**Footer:**
Questions? Contact the development team  
Repo: `https://github.com/Inogarciaa/qrattendance`  
Live dashboard: `https://qrattendance-one.vercel.app`

**Visual:** Full blue slide, white text centered, logo bottom-left.

---

## DESIGN NOTES FOR POWERPOINT

1. **Set slide size** to 16:9 widescreen.
2. **Slide master:** Blue background (`#0066CC`) for title & section slides; white (`#FFFFFF`) for content slides with a thin blue header bar.
3. **Icons:** Use simple line icons (QR code, people, shield, clock, check-mark, arrow). Keep them white on blue or blue on white.
4. **Cards:** Light-blue fill (`#E3F2FD`), 8–12px rounded corners, subtle shadow.
5. **Buttons:** Solid blue (`#0066CC` or `#3B82F6`), white text, rounded corners.
6. **Animations:** Fade-in bullets one-by-one; simple "wipe" for the 4-step flow arrows.
7. **Text:** Never more than 5–6 bullets per slide. Keep each bullet under 12 words.

---

**Next step:** Copy each slide's headline and bullets into PowerPoint, apply the blue/white theme, and add the suggested icons. Want me to generate a standalone HTML presentation file you can open directly in a browser instead?