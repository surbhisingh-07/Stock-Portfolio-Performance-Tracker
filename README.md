# Stock Portfolio Performance Tracker

A complete, modular, beginner-friendly **command-line Stock Portfolio Performance Tracker** built in Python 3 as **Task 2 of the Datheon Python Programming Internship**.

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/surbhisingh-07/Stock-Portfolio-Performance-Tracker)

### Quick Links
- **Live Web App (GitHub Pages):** [surbhisingh-07.github.io/Stock-Portfolio-Performance-Tracker](https://surbhisingh-07.github.io/Stock-Portfolio-Performance-Tracker/)
- **Repository:** [Stock-Portfolio-Performance-Tracker](https://github.com/surbhisingh-07/Stock-Portfolio-Performance-Tracker)
- **Open in Browser IDE (VS Code):** [github.dev/surbhisingh-07/Stock-Portfolio-Performance-Tracker](https://github.dev/surbhisingh-07/Stock-Portfolio-Performance-Tracker)
- **Run CLI in Cloud Terminal:** [Open in GitHub Codespaces](https://codespaces.new/surbhisingh-07/Stock-Portfolio-Performance-Tracker) (then run `python portfolio.py`)
- **Web App Files:** [index.html](https://github.com/surbhisingh-07/Stock-Portfolio-Performance-Tracker/blob/main/index.html) · [styles.css](https://github.com/surbhisingh-07/Stock-Portfolio-Performance-Tracker/blob/main/styles.css) · [app.js](https://github.com/surbhisingh-07/Stock-Portfolio-Performance-Tracker/blob/main/app.js)
- **Python CLI Source:** [portfolio.py](https://github.com/surbhisingh-07/Stock-Portfolio-Performance-Tracker/blob/main/portfolio.py)
- **Dataset:** [sp500_companies.csv](https://github.com/surbhisingh-07/Stock-Portfolio-Performance-Tracker/blob/main/sp500_companies.csv)
- **Export Log:** [portfolio_summary.csv](https://github.com/surbhisingh-07/Stock-Portfolio-Performance-Tracker/blob/main/portfolio_summary.csv)

---

## Web Application (Browser Tracker)

Anyone can open and track their portfolio right in a web browser — no Python installation required:

- **Loads all 503 S&P 500 companies** directly from `sp500_companies.csv` with autocomplete search, sector/exchange filters, and one-click **`+ Track`**.
- **Automatic Persistent Storage (`localStorage`)**: Every holding, inline price edit, theme preference, currency choice, and snapshot is automatically saved privately in the visitor's browser.
- **No Fake Prices**: Leaves blank current prices as **`Unavailable`** (never substitutes purchase prices); click any current price in the table to edit inline anytime.
- **Analytics & Visuals**: Pure SVG **Profit/Loss Breakdown** bar chart and **Sector Allocation** donut chart, plus live KPI cards and Dark/Light mode toggle.
- **Full Backup & Portability**: Export `portfolio_summary.csv` (exact same 9 columns as the Python CLI), download a JSON backup, or import CSV/JSON files to move data across devices.

> **To run the web app locally:** serve the folder over HTTP (so `fetch('./sp500_companies.csv')` works):
> ```bash
> python -m http.server 8000
> # Open http://localhost:8000
> ```
> **To publish publicly for free on GitHub Pages:** In your repository, go to **Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `/ (root)` → Save**.

> **Storage Note:** Data is saved per browser/device via `localStorage` (private to each visitor, no login required). For cross-device cloud accounts or live server-side market quotes, connect a backend database/API.

---

## Project Overview

This console utility lets users track stock holdings using the supplied **S&P 500 Companies dataset (`sp500_companies.csv`)** for ticker validation, company name/sector/exchange lookup, and interactive search.

Because the supplied dataset contains **company metadata only (no stock prices)**, current market prices are obtained separately via optional live retrieval (`yfinance`) or manual entry so the program remains fully functional offline without inventing fake market prices.

---

## Features

- **Full S&P 500 Dataset Integration (`sp500_companies.csv`)**: Reads all supplied company records using Python's built-in `csv` module, preserving exact company info, missing-value handling, and special tickers (`BRK.B`, `BF.B`, single-letter symbols like `A`, `C`, `F`, `O`, `T`, `V`).
- **Company Search by Symbol or Name**: Search interactively across all S&P 500 companies to view ticker, `Security` name, `GICS Sector`, `Sub-Industry`, `Exchange`, Headquarters, Date Added, CIK, and Founded year.
- **Add Multiple Stock Holdings** with validated ticker lookup, close-match suggestions for invalid/unavailable tickers, positive price validation, and fractional share support.
- **Transparent Current Price Sources**:
  - Optional live retrieval via `yfinance` (automatically maps dot-separated class tickers like `BRK.B` → `BRK-B` for Yahoo Finance queries while preserving official symbols).
  - Manual current price entry (default offline-first mode).
  - Clearly labels every holding as **`Live (yfinance)`**, **`Manual Entry`**, or **`Unavailable`**.
  - *Never generates fake prices or silently substitutes the purchase price as the current price.*
- **Portfolio Performance Calculations**: Computes invested capital, current market value, absolute P/L, percentage return, overall portfolio return, sectors held, and best/worst performers.
- **Configurable Display Currency**: Defaults to Indian Rupees (`₹` / INR) without performing unverified or incorrect FX conversions.
- **Safe CSV Persistence**: Automatically creates `portfolio_summary.csv` with proper headers and appends timestamped snapshots without overwriting previous records.
- **Graceful Error Handling**: Handles missing datasets, invalid inputs, unavailable tickers, network errors, Excel file-lock `PermissionError`s, and keyboard interrupts cleanly.

---

## Technologies Used

- **Python 3** (standard library only for core offline functionality)
  - `csv` — reading `sp500_companies.csv` and appending `portfolio_summary.csv`
  - `datetime` — timestamping exported transactions
  - `io`, `math`, `os`, `re`, `sys` — CSV normalization, safe arithmetic, validation, and encoding handling
- **Optional:** `yfinance` — optional live market price lookup over the internet

---

## Project Folder Structure

```text
Stock_Portfolio_Tracker/
├── index.html              # Web app dashboard UI (GitHub Pages ready)
├── styles.css              # Modern dark/light responsive dashboard styles
├── app.js                  # CSV parser, localStorage persistence, charts, export/import
├── portfolio.py            # Main modular Python CLI application
├── sp500_companies.csv     # Supplied S&P 500 companies metadata dataset (shared by web + CLI)
├── portfolio_summary.csv   # Generated/appended portfolio performance log
├── README.md               # Project documentation
├── requirements.txt        # Dependency note (stdlib core + optional yfinance)
└── .gitignore              # Git ignore rules for Python projects
```

---

## Installation Instructions

### 1. Prerequisites
- Python **3.8 or higher** installed on your system.
- Verify installation:
  ```bash
  python --version
  ```

### 2. Core Setup (Offline — No Dependencies Required)
The core application uses only the Python 3 standard library. Run it directly from the `Stock_Portfolio_Tracker` folder.

### 3. Optional Live Price Support (`yfinance`)
To retrieve live stock market prices when online:
```bash
pip install yfinance
```
*(You can also uncomment `yfinance>=0.2.36` in `requirements.txt` and run `pip install -r requirements.txt`.)*

---

## How to Execute the Program

```bash
cd Stock_Portfolio_Tracker
python portfolio.py
```

On startup, the welcome banner displays:
- Total S&P 500 companies loaded from `sp500_companies.csv`, number of GICS sectors, and exchanges (`CBOE`, `NYSE`, `Nasdaq`).
- A clear reminder that the dataset contains **no stock prices**.
- Active display currency (`₹` INR by default) and price lookup mode (`Offline-first` / `Live first`).
- Whether `yfinance` is installed.

---

## Main Menu Options

| Option | Action |
| :--- | :--- |
| **1** | **Add Stock Holding** — Validate ticker against `sp500_companies.csv`, view company/sector/exchange info, enter purchase price & quantity, and fetch live price or enter current price manually. |
| **2** | **View Portfolio** — Display current session holdings in a formatted table (ticker, company, exchange, price source, qty, prices, value, P/L, return %). |
| **3** | **Calculate Portfolio Performance** — Display full holdings table plus overall invested capital, current value, P/L status, overall return %, sectors held, and best/worst performers. |
| **4** | **Search S&P 500 Companies** — Search by ticker symbol or company name (exact, prefix, and substring matches). Single exact matches display full company details including CIK, sub-industry, headquarters, date added, and founded year. |
| **5** | **Export Portfolio Summary (CSV)** — Append current session holdings with timestamps to `portfolio_summary.csv`. |
| **6** | **Settings (Currency / Price Mode)** — Switch display currency (`₹`, `$`, or custom) and toggle live-first `yfinance` mode. |
| **7** | **Exit** — Close the application gracefully. |

---

## How to Add Stocks

1. Select **`1. Add Stock Holding`**.
2. Enter an S&P 500 ticker symbol (e.g., `AAPL`, `MSFT`, `GOOGL`, `BRK.B`, or `BF.B`).
   - If valid, the app displays the official **Company (`Security`)**, **GICS Sector**, **Sub-Industry**, **Exchange**, and **Headquarters**.
   - If not found, the app displays a helpful error with close-match suggestions and lets you re-enter or explicitly confirm adding a non-S&P 500 symbol.
3. Enter the **purchase price per share** (positive number, e.g., `150.00`).
4. Enter the **number of shares** (positive integer or decimal, e.g., `10` or `2.5`).
5. Provide the **current market price**:
   - In **Offline-first mode** (default), you enter the current market price manually (or press Enter on a blank line to leave it `Unavailable`).
   - You can press **`L`** afterwards to try fetching a live quote via `yfinance`, or **`M`** to re-enter manually.
   - In **Live-first mode** (enabled in Settings), the app queries `yfinance` first and falls back to manual entry if offline or if lookup fails.
6. Choose **`y`** to add another stock or **`n`** to return to the menu.

---

## Financial Calculations Explained

For each stock holding:

- **Total Invested** = `Purchase Price × Quantity`
- **Current Market Value** = `Current Price × Quantity`
- **Profit / Loss** = `Current Market Value − Total Invested`
- **Percentage Gain / Loss** = `(Profit / Loss ÷ Total Invested) × 100`

### Worked Example (`AAPL` — Apple Inc.)
- Purchase Price: `150.00`
- Quantity: `10`
- Current Price (manually entered or live): `185.50`
- Total Invested: `150.00 × 10 = 1,500.00`
- Current Market Value: `185.50 × 10 = 1,855.00`
- Profit / Loss: `1,855.00 − 1,500.00 = +355.00` (`PROFIT`)
- Percentage Return: `(355.00 ÷ 1,500.00) × 100 = +23.67%`

For the **overall portfolio**:

- **Overall Portfolio Return** = `(Total Profit / Loss ÷ Total Invested) × 100`

Zero, negative, `NaN`, and missing values are handled safely without division-by-zero errors. Holdings without a current price are excluded from market-value and P/L totals and noted clearly in the summary.

---

## CSV Export Explanation

Exporting uses Python's built-in `csv` module (`csv.DictWriter`) to write to **`portfolio_summary.csv`**.

### Columns
| Column | Description |
| :--- | :--- |
| `Date` | Timestamp when the holding was recorded (`YYYY-MM-DD HH:MM:SS`) |
| `Ticker` | Uppercase stock ticker symbol |
| `Purchase Price` | Purchase price per share (2 decimal places) |
| `Quantity` | Number of shares purchased (2 decimal places) |
| `Invested Amount` | Total invested capital |
| `Current Price` | Current market price (or `N/A` if unavailable) |
| `Current Market Value` | Current value of the holding (or `N/A` if unavailable) |
| `Profit/Loss` | Absolute gain or loss (or `N/A` if unavailable) |
| `Percentage Return` | Percentage return (or `N/A` if unavailable) |

### Behavior
- Automatically creates `portfolio_summary.csv` with headers if it does not exist or is empty.
- **Appends** new records without overwriting previous records.
- Formats numeric values consistently without embedded currency symbols so spreadsheets and data tools can parse them directly.
- Handles `PermissionError` gracefully (e.g., if `portfolio_summary.csv` is open in Excel).

---

## Dataset Information (`sp500_companies.csv`)

This project integrates the **supplied S&P 500 Companies CSV dataset** saved as `sp500_companies.csv`.

### Columns
| Column | Used For |
| :--- | :--- |
| `Symbol` | Primary key for ticker validation, exact lookup, and search (supports dot tickers like `BRK.B`, `BF.B` and single-letter symbols) |
| `Security` | Official company name display and name-based search |
| `GICS Sector` | Sector display in company lookup, search, and portfolio summary |
| `GICS Sub-Industry` | Industry detail shown during lookup and company search |
| `Headquarters Location` | Displayed in lookup and search (missing values such as `none` are shown cleanly as `N/A`) |
| `Date added` | Index inclusion date shown in company search details |
| `CIK` | SEC Central Index Key shown in company search details |
| `Founded` | Founding history shown in company search details |
| `Exchange` | Listing exchange (`NYSE`, `Nasdaq`, `CBOE`) displayed in lookup, search, and portfolio table |

> **Important:** `sp500_companies.csv` is used strictly for **company lookup, metadata display, and ticker validation**. It does **NOT** contain stock prices. Original company information from the supplied dataset is preserved verbatim (including accented characters such as `Estée Lauder`, `Brown–Forman`, footnotes, and multi-city headquarters).

*Note on raw formatting:* The file is stored as standard RFC 4180 CSV so it opens cleanly in Excel, pandas, and Python's `csv` module. Additionally, `load_stock_data()` automatically handles whole-line quoted CSV exports if the file is ever replaced with one.

---

## Limitations & Price-Data Source

- **No Built-In Prices:** Current market prices are never fabricated or read from `sp500_companies.csv`. They come strictly from **`yfinance`** (optional, requires internet) or **manual entry** (always available offline).
- **Currency Notice:** Default display currency is Indian Rupees (`₹` / INR). US stock quotes fetched via `yfinance` are denominated in **USD**. The application does **not** perform automatic FX conversion. Switch the display symbol to `$` (USD) in **Settings**, or enter INR-denominated prices manually if tracking INR assets.
- **Session Storage:** Active portfolio holdings live in memory during the session and are appended as timestamped records to `portfolio_summary.csv` when exported.
- **Educational Purpose:** This project is an internship learning utility, not financial or investment advice.

---

## Modular Code Architecture

| Function | Responsibility |
| :--- | :--- |
| `load_stock_data()` | Reads all company records from `sp500_companies.csv` using `csv.DictReader` |
| `search_companies()` | Searches loaded companies by ticker symbol or company name |
| `display_company_search()` | Interactive console search table and single-company detail view |
| `get_current_price()` | Fetches optional live price via `yfinance` or prompts for manual entry |
| `add_stock()` | Validates tickers against S&P 500 dataset (with suggestions) and adds holdings |
| `calculate_holding_performance()` | Pure calculation function for a single stock's invested, value, P/L, and return % |
| `calculate_portfolio_summary()` | Aggregates totals, overall return %, and best/worst performers |
| `display_portfolio()` | Prints formatted table with ticker, company, exchange, price source, and summary |
| `export_to_csv()` | Creates/appends timestamped records to `portfolio_summary.csv` |
| `main()` | Welcome banner, interactive menu loop, settings, and graceful exit |

---

## Author

- **Name:** `[Your Name]`
- **Program:** Datheon Python Programming Internship — Task 2
- **GitHub:** `[https://github.com/your-username]`
- **Email:** `[your.email@example.com]`
