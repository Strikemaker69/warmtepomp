# Heat pump dashboard for Viessmann ViCare

A free, private dashboard for your Viessmann heat pump. It shows how efficiently your heat pump runs (COP), how much electricity it uses, when the electric backup heater switches on, and how temperatures change over days, weeks and months. It keeps the full history for you. In the ViCare app those analyses are a paid extra.

- **Collects data in the cloud every 10 minutes**, so history keeps growing even when your computer is off.
- **Works on your phone as an app** (add it to your home screen).
- **Sends push notifications** when the electric heater switches on, when the heat pump reports a fault, or when data collection stops.
- **Tells you whether the COP is good**, taking the outside temperature and your type of heating into account.
- **Optional weekly analysis** with practical tips for your ViCare settings, written by AI (Claude).
- **Read-only:** it never changes anything on your heat pump. You keep using the ViCare app for that.
- **Your data stays yours:** it lives in your own Supabase database. Nobody else, including the author of this project, can see it.

The dashboard, notifications and weekly analysis are in **English, Dutch and German** (switch with the NL/DE/EN button). A built-in guide explains what a good COP is for your outside temperature, with floor heating, radiators or a mix of both.

> This is a community project. It is not made by, affiliated with, or supported by Viessmann.

**Free to use.** If it saves you the ViCare subscription or helps you tune your heat pump, a small coffee is much appreciated:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-support%20this%20project-FFDD00?logo=buymeacoffee&logoColor=000000)](https://buymeacoffee.com/daanmarcus)

## Screenshots

*Screenshots use example data.*

![Dashboard overview: heating COP with rating, hot water COP, monthly COP, backup heater use, weekly review and current values](docs/screenshots/overview.png)

<p>
  <img src="docs/screenshots/phone-light.png" alt="Dashboard on a phone in light mode" width="260">
  &nbsp;
  <img src="docs/screenshots/phone-dark.png" alt="Dashboard on a phone in dark mode" width="260">
</p>

**What is a good COP?** Guide values per outside temperature for floor heating, radiators or a mix:

![Guide with COP guide values per outside temperature](docs/screenshots/cop-guide.png)

**Charts:** electricity use, backup heater, COP per day, COP against outside temperature with the normal range, and temperature and power history:

![Charts per day and history](docs/screenshots/charts.png)

---

## What it costs

Everything runs on free plans. You only pay if you turn on the optional weekly AI analysis.

| Service | What it does here | Cost |
|---|---|---|
| [Viessmann developer portal](https://app.developer.viessmann-climatesolutions.com/) | Lets this project read your heat pump data | Free ("Basic" plan) |
| [Supabase](https://supabase.com/) | Database, data collection every 10 minutes, login, notifications | Free plan |
| [Vercel](https://vercel.com/) | Hosts the dashboard website | Free plan ("Hobby", for personal use) |
| [GitHub](https://github.com/) | Holds your copy of the code, which Vercel deploys | Free |
| [Anthropic](https://console.anthropic.com/) (optional) | Weekly analysis with tips | Pay as you go, roughly a few cents per week |

Good to know about the free plans:

- **Viessmann** allows about 1,450 data requests per day on the free plan. This project uses about 300, so there is plenty left. If you also use Home Assistant or another tool with ViCare, they may share that limit.
- **Supabase** pauses a free project after a week without activity. The data collection every 10 minutes normally keeps it awake. If it ever does get paused, open your project on supabase.com and click **Restore**. Your data is kept.
- **Supabase** sends login emails on the free plan only to the email address of your Supabase account, and only a few per hour. So use that same address to log in to the dashboard.

---

## What you need

- A **Viessmann heat pump that is connected to the ViCare app** (you can see live data in the app). Tested with a Vitocal 252-A; other Viessmann heat pumps that ViCare supports should work too. A tile shows "–" when your model does not report that value.
- Your **ViCare login** (email and password).
- A **computer** (Windows, Mac or Linux) for the one-time setup. Takes about 30 minutes.
- Free accounts at **GitHub**, **Supabase** and **Vercel**. You create them along the way.

---

## Step 1. Install Node.js

Node.js runs the setup script on your computer.

1. Go to [nodejs.org](https://nodejs.org/) and download the **LTS** version (version 24 or newer).
2. Install it with the default options.

## Step 2. Download this project

1. On this GitHub page, click the green **Code** button, then **Download ZIP**.
2. Unzip the file somewhere you can find it, for example in your Documents folder.

## Step 3. Get your Viessmann Client ID

This gives the project permission to read your heat pump data.

1. Go to the [Viessmann developer portal](https://app.developer.viessmann-climatesolutions.com/) and log in with **your ViCare email and password**.
2. Open **Clients** and click **Add** (or "Add client").
3. Fill in:
   - **Name:** anything, for example `Heat pump dashboard`.
   - **Google reCAPTCHA:** **off** (disabled).
   - **Redirect URI:** `http://localhost:4200/` (exactly this, including the `/` at the end).
4. Save. Copy the **Client ID** (a long string of letters and numbers). You need it in step 5.

A new client can take **up to an hour** to start working. Do the next steps in the meantime.

## Step 4. Create a Supabase project

1. Create a free account at [supabase.com](https://supabase.com/). **Remember which email address you use:** you will log in to the dashboard with that same address.
2. Click **New project**.
   - **Name:** anything, for example `heatpump`.
   - **Database password:** click **Generate a password** and save it somewhere safe. The setup does not need it, but Supabase asks for it.
   - **Region:** the one closest to you.
   - **Plan:** Free.
3. Wait until the project is ready (about a minute).
4. Find your **project reference**. It is in the browser address bar: `supabase.com/dashboard/project/`**`abcdefghijklmnop`**. You can also find it under **Project Settings → General → Project ID**. Copy it.

## Step 5. Fill in your settings

1. Open the project folder from step 2.
2. Make a copy of the file **`.env.example`** and name the copy **`.env`** (just `.env`, nothing before the dot).
   - Windows hides file extensions by default. In File Explorer, enable **View → Show → File name extensions** to rename it correctly.
   - On a Mac, files starting with a dot are hidden. Press **Cmd + Shift + .** in Finder to show them.
3. Open `.env` in a text editor (Notepad, TextEdit) and fill in the three **REQUIRED** values:

```ini
VICARE_CLIENT_ID=the Client ID from step 3
SUPABASE_PROJECT_REF=the project reference from step 4
LOGIN_EMAIL=the email address of your Supabase account
```

Leave everything else empty for now. Save the file.

What each setting means:

| Setting | Required | What to fill in |
|---|---|---|
| `VICARE_CLIENT_ID` | Yes | Client ID from the Viessmann developer portal (step 3) |
| `SUPABASE_PROJECT_REF` | Yes | Your Supabase project reference (step 4) |
| `LOGIN_EMAIL` | Yes | Email address you log in to the dashboard with. On the free plan: your Supabase account email |
| `SITE_URL` | After step 7 | Address of your dashboard on Vercel, for example `https://my-heatpump.vercel.app` |
| `ANTHROPIC_API_KEY` | No | Turns on the weekly AI analysis (see [Optional: weekly analysis](#optional-weekly-analysis-with-tips)) |
| `HEATPUMP_DESCRIPTION` | No | A sentence about your installation, so the weekly tips are more specific |
| `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | — | Filled in automatically by the setup. Leave empty. |

> **Keep `.env` private.** It contains keys to your database and heat pump account. Never share it or upload it anywhere.

## Step 6. Run the setup

1. Open a terminal **in the project folder**:
   - **Windows:** in File Explorer, right-click the project folder and choose **Open in Terminal**.
   - **Mac:** open **Terminal**, type `cd ` (with a space), drag the project folder into the window and press Enter.
2. Run:

```sh
npm run setup
```

The setup takes a few minutes and walks through 9 steps. Two times your browser opens:

- **Supabase login:** press Enter when asked, log in, and return to the terminal.
- **ViCare login:** log in with your ViCare email and password. When the page says "Logged in", close it.

When it finishes, it shows three lines like these. You need them in the next step:

```ini
NEXT_PUBLIC_SUPABASE_URL=https://abcdefghijklmnop.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
NEXT_PUBLIC_VAPID_PUBLIC_KEY=B...
```

Your heat pump data is now being collected every 10 minutes.

If a step fails, read the message, fix the problem, and run `npm run setup` again. It is safe to run as often as you like.

## Step 7. Put the dashboard online with Vercel

1. Click this button:

   [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FStrikemaker69%2Fwarmtepomp&root-directory=web&project-name=heatpump-dashboard&repository-name=heatpump-dashboard&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,NEXT_PUBLIC_VAPID_PUBLIC_KEY&envDescription=Paste%20the%20three%20values%20that%20npm%20run%20setup%20printed%20at%20the%20end.)

2. Sign up or log in with your **GitHub** account (create one at [github.com](https://github.com/) if needed). Vercel makes your own copy of this code on your GitHub account.
3. Vercel asks for three **Environment Variables**. Paste the three values from the end of step 6, one per field.
4. Click **Deploy** and wait about two minutes.
5. Copy the address of your dashboard, for example `https://heatpump-dashboard-abc.vercel.app`. You find it on the Vercel project page under **Domains**.

## Step 8. Connect the dashboard to the login

1. Open `.env` again and fill in the address from step 7, **without** a `/` at the end:

```ini
SITE_URL=https://heatpump-dashboard-abc.vercel.app
```

2. Run the setup once more:

```sh
npm run setup
```

## Step 9. Open your dashboard

1. Open your dashboard address and enter your `LOGIN_EMAIL`.
2. You receive an email with a 6-digit code. Type it in. (Check your spam folder if it does not arrive.)
3. **On your phone**, add it to your home screen:
   - **iPhone:** open the address in Safari, tap **Share → Add to Home Screen**.
   - **Android:** open it in Chrome, tap **⋮ → Install app** (or "Add to Home screen").
4. To get notifications, open the app from your home screen and tap **Turn on notifications** in the **Messages** section. On an iPhone this only works from the home-screen app (iOS 16.4 or newer).
5. Under **Efficiency**, open **What is a good COP?** and choose **Floor heating**, **Radiators** or **Mixed** (both in one house). The rating on the COP tile and the grey band in the chart use this choice.

The first charts fill up after a few hours. Daily totals and COP per day appear from the next day.

---

## Optional: weekly analysis with tips

Every Monday morning the dashboard can write a short review of the past week, with up to three concrete tips for settings you can change yourself in the ViCare app (heating curve, temperatures, hot water). It uses Claude by Anthropic.

1. Create an account at [console.anthropic.com](https://console.anthropic.com/) and add a small amount of credit (the minimum is enough for a long time).
2. Create an API key under **API Keys**.
3. Put it in `.env`:

```ini
ANTHROPIC_API_KEY=sk-ant-...
HEATPUMP_DESCRIPTION=a Viessmann Vitocal 250-A air-to-water heat pump with floor heating and a 200 l hot water cylinder
```

`HEATPUMP_DESCRIPTION` is optional but makes the tips more specific.

4. Run `npm run setup` again.

The first analysis appears the next Monday. Without a key, the rest of the dashboard works the same.

---

## Troubleshooting

| Problem | What to do |
|---|---|
| ViCare login says the client is unknown or the redirect URI is invalid | Check that the redirect URI in the developer portal is exactly `http://localhost:4200/` and reCAPTCHA is off. A new client can take up to an hour to work. |
| You get a notification that data collection stopped, or the dashboard shows old data | The ViCare login has expired (rare). Run `npm run relogin` in the project folder and log in again. |
| No login email arrives | Check your spam folder. On the free Supabase plan, `LOGIN_EMAIL` must be the email of your Supabase account, and only a few emails per hour are sent. Wait and try again. |
| The login link in the email opens the wrong website | `SITE_URL` in `.env` is empty or wrong. Fix it and run `npm run setup` again. |
| Dashboard shows "Could not load data" | Your Supabase project may be paused. Open it on supabase.com and click **Restore**. |
| Some tiles show "–" | Your heat pump model does not report that value through ViCare. Run `npm run snapshot` to see everything your heat pump reports. |
| `npm` is not recognized | Node.js is not installed, or the terminal was open during installation. Close the terminal, open a new one and try again. |
| Port 4200 is in use during the ViCare login | Close other programs that might use it, or restart your computer, and run the command again. |

---

## How it works

```
Heat pump ──▶ Viessmann cloud ──▶ Supabase (every 10 min) ──▶ Dashboard on Vercel
                                     │                            ▲
                                     ├── database with history ───┘
                                     ├── push notifications to your phone
                                     └── weekly analysis (optional, Claude)
```

| Folder | Contents |
|---|---|
| `supabase/migrations/` | Database tables and the schedules (every 10 minutes, and Mondays 07:00 UTC) |
| `supabase/functions/record/` | Collects data from ViCare, stores it and sends notifications |
| `supabase/functions/weekly-tips/` | Writes the weekly analysis |
| `web/` | The dashboard (Next.js), hosted on Vercel |
| `src/` | Scripts for your computer: setup, ViCare login, and a data snapshot |

Commands, run in the project folder:

| Command | What it does |
|---|---|
| `npm run setup` | Sets up or updates everything in Supabase. Safe to run again. |
| `npm run relogin` | Logs in to ViCare again and sends the new login to Supabase |
| `npm run snapshot` | Prints everything your heat pump reports right now, and saves it in `data/` |

### Updating to a newer version

Vercel deployed your own copy of this code on GitHub. To get improvements later:

1. Download the new version of this project (step 2) and copy your `.env` and `.tokens.json` from the old folder into the new one.
2. Run `npm run setup` to update the database and cloud functions.
3. Upload the changed files to your own copy on GitHub (on its page: **Add file → Upload files**). Vercel then updates the dashboard automatically.

---

## Support

This project is free and maintained in spare time. If it is useful to you, consider [buying me a coffee](https://buymeacoffee.com/daanmarcus). Thank you!

Found a bug or have an idea? Open an issue on GitHub.

## License

[GNU General Public License v3.0](LICENSE). You may use, change and share this project. If you share a changed version, it must also be open source under the same license.
