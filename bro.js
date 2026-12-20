const STORAGE_KEY = "financebro.finnhub.apiKey";
const POSITIONS_KEY = "financebro.positions";
const QUOTES_KEY = "financebro.quotes";
const QUOTE_CACHE_MS = 60 * 1000;
const QUOTE_REQUEST_GAP_MS = 1050;
const STOCKS = [
    ["AAPL", "Apple"], ["GOOG", "Alphabet"], ["NVDA", "NVIDIA"], ["MSFT", "Microsoft"],
    ["AMZN", "Amazon"], ["AVGO", "Broadcom"], ["META", "Meta Platforms"], ["TSLA", "Tesla"],
    ["BRK.B", "Berkshire Hathaway"], ["LLY", "Eli Lilly"], ["WMT", "Walmart"], ["MU", "Micron Technology"],
    ["AMD", "AMD"], ["JPM", "JPMorgan Chase"], ["V", "Visa"], ["XOM", "Exxon Mobil"],
    ["JNJ", "Johnson & Johnson"], ["MA", "Mastercard"], ["CSCO", "Cisco"], ["ABBV", "AbbVie"],
    ["PLTR", "Palantir"], ["COST", "Costco"], ["PG", "Procter & Gamble"], ["KO", "Coca-Cola"],
    ["PANW", "Palo Alto Networks"], ["CVX", "Chevron"], ["ORCL", "Oracle"], ["GE", "GE Aerospace"],
    ["MRK", "Merck"], ["HD", "Home Depot"], ["BAC", "Bank of America"], ["INTC", "Intel"],
    ["UNH", "UnitedHealth Group"], ["ANET", "Arista Networks"], ["PM", "Philip Morris International"], ["TXN", "Texas Instruments"],
    ["RTX", "RTX"], ["TMO", "Thermo Fisher Scientific"], ["CRWD", "CrowdStrike"], ["MS", "Morgan Stanley"],
    ["IBM", "IBM"], ["CAT", "Caterpillar"], ["AMAT", "Applied Materials"], ["AMGN", "Amgen"],
    ["NFLX", "Netflix"], ["LRCX", "Lam Research"], ["GS", "Goldman Sachs"], ["WFC", "Wells Fargo"],
    ["DELL", "Dell Technologies"], ["DIS", "Walt Disney"], ["GEV", "GE Vernova"], ["VZ", "Verizon"],
    ["AXP", "American Express"], ["MCD", "McDonald's"], ["KLAC", "KLA"], ["GILD", "Gilead Sciences"],
    ["APH", "Amphenol"], ["PEP", "PepsiCo"], ["WELL", "Welltower"], ["C", "Citigroup"],
    ["ABT", "Abbott Laboratories"], ["QCOM", "Qualcomm"], ["ADI", "Analog Devices"], ["TMUS", "T-Mobile US"],
    ["NEE", "NextEra Energy"], ["BLK", "BlackRock"], ["DE", "Deere & Company"], ["UNP", "Union Pacific"],
    ["DHR", "Danaher"], ["APP", "AppLovin"], ["SCHW", "Charles Schwab"], ["T", "AT&T"],
    ["MRVL", "Marvell Technology"], ["COP", "ConocoPhillips"], ["TJX", "TJX Companies"], ["PFE", "Pfizer"],
    ["ISRG", "Intuitive Surgical"], ["BX", "Blackstone"], ["FTNT", "Fortinet"], ["LMT", "Lockheed Martin"],
    ["IBKR", "Interactive Brokers"], ["WDC", "Western Digital"], ["NET", "Cloudflare"], ["SPGI", "S&P Global"],
    ["VRTX", "Vertex Pharmaceuticals"], ["PGR", "Progressive"], ["MO", "Altria Group"], ["CRM", "Salesforce"],
    ["PLD", "Prologis"], ["BA", "Boeing"], ["ADP", "Automatic Data Processing"], ["LOW", "Lowe's"],
    ["MCK", "McKesson"], ["UBER", "Uber"], ["SCCO", "Southern Copper"], ["SBUX", "Starbucks"],
    ["PH", "Parker-Hannifin"], ["BKNG", "Booking Holdings"], ["BMY", "Bristol Myers Squibb"], ["CME", "CME Group"]
].map(([symbol, name], index) => ({ symbol, name, rank: index + 1 }));
const NYSE_SYMBOLS = new Set([
    "BRK.B", "LLY", "WMT", "JPM", "V", "XOM", "JNJ", "MA", "ABBV", "PG", "KO", "CVX",
    "ORCL", "GE", "MRK", "HD", "BAC", "UNH", "PM", "RTX", "TMO", "MS", "IBM", "CAT",
    "GS", "WFC", "DELL", "DIS", "GEV", "VZ", "AXP", "MCD", "APH", "WELL", "C", "ABT",
    "NEE", "BLK", "DE", "UNP", "DHR", "SCHW", "T", "COP", "TJX", "PFE", "BX", "LMT",
    "SPGI", "PGR", "MO", "CRM", "PLD", "BA", "LOW", "MCK", "UBER", "SCCO", "PH", "BMY",
    "ANET"
]);

const stockBySymbol = new Map(STOCKS.map(stock => [stock.symbol, stock]));
const symbolInput = document.getElementById("symbolInput");
const searchButton = document.getElementById("searchButton");
const refreshButton = document.getElementById("refreshButton");
const quoteGrid = document.getElementById("quoteGrid");
const message = document.getElementById("message");
const lastUpdated = document.getElementById("lastUpdated");
const marketStatus = document.getElementById("marketStatus");
const apiModal = document.getElementById("apiModal");
const apiKeyInput = document.getElementById("apiKeyInput");
const detailView = document.getElementById("stockDetail");
const chartMessage = document.getElementById("chartMessage");

let positions = loadObject(POSITIONS_KEY);
let quoteCache = loadObject(QUOTES_KEY);
let selectedStock = null;
let quoteQueue = [];
const quoteRequests = new Map();
let quoteQueueRunning = false;
let lastQuoteRequestAt = 0;
let detailRequestId = 0;
let historyRequestId = 0;
let historyApiUnavailable = false;

function loadObject(key) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || "{}");
        return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
        return {};
    }
}

function getApiKey() {
    return localStorage.getItem(STORAGE_KEY) || "";
}

function showMessage(text) {
    message.textContent = text;
    message.classList.toggle("visible", Boolean(text));
}

function formatPrice(value) {
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(value);
}

function getFreshQuote(symbol) {
    const entry = quoteCache[symbol];
    if (!entry || !Number.isFinite(entry.price) || !Number.isFinite(entry.updatedAt) || Date.now() - entry.updatedAt > QUOTE_CACHE_MS) return null;
    return entry;
}

function renderCards() {
    quoteGrid.innerHTML = STOCKS.map(stock => {
        const quote = getFreshQuote(stock.symbol);
        const change = quote ? quote.change : null;
        const changePercent = quote ? quote.changePercent : null;
        const changeClass = change === null ? "" : change >= 0 ? "up" : "down";
        const changeLabel = change === null
            ? "Loading quote..."
            : `${change >= 0 ? "▲ +" : "▼ "}${change.toFixed(2)} (${changePercent >= 0 ? "+" : ""}${changePercent.toFixed(2)}%)`;
        const shares = Number(positions[stock.symbol]) || 0;
        const weight = shares > 0 ? getPortfolioWeight(stock.symbol) : null;

        return `
            <article class="quote-card${quote ? "" : " loading"}" data-symbol="${stock.symbol}" role="button" tabindex="0" aria-label="View ${stock.name} details">
                <div class="quote-card-top">
                    <div>
                        <h2 class="symbol-name">${stock.symbol}</h2>
                        <p class="company-name">${stock.name}</p>
                    </div>
                    <span class="stock-rank">#${stock.rank}</span>
                </div>
                <p class="quote-price">${quote ? formatPrice(quote.price) : "--"}</p>
                <span class="quote-change ${changeClass}">${changeLabel}</span>
                <span class="card-portfolio">Portfolio <strong data-weight="${stock.symbol}">${weight === null ? "--" : `${weight.toFixed(1)}%`}</strong></span>
            </article>
        `;
    }).join("");
}

async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Finnhub request failed (${response.status})`);
    const data = await response.json();
    if (data.error) throw new Error(data.error);
    return data;
}

function enqueueQuote(symbol) {
    return new Promise((resolve, reject) => {
        quoteQueue.push({ symbol, resolve, reject });
        processQuoteQueue();
    });
}

async function processQuoteQueue() {
    if (quoteQueueRunning) return;
    quoteQueueRunning = true;

    while (quoteQueue.length) {
        const { symbol, resolve, reject } = quoteQueue.shift();
        const remainingDelay = QUOTE_REQUEST_GAP_MS - (Date.now() - lastQuoteRequestAt);
        if (remainingDelay > 0) await new Promise(done => setTimeout(done, remainingDelay));
        lastQuoteRequestAt = Date.now();

        try {
            const key = getApiKey();
            if (!key) throw new Error("Enter a Finnhub API key to load live quotes.");
            const quote = await fetchJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(key)}`);
            if (!Number.isFinite(Number(quote.c)) || Number(quote.c) <= 0) {
                throw new Error(`No quote is available for ${symbol}.`);
            }

            const entry = {
                price: Number(quote.c),
                change: Number(quote.d) || 0,
                changePercent: Number(quote.dp) || 0,
                open: Number(quote.o) > 0 ? Number(quote.o) : null,
                high: Number(quote.h) > 0 ? Number(quote.h) : null,
                low: Number(quote.l) > 0 ? Number(quote.l) : null,
                timestamp: Number(quote.t) || Math.floor(Date.now() / 1000),
                updatedAt: Date.now()
            };
            quoteCache[symbol] = entry;
            localStorage.setItem(QUOTES_KEY, JSON.stringify(quoteCache));
            updateQuoteCard(symbol);
            updatePortfolioDisplay();
            resolve(entry);
        } catch (error) {
            reject(error);
            if (error.message.includes("Finnhub request failed (429)")) {
                showMessage("Finnhub rate limit reached. Wait a minute, then refresh visible stocks.");
            } else if (getApiKey()) {
                showMessage(error.message);
            }
        }
    }

    quoteQueueRunning = false;
}

function ensureQuote(symbol, forceRefresh) {
    if (!forceRefresh) {
        const cached = getFreshQuote(symbol);
        if (cached) return Promise.resolve(cached);
    }
    if (!getApiKey()) return Promise.reject(new Error("Enter a Finnhub API key to load live quotes."));
    if (quoteRequests.has(symbol)) return quoteRequests.get(symbol);

    const request = enqueueQuote(symbol).then(
        quote => {
            quoteRequests.delete(symbol);
            return quote;
        },
        error => {
            quoteRequests.delete(symbol);
            throw error;
        }
    );
    quoteRequests.set(symbol, request);
    return request;
}

function updateQuoteCard(symbol) {
    const card = quoteGrid.querySelector(`[data-symbol="${CSS.escape(symbol)}"]`);
    const quote = getFreshQuote(symbol);
    if (!card || !quote) return;

    card.classList.remove("loading");
    card.querySelector(".quote-price").textContent = formatPrice(quote.price);
    const changeElement = card.querySelector(".quote-change");
    changeElement.className = `quote-change ${quote.change >= 0 ? "up" : "down"}`;
    changeElement.textContent = `${quote.change >= 0 ? "▲ +" : "▼ "}${quote.change.toFixed(2)} (${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%)`;
    lastUpdated.textContent = `Updated ${new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit"
    }).format(new Date(quote.updatedAt))}`;
    marketStatus.textContent = "Live Finnhub quotes";
}

function getPortfolioWeight(symbol) {
    const holdings = Object.entries(positions)
        .map(([heldSymbol, shares]) => ({ symbol: heldSymbol, shares: Number(shares) }))
        .filter(holding => holding.shares > 0);
    if (!holdings.length) return null;

    const values = holdings.map(holding => {
        const quote = getFreshQuote(holding.symbol);
        return quote ? { symbol: holding.symbol, value: holding.shares * quote.price } : null;
    });
    if (values.some(value => value === null)) return null;

    const total = values.reduce((sum, value) => sum + value.value, 0);
    const position = values.find(value => value.symbol === symbol);
    return total > 0 && position ? position.value / total * 100 : 0;
}

function updatePortfolioDisplay() {
    const holdings = Object.entries(positions)
        .map(([symbol, shares]) => ({ symbol, shares: Number(shares) }))
        .filter(holding => holding.shares > 0 && stockBySymbol.has(holding.symbol));

    if (!holdings.length) {
        quoteGrid.querySelectorAll("[data-weight]").forEach(element => {
            element.textContent = "--";
        });
        if (selectedStock) {
            document.getElementById("portfolioWeight").textContent = "--";
            document.getElementById("positionValue").textContent = "Add your shares to calculate this position.";
        }
        return;
    }

    const missing = holdings.filter(holding => !getFreshQuote(holding.symbol));
    if (missing.length && getApiKey()) {
        missing.forEach(holding => {
            ensureQuote(holding.symbol).catch(error => showMessage(error.message));
        });
    }

    const totalValue = holdings.reduce((sum, holding) => {
        const quote = getFreshQuote(holding.symbol);
        return sum + (quote ? holding.shares * quote.price : 0);
    }, 0);
    const quotesComplete = missing.length === 0;

    quoteGrid.querySelectorAll("[data-weight]").forEach(element => {
        const holding = holdings.find(item => item.symbol === element.dataset.weight);
        const quote = holding && getFreshQuote(holding.symbol);
        element.textContent = quotesComplete
            ? `${holding && quote && totalValue > 0 ? (holding.shares * quote.price / totalValue * 100).toFixed(1) : "0.0"}%`
            : "--";
    });

    if (!selectedStock) return;
    const held = holdings.find(holding => holding.symbol === selectedStock.symbol);
    const quote = held && getFreshQuote(selectedStock.symbol);
    const weightElement = document.getElementById("portfolioWeight");
    const valueElement = document.getElementById("positionValue");
    if (!held) {
        weightElement.textContent = "0.0%";
        valueElement.textContent = "This stock is not currently in your tracked holdings.";
    } else if (!quotesComplete || !quote || totalValue <= 0) {
        weightElement.textContent = "--";
        valueElement.textContent = "Loading live prices for your holdings...";
    } else {
        weightElement.textContent = `${(held.shares * quote.price / totalValue * 100).toFixed(1)}%`;
        valueElement.textContent = `${formatPrice(held.shares * quote.price)} position value`;
    }
}

function setupQuoteObserver() {
    if (!("IntersectionObserver" in window)) {
        STOCKS.forEach(stock => {
            if (!getFreshQuote(stock.symbol)) {
                ensureQuote(stock.symbol).catch(error => showMessage(error.message));
            }
        });
        return;
    }

    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const symbol = entry.target.dataset.symbol;
            observer.unobserve(entry.target);
            if (!getFreshQuote(symbol)) {
                ensureQuote(symbol).catch(error => {
                    entry.target.classList.remove("loading");
                    entry.target.querySelector(".company-name").textContent = stockBySymbol.get(symbol).name;
                    entry.target.querySelector(".quote-price").textContent = "--";
                    entry.target.querySelector(".quote-change").textContent = "Quote unavailable";
                    showMessage(error.message);
                });
            }
        });
    }, { rootMargin: "150px" });

    quoteGrid.querySelectorAll(".quote-card").forEach(card => {
        if (getFreshQuote(card.dataset.symbol)) observer.unobserve(card);
        else observer.observe(card);
    });
}

function filterStocks() {
    const query = symbolInput.value.trim().toLowerCase();
    quoteGrid.querySelectorAll(".quote-card").forEach(card => {
        const stock = stockBySymbol.get(card.dataset.symbol);
        card.hidden = Boolean(query) &&
            !stock.symbol.toLowerCase().includes(query) &&
            !stock.name.toLowerCase().includes(query);
    });
}

function refreshVisibleQuotes() {
    const visibleCards = [...quoteGrid.querySelectorAll(".quote-card")].filter(card => {
        if (card.hidden) return false;
        const bounds = card.getBoundingClientRect();
        return bounds.bottom >= 0 && bounds.top <= window.innerHeight;
    });

    if (!visibleCards.length) {
        showMessage("No stocks are visible to refresh.");
        return;
    }
    showMessage("");
    visibleCards.forEach(card => {
        card.classList.add("loading");
        card.querySelector(".quote-price").textContent = "--";
        card.querySelector(".quote-change").textContent = "Refreshing...";
        ensureQuote(card.dataset.symbol, true).catch(error => showMessage(error.message));
    });
}

function showDetail(stock) {
    selectedStock = stock;
    detailView.hidden = false;
    quoteGrid.hidden = true;
    document.querySelector(".search-panel").hidden = true;
    document.querySelector(".status-row").hidden = true;
    showMessage("");

    document.getElementById("detailSymbol").textContent = stock.symbol;
    document.getElementById("detailCompany").textContent = stock.name;
    document.getElementById("sharesInput").value = Number(positions[stock.symbol]) || "";
    document.getElementById("detailPrice").textContent = "--";
    document.getElementById("detailChange").textContent = "Loading quote";
    document.getElementById("portfolioWeight").textContent = "--";
    document.getElementById("positionValue").textContent = "Loading position value...";
    document.querySelectorAll(".range-controls button").forEach(button => {
        button.classList.toggle("active", button.dataset.range === "1M");
    });
    chartMessage.textContent = "";
    resetHistoryGraph();
    updatePortfolioDisplay();

    const requestId = ++detailRequestId;
    ensureQuote(stock.symbol).then(quote => {
        if (requestId !== detailRequestId || selectedStock !== stock) return;
        document.getElementById("detailPrice").textContent = formatPrice(quote.price);
        const detailChange = document.getElementById("detailChange");
        detailChange.className = quote.change >= 0 ? "up" : "down";
        detailChange.textContent = `${quote.change >= 0 ? "+" : ""}${quote.change.toFixed(2)} (${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%)`;
        updatePortfolioDisplay();
    }).catch(error => {
        if (requestId === detailRequestId) chartMessage.textContent = error.message;
    });
    loadHistory(stock, "1M", requestId);
}

function closeDetail() {
    detailRequestId += 1;
    selectedStock = null;
    historyRequestId += 1;
    detailView.hidden = true;
    quoteGrid.hidden = false;
    document.querySelector(".search-panel").hidden = false;
    document.querySelector(".status-row").hidden = false;
    updatePortfolioDisplay();
}

function getStockRouteSymbol() {
    const match = window.location.hash.match(/^#stock\/([^/]+)$/);
    if (!match) return null;
    try {
        return decodeURIComponent(match[1]).toUpperCase();
    } catch {
        return null;
    }
}

function navigateToStock(stock) {
    if (getStockRouteSymbol() !== stock.symbol) {
        history.pushState(
            { financeBroView: "stock", symbol: stock.symbol, fromHome: true },
            "",
            `#stock/${encodeURIComponent(stock.symbol)}`
        );
    }
    showDetail(stock);
}

function navigateHome() {
    const state = history.state;
    if (state && state.financeBroView === "stock" && state.fromHome) {
        history.back();
        return;
    }

    history.replaceState({ financeBroView: "home" }, "", `${location.pathname}${location.search}`);
    closeDetail();
}

function syncRoute() {
    const stock = stockBySymbol.get(getStockRouteSymbol());
    if (stock) showDetail(stock);
    else closeDetail();
}

const HISTORY_RANGES = {
    "1D": { range: "1d", interval: "5m" },
    "1W": { range: "5d", interval: "15m" },
    "1M": { range: "1mo", interval: "1d" },
    "3M": { range: "3mo", interval: "1d" },
    "1Y": { range: "1y", interval: "1d" },
    "5Y": { range: "5y", interval: "1wk" }
};

const TRADINGVIEW_RANGES = {
    "1D": { range: "1D", interval: "5" },
    "1W": { range: "5D", interval: "15" },
    "1M": { range: "1M", interval: "D" },
    "3M": { range: "3M", interval: "D" },
    "1Y": { range: "12M", interval: "D" },
    "5Y": { range: "60M", interval: "W" }
};

function showHistoryGraph() {
    const fallback = document.getElementById("tradingViewFallback");
    fallback.replaceChildren();
    fallback.hidden = true;
    document.getElementById("historyGraph").hidden = false;
    document.getElementById("historyReturn").hidden = false;
    document.querySelector(".graph-caption").hidden = false;
}

function showTradingViewFallback(stock, range) {
    const fallback = document.getElementById("tradingViewFallback");
    const rangeOptions = TRADINGVIEW_RANGES[range];
    const requestId = historyRequestId;
    const stockRequestId = detailRequestId;
    const exchange = NYSE_SYMBOLS.has(stock.symbol) ? "NYSE" : "NASDAQ";
    const symbol = stock.symbol === "BRK.B" ? "BRK.B" : stock.symbol;
    const container = document.createElement("div");
    const widget = document.createElement("div");
    const script = document.createElement("script");

    container.className = "tradingview-widget-container";
    widget.className = "tradingview-widget-container__widget";
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.async = true;
    script.textContent = JSON.stringify({
        autosize: true,
        width: "100%",
        height: 360,
        symbol: `${exchange}:${symbol}`,
        interval: rangeOptions.interval,
        range: rangeOptions.range,
        timezone: "America/New_York",
        theme: "light",
        style: "1",
        locale: "en",
        allow_symbol_change: false,
        withdateranges: true,
        hide_side_toolbar: true,
        details: false,
        hotlist: false,
        calendar: false,
        save_image: false,
        support_host: "https://www.tradingview.com"
    });
    script.onerror = () => {
        if (requestId === historyRequestId && stockRequestId === detailRequestId && selectedStock === stock) {
            chartMessage.textContent = "The embedded TradingView chart could not be loaded. Check your internet connection.";
        }
    };

    container.append(widget, script);
    fallback.replaceChildren(container);
    fallback.hidden = false;
    document.getElementById("historyGraph").hidden = true;
    document.getElementById("historyReturn").hidden = true;
    document.querySelector(".graph-caption").hidden = true;
    document.getElementById("historyHeading").textContent = `${range} price history`;
    chartMessage.textContent = "Showing interactive TradingView history. Market data may be delayed.";
}

function resetHistoryGraph() {
    showHistoryGraph();
    document.getElementById("historyArea").setAttribute("d", "");
    document.getElementById("historyLine").setAttribute("d", "");
    document.getElementById("historyStart").setAttribute("cx", "64");
    document.getElementById("historyStart").setAttribute("cy", "118");
    document.getElementById("historyEnd").setAttribute("cx", "592");
    document.getElementById("historyEnd").setAttribute("cy", "118");
    document.getElementById("historyMax").textContent = "--";
    document.getElementById("historyMid").textContent = "--";
    document.getElementById("historyMin").textContent = "--";
    document.getElementById("historyStartDate").textContent = "--";
    document.getElementById("historyEndDate").textContent = "--";
    document.getElementById("historyStartPrice").textContent = "--";
    document.getElementById("historyEndPrice").textContent = "--";
    document.getElementById("historyDescription").textContent = "Waiting for historical stock prices.";
    document.getElementById("historyReturn").textContent = "--";
    document.getElementById("historyReturn").className = "history-return";
    document.getElementById("historyGraph").className.baseVal = "history-graph up";
    document.getElementById("historyStartLabel").textContent = "Period start";
    document.getElementById("historyEndLabel").textContent = "Latest";
}

function formatHistoryDate(timestamp, range, includeTime) {
    const date = new Date(timestamp * 1000);
    if ((range === "1D" || range === "1W") && includeTime !== false) {
        return date.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }
    return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        ...(range === "1Y" || range === "5Y" ? { year: "2-digit" } : {})
    });
}

function renderHistoryGraph(points, range, hasIntradayPoints) {
    showHistoryGraph();
    const graph = document.getElementById("historyGraph");
    const values = points.map(point => point.close);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = max === min ? Math.max(Math.abs(max) * 0.01, 0.01) : (max - min) * 0.08;
    const scaleMin = min - padding;
    const scaleMax = max + padding;
    const left = 64;
    const right = 592;
    const top = 40;
    const bottom = 196;
    const plotted = points.map((point, index) => ({
        ...point,
        x: points.length === 1 ? (left + right) / 2 : left + index / (points.length - 1) * (right - left),
        y: bottom - (point.close - scaleMin) / (scaleMax - scaleMin) * (bottom - top)
    }));
    const linePath = plotted.map((point, index) =>
        `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`
    ).join(" ");
    const first = plotted[0];
    const last = plotted[plotted.length - 1];
    const areaPath = `${linePath} L ${last.x.toFixed(1)} ${bottom} L ${first.x.toFixed(1)} ${bottom} Z`;
    const periodChange = (last.close - first.close) / first.close * 100;
    const direction = periodChange >= 0 ? "up" : "down";
    const graphLine = document.getElementById("historyLine");
    const graphArea = document.getElementById("historyArea");

    graph.classList.remove("candle-mode");
    graph.classList.toggle("up", direction === "up");
    graph.classList.toggle("down", direction === "down");
    graphLine.setAttribute("d", linePath);
    graphArea.setAttribute("d", areaPath);
    document.getElementById("historyStart").setAttribute("cx", first.x.toFixed(1));
    document.getElementById("historyStart").setAttribute("cy", first.y.toFixed(1));
    document.getElementById("historyEnd").setAttribute("cx", last.x.toFixed(1));
    document.getElementById("historyEnd").setAttribute("cy", last.y.toFixed(1));
    document.getElementById("historyMax").textContent = formatPrice(scaleMax);
    document.getElementById("historyMid").textContent = formatPrice((scaleMin + scaleMax) / 2);
    document.getElementById("historyMin").textContent = formatPrice(scaleMin);
    document.getElementById("historyStartDate").textContent = formatHistoryDate(first.timestamp, range, hasIntradayPoints);
    document.getElementById("historyEndDate").textContent = formatHistoryDate(last.timestamp, range, hasIntradayPoints);
    document.getElementById("historyStartPrice").textContent = formatPrice(first.close);
    document.getElementById("historyEndPrice").textContent = formatPrice(last.close);
    document.getElementById("historyStartLabel").textContent = "Period start";
    document.getElementById("historyEndLabel").textContent = "Latest";
    document.getElementById("historyDescription").textContent = `${range} price history from ${formatHistoryDate(first.timestamp, range, hasIntradayPoints)} at ${formatPrice(first.close)} to ${formatHistoryDate(last.timestamp, range, hasIntradayPoints)} at ${formatPrice(last.close)}.`;

    const returnElement = document.getElementById("historyReturn");
    returnElement.className = `history-return ${direction}`;
    returnElement.textContent = `${periodChange >= 0 ? "+" : ""}${periodChange.toFixed(2)}%`;
}

function dateOnly(date) {
    return date.toISOString().slice(0, 10);
}

function parseNasdaqPrice(value) {
    return Number(String(value).replace(/[$,]/g, ""));
}

async function fetchYahooHistory(host, symbol, rangeOptions) {
    const url = new URL(`https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}`);
    url.searchParams.set("range", rangeOptions.range);
    url.searchParams.set("interval", rangeOptions.interval);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const result = payload.chart && payload.chart.result && payload.chart.result[0];
    if (!result) {
        const reason = payload.chart && payload.chart.error && payload.chart.error.description;
        throw new Error(reason || "No chart data returned");
    }

    const timestamps = result.timestamp || [];
    const closes = result.indicators && result.indicators.quote && result.indicators.quote[0]
        ? result.indicators.quote[0].close || []
        : [];
    const points = timestamps.map((timestamp, index) => ({
        timestamp,
        close: closes[index]
    })).filter(point => Number.isFinite(point.close));
    if (!points.length) throw new Error("No price points returned");
    return points;
}

async function fetchNasdaqHistory(stock, range) {
    const daysByRange = { "1W": 7, "1M": 30, "3M": 90, "1Y": 365, "5Y": 1825 };
    const limits = { "1W": 10, "1M": 40, "3M": 100, "1Y": 300, "5Y": 1300 };
    const to = new Date();
    const from = new Date(to);
    from.setUTCDate(from.getUTCDate() - daysByRange[range]);

    const symbol = stock.symbol.replace(/\./g, "/");
    const url = new URL(`https://api.nasdaq.com/api/quote/${encodeURIComponent(symbol)}/historical`);
    url.searchParams.set("assetclass", "stocks");
    url.searchParams.set("fromdate", dateOnly(from));
    url.searchParams.set("todate", dateOnly(to));
    url.searchParams.set("limit", String(limits[range]));

    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!payload.data || !payload.data.tradesTable || !Array.isArray(payload.data.tradesTable.rows)) {
        const reason = payload.status && payload.status.bCodeMessage && payload.status.bCodeMessage[0];
        throw new Error(reason ? reason.errorMessage : "No daily data returned");
    }

    const points = payload.data.tradesTable.rows.map(row => {
        const parts = row.date.split("/");
        return {
            timestamp: Date.UTC(Number(parts[2]), Number(parts[0]) - 1, Number(parts[1])) / 1000,
            close: parseNasdaqPrice(row.close)
        };
    }).filter(point => Number.isFinite(point.timestamp) && Number.isFinite(point.close)).reverse();
    if (!points.length) throw new Error("No daily prices returned");
    return points;
}

function renderDailyCandle(quote) {
    showHistoryGraph();
    const open = quote.open;
    const high = quote.high;
    const low = quote.low;
    const close = quote.price;
    if (![open, high, low, close].every(Number.isFinite) || high < low || open <= 0) {
        throw new Error("Intraday history is unavailable and daily OHLC data could not be loaded.");
    }

    const padding = high === low ? Math.max(Math.abs(high) * 0.01, 0.01) : (high - low) * 0.08;
    const scaleMin = low - padding;
    const scaleMax = high + padding;
    const yForPrice = price => 196 - (price - scaleMin) / (scaleMax - scaleMin) * (196 - 40);
    const openY = yForPrice(open);
    const closeY = yForPrice(close);
    const periodChange = (close - open) / open * 100;
    const direction = periodChange >= 0 ? "up" : "down";
    const graph = document.getElementById("historyGraph");

    graph.className.baseVal = `history-graph candle-mode ${direction}`;
    document.getElementById("dailyWick").setAttribute("y1", yForPrice(high).toFixed(1));
    document.getElementById("dailyWick").setAttribute("y2", yForPrice(low).toFixed(1));
    document.getElementById("dailyBody").setAttribute("y", Math.min(openY, closeY).toFixed(1));
    document.getElementById("dailyBody").setAttribute("height", Math.max(Math.abs(openY - closeY), 2).toFixed(1));
    document.getElementById("historyMax").textContent = formatPrice(scaleMax);
    document.getElementById("historyMid").textContent = formatPrice((scaleMin + scaleMax) / 2);
    document.getElementById("historyMin").textContent = formatPrice(scaleMin);
    document.getElementById("historyStartDate").textContent = "Open";
    document.getElementById("historyEndDate").textContent = formatHistoryDate(quote.timestamp, "1D");
    document.getElementById("historyStartPrice").textContent = formatPrice(open);
    document.getElementById("historyEndPrice").textContent = formatPrice(close);
    document.getElementById("historyStartLabel").textContent = "Open";
    document.getElementById("historyEndLabel").textContent = "Latest";
    document.getElementById("historyDescription").textContent = `Daily price range: open ${formatPrice(open)}, high ${formatPrice(high)}, low ${formatPrice(low)}, latest ${formatPrice(close)}.`;

    const returnElement = document.getElementById("historyReturn");
    returnElement.className = `history-return ${direction}`;
    returnElement.textContent = `${periodChange >= 0 ? "+" : ""}${periodChange.toFixed(2)}%`;
}

async function loadHistory(stock, range, stockRequestId) {
    const requestId = ++historyRequestId;
    const rangeOptions = HISTORY_RANGES[range];
    const symbol = stock.symbol.replace(/\./g, "-");
    chartMessage.textContent = `Loading ${range} price history...`;

    if (historyApiUnavailable) {
        if (range !== "1D") {
            showTradingViewFallback(stock, range);
            return;
        }
        try {
            const quote = await ensureQuote(stock.symbol, true);
            if (requestId !== historyRequestId || stockRequestId !== detailRequestId || selectedStock !== stock) return;
            renderDailyCandle(quote);
            chartMessage.textContent = "Showing Finnhub daily OHLC.";
        } catch {
            if (requestId === historyRequestId && stockRequestId === detailRequestId && selectedStock === stock) {
                showTradingViewFallback(stock, range);
            }
        }
        return;
    }

    try {
        let points = null;
        let source = "";
        const requestErrors = [];

        if (range !== "1D") {
            try {
                points = await fetchNasdaqHistory(stock, range);
                source = "Nasdaq";
            } catch (error) {
                requestErrors.push(`Nasdaq: ${error.message}`);
            }
        }

        if (!points) {
            for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
                try {
                    points = await fetchYahooHistory(host, symbol, rangeOptions);
                    source = "Yahoo Finance";
                    break;
                } catch (error) {
                    requestErrors.push(`${host}: ${error.message}`);
                }
            }
        }

        if (requestId !== historyRequestId || stockRequestId !== detailRequestId || selectedStock !== stock) return;

        document.getElementById("historyHeading").textContent = `${range} price history`;
        if (range === "1D" && !points) {
            const quote = await ensureQuote(stock.symbol, true);
            if (requestId !== historyRequestId || stockRequestId !== detailRequestId || selectedStock !== stock) return;
            renderDailyCandle(quote);
            chartMessage.textContent = "Yahoo intraday history is unavailable; showing Finnhub daily OHLC.";
            return;
        }
        if (!points || !points.length) throw new Error(`Could not load ${range} history. ${requestErrors.join("; ")}`);

        renderHistoryGraph(points, range, source === "Yahoo Finance" && (range === "1D" || range === "1W"));
        chartMessage.textContent = `Historical prices provided by ${source}.`;
    } catch (error) {
        if (requestId === historyRequestId && stockRequestId === detailRequestId) {
            if (error.message.includes("Failed to fetch")) historyApiUnavailable = true;
            showTradingViewFallback(stock, range);
        }
    }
}

function openApiModal() {
    apiKeyInput.value = getApiKey();
    apiModal.hidden = false;
    apiKeyInput.focus();
}

function closeApiModal() {
    apiModal.hidden = true;
}

searchButton.addEventListener("click", filterStocks);
symbolInput.addEventListener("input", filterStocks);
symbolInput.addEventListener("keydown", event => {
    if (event.key === "Enter") filterStocks();
});
refreshButton.addEventListener("click", refreshVisibleQuotes);
document.getElementById("apiSettingsButton").addEventListener("click", openApiModal);
document.getElementById("closeApiModal").addEventListener("click", closeApiModal);
document.getElementById("saveApiKey").addEventListener("click", () => {
    const key = apiKeyInput.value.trim();
    if (!key) {
        showMessage("Enter a Finnhub API key before saving.");
        return;
    }
    localStorage.setItem(STORAGE_KEY, key);
    closeApiModal();
    showMessage("");
    if (selectedStock) showDetail(selectedStock);
    else refreshVisibleQuotes();
});
document.getElementById("clearApiKey").addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    apiKeyInput.value = "";
    showMessage("API key cleared.");
});
document.getElementById("backToStocks").addEventListener("click", navigateHome);
quoteGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-symbol]");
    if (card) navigateToStock(stockBySymbol.get(card.dataset.symbol));
});
quoteGrid.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const card = event.target.closest("[data-symbol]");
    if (!card) return;
    event.preventDefault();
    navigateToStock(stockBySymbol.get(card.dataset.symbol));
});
document.querySelector(".range-controls").addEventListener("click", event => {
    const button = event.target.closest("[data-range]");
    if (!button || !selectedStock) return;
    document.querySelectorAll(".range-controls button").forEach(item => item.classList.toggle("active", item === button));
    loadHistory(selectedStock, button.dataset.range, detailRequestId);
});
document.getElementById("sharesInput").addEventListener("input", event => {
    if (!selectedStock) return;
    const rawValue = event.target.value;
    const shares = rawValue === "" ? 0 : Number(rawValue);
    if (!Number.isFinite(shares) || shares < 0) return;
    positions[selectedStock.symbol] = shares;
    localStorage.setItem(POSITIONS_KEY, JSON.stringify(positions));
    updatePortfolioDisplay();
    renderCards();
});
document.getElementById("sharesInput").addEventListener("blur", event => {
    if (event.target.value === "0") event.target.value = "";
});
document.getElementById("closeApiModal").addEventListener("keydown", event => {
    if (event.key === "Escape") closeApiModal();
});
apiModal.addEventListener("click", event => {
    if (event.target === apiModal) closeApiModal();
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !apiModal.hidden) closeApiModal();
});
window.addEventListener("popstate", syncRoute);

renderCards();
setupQuoteObserver();
updatePortfolioDisplay();
const initialStock = stockBySymbol.get(getStockRouteSymbol());
history.replaceState({
    financeBroView: initialStock ? "stock" : "home",
    symbol: initialStock ? initialStock.symbol : null,
    fromHome: false
}, "", window.location.href);
if (initialStock) showDetail(initialStock);
if (!getApiKey()) {
    showMessage("Enter a Finnhub API key to load live stock quotes and daily change graphs.");
    openApiModal();
}
