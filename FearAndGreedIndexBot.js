
/*
 The Cryptocurrency Fear and Greed Index is a number that displays the current
 sentiment towards Bitcoin and other cryptocurrencies. The number ranges from 0-100,
 as 0 being extreme fear and 100 being extreme greed. Extreme fear can be a sign that
 investors are too worried. That could be a buying opportunity. When Investors are
 getting too greedy, that means the market is due for a correction.

 The website "https://alternative.me/crypto/fear-and-greed-index/" calculates and posts the
 Fear and Greed Index for the cryptocurrency market once daily.
 This bot reads the index from that site's API, along with current Bitcoin and
 Ethereum prices and their 24-hour changes, and tweets them out.

 The tweet runs once per invocation and then exits.
*/

const { TwitterApi } = require("twitter-api-v2");

const FNG_URL = "https://api.alternative.me/fng/";
// Bitstamp is primary, then Coinbase. Coinlore ids: 90 = Bitcoin, 80 = Ethereum.
const PRICE_URL = "https://www.bitstamp.net/api/v2/ticker/";
const COINBASE_BTC_URL = "https://api.coinbase.com/api/v3/brokerage/market/products/BTC-USD";
const COINBASE_ETH_URL = "https://api.coinbase.com/api/v3/brokerage/market/products/ETH-USD";
const FALLBACK_PRICE_URL = "https://api.coinlore.net/api/ticker/?id=90,80";

const CREDENTIAL_VARS = ["CONSUMER_KEY", "CONSUMER_SECRET", "ACCESS_TOKEN", "ACCESS_TOKEN_SECRET"];

sendTweet();

async function sendTweet() {
	try {
		const [fngRes, quotes] = await Promise.all([
			fetch(FNG_URL),
			fetchPriceQuotes()
		]);

		if (!fngRes.ok) {
			throw new Error("Fear and Greed Index fetch failed: " + fngRes.status);
		}

		const fng = await fngRes.json();
		const bitcoin = quotes.bitcoin;
		const ethereum = quotes.ethereum;

		const tweet = "Today's Cryptocurrency Fear And Greed Index: " + fng.data[0].value +
			"\n\nRanking: " + fng.data[0].value_classification +
			"\n\nBitcoin Price: " + formatPriceWithDailyChange(Number(bitcoin.price_usd), Number(bitcoin.percent_change_24h), true) +
			"\nEthereum Price: " + formatPriceWithDailyChange(Number(ethereum.price_usd), Number(ethereum.percent_change_24h), true) +
			"\n\n$BTC #ETH";

		console.log(tweet);

		const missing = CREDENTIAL_VARS.filter(name => !process.env[name]);
		if (missing.length > 0) {
			throw new Error("Missing environment variables: " + missing.join(", "));
		}

		const client = new TwitterApi({
			appKey: process.env.CONSUMER_KEY,
			appSecret: process.env.CONSUMER_SECRET,
			accessToken: process.env.ACCESS_TOKEN,
			accessSecret: process.env.ACCESS_TOKEN_SECRET,
		});

		const result = await client.v2.tweet(tweet);
		console.log("Tweeted:", result.data.id);
	} catch (err) {
		const detail = err.data ? JSON.stringify(err.data) : err.message;
		console.log("Could not build or post tweet:", detail);
		process.exitCode = 1;
	}
}

async function fetchPriceQuotes() {
	try {
		const res = await fetch(PRICE_URL);
		if (!res.ok) throw new Error(String(res.status));
		const quotes = await res.json();
		const bitcoin = quotes.find(coin => coin.pair === "BTC/USD");
		const ethereum = quotes.find(coin => coin.pair === "ETH/USD");
		return {
			bitcoin: { price_usd: bitcoin.last, percent_change_24h: bitcoin.percent_change_24 },
			ethereum: { price_usd: ethereum.last, percent_change_24h: ethereum.percent_change_24 }
		};
	} catch {
		try {
			const [btcRes, ethRes] = await Promise.all([
				fetch(COINBASE_BTC_URL),
				fetch(COINBASE_ETH_URL)
			]);
			if (!btcRes.ok) throw new Error(String(btcRes.status));
			if (!ethRes.ok) throw new Error(String(ethRes.status));
			const bitcoin = await btcRes.json();
			const ethereum = await ethRes.json();
			return {
				bitcoin: { price_usd: bitcoin.price, percent_change_24h: bitcoin.price_percentage_change_24h },
				ethereum: { price_usd: ethereum.price, percent_change_24h: ethereum.price_percentage_change_24h }
			};
		} catch {
			const res = await fetch(FALLBACK_PRICE_URL);
			if (!res.ok) {
				throw new Error("Price fetch failed: " + res.status);
			}
			const quotes = await res.json();
			const bitcoin = quotes.find(coin => coin.symbol === "BTC");
			const ethereum = quotes.find(coin => coin.symbol === "ETH");
			if (Number.isNaN(Number(bitcoin.price_usd)) || Number.isNaN(Number(ethereum.price_usd))) throw new Error("unusable price");
			return {
				bitcoin,
				ethereum
			};
		}
	}
}

function formatPriceWithDailyChange(usd, changePercent, roundPrice) {
	const amount = roundPrice ? Math.round(usd) : usd;
	const roundedChange = Number(changePercent.toFixed(2));
	const sign = roundedChange > 0 ? "+" : roundedChange < 0 ? "-" : "";
	const percent = sign + Math.abs(roundedChange).toFixed(2);

	return "$" + amount.toLocaleString("en-US") + " (" + percent + "%)";
}
