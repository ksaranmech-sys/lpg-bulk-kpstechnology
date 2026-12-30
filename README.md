# KPS Technology — Fleet Management System

A MERN (MongoDB + Express + React + Node) application for KPS Technology's
customers to manage their own truck fleets: trip logging, diesel/mileage
tracking, expense capture with photo + GPS proof, and automatic settlement
reports emailed as PDF. It ships as a **website** and an **Android/iOS app
("LPG Fleet Driver")** that share one backend and one API client.

---

## 1. How the domain model works

- **Customer** = a subgroup. Each customer has their own vehicles and users.
  Multi-tenant via a `customer` field on every record (not separate
  databases) — simplest to run and to extend to mobile.
- **Users**
  - `customer_admin` — full access to every vehicle under their customer.
  - `vehicle_user` — access restricted to exactly one assigned vehicle.
  - `super_admin` — KPS Technology staff; onboards new customers.
  - Customers don't self-register — KPS (or the customer admin, for
    vehicle_users) creates logins directly, matching "create username and
    password for different customers."
- **Vehicle** belongs to a customer; has a vehicle number and contact number.
- **Trip** belongs to a vehicle. It holds driver advances, loading location
  + expense, diesel fills, RTO entries, unloading location + expense, and
  other expenses — matching every field in the spec.

## 2. The tricky part: diesel, KM, and mileage across trip boundaries

This is the part worth reading carefully before changing anything in
`backend/src/utils/tripCalculations.js`.

A trip does **not** close when the driver finishes unloading — it closes the
moment diesel is filled again at the loading location **for the next trip**.
So two consecutive trips share a diesel-fill boundary event. Concretely:

- Trip N's **first** diesel entry is really "topping off" what's left from
  Trip N-1 — it does not represent Trip N's own consumption, so it's
  excluded.
- Trip N's diesel consumption = `sum(Trip N's diesel entries except the
  first)` **+** `Trip N+1's first diesel entry volume`.
- Trip N's KM run = `(Trip N+1's first fill odometer) - (Trip N's first fill
  odometer)`.
- Mileage = KM / diesel litres (as computed above).

Because of this, **a trip can only be settled once the next trip exists and
has recorded its own first diesel fill**. The API handles this automatically:
every time a diesel entry is saved and it happens to be the first entry on
its trip, the backend looks up that vehicle's previous open trip and tries to
settle it (`tryCloseVehiclePreviousTrip` in
`controllers/trip/tripHelpers.js`). If the previous trip's own first-fill
odometer reading is missing, settlement is deferred until it's filled in —
the trip simply stays "open."

**Expense settlement** (separate from diesel):

```
totalExpense = loadingExpense + unloadingExpense + sum(otherExpenses) + sum(rtoEntries)
balance      = totalAdvance - totalExpense
```

Diesel cost is *not* subtracted from the advance (only physically-paid cash
expenses are) — it's reported for information/mileage purposes only. If your
actual accounting also nets off diesel cost against the advance, that's a
one-line change in `computeTripSettlement()`.

## 3. Project layout

One repository, four npm workspaces. `npm install` at the root installs all
of them and links `shared` into the other three.

```
kpstechnology-web/
  package.json            # workspaces + root scripts (build, test, lint, dev)
  DEPLOYMENT.md           # step-by-step go-live checklist (Render, Vercel, Play Store)
  shared/                 # @kps/shared - plain JS used by BOTH web and mobile
    api.js                #   createApiClient(): every endpoint + token refresh
    dates.js  trips.js    #   date/month helpers, trip grouping, reminder expiry
    constants.js          #   roles, trip statuses, empty form shapes
    dieselVerificationData.js  advanceVerificationData.js  tollChargeData.js
    tripVerificationIntervals.js   #   statement-vs-trip matching per trip window
  backend/                # Express 4 + Mongoose 8 API  (node --test for tests)
    src/
      config/env.js       #   reads + validates env vars (fails fast if secrets missing)
      config/db.js        #   Mongo connection with retry
      models/             #   Customer, User, Vehicle, Trip, Leave, VehicleExpense, VehicleHistory,
                          #   DieselVerification, AdvanceVerification, TollChargeCalculation,
                          #   MonthlyVerificationArchive, Setting
      middleware/         #   auth (JWT + roles), validate (express-validator), rateLimit, upload (Cloudinary/local)
      controllers/        #   auth, customer, customerUsers, salary, vehicle, leave, vehicleExpense, income,
                          #   dieselVerification, advanceVerification, tollChargeCalculation, verificationArchive, trip
      controllers/trip/   #   lifecycle, entries (advances/diesel/rto/other), report, helpers
      routes/             #   /api/v1/* wiring
      utils/              #   tripCalculations, tripIncome, monthlyIncome, salary, dieselVerification,
                          #   advanceVerification, rateTables, dieselPrices, spreadsheet, pdfGenerator,
                          #   mailer, tokens, seed
    test/                 #   unit tests (npm test)
  frontend/               # React 18 website (Create React App)
    src/
      api/                #   thin wrapper around @kps/shared client + localStorage session
      context/            #   AuthContext
      pages/              #   one file per route (thin - composition only)
      features/           #   dashboard/, customer/, driver/ - one component per screen section
      components/trip/    #   trip entry sections shared by the trip page
  mobile/                 # "LPG Fleet Driver" - Expo SDK 57 / React Native / Expo Router
    app/                  #   file-based routes (login, forgot-password, (app)/...)
    src/                  #   config, session (SecureStore), api, AuthContext, ui kit, features/, trip/
    assets/  store/       #   icons/splash generated from store/logo-source.png (scripts/make-icons.ps1)
    eas.json              #   EAS build profiles (preview APK, production AAB)
```

## 4. Running it locally

Prerequisites: Node 20+, MongoDB (local `mongod` or an Atlas connection string).

```bash
npm install
copy backend\.env.example backend\.env      # then fill in the values below
npm run dev                                  # API + website on http://localhost:5001
```

`backend/.env` must contain at least:

- `MONGO_URI` — your database.
- `JWT_SECRET` and `JWT_REFRESH_SECRET` — two **different** random strings of
  32+ characters. Generate each with
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
  The server refuses to start without them.
- `ADMIN_INITIAL_PASSWORD` — only for the very first start on an empty
  database; it creates the `kpsadmin` super admin. Remove it afterwards. It is
  never used to overwrite an existing password.

Other useful commands (from the root):

| Command | What it does |
|---|---|
| `npm test` | backend unit tests + frontend tests |
| `npm run lint` | ESLint over backend and frontend |
| `npm run build` | production website build into `build/` (served by the backend) |
| `npm start` | production-style run on port 5001 |
| `cd backend && npm run seed -- --reset-admin-password` | emergency admin password reset (uses `ADMIN_INITIAL_PASSWORD`) |

**Mobile app in development:** `cd mobile && npx expo start`, then scan the
QR code with the Expo Go app on a phone on the same Wi-Fi. In development the
app automatically talks to the backend running on your PC (port 5001); set
`EXPO_PUBLIC_API_BASE_URL` in `mobile/.env` to override.

### First-time setup flow
1. Log in as `kpsadmin`. Top bar → **Change Password**; on the same page set
   **Password Recovery Contacts** (email + mobile) so "Forgot password?" works.
2. **Create Customer** (`/admin/onboarding`) to create a customer and its
   first `customer_admin` login.
3. As the customer admin: add vehicles and drivers from the dashboard /
   customer page (or from the mobile app).
4. As a driver: **Start Trip** (starting odometer is optional), add advance,
   loading details, diesel fills (photo + GPS and odometer reading), RTO,
   unloading, other expenses, then **Trip close**. Diesel-fill odometer
   readings update the vehicle odometer used for maintenance calculations.
5. Starting the *next* trip and recording its first diesel fill settles the
   previous one automatically.

## 5. Security model (what's in place)

- Passwords hashed with bcrypt; JWT access tokens expire in 15 min, refresh
  tokens in 30 days with rotation; logout / password change revokes all
  refresh tokens (`tokenVersion`).
- Self-service password change; forgot-password via one-time code emailed to a
  registered recovery address, requiring the registered recovery mobile
  number as a second factor (10-minute expiry, 5 attempts).
- Login and reset endpoints rate-limited (10 attempts / 15 min per IP);
  general API ceiling 1000 req / 15 min.
- Request bodies validated with `express-validator`; Mongo ids checked.
- CORS restricted to `ALLOWED_ORIGINS`; native apps (no Origin header) pass.
- Secrets never fall back to defaults; production refuses to start without
  `MONGO_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`.
- Uploads: image-only, 10 MB cap, stored on Cloudinary in production.
- Role checks on every route plus data scoping in controllers
  (customer_admin → own customer; vehicle_user → own vehicle).

## 6. API summary (all under `/api/v1`, bearer auth unless noted)

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/login` | public — username+password → `{ token, refreshToken, user }` |
| POST | `/auth/refresh` | public — refresh token → new pair |
| POST | `/auth/logout` | revoke all refresh tokens |
| GET | `/auth/me` | current profile |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` |
| POST | `/auth/recovery-contact` | `{ currentPassword, recoveryEmail }` — super_admin only (customer admins / drivers are reset by their administrator) |
| POST | `/auth/forgot-password` | public — `{ username, recoveryEmail }` → one-time reset link emailed to a super_admin's recovery email (opens `APP_BASE_URL/reset-password?token=…`, valid 30 min) |
| POST | `/auth/reset-password-with-token` | public — `{ token, newPassword }` |
| POST | `/auth/reset-password` | admin resets a user under their scope |
| GET/PUT | `/meta`, `/meta/route-km` | location lists and route KM table |
| GET/PUT/POST | `/diesel-prices`, `/diesel-prices/sync` | (super_admin) average diesel price per state/month from Dec-2024, priced from one reference city per state with state-level fallback (fuelpricetoday.in daily prices, v3cars.com backfill); Dec-2024 is pre-filled with each state's base diesel price (`DIESEL_PRICE_ROWS[].baseDieselPrice`: TN 92.41, KA 91.14, AP 95.69, KL 96.16, PY 84.48, TS 92.44); local defaults fill missing cells from the attached Nov-2025 through Sep-2026 snapshot and are replaced by refreshed source data, except the two Feb-2026 cells marked manual; PUT `{ cells }` for manual edits, POST sync to refresh now |
| GET/PUT/POST | `/rate-tables[/:id]`, `/rate-tables/:id/bases`, `/rate-tables/:id/cells`, `/rate-tables/recalculate` | (super_admin) Rate/KM/Ton tables per state and tonnage class - ids `<state>-18mt` / `<state>-21mt` for TN (Tamil Nadu), KA (Karnataka), AP (Andhra Pradesh), KL (Kerala), PY (Pondicherry), TS (Telangana) - calculated from the average diesel price (diesel change / (km-per-litre x tonnage): 3.2 x 18 = 57.6 for 18MT, 3.0 x 21 = 63 for 21MT): Price 1 paise = this month minus previous month diesel; Price Escalation = this month minus the state's Dec-2024 diesel (the first column of the Average Diesel Price table, pre-filled with the base diesel price); KM bands = Base + Price Escalation x band midpoint (0~50 -> 25, 51~100 -> 75.5, ...); 451 rows = Base + Price Escalation; band / 451 rows recalculate only when \|Price 1 paise\| >= 0.01, otherwise the previous month's value is carried; the Price rows are displayed to 2 dp but used at full precision (151~200 with diesel 95.22 vs 92.41 = 1049.8361 + 2.81 / 57.6 x 175.5 = 1058.3978); Trip Income picks the state from the suffix of the KM table's corporation (IOC-TN, BPC-TN -> TN; ...) and the tonnage class from the loading weight (<= 18 t -> 18MT, else 21MT); PUT `{ bases }` edits the Base column, PUT `{ cells: { row: { month: value \| null } } }` sets/clears manual month values that replace the calculated figure; POST `/rate-tables/recalculate` ("Recalculate all tables" button above the cards) clears every manual month value in every table so each cell shows the calculated figure again (Base edits are kept) and returns the refreshed list. Contract years 4 and 5 (Sep-2028 and Sep-2029) revise every row's Base by 3.5%: new Base = R + (R - F) x 0.035 with R = the row's August value and F = average KM x August diesel / (km-per-litre x tonnage) (average KM = band midpoint, e.g. 0~50 -> 25; 1 for the 451 rows); from that month Price Escalation is measured against the August diesel price and the usual calculation continues on the new Base (`RATE_TABLE_BASE_REVISIONS` in `backend/src/config/constants.js`) |
| GET/POST | `/customers` | (super_admin) list / onboard customer + admin login; GET includes the customer admin username; POST accepts optional `gstRegistered` boolean (defaults to false) |
| GET/PATCH/DELETE | `/customers/:id` | customer detail / update / delete; PATCH supports customer address/GST status and admin username/password |
| GET | `/customers/:id/income?month=YYYY-MM` | (admins) Monthly Income: every unloading in the month, split by the vehicle's corporation (IOC, BPC, HPC, ...), then by billing period (IOC / HPC: 1-15 and 16-month end as separate blocks; others once) and then by the route's state from the KM table corporation (IOC-TN -> TN, BPC-KA -> KA, ...) - a trip's Load leg by its Unloading date, a diverted trip's Divert leg by its Divert date; Trip Income uses loading weight and its corresponding tonnage class, shortage (max(0, loading weight - unloading weight - 40 kg) x configured Rs/Kg, reported once on the Load leg), TDS (2%), Diesel ((income - TDS) x 40%) and Amount ((income - TDS) x 60% - shortage); the month cut-off follows the vehicle's corporation (IOC / HPC: calendar month; BPC: up to the 5th of the next month); defaults to last month, future months rejected |
| POST | `/customers/:id/vehicles` | add a vehicle - `{ vehicleNumber, corporation }` (corporation: IOC, BPC, HPC, Total Gas, Super Gas; also editable via PATCH `/vehicles/:id`) |
| POST/PATCH/DELETE | `/customers/:id/users[/:userId]` | driver logins |
| GET | `/customers/:id/users/:userId/salary?month=YYYY-MM` | monthly salary breakdown |
| GET | `/customers/:id/users/:userId/monthly-summary` | salary PDF |
| GET | `/vehicles` | vehicles visible to the current user |
| PATCH | `/vehicles/:id/document-reminders` | RC/insurance/permit expiry dates |
| GET/POST | `/vehicles/:id/trips` | list / start trips (`startOdometerKm` is optional) |
| GET/DELETE | `/trips/:id` | trip detail (with settlement; `tripIncome` KM/income breakdown for admins - routes missing from the KM table use Manual KM x 2 and the corporation with the most KM-table routes from the loading location); customer admins and super admins can edit trip entries within 60 days of the trip's date (India time); customer admins and super admins can delete trip history |
| POST/PATCH/DELETE | `/trips/:id/advances[/:i]` | driver advances |
| POST/PATCH/DELETE | `/trips/:id/diesel[/:i]` | multipart: volume (> 5 L), total (> Rs 50 / L), odometer, photo, `lat`/`lng` (required) |
| POST/PATCH | `/trips/:id/rto[/:i]` | multipart: amount, date, photo |
| POST/PATCH/DELETE | `/trips/:id/other-expenses[/:i]` | multipart: description, amount, date, photo |
| PATCH | `/trips/:id/loading` · `/unloading` · `/turn` · `/unloading-turn` | trip stages (`/unloading` requires `unloadingWeightTons` > 0; it shows route-table Trip KM values and requires one-way Manual KM Load/Divert entries when their route defaults are missing; it accepts a per-trip round-trip load KM override for driver salary and requires a Load Turn return KM from the table or a manual one-way value when no table default exists) |
| POST | `/trips/:id/close` | close (settle) a trip |
| GET / POST | `/trips/:id/report` · `/send-report` | settlement PDF / email it |
| GET/POST/PATCH/DELETE | `/leaves[/:id]` | driver leave entries |
| GET/POST/PATCH/DELETE | `/vehicle-expenses[/:id]` | (admins) vehicle running costs; JSON or multipart with an optional `photo` receipt (PATCH `removePhoto: true` clears it) |
| GET/POST | `/diesel-verifications?vehicleId=&month=YYYY-MM` | (admins) list customer-wide statements or upload a monthly PDF / Excel `.xls` or `.xlsx` / CSV statement; exact duplicate file contents are rejected; spreadsheet dates accept `Date`, `Settlement Date`, `Transaction Date`, or `Txn Date`; quantity headers accept `Diesel (litres)`, `Diesel Quantity`, `Quantity`, `Volume(Ltr.)`, or `Product Volume / Quantity (Litres)` (the first quantity column is used; Rate and Price columns are ignored); vehicle headers accept `Vehicle No./Card Identifier`; PDFs must contain selectable text |
| GET/DELETE | `/diesel-verifications/:id/file` · `/diesel-verifications/:id` | (admins) download or delete an uploaded statement |
| GET/POST | `/advance-verifications?vehicleId=&month=YYYY-MM` | (admins) list customer-wide statements or upload a monthly PDF / Excel `.xls` or `.xlsx` / CSV statement; requires a Date (or Transaction/Settlement/Txn Date) column and an Amount, Advance, Debit, or Withdrawal column; Vehicle Number or Licence Plate No is optional and matched using its last four digits, or Driver Mobile Number can be used as an alternative; exact duplicate file contents are rejected |
| GET/DELETE | `/advance-verifications/:id/file` · `/advance-verifications/:id` | (admins) download or delete an uploaded statement |
| GET/POST | `/toll-charge-calculations` | (admins) GET query `vehicleId` and `month=YYYY-MM` lists customer-wide saved statements; POST multipart `file`, `vehicleId`, and `month` uploads and parses a PDF / Excel `.xls` or `.xlsx` / CSV statement for use across the customer's vehicles (Date, Toll Reader Time, or Txn Time column plus Amount, Amount(DR), or Debit; Vehicle No. or Licence Plate No identifies the vehicle; the plaza name is read from the Plaza/Toll Name or `otherPartyName` column); CREDIT (refund/chargeback) rows are skipped in Excel and PDF statements; rows without a vehicle number remain assigned to the upload vehicle; exact duplicate file contents are rejected; saved statements are reparsed automatically when the toll parser version changes (`TOLL_RECORDS_PARSER_VERSION` in `tollChargeCalculationController.js`) |
| GET/DELETE | `/toll-charge-calculations/:id/file` · `/toll-charge-calculations/:id` | (admins) download or delete a saved toll statement |

The admin dashboard includes vehicle/month Diesel Verification and Advance Verification sections, plus Toll Charge Calculation. Diesel and advance statements can contain records for multiple vehicles belonging to the same customer; admins can select a saved statement to download, delete, or calculate against trip entries, and each calculation uses only the selected statement. Advance rows can match by the vehicle number's last four digits or the assigned driver's mobile number, while rows without either belong to the vehicle selected at upload. Toll statements are shared across all vehicles belonging to the customer for the report month; rows with vehicle numbers are matched to the respective vehicle, and rows without a number remain assigned to the vehicle selected at upload. Exact duplicate file contents are rejected. Toll Charge Calculation combines all saved statements for the report month and includes previous-month statements for trip interval coverage. Diesel statement litres and DEF amounts are matched to trips by a fuel window: each trip counts statement rows from the previous trip's Load Turn date (inclusive; the first trip starts at the earliest statement date) through the day before the next trip starts (its Turn date, or the next trip's loading date). The latest trip has no next trip, so it takes every statement row filled since its start, including while it is still running. Diesel and DEF trips are listed under the month of their latest activity date, so running trips appear in the month they are active. Advance statement amounts are still compared over the inclusive calendar-date interval from the previous trip's Load Turn through the day before the current trip's Load Turn, and trips are assigned to salary months once they are ready (`pending_close`, `closed`, or turned). Toll Reader charges are matched by vehicle and summed per trip for the selected vehicle and report month from the previous trip's Load Turn timestamp (inclusive) up to the current trip's Load Turn timestamp (exclusive); the vehicle's first recorded trip starts at its earliest dated toll record. For Toll Reader statements containing both Toll Reader Time and Txn Time, Toll Reader Time is used, and statement rows need not be chronological. Toll timestamps without an explicit timezone are interpreted as India Standard Time (IST). Toll statements accept Date, Toll Reader Time, Transaction Date Time, or Txn Time columns with an Amount, Amount(DR), or Debit column, are saved for download or deletion, and do not change driver or trip data. Advance spreadsheets support Date/Transaction Date/Settlement Date/Txn Date and Amount/Advance/Advance Amount/Withdrawal/Debit/Amount(DR) headers; when a spreadsheet has a Narration (or Description/Particulars/Transaction Details/Remarks) column, only rows whose narration contains the word ADVANCE are kept, so other debits such as ADBLUE, salary, or bills are ignored. PDFs must have selectable text with a Date and Amount, Debit, or Withdrawal column.

The Diesel, Advance and Toll verification tables each end with a **Total** row that sums the visible rows, so the combined value across CSV, Excel and PDF statements is shown in one place.

## 7. Deployment

See **[DEPLOYMENT.md](DEPLOYMENT.md)** — a checklist covering Render
(backend), Vercel (website), Cloudinary (photos), Expo EAS (Android/iOS
builds) and the Google Play listing, including every environment variable.
