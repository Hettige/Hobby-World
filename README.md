# Hobby World — point of sale and online store

A web system for a small shop that sells radio-controlled toys, drones and their spare parts: billing, stock, warranty,
daily cash closing, reports and a public store. Customers reserve items and pay at the shop, or pay by bank transfer and
have them delivered.

**Stack:** React · TypeScript · Express · Node.js · MySQL

This is my NIBM degree second-year final assignment (2018.1). It rebuilds the original *Hobby World* desktop system
(C# .NET), a group project by Pure View Software Development Group. It is a student project; the shop details,
products, prices and bills in it are sample data.

![Online store](docs/store.jpg)

## Features

- **Till:** pick or scan items, serial number and warranty per line, discount, cash balance
- **Bills and warranty slips:** printed or PDF, and emailed to the customer with the PDF attached
- **Stock:** categories, picture galleries (resized to WebP on upload), product details, second-hand items with seller details, stock movements with reasons, low-stock alerts
- **Online store:** catalogue with search and filters, product pages with galleries and reviews, basket, order tracking
- **Buying:** reserve and collect, or transfer to the shop account, send the slip on WhatsApp and receive by courier
- **Reviews:** published after the owner approves them; marked "Bought here" when the phone number matches a bill
- **Warranty check** by bill number, mobile number, serial number
- **Day close** with counted cash and the difference
- **Dashboard and reports:** sales, best sellers, stock, low stock, daily closings and profit, as PDF, Excel or CSV
- **Notifications and email:** new orders and stock warnings; customers are emailed about orders when SMTP is set
- **Roles:** the owner manages prices, stock, staff and settings; cashiers sell and close the day

| Product page | Buying and delivery |
| --- | --- |
| ![Product page](docs/product.jpg) | ![Checkout](docs/checkout.jpg) |

| Staff dashboard | Bill and warranty slip |
| --- | --- |
| ![Dashboard](docs/dashboard.jpg) | ![Bill](docs/bill.jpg) |

## Try it (Windows)

1. Install [Node.js](https://nodejs.org) 24 or later.
2. Install MySQL 8 — the easiest way is [WampServer](https://www.wampserver.com/en/). Start it and wait until it is running.
3. Download this project (green **Code** button → **Download ZIP**) and extract it.
4. Double-click `start.bat`. The first run installs the packages, so it needs an internet connection.
5. The store opens at http://localhost:4001. The staff area is at http://localhost:4001/staff.

The database `hobby_world` is created automatically with sample data, including
an obviously fake bank account and WhatsApp number. Replace them under *Shop settings* before taking orders. The default settings expect MySQL user `root`
with no password on port 3306; if yours differ, edit `.env` (created on first run) and start again.

On macOS or Linux: `cp .env.example .env`, then `npm install`, `npm run build`, `npm start`.

## Demo accounts

Both use the password `Demo@1234`.

| Username | Role |
| --- | --- |
| owner | Owner |
| cashier | Cashier |

For local demonstration only. For real use, set `DEMO_DATA=0` in `.env` **before the first start**: only `owner`
is created, it must change its password at first sign-in, and no sample products or bills are added.

### Things to try

1. In the store, open an item, add it to the basket and reserve it. Note the order code.
2. Sign in as `cashier`, open *Online orders*, then *Collect and pay*.
3. Search the customer's mobile number under *Warranty*.
4. Sign in as `owner` and download the sales report as PDF.

## Email setup (optional)

Email is off until you give the application a mail account. Without it everything else works, and staff still get
in-app notifications.

1. Open the `.env` file in the project folder with Notepad. `start.bat` creates it on the first run.
2. Fill in your mail account. This is a Gmail example:

   ```ini
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=yourshop@gmail.com
   SMTP_PASSWORD=your-16-letter-app-password
   MAIL_FROM=yourshop@gmail.com
   APP_URL=http://localhost:4001
   ```

3. Gmail needs an [app password](https://myaccount.google.com/apppasswords), not your normal password. Turn on
   2-Step Verification first. Other providers give you their own host, port and password.
4. Restart the application (close the window and run `start.bat` again).
5. Sign in as `owner`, add your email under *My account*, then press **Send me a test** under *Settings*.
   If it fails, the error is listed on the same page.

On a hosted server, set `APP_URL` to your own `https://` address so that the links in emails work.
Some hosting providers block outgoing SMTP ports, so always send a test. Never commit or share your `.env` file.

| Who | Is emailed when |
| --- | --- |
| Customer, if they gave an address | they place an order, their transfer is confirmed, the order is ready or sent, and on sale (receipt with a PDF bill and warranty slip) |
| Staff, if their account has an address | there is a new online order, an item is low or out of stock, or (owner) a review is waiting |

## Development

- `npm run dev:api` and `npm run dev:web` — live reload (web on http://localhost:5173)
- `npm run typecheck`
- `npm test` — API tests; needs MySQL running, uses a throw-away `hobby_world_test` database

## Hosting on a server

1. Install Node.js 24 and MySQL 8, and create a MySQL user for this application only.
2. Copy the project without `node_modules`, `.env` and `uploads`, then run `npm install` and `npm run build`.
3. Create `.env` with the database user, `DEMO_DATA=0`, `APP_URL=https://your-address` and the `SMTP_*` values
   (see *Email setup*).
4. Put an HTTPS reverse proxy (Caddy, nginx or IIS) in front of `http://127.0.0.1:4001`.
5. Keep `npm start` running as a service, and back up the database and the `uploads` folder.
6. Enter the real shop name, address, phone, bank account, WhatsApp number and delivery fee under *Shop settings*.

## Limits

- The PDF bill and PDF reports print Latin text only. Use *Print bill* for a footer in Sinhala or Tamil.
- There is no card payment online. Staff check each bank transfer themselves before sending a parcel.

## Sample photos

The product photos are illustrations from Wikimedia Commons, resized. Authors and licences are listed in
[server/demo-images/CREDITS.md](server/demo-images/CREDITS.md) and shown on each product page.
