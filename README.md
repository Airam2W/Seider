<p align="center">
  <img src="frontend/public/largeLogo.png" alt="Seider logo" width="480">
</p>

<h1 align="center">Seider</h1>

<p align="center">
  A thoughtful, privacy-conscious way to keep track of your everyday finances.
</p>

<p align="center">
  <a href="https://airam2w.github.io/Seider/"><strong>Explore the live project</strong></a>
</p>

---

## About Seider

Seider is a personal finance app for organizing income and expenses, keeping useful context with each entry, and making everyday money patterns easier to understand. Its timeline brings financial activity together in one place, while optional tools help people review spending and explore possible outcomes.

Seider is designed as an organizer and reflection tool. It is not a bank, investment platform, or source of financial advice.

## What you can do

- **Keep a financial timeline:** Record income and expenses with dates, categories, subcategories, notes, and receipts.
- **Make it your own:** Choose a preferred currency, organize entries with custom categories, and adjust personal preferences.
- **Find and understand activity:** Search entries, review spending insights, and compare financial periods.
- **Explore possibilities:** Request short-term projections based on past activity. Forecasts are estimates, depend on available history, and are never added to the timeline automatically.
- **Work with reports:** Download a PDF summary or email it to your account address.
- **Use Seider your way:** Switch between four interface languages, light and dark themes, and hide amounts on screen.

### A typical journey

1. Create an account and choose a preferred language and theme.
2. Complete a short setup by selecting a currency, a financial goal, and how you found Seider.
3. Add income and expenses to your timeline.
4. Return to your records to search, compare periods, explore insights, or prepare a report.

## The Timeline and your Entries

The **Timeline** is Seider's main workspace. It arranges saved Entries by date, so everyday activity can be reviewed as a continuing record rather than as a list of disconnected totals. Each saved item can be expanded to see its details, edited, or deleted. A quick total of recorded Entries is shown, converting them to the selected currency where a saved rate is available. Amounts can also be hidden on screen.

An **Entry** is a record for one date. It can contain one or more category groups, each with subcategory lines for income, expenses, or both. For example, one Entry could group grocery and transport expenses alongside income received that day. Seider calculates line and Entry totals as you work.

Entries can also include:

- Optional notes with simple rich-text formatting.
- A receipt attachment, such as an image or PDF, on a line.
- Currency conversion for a line, using a historical rate for the Entry date when available.

Categories and subcategories can be created to reflect the way you prefer to organize your finances. Existing Entries can be reopened to update their details or attachments.

## Smart Tools

Seider's Smart Tools help you explore your saved activity from different angles. They are optional ways to review your own records, not financial recommendations.

### Spending Insights

Choose a time window of **7, 30, 90, or 365 days**, or review all available history. Spending Insights summarizes expenses, income, and net activity, and can show the average and largest expense, the leading categories, and changes from the previous period. A trend view can be narrowed to a category or subcategory, with totals grouped by day, week, month, or year depending on the selected range.

### Period Comparison

Compare the current week, month, or year with the previous one. Choose whether to compare the current elapsed period with the matching elapsed span or with the full previous period, then review income, expenses, and net activity. Category and subcategory breakdowns and historical charts help show where the difference came from.

### Search Entries

Search your own Entries by words in notes, date range, amount range, income/expense type, and selected categories or subcategories. Results can be sorted by newest, oldest, highest amount, or lowest amount; they can also be opened for editing.

### Future Insights

Explore possible activity for **today, tomorrow, the next 7 days, or the next 30 days**. Seider looks for patterns in your recorded history and displays projected income, expenses, categories, and totals. The method depends on how much usable history is available, and Seider explains when there is not enough information to create a forecast.

These are estimates, not promises or calibrated probabilities. Some records may be excluded when exchange-rate information is missing. A projection is only shown in the tool; it is not saved to your Timeline or treated as a real transaction.

### Currency Exchange

Convert an amount between supported currencies using current provider-supplied exchange rates. The tool shows when rates were last updated and can use its locally cached rates when a refresh is unavailable. You can also convert an amount while creating an Entry; that conversion uses the Entry date when historical rates are available.

Exchange rates are indicative and may differ from rates offered by a bank, card issuer, or other provider.

## Reports

The **Timeline Report** can include all saved Entries or a date range you choose. It lists dates, categories and subcategories, income and expense amounts, Entry totals, and any notes. Reports use the selected interface language and preserve the currency of each Entry.

Spending Insights and Period Comparison can also prepare reports for the information shown in those tools. Seider can either generate a **PDF download** or send the PDF to the email address on your account through its Gmail-backed email service. Report actions are unavailable while amounts are hidden on screen.

## Languages and currencies

The interface and generated reports are available in **English, Spanish, Japanese, and Korean**.

Seider currently supports **USD, AUD, CAD, CHF, CNY, EUR, GBP, JPY, KRW, MXN, NZD, and SEK** for account preferences and financial activity. Exchange-rate data is retrieved from external providers when needed.

## How the project works

The browser app sends requests to Seider's Django API. Django manages accounts and financial records, and coordinates with two supporting services: one for forecasts and one for support messages and email reports.

```text
React web app
     |
     v
Django API ---- PostgreSQL database
     |
     +---------- FastAPI forecast service
     |
     +---------- Flask email and PDF service
```

The forecast and email services are called by Django; the browser does not call them directly. The forecasting service receives the history needed for a calculation and has no database connection of its own. The email service prepares support messages and PDF reports for delivery.

## Technology

| Area | Technologies |
| --- | --- |
| Web app | React, JavaScript, Vite, CSS |
| Main API | Python, Django, Django REST Framework |
| Data storage | PostgreSQL; SQLite in automated Django tests |
| Forecasting | FastAPI, pandas, NumPy, and scikit-learn |
| Email and reports | Flask, Gmail integration, and ReportLab for PDFs |
| Data protection | Python `cryptography`, per-user data keys, and encrypted database fields |
| Quality checks | Vitest and React Testing Library; Python unit and Django tests; GitHub Actions |
| Hosting workflow | GitHub Pages for the web app; backend services are deployed separately |

## Privacy and security

Financial information deserves careful handling. Seider's current implementation includes several protections:

- **Sensitive fields are encrypted before database storage.** The app uses a separate, randomly generated data key for each user. That key is protected with a key derived from the user's password.
- **Authenticated requests use a protected session cookie.** The cookie is HttpOnly, and production settings enable Secure cookies. Django also checks request origins and CSRF protection for relevant requests.
- **Accounts and requests have safeguards.** Password validation is enabled, sign-in and account creation are rate-limited, and data access is scoped to the signed-in user.
- **Internal service requests are authenticated.** Django signs requests sent to the forecast and email services; those services are not intended to be public browser APIs.
- **Account controls are available.** Users can delete entries or request account deletion from the app.

**Important limitation:** This is application-level encryption, not end-to-end encryption. Seider's backend must decrypt authorized data to display it and provide features such as search, analytics, and forecasts. For a forecast, Django sends the necessary history to the separate forecasting service for processing. Do not treat the current implementation as an independently audited security guarantee; deployment configuration, service providers, and operational practices also matter.

## Project structure

```text
Seider/
|-- frontend/                 React app, translations, and UI tests
|   |-- public/               Logos and static assets
|   `-- src/
|       |-- components/       Shared interface components
|       |-- locales/          English, Spanish, Japanese, and Korean
|       `-- pages/            Home, onboarding, timeline, tools, and dialogs
|-- backend/
|   |-- db/                   Django API, data models, and API tests
|   |-- future/               Forecasting API and prediction tests
|   `-- gmail/                Support email, PDF reports, and tests
|-- old/                      Earlier version of the frontend
|-- .github/workflows/        Test and deployment automation
|-- README.md
`-- TESTING.md                Test commands and coverage notes
```

## Development and testing

The web app uses Node.js and npm. Each Python service has its own `requirements.txt` and can be installed in a separate virtual environment. Running the complete application locally also requires the backend configuration and service settings; see the service-specific READMEs before setting those up.

To run the frontend locally:

```powershell
cd frontend
npm ci
npm run dev
```

Run the available test suites from the repository root:

| Part | Commands |
| --- | --- |
| React app | `cd frontend` then `npm test -- --run` |
| Django API | `cd backend/db` then `python manage.py test` |
| Forecast service | `cd backend/future` then `python -m unittest discover -s tests -v` |
| Email and PDF service | `cd backend/gmail` then `python -m unittest discover -s tests -v` |

For details about what the tests do and do not cover, read [TESTING.md](./TESTING.md). The GitHub Actions workflow runs these checks for changes to `main` and publishes the frontend to GitHub Pages after successful checks on non-pull-request builds.
