"""
Stock Portfolio Performance Tracker
Datheon Python Programming Internship - Task 2

A modular, beginner-friendly command-line utility for tracking stock holdings
using the supplied S&P 500 Companies dataset (sp500_companies.csv) for ticker
validation, company lookup, sector/exchange display, and search.

Note on Market Prices:
    The supplied sp500_companies.csv dataset contains company metadata only
    (it does NOT include stock prices). Current market prices are obtained via:
      1. Optional live retrieval using the `yfinance` library (when enabled/online).
      2. Manual user entry (works fully offline).
    The program NEVER generates fake prices or silently substitutes the
    purchase price as the current price.

Default display currency is Indian Rupees (INR / ₹), configurable in Settings.
No automatic FX conversion is performed: US stock prices from yfinance are
denominated in USD unless you enter INR-denominated prices manually.
"""

from __future__ import annotations

import csv
import io
import math
import os
import re
import sys
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Configuration Constants
# ---------------------------------------------------------------------------

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DATASET_PATH = os.path.join(BASE_DIR, "sp500_companies.csv")
DEFAULT_SUMMARY_CSV = os.path.join(BASE_DIR, "portfolio_summary.csv")

DEFAULT_CURRENCY = "₹"
DEFAULT_CURRENCY_CODE = "INR"

CSV_HEADERS = [
    "Date",
    "Ticker",
    "Purchase Price",
    "Quantity",
    "Invested Amount",
    "Current Price",
    "Current Market Value",
    "Profit/Loss",
    "Percentage Return",
]

# Allows single-letter tickers (A, C, F, T, V, O) and class shares (BRK.B, BF.B)
TICKER_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9.\-]{0,14}$")

MISSING_SENTINELS = {"", "none", "null", "n/a", "na", "nan", "-"}


# ---------------------------------------------------------------------------
# Internal Helpers (formatting, validation, optional yfinance lookup)
# ---------------------------------------------------------------------------


def _configure_console_encoding() -> None:
    """Attempt UTF-8 stdout encoding so symbols like ₹ and en-dashes render cleanly."""
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except (AttributeError, OSError, ValueError):
            pass


def _safe_currency_symbol(currency_symbol: str) -> str:
    """Return a terminal-safe currency prefix if stdout cannot encode the symbol."""
    encoding = getattr(sys.stdout, "encoding", None) or "ascii"
    try:
        currency_symbol.encode(encoding)
        return currency_symbol
    except (UnicodeEncodeError, LookupError):
        if currency_symbol == "₹":
            return "INR "
        return f"{currency_symbol.encode('ascii', 'ignore').decode('ascii')} "


def format_currency(value: Optional[float], currency_symbol: str = DEFAULT_CURRENCY) -> str:
    """Format a monetary amount with thousands separators and two decimals."""
    if value is None or not _is_finite_number(value):
        return "N/A"
    symbol = _safe_currency_symbol(currency_symbol)
    sign = "-" if value < 0 else ""
    return f"{sign}{symbol}{abs(value):,.2f}"


def format_percentage(value: Optional[float]) -> str:
    """Format a percentage gain/loss with an explicit sign."""
    if value is None or not _is_finite_number(value):
        return "N/A"
    sign = "+" if value > 0 else ""
    return f"{sign}{value:.2f}%"


def format_quantity(value: float) -> str:
    """Display whole-number share counts without trailing .0, otherwise up to 4 decimals."""
    if abs(value - round(value)) < 1e-9:
        return f"{int(round(value)):,}"
    return f"{value:,.4f}".rstrip("0").rstrip(".")


def _clean_field(value: Optional[str], default: str = "N/A") -> str:
    """Trim a CSV text field and normalize empty/'none' placeholders to a readable default."""
    if value is None:
        return default
    text = str(value).strip()
    if text.lower() in MISSING_SENTINELS:
        return default
    return text


def _is_finite_number(value: Any) -> bool:
    """Check whether a value is a real, finite numeric value (excluding booleans)."""
    if isinstance(value, bool):
        return False
    if not isinstance(value, (int, float)):
        return False
    return math.isfinite(float(value))


def _parse_positive_float(raw: str) -> Optional[float]:
    """Parse a positive finite float from user text; return None if invalid."""
    if raw is None:
        return None
    cleaned = str(raw).strip().replace(",", "").replace("$", "").replace("₹", "")
    if not cleaned:
        return None
    try:
        number = float(cleaned)
    except ValueError:
        return None
    if not math.isfinite(number) or number <= 0:
        return None
    return number


def _is_valid_ticker_format(ticker: str) -> bool:
    """Validate basic ticker syntax (letters, digits, '.', '-', 1-15 chars)."""
    return bool(TICKER_PATTERN.match(ticker.strip().upper()))


def _normalize_yfinance_symbol(ticker: str) -> str:
    """
    Convert dot-separated share-class tickers for Yahoo Finance lookups.
    Example: 'BRK.B' -> 'BRK-B', 'BF.B' -> 'BF-B'.
    The official S&P 500 ticker symbol is preserved everywhere else.
    """
    return ticker.strip().upper().replace(".", "-")


def _is_yfinance_available() -> bool:
    """Return True if the optional yfinance library is installed."""
    try:
        import yfinance  # type: ignore  # noqa: F401

        return True
    except ImportError:
        return False


def _find_matching_column(fieldnames: List[str], target: str) -> Optional[str]:
    """Find an actual CSV header name matching `target` (case-insensitive, trimmed)."""
    target_low = target.strip().lower()
    for name in fieldnames:
        if name and name.strip().lower() == target_low:
            return name
    return None


def _unwrap_whole_line_quoted_csv(raw_text: str) -> str:
    """
    If a CSV file has every entire line wrapped in quotes with doubled inner quotes
    (a common spreadsheet/export artifact), unwrap it into standard RFC 4180 CSV.
    """
    lines = raw_text.splitlines()
    if not lines:
        return raw_text

    first = lines[0].strip()
    if (
        len(first) >= 2
        and first.startswith('"')
        and first.endswith('"')
        and "," in first
        and not first.startswith('","')
    ):
        # Verify by checking whether parsing the first line as a single CSV row yields 1 string with commas
        try:
            row = next(csv.reader([first]))
            if len(row) == 1 and "," in row[0]:
                unwrapped_lines = []
                for line in lines:
                    if not line.strip():
                        continue
                    parsed = next(csv.reader([line]))
                    if len(parsed) == 1:
                        unwrapped_lines.append(parsed[0])
                    else:
                        unwrapped_lines.append(line)
                return "\n".join(unwrapped_lines)
        except csv.Error:
            return raw_text
    return raw_text


def _fetch_live_price_yfinance(ticker: str) -> Tuple[Optional[float], Optional[str], str]:
    """
    Attempt to retrieve the latest market price using the optional yfinance library.

    Returns:
        (price, currency_code, message)
    """
    try:
        import yfinance as yf  # type: ignore
    except ImportError:
        return None, None, "Optional library 'yfinance' is not installed."

    yf_symbol = _normalize_yfinance_symbol(ticker)
    try:
        stock = yf.Ticker(yf_symbol)
        price: Optional[float] = None
        currency: Optional[str] = None

        fast_info = getattr(stock, "fast_info", None)
        if fast_info is not None:
            for key in ("last_price", "lastPrice", "previous_close", "previousClose"):
                val = None
                try:
                    val = fast_info.get(key) if hasattr(fast_info, "get") else getattr(fast_info, key, None)
                except Exception:
                    val = None
                if _is_finite_number(val) and float(val) > 0:
                    price = float(val)
                    break
            try:
                raw_curr = (
                    fast_info.get("currency")
                    if hasattr(fast_info, "get")
                    else getattr(fast_info, "currency", None)
                )
                if raw_curr:
                    currency = str(raw_curr).upper()
            except Exception:
                currency = None

        if price is None:
            hist = stock.history(period="5d")
            if hist is not None and not hist.empty and "Close" in hist.columns:
                closes = hist["Close"].dropna()
                if not closes.empty:
                    candidate = float(closes.iloc[-1])
                    if math.isfinite(candidate) and candidate > 0:
                        price = candidate

        if price is None:
            return None, currency, f"No live price data returned by yfinance for '{ticker}' (queried '{yf_symbol}')."

        return round(price, 4), currency, f"Live price retrieved via yfinance ({yf_symbol})."
    except Exception as exc:
        return None, None, f"Unable to fetch live price for '{ticker}' ({type(exc).__name__}: {exc})."


def _prompt_for_manual_price(
    ticker: str,
    currency_symbol: str,
    input_fn: Optional[Callable[[str], str]] = None,
) -> Tuple[Optional[float], str]:
    """Prompt the user to manually enter the current market price for a ticker."""
    read_input = input_fn if input_fn is not None else input
    curr_disp = _safe_currency_symbol(currency_symbol)
    print(f"\n  Manual current price entry for {ticker} (press Enter on a blank line to skip).")
    while True:
        try:
            raw = read_input(f"  Enter current market price for {ticker} ({curr_disp}): ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            return None, "Unavailable"

        if raw == "":
            return None, "Unavailable"

        price = _parse_positive_float(raw)
        if price is not None:
            return price, "Manual Entry"

        print("  [Error] Please enter a valid positive number (e.g., 195.50), or leave blank to skip.")


def _suggest_companies(stock_data: Dict[str, Dict[str, Any]], query: str, limit: int = 5) -> List[Dict[str, Any]]:
    """Return close matches by ticker prefix or company name substring for helpful error messages."""
    q = query.strip().lower()
    if not q or not stock_data:
        return []

    prefix_matches: List[Dict[str, Any]] = []
    contains_matches: List[Dict[str, Any]] = []

    for company in stock_data.values():
        sym = company["symbol"].lower()
        name = company["name"].lower()
        if sym.startswith(q) or name.startswith(q):
            prefix_matches.append(company)
        elif q in sym or q in name:
            contains_matches.append(company)

    # Secondary check for very short typo/common prefix (first 2 chars of ticker)
    if not prefix_matches and not contains_matches and len(q) >= 2:
        short = q[:2]
        for company in stock_data.values():
            if company["symbol"].lower().startswith(short):
                contains_matches.append(company)

    combined = prefix_matches + contains_matches
    return combined[:limit]


# ---------------------------------------------------------------------------
# Required Modular Functions
# ---------------------------------------------------------------------------


def load_stock_data(filepath: str = DEFAULT_DATASET_PATH) -> Dict[str, Dict[str, Any]]:
    """
    Load S&P 500 company records from the supplied CSV file using Python's
    built-in csv module.

    Expected columns in sp500_companies.csv:
        Symbol, Security, GICS Sector, GICS Sub-Industry,
        Headquarters Location, Date added, CIK, Founded, Exchange

    Note:
        This dataset provides company metadata ONLY and does NOT contain
        stock prices. Handles missing values ('', 'none', etc.) and special
        ticker symbols (e.g., BRK.B, BF.B, single-letter tickers) safely.

    Returns:
        Dictionary keyed by uppercase ticker symbol. Returns an empty dict if
        the file is missing, unreadable, or lacks a Symbol column.
    """
    stock_data: Dict[str, Dict[str, Any]] = {}

    if not filepath or not os.path.exists(filepath):
        return stock_data

    try:
        with open(filepath, mode="r", encoding="utf-8-sig", newline="") as csvfile:
            raw_content = csvfile.read()

        if not raw_content.strip():
            return stock_data

        normalized_content = _unwrap_whole_line_quoted_csv(raw_content)
        reader = csv.DictReader(io.StringIO(normalized_content))
        fieldnames = list(reader.fieldnames or [])
        if not fieldnames:
            return stock_data

        sym_col = _find_matching_column(fieldnames, "Symbol")
        if not sym_col:
            print(
                f"[Warning] Required 'Symbol' column not found in '{filepath}'. "
                f"Detected columns: {', '.join(fieldnames)}"
            )
            return stock_data

        sec_col = _find_matching_column(fieldnames, "Security")
        sector_col = _find_matching_column(fieldnames, "GICS Sector")
        sub_industry_col = _find_matching_column(fieldnames, "GICS Sub-Industry")
        hq_col = _find_matching_column(fieldnames, "Headquarters Location")
        date_added_col = _find_matching_column(fieldnames, "Date added")
        cik_col = _find_matching_column(fieldnames, "CIK")
        founded_col = _find_matching_column(fieldnames, "Founded")
        exchange_col = _find_matching_column(fieldnames, "Exchange")

        for row in reader:
            if not row:
                continue
            raw_symbol = (row.get(sym_col) or "").strip().upper()
            if not raw_symbol or not _is_valid_ticker_format(raw_symbol):
                continue

            stock_data[raw_symbol] = {
                "symbol": raw_symbol,
                "name": _clean_field(row.get(sec_col) if sec_col else None, default=raw_symbol),
                "sector": _clean_field(row.get(sector_col) if sector_col else None),
                "sub_industry": _clean_field(row.get(sub_industry_col) if sub_industry_col else None),
                "headquarters": _clean_field(row.get(hq_col) if hq_col else None),
                "date_added": _clean_field(row.get(date_added_col) if date_added_col else None),
                "cik": _clean_field(row.get(cik_col) if cik_col else None),
                "founded": _clean_field(row.get(founded_col) if founded_col else None),
                "exchange": _clean_field(row.get(exchange_col) if exchange_col else None),
                "has_price_data": False,
            }

    except PermissionError:
        print(f"[Error] Permission denied while reading dataset file: '{filepath}'.")
    except OSError as exc:
        print(f"[Error] Could not read dataset file '{filepath}': {exc}")
    except (csv.Error, UnicodeDecodeError) as exc:
        print(f"[Error] Failed to parse dataset CSV '{filepath}': {exc}")

    return stock_data


def search_companies(
    stock_data: Dict[str, Dict[str, Any]],
    query: str,
) -> List[Dict[str, Any]]:
    """
    Search loaded S&P 500 companies by ticker symbol or company name
    (case-insensitive). Exact ticker matches appear first, followed by
    prefix matches and substring matches.
    """
    q = (query or "").strip().lower()
    if not q or not stock_data:
        return []

    exact: List[Dict[str, Any]] = []
    prefix: List[Dict[str, Any]] = []
    substring: List[Dict[str, Any]] = []

    for company in stock_data.values():
        sym = company["symbol"].lower()
        name = company["name"].lower()
        if sym == q:
            exact.append(company)
        elif sym.startswith(q) or name.startswith(q):
            prefix.append(company)
        elif q in sym or q in name:
            substring.append(company)

    prefix.sort(key=lambda item: item["symbol"])
    substring.sort(key=lambda item: item["symbol"])
    return exact + prefix + substring


def display_company_search(stock_data: Dict[str, Dict[str, Any]]) -> None:
    """Interactive menu workflow to search S&P 500 companies by symbol or name."""
    if not stock_data:
        print("\n [Warning] S&P 500 dataset is not loaded. Ensure 'sp500_companies.csv' exists.")
        return

    print("\n" + "-" * 64)
    print(" SEARCH S&P 500 COMPANIES")
    print("-" * 64)
    try:
        query = input(" Enter ticker symbol or company name (e.g., AAPL, Apple, BRK.B): ").strip()
    except (EOFError, KeyboardInterrupt):
        print()
        return

    if not query:
        print(" [Error] Search query cannot be empty.")
        return

    matches = search_companies(stock_data, query)
    if not matches:
        print(f"\n [Info] No S&P 500 company found matching '{query}'.")
        return

    print(f"\n Found {len(matches)} matching company record(s):")
    shown = matches[:25]

    print(" " + "-" * 96)
    print(f" {'Symbol':<8} | {'Company Name':<32} | {'GICS Sector':<24} | {'Exchange':<8} | {'HQ Location'}")
    print(" " + "-" * 96)
    for item in shown:
        name = item["name"] if len(item["name"]) <= 32 else item["name"][:29] + "..."
        sector = item["sector"] if len(item["sector"]) <= 24 else item["sector"][:21] + "..."
        print(
            f" {item['symbol']:<8} | {name:<32} | {sector:<24} | {item['exchange']:<8} | {item['headquarters']}"
        )
    print(" " + "-" * 96)

    if len(matches) > 25:
        print(f" ... showing first 25 of {len(matches)} results. Refine your search for fewer matches.")

    if len(matches) == 1:
        c = matches[0]
        print("\n COMPANY DETAILS")
        print(f"   Symbol           : {c['symbol']}")
        print(f"   Security         : {c['name']}")
        print(f"   GICS Sector      : {c['sector']}")
        print(f"   Sub-Industry     : {c['sub_industry']}")
        print(f"   Exchange         : {c['exchange']}")
        print(f"   Headquarters     : {c['headquarters']}")
        print(f"   Date Added       : {c['date_added']}")
        print(f"   CIK              : {c['cik']}")
        print(f"   Founded          : {c['founded']}")
        print("   Market Price     : Not included in CSV (use yfinance or manual entry)")


def get_current_price(
    ticker: str,
    stock_data: Optional[Dict[str, Dict[str, Any]]] = None,
    use_live: bool = False,
    manual_fallback: bool = True,
    currency_symbol: str = DEFAULT_CURRENCY,
    input_fn: Optional[Callable[[str], str]] = None,
    fetcher: Optional[Callable[[str], Tuple[Optional[float], Optional[str], str]]] = None,
) -> Dict[str, Any]:
    """
    Resolve the current market price for a ticker symbol.

    Because sp500_companies.csv contains company metadata only (no stock prices),
    current prices are obtained strictly from:
      1. Optional live retrieval via `yfinance` (when `use_live=True`).
      2. Manual entry by the user (when `manual_fallback=True`).

    Never generates fake prices and never substitutes the purchase price.

    Returns:
        Dictionary with keys: price (float|None), source (str), currency (str), message (str).
    """
    symbol = (ticker or "").strip().upper()
    if not symbol or not _is_valid_ticker_format(symbol):
        return {
            "price": None,
            "source": "Unavailable",
            "currency": "Unknown",
            "message": f"Invalid ticker symbol '{ticker}'.",
        }

    live_fetcher = fetcher if fetcher is not None else _fetch_live_price_yfinance
    live_message = ""

    # 1. Optional live price retrieval via yfinance
    if use_live:
        live_price, live_currency, live_message = live_fetcher(symbol)
        if live_price is not None:
            return {
                "price": float(live_price),
                "source": "Live (yfinance)",
                "currency": live_currency or "Unknown",
                "message": live_message or f"Live market price retrieved via yfinance for {symbol}.",
            }
    else:
        live_message = (
            "sp500_companies.csv does not contain stock prices, and offline mode is active."
        )

    # 2. Manual entry fallback (always works offline)
    if manual_fallback:
        print(f"  [Info] {live_message}")
        manual_price, manual_source = _prompt_for_manual_price(
            symbol, currency_symbol=currency_symbol, input_fn=input_fn
        )
        if manual_price is not None:
            return {
                "price": manual_price,
                "source": manual_source,
                "currency": "User-Entered",
                "message": f"Using manually entered current price for {symbol}.",
            }

    return {
        "price": None,
        "source": "Unavailable",
        "currency": "Unknown",
        "message": live_message or f"Current price unavailable for '{symbol}'.",
    }


def calculate_holding_performance(holding: Dict[str, Any]) -> Dict[str, Any]:
    """
    Calculate investment performance metrics for a single stock holding.

    Formulas:
        Total Invested       = Purchase Price × Quantity
        Current Market Value = Current Price × Quantity
        Profit/Loss          = Current Market Value - Total Invested
        Percentage Gain/Loss = (Profit/Loss / Total Invested) × 100

    Handles zero, None, and invalid values safely.
    """
    ticker = str(holding.get("ticker", "")).strip().upper()
    purchase_price = holding.get("purchase_price")
    quantity = holding.get("quantity")
    current_price = holding.get("current_price")

    if not _is_finite_number(purchase_price) or float(purchase_price) <= 0:
        raise ValueError(f"Invalid purchase price for '{ticker or 'UNKNOWN'}': must be a positive number.")
    if not _is_finite_number(quantity) or float(quantity) <= 0:
        raise ValueError(f"Invalid share quantity for '{ticker or 'UNKNOWN'}': must be a positive number.")

    buy_price = float(purchase_price)
    qty = float(quantity)
    invested_amount = round(buy_price * qty, 2)

    result = dict(holding)
    result["ticker"] = ticker
    result["purchase_price"] = round(buy_price, 2)
    result["quantity"] = qty
    result["invested_amount"] = invested_amount

    if current_price is None or not _is_finite_number(current_price) or float(current_price) <= 0:
        result["current_price"] = None
        result["current_market_value"] = None
        result["profit_loss"] = None
        result["percentage_return"] = None
        result["status"] = "UNAVAILABLE"
        return result

    curr_price = float(current_price)
    current_market_value = round(curr_price * qty, 2)
    profit_loss = round(current_market_value - invested_amount, 2)

    if invested_amount == 0:
        percentage_return = 0.0
    else:
        percentage_return = round((profit_loss / invested_amount) * 100.0, 2)

    if profit_loss > 0:
        status = "PROFIT"
    elif profit_loss < 0:
        status = "LOSS"
    else:
        status = "BREAK-EVEN"

    result["current_price"] = round(curr_price, 2)
    result["current_market_value"] = current_market_value
    result["profit_loss"] = profit_loss
    result["percentage_return"] = percentage_return
    result["status"] = status
    return result


def calculate_portfolio_summary(portfolio: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Calculate aggregate performance across all holdings in the portfolio.

    Returns a dictionary containing evaluated holdings, portfolio totals,
    overall percentage return, and best/worst performers.
    """
    evaluated_holdings: List[Dict[str, Any]] = []
    skipped_count = 0

    for holding in portfolio:
        try:
            evaluated_holdings.append(calculate_holding_performance(holding))
        except ValueError:
            skipped_count += 1

    valued = [h for h in evaluated_holdings if h.get("current_market_value") is not None]
    unvalued_count = len(evaluated_holdings) - len(valued)

    total_invested_all = round(sum(h["invested_amount"] for h in evaluated_holdings), 2)
    total_invested = round(sum(h["invested_amount"] for h in valued), 2)
    total_current_value = round(sum(h["current_market_value"] for h in valued), 2)
    total_profit_loss = round(total_current_value - total_invested, 2)

    if total_invested > 0:
        overall_percentage_return = round((total_profit_loss / total_invested) * 100.0, 2)
    else:
        overall_percentage_return = 0.0

    best_performer = None
    worst_performer = None
    if valued:
        best_performer = max(valued, key=lambda item: item["percentage_return"])
        worst_performer = min(valued, key=lambda item: item["percentage_return"])

    return {
        "holdings": evaluated_holdings,
        "total_holdings": len(evaluated_holdings),
        "valued_holdings": len(valued),
        "unvalued_holdings": unvalued_count,
        "skipped_invalid": skipped_count,
        "total_invested_all": total_invested_all,
        "total_invested": total_invested,
        "total_current_value": total_current_value,
        "total_profit_loss": total_profit_loss,
        "overall_percentage_return": overall_percentage_return,
        "best_performer": best_performer,
        "worst_performer": worst_performer,
    }


def add_stock(
    portfolio: List[Dict[str, Any]],
    stock_data: Optional[Dict[str, Dict[str, Any]]] = None,
    currency_symbol: str = DEFAULT_CURRENCY,
    use_live: bool = False,
    input_fn: Optional[Callable[[str], str]] = None,
    fetcher: Optional[Callable[[str], Tuple[Optional[float], Optional[str], str]]] = None,
) -> List[Dict[str, Any]]:
    """
    Interactively prompt the user to add one or more validated stock holdings
    to the portfolio list, validating tickers against sp500_companies.csv.
    """
    read_input = input_fn if input_fn is not None else input
    dataset = stock_data if stock_data is not None else {}
    curr_disp = _safe_currency_symbol(currency_symbol)

    while True:
        print("\n" + "-" * 64)
        print(" ADD STOCK HOLDING")
        print("-" * 64)

        # 1. Ticker symbol (validated against sp500_companies.csv)
        ticker = ""
        company_name = ""
        sector = "N/A"
        exchange = "N/A"

        while True:
            try:
                raw_ticker = read_input(
                    " Enter S&P 500 ticker symbol (e.g., AAPL, MSFT, BRK.B) or 'Q' to cancel: "
                ).strip().upper()
            except (EOFError, KeyboardInterrupt):
                print("\n Cancelled adding stock.")
                return portfolio

            if raw_ticker == "Q":
                print(" Cancelled adding stock.")
                return portfolio

            if not _is_valid_ticker_format(raw_ticker):
                print(" [Error] Invalid ticker format. Use 1-15 letters/digits (optional '.' or '-').")
                continue

            if dataset:
                if raw_ticker in dataset:
                    info = dataset[raw_ticker]
                    company_name = info["name"]
                    sector = info["sector"]
                    exchange = info["exchange"]
                    print(f" [OK] Found in S&P 500 dataset:")
                    print(f"      Company  : {company_name} ({raw_ticker})")
                    print(f"      Sector   : {sector} | Sub-Industry: {info['sub_industry']}")
                    print(f"      Exchange : {exchange} | HQ: {info['headquarters']}")
                    ticker = raw_ticker
                    break
                else:
                    print(f" [Error] Ticker '{raw_ticker}' was not found in sp500_companies.csv.")
                    suggestions = _suggest_companies(dataset, raw_ticker)
                    if suggestions:
                        formatted = ", ".join(f"{c['symbol']} ({c['name']})" for c in suggestions)
                        print(f"         Did you mean: {formatted}?")
                    print("         Use menu option 4 ('Search S&P 500 Companies') to browse valid symbols.")
                    try:
                        proceed = read_input(" Add this ticker anyway? (y/n): ").strip().lower()
                    except (EOFError, KeyboardInterrupt):
                        print("\n Cancelled adding stock.")
                        return portfolio
                    if proceed in ("y", "yes"):
                        ticker = raw_ticker
                        company_name = raw_ticker
                        break
                    continue
            else:
                print(" [Info] Dataset not loaded; ticker accepted by format check only.")
                ticker = raw_ticker
                company_name = raw_ticker
                break

        # 2. Purchase price per share
        purchase_price: Optional[float] = None
        while purchase_price is None:
            try:
                raw_buy = read_input(f" Enter purchase price per share ({curr_disp}): ").strip()
            except (EOFError, KeyboardInterrupt):
                print("\n Cancelled adding stock.")
                return portfolio
            parsed = _parse_positive_float(raw_buy)
            if parsed is None:
                print(" [Error] Purchase price must be a positive number (e.g., 150.25).")
                continue
            purchase_price = parsed

        # 3. Quantity of shares
        quantity: Optional[float] = None
        while quantity is None:
            try:
                raw_qty = read_input(" Enter number of shares purchased: ").strip()
            except (EOFError, KeyboardInterrupt):
                print("\n Cancelled adding stock.")
                return portfolio
            parsed_qty = _parse_positive_float(raw_qty)
            if parsed_qty is None:
                print(" [Error] Quantity must be a positive number (e.g., 10 or 2.5).")
                continue
            quantity = parsed_qty

        # 4. Current market price (yfinance optional -> manual entry offline)
        print("\n Current Market Price (not included in sp500_companies.csv):")
        price_info = get_current_price(
            ticker,
            stock_data=dataset,
            use_live=use_live,
            manual_fallback=True,
            currency_symbol=currency_symbol,
            input_fn=input_fn,
            fetcher=fetcher,
        )

        current_price = price_info["price"]
        price_source = price_info["source"]
        price_currency = price_info["currency"]

        if current_price is not None:
            print(f" -> Current Price  : {format_currency(current_price, currency_symbol)} [{price_source}]")
            if (
                price_currency not in ("Unknown", "User-Entered", DEFAULT_CURRENCY_CODE)
                and currency_symbol == DEFAULT_CURRENCY
            ):
                print(
                    f" [Currency Note] Live quote currency is '{price_currency}', while display currency is "
                    f"'{currency_symbol}' (INR). No automatic FX conversion is performed."
                )

            # Allow switching between manual and live price after lookup
            if price_source != "Live (yfinance)":
                try:
                    choice = read_input(
                        " Press [Enter] to accept, [M] to re-enter manually, or [L] to try live yfinance: "
                    ).strip().lower()
                except (EOFError, KeyboardInterrupt):
                    choice = ""

                if choice == "m":
                    m_price, m_source = _prompt_for_manual_price(
                        ticker, currency_symbol=currency_symbol, input_fn=input_fn
                    )
                    if m_price is not None:
                        current_price = m_price
                        price_source = m_source
                        price_currency = "User-Entered"
                elif choice == "l":
                    live_result = get_current_price(
                        ticker,
                        stock_data=dataset,
                        use_live=True,
                        manual_fallback=False,
                        currency_symbol=currency_symbol,
                        input_fn=input_fn,
                        fetcher=fetcher,
                    )
                    if live_result["price"] is not None:
                        current_price = live_result["price"]
                        price_source = live_result["source"]
                        price_currency = live_result["currency"]
                        print(f" -> Updated Price  : {format_currency(current_price, currency_symbol)} [{price_source}]")
                    else:
                        print(f" [Info] {live_result['message']} Keeping manually entered price.")
        else:
            print(
                f" [Warning] Current price unavailable for {ticker}. "
                "It will NOT be replaced with the purchase price."
            )

        holding = {
            "ticker": ticker,
            "company_name": company_name,
            "sector": sector,
            "exchange": exchange,
            "purchase_price": purchase_price,
            "quantity": quantity,
            "current_price": current_price,
            "price_source": price_source,
            "price_currency": price_currency,
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }

        calculated = calculate_holding_performance(holding)
        portfolio.append(calculated)

        print(
            f"\n [Added] {ticker} - {company_name} ({exchange}) | Qty: {format_quantity(quantity)} "
            f"| Invested: {format_currency(calculated['invested_amount'], currency_symbol)}"
        )
        if calculated["current_market_value"] is not None:
            print(
                f"         Current Value: {format_currency(calculated['current_market_value'], currency_symbol)} "
                f"[{price_source}] | P/L: {format_currency(calculated['profit_loss'], currency_symbol)} "
                f"({format_percentage(calculated['percentage_return'])})"
            )
        else:
            print("         Current Value: Unavailable (current price missing)")

        try:
            again = read_input("\n Add another stock? (y/n): ").strip().lower()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if again not in ("y", "yes"):
            break

    return portfolio


def display_portfolio(
    portfolio: List[Dict[str, Any]],
    summary: Optional[Dict[str, Any]] = None,
    currency_symbol: str = DEFAULT_CURRENCY,
    show_performance: bool = True,
) -> None:
    """
    Display portfolio holdings in a formatted console table including company name,
    sector, exchange, price source, and optional overall performance metrics.
    """
    if not portfolio:
        print("\n [Info] Your portfolio is currently empty. Add stocks from the main menu first.")
        return

    if summary is None:
        summary = calculate_portfolio_summary(portfolio)

    holdings = summary["holdings"]

    headers = [
        ("Ticker", 6, "<"),
        ("Company", 18, "<"),
        ("Exch", 6, "<"),
        ("Price Source", 15, "<"),
        ("Qty", 6, ">"),
        ("Buy Price", 11, ">"),
        ("Invested", 13, ">"),
        ("Curr Price", 11, ">"),
        ("Curr Value", 13, ">"),
        ("P/L", 13, ">"),
        ("Return %", 9, ">"),
    ]

    def _border(char: str = "-") -> str:
        return "+" + "+".join(char * (width + 2) for _, width, _ in headers) + "+"

    def _format_row(values: List[str]) -> str:
        cells = []
        for val, (_, width, align) in zip(values, headers):
            text = str(val)
            if len(text) > width:
                text = text[: width - 3] + "..."
            cells.append(f" {text:{align}{width}} ")
        return "|" + "|".join(cells) + "|"

    title = "PORTFOLIO PERFORMANCE REPORT" if show_performance else "CURRENT PORTFOLIO HOLDINGS"
    print("\n" + _border("="))
    table_width = len(_border("-")) - 2
    print(f"|{title:^{table_width}}|")
    print(_border("="))
    print(_format_row([name for name, _, _ in headers]))
    print(_border("-"))

    for item in holdings:
        row_values = [
            item["ticker"],
            item.get("company_name") or item["ticker"],
            item.get("exchange") or "N/A",
            item.get("price_source") or "Unavailable",
            format_quantity(item["quantity"]),
            format_currency(item["purchase_price"], currency_symbol),
            format_currency(item["invested_amount"], currency_symbol),
            format_currency(item.get("current_price"), currency_symbol),
            format_currency(item.get("current_market_value"), currency_symbol),
            format_currency(item.get("profit_loss"), currency_symbol),
            format_percentage(item.get("percentage_return")),
        ]
        print(_format_row(row_values))

    print(_border("-"))

    if show_performance:
        overall_pl = summary["total_profit_loss"]
        if summary["valued_holdings"] == 0:
            trend = "NO PRICE DATA"
        elif overall_pl > 0:
            trend = "PROFIT"
        elif overall_pl < 0:
            trend = "LOSS"
        else:
            trend = "BREAK-EVEN"

        # Sector breakdown across holdings
        sectors = sorted({item.get("sector") or "N/A" for item in holdings if item.get("sector") not in (None, "", "N/A")})

        print("\n PORTFOLIO SUMMARY")
        print(" " + "-" * 52)
        print(f" {'Total Holdings':<28}: {summary['total_holdings']} ({summary['valued_holdings']} priced)")
        print(f" {'Total Invested Capital':<28}: {format_currency(summary['total_invested'], currency_symbol)}")
        print(f" {'Total Current Value':<28}: {format_currency(summary['total_current_value'], currency_symbol)}")
        print(
            f" {'Overall Profit / Loss':<28}: "
            f"{format_currency(overall_pl, currency_symbol)} [{trend}]"
        )
        print(
            f" {'Overall Portfolio Return':<28}: "
            f"{format_percentage(summary['overall_percentage_return'])}"
        )
        if sectors:
            print(f" {'Sectors Held':<28}: {', '.join(sectors)}")

        if summary["unvalued_holdings"] > 0:
            print(
                f" [Note] {summary['unvalued_holdings']} holding(s) lack a current price and are excluded "
                f"from current value/P&L totals (all-holdings invested: "
                f"{format_currency(summary['total_invested_all'], currency_symbol)})."
            )

        best = summary.get("best_performer")
        worst = summary.get("worst_performer")
        if best and worst and summary["valued_holdings"] >= 2:
            print(
                f" {'Best Performer':<28}: {best['ticker']} - {best.get('company_name', best['ticker'])} "
                f"({format_percentage(best['percentage_return'])})"
            )
            print(
                f" {'Worst Performer':<28}: {worst['ticker']} - {worst.get('company_name', worst['ticker'])} "
                f"({format_percentage(worst['percentage_return'])})"
            )
        print(" " + "-" * 52)

    if currency_symbol == DEFAULT_CURRENCY:
        print(
            " [Currency Note] Display currency is INR (₹). US stock quotes from yfinance are in USD. "
            "No automatic FX conversion is applied."
        )


def export_to_csv(
    portfolio: List[Dict[str, Any]],
    filepath: str = DEFAULT_SUMMARY_CSV,
) -> Tuple[bool, int, str]:
    """
    Append portfolio performance records to a CSV file using Python's csv module.

    Creates the CSV file with headers automatically if it does not exist or is empty.
    Appends new records without deleting or overwriting previous records.

    Returns:
        (success, records_written, message)
    """
    if not portfolio:
        return False, 0, "Portfolio is empty. Add at least one stock before exporting."

    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    rows_to_write: List[Dict[str, Any]] = []

    for holding in portfolio:
        try:
            calc = calculate_holding_performance(holding)
        except ValueError as exc:
            print(f" [Warning] Skipping invalid holding during export: {exc}")
            continue

        row = {
            "Date": calc.get("timestamp") or timestamp,
            "Ticker": calc["ticker"],
            "Purchase Price": f"{calc['purchase_price']:.2f}",
            "Quantity": f"{calc['quantity']:.2f}",
            "Invested Amount": f"{calc['invested_amount']:.2f}",
            "Current Price": f"{calc['current_price']:.2f}" if calc["current_price"] is not None else "N/A",
            "Current Market Value": (
                f"{calc['current_market_value']:.2f}" if calc["current_market_value"] is not None else "N/A"
            ),
            "Profit/Loss": f"{calc['profit_loss']:.2f}" if calc["profit_loss"] is not None else "N/A",
            "Percentage Return": (
                f"{calc['percentage_return']:.2f}" if calc["percentage_return"] is not None else "N/A"
            ),
        }
        rows_to_write.append(row)

    if not rows_to_write:
        return False, 0, "No valid holdings were available to export."

    try:
        parent_dir = os.path.dirname(os.path.abspath(filepath))
        if parent_dir and not os.path.exists(parent_dir):
            os.makedirs(parent_dir, exist_ok=True)

        file_exists = os.path.exists(filepath)
        needs_header = (not file_exists) or (os.path.getsize(filepath) == 0)

        with open(filepath, mode="a", encoding="utf-8", newline="") as csvfile:
            writer = csv.DictWriter(csvfile, fieldnames=CSV_HEADERS)
            if needs_header:
                writer.writeheader()
            writer.writerows(rows_to_write)

        action = "Created file and wrote" if needs_header else "Appended"
        return (
            True,
            len(rows_to_write),
            f"{action} {len(rows_to_write)} record(s) to '{filepath}'.",
        )
    except PermissionError:
        return (
            False,
            0,
            f"Permission denied writing to '{filepath}'. Close the file if it is open in Excel and try again.",
        )
    except OSError as exc:
        return False, 0, f"File error while writing to '{filepath}': {exc}"


def _print_welcome_banner(
    stock_data: Dict[str, Dict[str, Any]],
    dataset_path: str,
    currency_symbol: str,
    use_live: bool,
) -> None:
    """Display an informative welcome banner on startup."""
    curr_disp = _safe_currency_symbol(currency_symbol)
    yf_status = "Installed (optional)" if _is_yfinance_available() else "Not installed (offline manual mode)"
    mode_label = "Live first (yfinance -> Manual)" if use_live else "Offline-first (Manual entry)"

    print("=" * 72)
    print(f"{'STOCK PORTFOLIO PERFORMANCE TRACKER':^72}")
    print(f"{'Datheon Python Programming Internship - Task 2':^72}")
    print("=" * 72)

    if stock_data:
        exchanges = sorted({c["exchange"] for c in stock_data.values() if c["exchange"] != "N/A"})
        sectors = {c["sector"] for c in stock_data.values() if c["sector"] != "N/A"}
        print(
            f" Dataset       : {os.path.basename(dataset_path)} "
            f"({len(stock_data)} S&P 500 companies loaded)"
        )
        print(
            f" Metadata      : {len(sectors)} GICS sectors | Exchanges: {', '.join(exchanges)}"
        )
        print(" Price Source  : Dataset has NO prices (use yfinance or manual entry)")
    else:
        print(f" Dataset       : Missing or empty ({os.path.basename(dataset_path)})")
        print("                 Running without ticker validation (manual/live entry available).")

    print(f" Currency      : {curr_disp} (Configurable; no automatic FX conversion)")
    print(f" Price Mode    : {mode_label}")
    print(f" yfinance      : {yf_status}")
    print("=" * 72)


def _configure_settings(currency_symbol: str, use_live: bool) -> Tuple[str, bool]:
    """Allow users to configure display currency and live/offline price mode."""
    print("\n" + "-" * 54)
    print(" SETTINGS")
    print("-" * 54)
    print(" 1. Display Currency: INR (₹) [Default]")
    print(" 2. Display Currency: USD ($)")
    print(" 3. Display Currency: Custom symbol")
    print(f" 4. Toggle Live Price Mode (currently: {'ON' if use_live else 'OFF'})")
    print(" 5. Back to Main Menu")

    try:
        choice = input(" Select option (1-5): ").strip()
    except (EOFError, KeyboardInterrupt):
        print()
        return currency_symbol, use_live

    if choice == "1":
        currency_symbol = "₹"
        print(" [OK] Display currency set to INR (₹). Note: no FX conversion is applied.")
    elif choice == "2":
        currency_symbol = "$"
        print(" [OK] Display currency set to USD ($).")
    elif choice == "3":
        try:
            custom = input(" Enter currency symbol (e.g., EUR , £, GBP ): ").strip()
        except (EOFError, KeyboardInterrupt):
            custom = ""
        if custom:
            currency_symbol = custom
            print(f" [OK] Display currency set to '{currency_symbol}'.")
        else:
            print(" [Info] Currency unchanged.")
    elif choice == "4":
        if not use_live and not _is_yfinance_available():
            print(
                " [Warning] 'yfinance' is not installed. Run 'pip install yfinance' to enable live prices.\n"
                "           If enabled without yfinance, the app falls back to manual price entry."
            )
        use_live = not use_live
        print(f" [OK] Live price mode is now {'ON' if use_live else 'OFF (Manual entry)'}.")
    elif choice == "5":
        pass
    else:
        print(" [Error] Invalid option. Please enter a number from 1 to 5.")

    return currency_symbol, use_live


def main() -> None:
    """Entry point for the Stock Portfolio Performance Tracker CLI application."""
    _configure_console_encoding()

    dataset_path = DEFAULT_DATASET_PATH
    summary_csv_path = DEFAULT_SUMMARY_CSV
    currency_symbol = DEFAULT_CURRENCY
    use_live = False

    stock_data = load_stock_data(dataset_path)
    portfolio: List[Dict[str, Any]] = []

    _print_welcome_banner(stock_data, dataset_path, currency_symbol, use_live)

    while True:
        print("\n MAIN MENU")
        print(" " + "-" * 38)
        print(" 1. Add Stock Holding")
        print(" 2. View Portfolio")
        print(" 3. Calculate Portfolio Performance")
        print(" 4. Search S&P 500 Companies")
        print(" 5. Export Portfolio Summary (CSV)")
        print(" 6. Settings (Currency / Price Mode)")
        print(" 7. Exit")
        print(" " + "-" * 38)

        try:
            choice = input(" Enter your choice (1-7): ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\n\n Exiting Stock Portfolio Performance Tracker. Goodbye!")
            break

        if choice == "1":
            add_stock(
                portfolio,
                stock_data=stock_data,
                currency_symbol=currency_symbol,
                use_live=use_live,
            )
        elif choice == "2":
            display_portfolio(
                portfolio,
                currency_symbol=currency_symbol,
                show_performance=False,
            )
        elif choice == "3":
            summary = calculate_portfolio_summary(portfolio)
            display_portfolio(
                portfolio,
                summary=summary,
                currency_symbol=currency_symbol,
                show_performance=True,
            )
        elif choice == "4":
            display_company_search(stock_data)
        elif choice == "5":
            success, count, message = export_to_csv(portfolio, filepath=summary_csv_path)
            tag = "[OK]" if success else "[Error]"
            print(f"\n {tag} {message}")
            if success:
                print(f"      Exported {count} row(s) with timestamped headers.")
        elif choice == "6":
            currency_symbol, use_live = _configure_settings(currency_symbol, use_live)
        elif choice == "7":
            print("\n Thank you for using the Stock Portfolio Performance Tracker. Goodbye!")
            break
        else:
            print(" [Error] Invalid choice. Please enter a number between 1 and 7.")


if __name__ == "__main__":
    main()
